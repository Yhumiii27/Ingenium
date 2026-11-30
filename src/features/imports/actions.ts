'use server';
// Server Functions of the import assistant (lot 2b-bis). Each one validates its input, reads the project in the viewer's scope
// (outside it: « Project not found »), refuses while Keystone holds the register (one source per object), checks the right (an
// engineer imports the lists of their discipline, the engineering lead every discipline's), re-reads the record inside its
// transaction, writes, journals (append-only audit trail, recent changes, revision history) and rewrites the projection of the
// tasks in the same transaction. The file is read once to stage its rows, then forgotten (Codex hosts every document).
import { and, asc, eq, sql } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import type { ActionResult } from '@/components/app/ActionForm';
import {
  LIST_FIELDS, LIST_IMPORT_REFUSALS, LIST_SHAPE, detectChecks, diffList, isListField, parseNativeExport, type ListField, type ListKind,
} from '@/domain/list-import';
import { isDocumentNumber, isOpenCheck, isRevision, nextNumber, writesDiscipline, type CheckStatus, type Party } from '@/domain/register';
import { can, FORBIDDEN } from '@/domain/rights';
import { DISCIPLINE_CODES, type DisciplineCode } from '@/domain/vocab';
import { businessToday } from '@/server/clock';
import { getDb } from '@/server/db/client';
import { writeAudit } from '@/server/db/helpers';
import {
  columnMappings, deliverableRevisions, engImports, importTools, registerChanges, registerChecks, registerDeliverables, registerInputs,
} from '@/server/db/schema';
import type { Tx } from '@/server/db/types';
import { detectionContext, importToolsOf, previousImport } from '@/server/dal/imports';
import { registerContext, type RegisterContext } from '@/server/register/guard';
import { getViewer } from '@/server/session';
import { rebuildPublishedTasks } from '@/server/tasks/projection';

type Ok = Extract<RegisterContext, { ok: true }>;
const INVALID = 'Some fields are missing or invalid';
const AREA = 'Engineering register';
const MAX_BYTES = 5 * 1024 * 1024;

class Refused extends Error {}
function refuse(m: string): never { throw new Refused(m); }
const actorOf = (c: Ok) => ({ actorName: c.viewer.name, actorUserId: c.viewer.userId, actorRole: c.viewer.role, area: AREA });

async function write(code: unknown, run: (c: Ok, tx: Tx, today: string, now: Date) => Promise<void>): Promise<ActionResult> {
  const c = await registerContext(code);
  if (!c.ok) return c;
  const today = await businessToday();
  const now = new Date();
  try {
    await (await getDb()).transaction(async (tx) => {
      await run(c, tx, today, now);
      await rebuildPublishedTasks(tx, now);
    });
  } catch (e) {
    if (e instanceof Refused) return { ok: false, error: e.message };
    throw e;
  }
  revalidatePath('/', 'layout');
  return { ok: true };
}

const upper = z.string().trim().toUpperCase();
const StageForm = z.object({
  discipline: z.enum(DISCIPLINE_CODES), tool: z.string().trim().min(2).max(40), document: upper.refine(isDocumentNumber), revision: upper.refine(isRevision),
  content: z.string().max(MAX_BYTES).optional(), name: z.string().trim().max(200).optional(),
});

/** The text of the export: the file given, else the pasted content (its name typed or « collé »). */
async function exportText(fd: FormData, pasted: string | undefined, typedName: string | undefined): Promise<{ text: string; name: string } | { error: string }> {
  const file = fd.get('file');
  if (file && typeof file === 'object' && 'arrayBuffer' in file && file.size > 0) {
    if (file.size > MAX_BYTES) return { error: LIST_IMPORT_REFUSALS.tooLarge };
    const text = new TextDecoder('utf-8').decode(await file.arrayBuffer());
    return { text, name: (file.name || typedName || 'export').slice(0, 200) };
  }
  if (pasted && pasted.trim()) return { text: pasted, name: typedName || 'Liste collée' };
  return { error: LIST_IMPORT_REFUSALS.file };
}

/**
 * Stages an import of a discipline list exported by its tool: the file is read with the tool's mapping, its rows and refusals
 * kept; the differences with the previous revision and the checks it reveals are shown before anything is written to the register.
 */
