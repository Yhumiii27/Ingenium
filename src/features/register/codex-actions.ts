'use server';
// Deposit of a new deliverable in Codex (lot 2b; POST /api/documents, request DI-X1). The engineer of the discipline gives the
// file and its metadata; Ingenium relays the file to Codex before its write transaction and keeps only the number Codex gives
// (Norma P-6: no file in Ingenium). The deliverable is then registered as a draft at revision A, the revision Codex creates
// (A.1); its owner submits it to the circuit of its type in Codex, which is authoritative for the release (ING-20). With
// INGENIUM_CODEX=simulation the deposit is simulated (nothing sent, a number of Codex's shape, journalled as such). Every
// attempt is journalled (codex_deposits, append-only); a refusal of Codex is shown as Codex gave it.
import { and, eq, isNotNull } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import type { ActionResult } from '@/components/app/ActionForm';
import { CODEX_TYPES, DEPOSIT_MAX_BYTES, depositOwnerOf, depositSourceRef, simulatedCodexNumber, type DepositOutcome } from '@/domain/codex';
import { PARTIES, writesDiscipline } from '@/domain/register';
import { FORBIDDEN } from '@/domain/rights';
import { DISCIPLINE_CODES } from '@/domain/vocab';
import { businessToday } from '@/server/clock';
import { getConfig } from '@/server/config';
import { getDb } from '@/server/db/client';
import { writeAudit } from '@/server/db/helpers';
import { codexDeposits, deliverableRevisions, registerDeliverables, teamMirror } from '@/server/db/schema';
import { clavisMatriculeOf } from '@/server/integrations/clavis/people';
import { depositToCodex, sha256Hex } from '@/server/integrations/codex/deposit';
import { registerContext } from '@/server/register/guard';
import { rebuildPublishedTasks } from '@/server/tasks/projection';

const DepositForm = z.object({
  discipline: z.enum(DISCIPLINE_CODES), type: z.enum(CODEX_TYPES), title: z.string().trim().min(1).max(200),
  equipment: z.string().trim().max(60).optional().transform((v) => (v ? v : null)), recipients: z.array(z.enum(PARTIES)).max(PARTIES.length),
});

const list = (v: FormDataEntryValue[]) => v.filter((x): x is string => typeof x === 'string');

