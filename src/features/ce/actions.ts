'use server';
// Server Functions of the CE technical file (delivery 4, ING-11). Each validates its input, reads the project in the viewer's
// scope, refuses while Keystone holds the CE files, checks the right (the engineering lead opens a file, sets its regime, category
// and route and records the declaration; the engineers of the project's team assess the requirements and fill the headings with
// the Codex reference of the document that holds each — Ingenium keeps no file), writes and journals. Readiness is computed on read.
import { and, eq, sql } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import type { ActionResult } from '@/components/app/ActionForm';
import {
  CE_CATEGORIES, CE_KINDS, CE_REFUSALS, CE_REGIMES, CE_ROUTES, assessesCe, isItemStatus, leadsCe, parseRequirement,
} from '@/domain/ce';
import { isDocumentNumber, NOT_FOUND, STALE } from '@/domain/register';
import { can, FORBIDDEN } from '@/domain/rights';
import { getDb } from '@/server/db/client';
import { writeAudit } from '@/server/db/helpers';
import { ceFileItems, ceFiles, ceRequirements } from '@/server/db/schema';
import { auditActor, INVALID, refuse, writeD4 } from '@/server/d4/write';
import { getViewer } from '@/server/session';

const AREA = 'CE technical file';
const opt = <T extends readonly [string, ...string[]]>(v: T) => z.union([z.enum(v), z.literal('')]).optional().transform((x) => (x ? x : null));
const optDay = z.union([z.string().regex(/^\d{4}-\d{2}-\d{2}$/), z.literal('')]).optional().transform((x) => (x ? x : null));
const optRef = z.string().trim().toUpperCase().optional().transform((x) => (x ? x : null)).refine((x) => x === null || isDocumentNumber(x), 'ref');
const optText = (max: number) => z.string().trim().max(max).optional().transform((v) => (v ? v : null));

const OpenForm = z.object({ equipment: z.string().trim().min(1).max(60), regime: opt(CE_REGIMES), category: opt(CE_CATEGORIES), route: opt(CE_ROUTES), placedOn: optDay });

export async function openCeFileAction(_p: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const f = OpenForm.safeParse(Object.fromEntries(['equipment', 'regime', 'category', 'route', 'placedOn'].map((k) => [k, fd.get(k) ?? undefined])));
  if (!f.success) return { ok: false, error: INVALID };
  return writeD4(fd.get('project'), 'ce', async (c, tx, _today, now) => {
    if (!leadsCe(c.actor)) refuse(FORBIDDEN);
    const [dup] = await tx.select({ id: ceFiles.id }).from(ceFiles).where(and(eq(ceFiles.projectCode, c.project.code), eq(ceFiles.equipmentRef, f.data.equipment)));
    if (dup) refuse(CE_REFUSALS.duplicate);
    const [row] = await tx.insert(ceFiles).values({
      projectCode: c.project.code, equipmentRef: f.data.equipment, regime: f.data.regime, category: f.data.category, route: f.data.route, placedOnMarketOn: f.data.placedOn,
      source: 'ingenium', createdAt: now, updatedAt: now,
    }).returning({ id: ceFiles.id });
    await writeAudit(tx, { ...auditActor(c, AREA), objectRef: `${c.project.code} ${f.data.equipment}`, change: 'CE file opened', entityType: 'ce_file', entityId: row.id });
  });
}

const EditForm = OpenForm.omit({ equipment: true }).extend({
  standards: z.string().max(2000).optional().transform((s) => (s ?? '').split(/\r?\n|;/).map((x) => x.trim()).filter(Boolean).slice(0, 40)),
  riskRef: optRef, instructionsRef: optRef, declarationRef: optRef, signatory: optText(120), declarationOn: optDay, ceMarkingOn: optDay,
});

export async function editCeFileAction(_p: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const keys = ['regime', 'category', 'route', 'placedOn', 'standards', 'riskRef', 'instructionsRef', 'declarationRef', 'signatory', 'declarationOn', 'ceMarkingOn'];
  const f = EditForm.safeParse(Object.fromEntries(keys.map((k) => [k, fd.get(k) ?? undefined])));
  const id = z.string().uuid().safeParse(fd.get('id'));
  const version = z.coerce.number().int().min(1).safeParse(fd.get('version'));
  if (!f.success || !id.success || !version.success) return { ok: false, error: INVALID };
  if (f.data.declarationOn && !f.data.declarationRef) return { ok: false, error: 'The declaration’s date needs its Codex reference' };
  if (f.data.ceMarkingOn && !f.data.declarationOn) return { ok: false, error: 'The CE marking comes after the EU declaration' };
  return writeD4(fd.get('project'), 'ce', async (c, tx, _today, now) => {
    if (!leadsCe(c.actor)) refuse(FORBIDDEN);
    const [row] = await tx.select().from(ceFiles).where(and(eq(ceFiles.id, id.data), eq(ceFiles.projectCode, c.project.code))).for('update');
    if (!row) refuse(NOT_FOUND);
    if (row.rowVersion !== version.data) refuse(STALE);
    const after = {
      regime: f.data.regime, category: f.data.category, route: f.data.route, placedOnMarketOn: f.data.placedOn, standards: f.data.standards, riskAssessmentRef: f.data.riskRef,
      instructionsRef: f.data.instructionsRef, declarationRef: f.data.declarationRef, declarationSignatory: f.data.signatory, declarationOn: f.data.declarationOn, ceMarkingOn: f.data.ceMarkingOn,
    };
    await tx.update(ceFiles).set({ ...after, rowVersion: sql`${ceFiles.rowVersion} + 1`, updatedAt: now }).where(eq(ceFiles.id, row.id));
    await writeAudit(tx, {
      ...auditActor(c, AREA), objectRef: `${c.project.code} ${row.equipmentRef}`, change: after.declarationRef && !row.declarationRef ? 'EU declaration recorded' : 'CE file edited',
      entityType: 'ce_file', entityId: row.id, before: { regime: row.regime, route: row.route, declarationRef: row.declarationRef }, after: { regime: after.regime, route: after.route, declarationRef: after.declarationRef },
    });
  });
}