export async function stageListImportAction(_p: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const raw = Object.fromEntries(['discipline', 'tool', 'document', 'revision', 'content', 'name'].map((k) => [k, fd.get(k) ?? undefined]));
  // The form gives the deliverable and its current revision together (« SCH-ELE-026|B »).
  const docrev = fd.get('docrev');
  if (typeof docrev === 'string' && docrev.includes('|')) [raw.document, raw.revision] = docrev.split('|');
  const f = StageForm.safeParse(raw);
  if (!f.success) return { ok: false, error: INVALID };
  const src = await exportText(fd, f.data.content, f.data.name || undefined);
  if ('error' in src) return { ok: false, error: src.error };
  return write(fd.get('project'), async (c, tx, _today, now) => {
    if (!writesDiscipline(c.actor, f.data.discipline)) refuse(FORBIDDEN);
    const tool = (await importToolsOf(tx, { discipline: f.data.discipline })).find((t) => t.code === f.data.tool);
    if (!tool) refuse(LIST_IMPORT_REFUSALS.tool);
    const [doc] = await tx.select().from(registerDeliverables)
      .where(and(eq(registerDeliverables.projectCode, c.project.code), eq(registerDeliverables.number, f.data.document), eq(registerDeliverables.discipline, f.data.discipline)));
    if (!doc) refuse(LIST_IMPORT_REFUSALS.document);
    if (doc.revision !== f.data.revision || doc.status === 'obsolete') refuse(LIST_IMPORT_REFUSALS.revision);
    const [open] = await tx.select({ id: engImports.id }).from(engImports)
      .where(and(eq(engImports.projectCode, c.project.code), eq(engImports.documentNumber, doc.number), eq(engImports.status, 'staged')));
    if (open) refuse(LIST_IMPORT_REFUSALS.waiting);
    const parsed = parseNativeExport(src.text, tool!);
    if (!parsed.rows.length) refuse(parsed.refusals[0]?.reason ?? LIST_IMPORT_REFUSALS.nothing);
    const [row] = await tx.insert(engImports).values({
      projectCode: c.project.code, discipline: f.data.discipline, toolCode: tool!.code, listKind: tool!.listKind, documentNumber: doc.number, revision: f.data.revision,
      fileName: src.name, status: 'staged', rows: parsed.rows, refusals: parsed.refusals, mapping: parsed.mapping, unmapped: parsed.unmapped, stagedAt: now, stagedByName: c.viewer.name,
    }).returning({ id: engImports.id });
    await writeAudit(tx, {
      ...actorOf(c), objectRef: `${c.project.code} ${doc.number}`, change: `list staged from ${tool!.code} (rev ${f.data.revision}, ${parsed.rows.length} rows kept, ${parsed.refusals.length} refused)`,
      entityType: 'eng_import', entityId: row.id,
    });
  });
}

const ApplyForm = z.object({ id: z.string().uuid(), freeze: z.enum(['on']).optional(), consumers: z.array(z.enum(DISCIPLINE_CODES)).max(DISCIPLINE_CODES.length) });

/**
 * Applies a staged import once: the list becomes the current revision of the document in the register; « freeze this revision as
 * input » freezes the deliverable (a draft) and gives the revision as an input to the chosen disciplines (to confirm by them);
 * the consistency checks it reveals are opened (one per finding, never twice while open); the change is recorded.
 */