/** Deposits a file in Codex as a new deliverable of the discipline and registers it (draft, revision A). */
export async function depositDeliverableAction(_p: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const f = DepositForm.safeParse({
    discipline: fd.get('discipline'), type: fd.get('type'), title: fd.get('title') ?? '', equipment: fd.get('equipment') ?? undefined, recipients: list(fd.getAll('recipients')),
  });
  if (!f.success) return { ok: false, error: 'Some fields are missing or invalid' };
  const file = fd.get('file');
  if (!(file instanceof File) || file.size === 0) return { ok: false, error: 'Choose the file to deposit' };
  if (file.size > DEPOSIT_MAX_BYTES) return { ok: false, error: 'The file is too large for Codex (50 MB at most)' };
  const c = await registerContext(fd.get('project'));
  if (!c.ok) return c;
  const actor = { roles: c.viewer.roles, disciplines: c.project.myDisciplines };
  if (!writesDiscipline(actor, f.data.discipline)) return { ok: false, error: FORBIDDEN };
  const cfg = getConfig();
  const mode = cfg.connectors.codex;
  if (mode === 'off') return { ok: false, error: 'The Codex connector is off (INGENIUM_CODEX=off): deposit the file in Codex by hand' };
  const db = await getDb();
  const project = c.project.code;
  const bytes = new Uint8Array(await file.arrayBuffer());
  const sha = sha256Hex(bytes);
  const sourceRef = depositSourceRef(project, f.data.discipline, sha);
  const now = new Date();
  let outcome: DepositOutcome;
  let number: string | null = null;
  let message: string | null = null;
  if (mode === 'simulation') {
    const used = [
      ...(await db.select({ n: registerDeliverables.number }).from(registerDeliverables).where(eq(registerDeliverables.projectCode, project))).map((x) => x.n),
      ...(await db.select({ n: codexDeposits.codexNumber }).from(codexDeposits).where(eq(codexDeposits.projectCode, project))).map((x) => x.n ?? ''),
    ];
    outcome = 'simulated';
    number = simulatedCodexNumber(f.data.type, project, used);
  } else {
    // The owner in Codex: the employee number common to the suite, read in Clavis's directory (clavis.pub_personnes, by Clavis id
    // then e-mail), else in the project's team published by Keystone; else the professional e-mail (request DI-X2 to Codex).
    const clavis = await clavisMatriculeOf(db, { oid: c.viewer.oid, email: c.viewer.email });
    const [me] = clavis.matricule ? [] : await db.select({ matricule: teamMirror.employeeNumber }).from(teamMirror)
      .where(and(eq(teamMirror.projectCode, project), eq(teamMirror.email, c.viewer.email.toLowerCase()), isNotNull(teamMirror.employeeNumber))).limit(1);
    const owner = depositOwnerOf({ clavisMatricule: clavis.matricule, teamMatricule: me?.matricule ?? null, email: c.viewer.email });
    if (!owner) return { ok: false, error: 'Neither your employee number nor your professional e-mail is known: Codex needs the document’s owner' };
    const r = await depositToCodex({
      meta: { sourceRef, title: f.data.title, typeCode: f.data.type, department: cfg.codex.department, owner, projectCode: project, comment: `Déposé par Ingenium (${sourceRef})` },
      file: { name: file.name || 'document', type: file.type, bytes }, settings: cfg.codex,
    });
    if (r.ok) { outcome = r.replayed ? 'replayed' : 'created'; number = r.number; }
    else { outcome = 'refused'; message = r.message; number = null; }
  }
  const journal = { projectCode: project, discipline: f.data.discipline, sourceRef, typeCode: f.data.type, title: f.data.title, sha256: sha, occurredAt: now, byName: c.viewer.name, byUserId: c.viewer.userId };
  if (outcome === 'refused' || !number) {
    await db.insert(codexDeposits).values({ ...journal, outcome: 'refused', codexNumber: null, message: message ?? 'Codex gave no number' });
    return { ok: false, error: message ?? 'Codex gave no number' };
  }
  const codexNumber = number;
  const today = await businessToday();
  const result = await db.transaction(async (tx): Promise<ActionResult> => {
    await tx.insert(codexDeposits).values({ ...journal, outcome, codexNumber, message: null });
    const [dup] = await tx.select({ id: registerDeliverables.id }).from(registerDeliverables).where(and(eq(registerDeliverables.projectCode, project), eq(registerDeliverables.number, codexNumber)));
    if (dup) return { ok: false, error: 'This file was already deposited: the deliverable is in the register' };
    const [row] = await tx.insert(registerDeliverables).values({
      projectCode: project, number: codexNumber, title: f.data.title, discipline: f.data.discipline, equipmentRef: f.data.equipment, revision: 'A', status: 'draft',
      issuedOn: today, authorName: c.viewer.name, recipients: [...new Set(f.data.recipients)], source: 'ingenium', createdAt: now, updatedAt: now,
    }).returning({ id: registerDeliverables.id });
    await tx.insert(deliverableRevisions).values({ deliverableId: row.id, revision: 'A', status: 'draft', occurredAt: now, byName: c.viewer.name });
    await writeAudit(tx, {
      actorName: c.viewer.name, actorUserId: c.viewer.userId, actorRole: c.viewer.role, area: 'Codex', objectRef: `${project} ${codexNumber}`,
      change: `deliverable deposited in Codex (${outcome}) and registered: rev A draft`, entityType: 'register_deliverable', entityId: row.id,
    });
    await rebuildPublishedTasks(tx, now);
    return { ok: true };
  });
  revalidatePath('/', 'layout');
  return result;
}