/** Assesses a requirement (Annex III) or fills a heading (Annex IV) of a file: status, Codex reference, deliverable, note. */
export async function assessCeItemAction(_p: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const kind = z.enum(CE_KINDS).safeParse(fd.get('kind'));
  const id = z.string().uuid().safeParse(fd.get('id'));
  const code = z.string().trim().min(1).max(40).safeParse(fd.get('code'));
  const refs = z.object({ codexRef: optRef, deliverable: optRef, note: optText(500) }).safeParse({ codexRef: fd.get('codexRef') ?? undefined, deliverable: fd.get('deliverable') ?? undefined, note: fd.get('note') ?? undefined });
  const status = fd.get('status');
  if (!kind.success || !id.success || !code.success || !refs.success || !isItemStatus(kind.data, status)) return { ok: false, error: INVALID };
  if (kind.data === 'techfile' && status === 'done' && !refs.data.codexRef) return { ok: false, error: 'A heading done gives the Codex reference of its document' };
  return writeD4(fd.get('project'), 'ce', async (c, tx, _today, now) => {
    if (!assessesCe(c.actor)) refuse(FORBIDDEN);
    const [file] = await tx.select().from(ceFiles).where(and(eq(ceFiles.id, id.data), eq(ceFiles.projectCode, c.project.code))).for('update');
    if (!file) refuse(CE_REFUSALS.file);
    const [req] = await tx.select({ id: ceRequirements.id }).from(ceRequirements).where(and(eq(ceRequirements.kind, kind.data), eq(ceRequirements.code, code.data), eq(ceRequirements.active, true)));
    if (!req) refuse(CE_REFUSALS.requirement);
    const [cur] = await tx.select().from(ceFileItems).where(and(eq(ceFileItems.fileId, file.id), eq(ceFileItems.kind, kind.data), eq(ceFileItems.code, code.data)));
    const values = { status, codexRef: refs.data.codexRef, deliverable: refs.data.deliverable, note: refs.data.note, updatedByName: c.viewer.name, updatedAt: now };
    if (cur) await tx.update(ceFileItems).set(values).where(eq(ceFileItems.id, cur.id));
    else await tx.insert(ceFileItems).values({ fileId: file.id, kind: kind.data, code: code.data, ...values, createdAt: now });
    await tx.update(ceFiles).set({ updatedAt: now }).where(eq(ceFiles.id, file.id));
    await writeAudit(tx, {
      ...auditActor(c, AREA), objectRef: `${c.project.code} ${file.equipmentRef}`, change: `${kind.data} ${code.data}: ${cur?.status ?? 'todo'} → ${status}`, entityType: 'ce_file', entityId: file.id,
    });
  });
}

/** Adds or edits an entry of the CE lists, or (de)activates it (administration); a list entry is never deleted. */
export async function saveCeRequirementAction(_p: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const viewer = await getViewer();
  if (!can(viewer.roles, 'administration') && !can(viewer.roles, 'validate_parts')) return { ok: false, error: FORBIDDEN };
  const p = parseRequirement(fd.get('kind'), fd.get('code'), fd.get('title'));
  if (!p.ok) return { ok: false, error: p.error };
  const active = fd.get('active') !== 'off';
  const now = new Date();
  await (await getDb()).transaction(async (tx) => {
    const [cur] = await tx.select().from(ceRequirements).where(and(eq(ceRequirements.kind, p.value.kind), eq(ceRequirements.code, p.value.code))).for('update');
    if (cur) await tx.update(ceRequirements).set({ title: cur.isDefault ? cur.title : p.value.title, active, updatedAt: now }).where(eq(ceRequirements.id, cur.id));
    else {
      const [{ n }] = await tx.select({ n: sql<number>`coalesce(max(${ceRequirements.position}), 0)::int` }).from(ceRequirements);
      await tx.insert(ceRequirements).values({ kind: p.value.kind, code: p.value.code, title: p.value.title, position: n + 1, active, createdAt: now, updatedAt: now });
    }
    await writeAudit(tx, {
      actorName: viewer.name, actorUserId: viewer.userId, actorRole: viewer.role, area: AREA, objectRef: `CE ${p.value.kind} ${p.value.code}`,
      change: cur ? `CE list entry edited${cur.active !== active ? (active ? ', activated' : ', deactivated') : ''}` : 'CE list entry added', entityType: 'ce_requirement',
    });
  });
  revalidatePath('/', 'layout');
  return { ok: true };
}