export async function applyListImportAction(_p: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const f = ApplyForm.safeParse({ id: fd.get('id'), freeze: fd.get('freeze') ?? undefined, consumers: fd.getAll('consumers') });
  if (!f.success) return { ok: false, error: INVALID };
  return write(fd.get('project'), async (c, tx, today, now) => {
    const [imp] = await tx.select().from(engImports).where(and(eq(engImports.id, f.data.id), eq(engImports.projectCode, c.project.code))).for('update');
    if (!imp) refuse(LIST_IMPORT_REFUSALS.notFound);
    const discipline = imp.discipline as DisciplineCode;
    if (!writesDiscipline(c.actor, discipline)) refuse(FORBIDDEN);
    if (imp.status !== 'staged') refuse(LIST_IMPORT_REFUSALS.closed);
    const [doc] = await tx.select().from(registerDeliverables)
      .where(and(eq(registerDeliverables.projectCode, c.project.code), eq(registerDeliverables.number, imp.documentNumber))).for('update');
    if (!doc || doc.revision !== imp.revision || doc.status === 'obsolete') refuse(LIST_IMPORT_REFUSALS.revision);
    const consumers = [...new Set(f.data.consumers)].filter((d) => d !== discipline);
    const freeze = f.data.freeze === 'on';
    const reference = freeze || doc.status !== 'draft';
    if (consumers.length && !reference) refuse(LIST_IMPORT_REFUSALS.consumers);

    // Differences and detections computed again inside the transaction (the plan shown may be outdated).
    const prev = await previousImport(tx, c.project.code, imp.documentNumber, new Date(now.getTime() + 1));
    const delta = diffList(prev?.rows ?? null, imp.rows);
    const ctx = await detectionContext(tx, c.project.code);
    const others = { ...ctx, latest: Object.fromEntries(Object.entries(ctx.latest).filter(([k]) => k !== imp.listKind)) };
    const detected = detectChecks(imp.listKind as ListKind, imp.revision, imp.rows, others);

    if (freeze && doc.status === 'draft') {
      await tx.update(registerDeliverables).set({ status: 'frozen', issuedOn: today, rowVersion: sql`${registerDeliverables.rowVersion} + 1`, updatedAt: now }).where(eq(registerDeliverables.id, doc.id));
      await tx.insert(deliverableRevisions).values({ deliverableId: doc.id, revision: doc.revision, status: 'frozen', occurredAt: now, byName: c.viewer.name });
      await tx.insert(registerChanges).values({
        projectCode: c.project.code, occurredOn: today, kind: 'deliverable_frozen', objectRef: doc.number, revision: doc.revision, recipients: doc.recipients, byName: c.viewer.name, source: 'ingenium',
      });
    }
    for (const consumer of consumers) {
      const [cur] = await tx.select().from(registerInputs)
        .where(and(eq(registerInputs.projectCode, c.project.code), eq(registerInputs.consumer, consumer), eq(registerInputs.documentNumber, doc.number))).for('update');
      if (cur && cur.revisionInUse === imp.revision) continue;
      if (cur) await tx.update(registerInputs).set({ revisionInUse: imp.revision, acknowledgedAt: null, acknowledgedByName: null, updatedAt: now }).where(eq(registerInputs.id, cur.id));
      else await tx.insert(registerInputs).values({ projectCode: c.project.code, consumer, documentNumber: doc.number, revisionInUse: imp.revision, source: 'ingenium', createdAt: now, updatedAt: now });
    }
    const opened: string[] = [];
    const existing = await tx.select().from(registerChecks).where(eq(registerChecks.projectCode, c.project.code)).orderBy(asc(registerChecks.number));
    const used = existing.map((k) => k.number);
    for (const d of detected) {
      if (existing.some((k) => k.ruleCode === d.rule && k.title === d.title && isOpenCheck(k.status as CheckStatus))) continue;
      const number = nextNumber('C', used);
      used.push(number);
      await tx.insert(registerChecks).values({
        projectCode: c.project.code, number, ruleCode: d.rule, severity: d.severity, title: d.title, detail: d.detail, owner: discipline, status: 'open',
        raisedByName: c.viewer.name, source: 'ingenium', createdAt: now, updatedAt: now,
      });
      opened.push(number);
    }
    const counts = { ...delta.counts, refused: imp.refusals.length, checks: opened.length };
    await tx.update(engImports).set({ status: 'applied', counts, frozen: freeze, consumers, openedChecks: opened, closedAt: now, closedByName: c.viewer.name }).where(eq(engImports.id, imp.id));
    await tx.insert(registerChanges).values({
      projectCode: c.project.code, occurredOn: today, kind: 'list_imported', objectRef: doc.number, revision: imp.revision,
      text: `${delta.counts.new} nouvelles lignes, ${delta.counts.changed} modifiées, ${delta.counts.removed} retirées${opened.length ? ` · contrôles ouverts ${opened.join(', ')}` : ''}`,
      recipients: [...new Set<Party>([...(doc.recipients as Party[]), ...consumers])], byName: c.viewer.name, source: 'ingenium',
    });
    await writeAudit(tx, {
      ...actorOf(c), objectRef: `${c.project.code} ${doc.number}`,
      change: `list applied (rev ${imp.revision}: ${delta.counts.new} new, ${delta.counts.changed} changed, ${delta.counts.removed} removed)${freeze ? ', frozen as input' : ''}${consumers.length ? ` for ${consumers.join(', ')}` : ''}${opened.length ? `, checks ${opened.join(', ')} opened` : ''}`,
      entityType: 'eng_import', entityId: imp.id, after: counts,
    });
  });
}

/** Discards a staged import (nothing written to the register; the import stays in the journal). */
export async function discardListImportAction(_p: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const id = z.string().uuid().safeParse(fd.get('id'));
  if (!id.success) return { ok: false, error: INVALID };
  return write(fd.get('project'), async (c, tx, _today, now) => {
    const [imp] = await tx.select().from(engImports).where(and(eq(engImports.id, id.data), eq(engImports.projectCode, c.project.code))).for('update');
    if (!imp) refuse(LIST_IMPORT_REFUSALS.notFound);
    if (!writesDiscipline(c.actor, imp.discipline as DisciplineCode)) refuse(FORBIDDEN);
    if (imp.status !== 'staged') refuse(LIST_IMPORT_REFUSALS.closed);
    await tx.update(engImports).set({ status: 'discarded', closedAt: now, closedByName: c.viewer.name }).where(eq(engImports.id, imp.id));
    await writeAudit(tx, { ...actorOf(c), objectRef: `${c.project.code} ${imp.documentNumber}`, change: 'list import discarded', entityType: 'eng_import', entityId: imp.id });
  });
}

// ── Administration: a tool and its column mapping ────────────────────────────────────────────────────────────────

const ToolForm = z.object({ code: z.string().trim().min(2).max(40), label: z.string().trim().min(1).max(120), active: z.enum(['on', 'off']).optional(), xmlElement: z.string().trim().max(64).optional() });

/**
 * Edits a tool of the assistant and its column mapping (one column per field, `col_<field>`; empty = the field is not read): the
 * administrator or the engineering lead. A tool is never deleted: it is deactivated.
 */
export async function saveImportToolAction(_p: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const viewer = await getViewer();
  if (!can(viewer.roles, 'administration') && !can(viewer.roles, 'validate_parts')) return { ok: false, error: FORBIDDEN };
  const f = ToolForm.safeParse({ code: fd.get('code') ?? '', label: fd.get('label') ?? '', active: fd.get('active') ?? undefined, xmlElement: fd.get('xmlElement') ?? undefined });
  if (!f.success) return { ok: false, error: INVALID };
  const db = await getDb();
  try {
    await db.transaction(async (tx) => {
      const [tool] = await tx.select().from(importTools).where(eq(importTools.code, f.data.code)).for('update');
      if (!tool) refuse(LIST_IMPORT_REFUSALS.tool);
      const shape = LIST_SHAPE[tool!.listKind as ListKind];
      const mapping = new Map<ListField, string>();
      for (const field of LIST_FIELDS) {
        const v = fd.get(`col_${field}`);
        if (typeof v !== 'string' || !v.trim()) continue;
        if (!isListField(field) || !shape.fields.includes(field) || v.trim().length > 120) refuse(LIST_IMPORT_REFUSALS.mapping);
        mapping.set(field, v.trim());
      }
      if (!mapping.has(shape.key)) refuse(LIST_IMPORT_REFUSALS.mapping);
      const xml = tool!.format === 'xml' ? (f.data.xmlElement || tool!.xmlElement) : null;
      if (tool!.format === 'xml' && !/^[A-Za-z_][A-Za-z0-9_.-]{0,63}$/.test(xml ?? '')) refuse(INVALID);
      const before = await tx.select().from(columnMappings).where(eq(columnMappings.toolCode, tool!.code));
      await tx.delete(columnMappings).where(eq(columnMappings.toolCode, tool!.code));
      for (const [targetField, sourceColumn] of mapping) await tx.insert(columnMappings).values({ toolCode: tool!.code, sourceColumn, targetField });
      const active = f.data.active !== 'off';
      await tx.update(importTools).set({ label: f.data.label, active, xmlElement: xml, updatedAt: new Date() }).where(eq(importTools.code, tool!.code));
      await writeAudit(tx, {
        actorName: viewer.name, actorUserId: viewer.userId, actorRole: viewer.role, objectRef: `Import tool ${tool!.code}`, area: 'Administration',
        change: `import tool edited${tool!.active !== active ? (active ? ', activated' : ', deactivated') : ''}`,
        before: { label: tool!.label, active: tool!.active, mapping: Object.fromEntries(before.map((m) => [m.targetField, m.sourceColumn])) },
        after: { label: f.data.label, active, mapping: Object.fromEntries(mapping) },
      });
    });
  } catch (e) {
    if (e instanceof Refused) return { ok: false, error: e.message };
    throw e;
  }
  revalidatePath('/', 'layout');
  return { ok: true };
}
