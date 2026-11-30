'use server';
// Server Functions of the P&ID validation (lot 2b). Each one validates its input, reads the project in the viewer's scope (outside
// it: « Project not found »), refuses while Keystone holds the P&ID (one source per object), checks the right (src/domain/pid.ts:
// an engineer of the project's team maps tags and imports lists, the process engineers record the first steps, the engineering
// lead the review and the release for construction), re-reads the record inside its transaction (optimistic lock on tags and
// sheets), writes, journals (append-only audit trail) and rewrites the projection of the tasks in the same transaction.
import { and, eq, inArray } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import type { ActionResult } from '@/components/app/ActionForm';
import {
  IMPORT_REASONS, PID_REFUSALS, PID_ROLES, PID_SCOPES, PID_STEP, PID_STEP_KINDS, PID_TAG_KINDS, PLC_TYPES, isActivityCode, isPartRef, isPidStepAction,
  isPidStepKind, isTag, mapsTags, mayTakePidStep, parseTagList, pidStepRefusal, planTagImport, sheetStatusOf, stepStatesAfter, tagChanges,
  type PidSheetStatus,
} from '@/domain/pid';
import { isDocumentNumber, isRevision } from '@/domain/register';
import { FORBIDDEN } from '@/domain/rights';
import { businessToday } from '@/server/clock';
import { getConfig } from '@/server/config';
import { getDb } from '@/server/db/client';
import { writeAudit } from '@/server/db/helpers';
import { pidImports, pidSheets, pidTags, pidValidationSteps } from '@/server/db/schema';
import type { Tx } from '@/server/db/types';
import { derivedPids } from '@/server/dal/pid';
import { codexDocuments } from '@/server/integrations/codex/documents';
import { registerContext, STALE, type RegisterContext } from '@/server/register/guard';
import { rebuildPublishedTasks } from '@/server/tasks/projection';

type Ok = Extract<RegisterContext, { ok: true }>;
const INVALID = 'Some fields are missing or invalid';
const AREA = 'P&ID validation';
const SHEET_NOT_FOUND = 'P&ID sheet not found';
const TAG_NOT_FOUND = 'Tag not found';

class Refused extends Error {}
const refuse = (m: string): never => { throw new Refused(m); };

const fields = (fd: FormData) => Object.fromEntries([...fd.keys()].map((k) => [k, fd.get(k) ?? undefined]));
const optText = (max: number) => z.string().trim().max(max).optional().transform((v) => (v ? v : null));
const upper = z.string().trim().toUpperCase();
const version = z.coerce.number().int().min(1);
const uuid = z.string().uuid();

/** Runs a write of the P&ID: context, transaction, projection, revalidation; a refusal is a translated message. */
async function write(code: unknown, run: (c: Ok, tx: Tx, today: string, now: Date) => Promise<void>): Promise<ActionResult> {
  const c = await registerContext(code, 'pid');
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

const actorOf = (c: Ok) => ({ actorName: c.viewer.name, actorUserId: c.viewer.userId, actorRole: c.viewer.role, area: AREA });
const actor = (c: Ok) => ({ roles: c.viewer.roles, disciplines: c.project.myDisciplines });

async function sheetOf(tx: Tx, c: Ok, id: string) {
  const [s] = await tx.select().from(pidSheets).where(and(eq(pidSheets.id, id), eq(pidSheets.projectCode, c.project.code))).for('update');
  if (!s) refuse(SHEET_NOT_FOUND);
  return s;
}

// ── Sheets ────────────────────────────────────────────────────────────────────────────────────────────────────────

const SheetForm = z.object({
  number: upper.refine(isDocumentNumber), title: z.string().trim().min(1).max(200), revision: upper.refine(isRevision),
  folios: z.coerce.number().int().min(1).max(999), checker: optText(120),
});

/** A process engineer (or the lead) registers a sheet of the project's P&ID: its Codex number, the file stays in Codex. */
export async function addSheetAction(_p: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const f = SheetForm.safeParse(fields(fd));
  if (!f.success) return { ok: false, error: INVALID };
  return write(fd.get('project'), async (c, tx, today, now) => {
    if (!mayTakePidStep(actor(c), 'writer')) refuse(FORBIDDEN);
    const [dup] = await tx.select({ id: pidSheets.id }).from(pidSheets).where(and(eq(pidSheets.projectCode, c.project.code), eq(pidSheets.number, f.data.number)));
    if (dup) refuse('A P&ID sheet of the project already has this number');
    const [row] = await tx.insert(pidSheets).values({
      projectCode: c.project.code, number: f.data.number, title: f.data.title, revision: f.data.revision, issuedOn: today, folios: f.data.folios,
      authorName: c.viewer.name, checkerName: f.data.checker, status: 'wip', source: 'ingenium', createdAt: now, updatedAt: now,
    }).returning({ id: pidSheets.id });
    await writeAudit(tx, { ...actorOf(c), objectRef: `${c.project.code} ${f.data.number}`, change: `P&ID sheet registered at rev ${f.data.revision}`, entityType: 'pid_sheet', entityId: row.id });
  });
}

// ── Tags ──────────────────────────────────────────────────────────────────────────────────────────────────────────

const MapForm = z.object({ id: uuid, version, part: upper.refine((v) => v === '' || isPartRef(v)), equipment: optText(60) });

/** Maps a tag to a part reference (keystone.pub_articles until delivery 3), or clears it (empty reference). */
export async function mapTagAction(_p: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const f = MapForm.safeParse(fields(fd));
  if (!f.success) return { ok: false, error: 'Part reference outside its format' };
  return write(fd.get('project'), async (c, tx, _today, now) => {
    if (!mapsTags(actor(c))) refuse(FORBIDDEN);
    const [t] = await tx.select().from(pidTags).where(and(eq(pidTags.id, f.data.id), eq(pidTags.projectCode, c.project.code))).for('update');
    if (!t) refuse(TAG_NOT_FOUND);
    if (t.rowVersion !== f.data.version) refuse(STALE);
    const sheet = await sheetOf(tx, c, t.sheetId);
    if (sheet.status === 'obsolete') refuse(PID_REFUSALS.obsolete);
    if (t.scope === 'client' && f.data.part) refuse('A tag of the client’s scope maps to no part of ours');
    const part = f.data.part || null;
    // « Unlink » sends no equipment: the equipment the tag is tied to stays.
    const equipment = fd.has('equipment') ? f.data.equipment : t.equipmentRef;
    if (part === t.partRef && equipment === t.equipmentRef) refuse('Nothing changed');
    await tx.update(pidTags).set({
      partRef: part, mappedAt: part ? (part === t.partRef ? t.mappedAt : now) : null, mappedByName: part ? (part === t.partRef ? t.mappedByName : c.viewer.name) : null,
      equipmentRef: equipment, rowVersion: t.rowVersion + 1, updatedAt: now,
    }).where(eq(pidTags.id, t.id));
    await writeAudit(tx, {
      ...actorOf(c), objectRef: `${c.project.code} ${t.tag}`, change: part ? `tag mapped to ${part}` : `tag unmapped (was ${t.partRef ?? '—'})`, entityType: 'pid_tag', entityId: t.id,
      before: { part: t.partRef, equipment: t.equipmentRef }, after: { part, equipment },
    });
  });
}

const TagForm = z.object({
  sheet: uuid, tag: upper.refine(isTag), description: z.string().trim().min(1).max(200), kind: z.enum(PID_TAG_KINDS), scope: z.enum(PID_SCOPES),
  role: z.enum(PID_ROLES), plc: z.union([z.enum(PLC_TYPES), z.literal('')]).optional(), activity: upper.refine((v) => v === '' || isActivityCode(v)).optional(),
  folio: z.union([z.coerce.number().int().min(1).max(999), z.literal('')]).optional(), note: optText(200),
});

/** Adds a tag to a sheet by hand (a list goes through the import, plan before write). */
export async function addTagAction(_p: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const f = TagForm.safeParse(fields(fd));
  if (!f.success) return { ok: false, error: INVALID };
  return write(fd.get('project'), async (c, tx, _today, now) => {
    if (!mapsTags(actor(c))) refuse(FORBIDDEN);
    const sheet = await sheetOf(tx, c, f.data.sheet);
    if (sheet.status === 'obsolete') refuse(PID_REFUSALS.obsolete);
    const [dup] = await tx.select({ id: pidTags.id }).from(pidTags).where(and(eq(pidTags.projectCode, c.project.code), eq(pidTags.tag, f.data.tag)));
    if (dup) refuse('A tag of the project already has this name');
    const [row] = await tx.insert(pidTags).values({
      sheetId: sheet.id, projectCode: c.project.code, tag: f.data.tag, description: f.data.description, kind: f.data.kind, scope: f.data.scope, role: f.data.role,
      plcType: f.data.plc || null, activityCode: f.data.activity || null, folio: f.data.folio === '' || f.data.folio == null ? null : f.data.folio, note: f.data.note,
      source: 'ingenium', createdAt: now, updatedAt: now,
    }).returning({ id: pidTags.id });
    await writeAudit(tx, { ...actorOf(c), objectRef: `${c.project.code} ${f.data.tag}`, change: `tag added to ${sheet.number}`, entityType: 'pid_tag', entityId: row.id });
  });
}

// ── Validation steps ──────────────────────────────────────────────────────────────────────────────────────────────

const StepForm = z.object({ sheet: uuid, version, step: z.string().refine(isPidStepKind), action: z.string().refine(isPidStepAction), reason: optText(500) });

/** Starts, records as done or reopens a validation step of a sheet; the sheet's state follows its steps. */
export async function pidStepAction(_p: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const f = StepForm.safeParse(fields(fd));
  if (!f.success || !isPidStepKind(f.data.step) || !isPidStepAction(f.data.action)) return { ok: false, error: INVALID };
  const kind = f.data.step;
  const action = f.data.action;
  if (action === 'reopen' && !f.data.reason) return { ok: false, error: PID_REFUSALS.reason };
  return write(fd.get('project'), async (c, tx, today, now) => {
    const who = action === 'reopen' ? 'lead' : PID_STEP[kind].who;
    if (!mayTakePidStep(actor(c), who)) refuse(FORBIDDEN);
    const sheet = await sheetOf(tx, c, f.data.sheet);
    if (sheet.rowVersion !== f.data.version) refuse(STALE);
    const codex = await codexDocuments(tx, [sheet.number], getConfig().connectors.codex);
    const derived = (await derivedPids(tx, [c.project.code], new Map([[sheet.number, codex.docs.get(sheet.number)?.revInForce ?? null]]))).get(c.project.code)!.find((s) => s.id === sheet.id)!;
    const why = pidStepRefusal(kind, action, { steps: derived.steps, coverage: derived.coverage, gap: derived.gap, sheetStatus: sheet.status as PidSheetStatus });
    if (why) refuse(why);
    const states = stepStatesAfter(kind, action, derived.steps);
    const existing = await tx.select().from(pidValidationSteps).where(eq(pidValidationSteps.sheetId, sheet.id));
    for (const k of PID_STEP_KINDS) {
      const state = states.get(k)!;
      const cur = existing.find((e) => e.kind === k);
      if ((cur?.state ?? 'todo') === state && !(k === kind && action === 'reopen')) continue;
      const values = {
        state, doneOn: state === 'done' ? (cur?.state === 'done' ? cur.doneOn : today) : null,
        doneByName: state === 'done' ? (cur?.state === 'done' ? cur.doneByName : c.viewer.name) : null,
        note: k === kind && action === 'reopen' ? f.data.reason : cur?.note ?? null, updatedAt: now,
      };
      if (cur) await tx.update(pidValidationSteps).set(values).where(eq(pidValidationSteps.id, cur.id));
      else await tx.insert(pidValidationSteps).values({ ...values, sheetId: sheet.id, kind: k, source: 'ingenium', createdAt: now });
    }
    const status = sheetStatusOf(states, sheet.status as PidSheetStatus);
    await tx.update(pidSheets).set({ status, rowVersion: sheet.rowVersion + 1, updatedAt: now }).where(eq(pidSheets.id, sheet.id));
    await writeAudit(tx, {
      ...actorOf(c), objectRef: `${c.project.code} ${sheet.number} rev ${sheet.revision}`, change: `step ${kind}: ${action}${status !== sheet.status ? ` (sheet ${sheet.status} → ${status})` : ''}`,
      reason: f.data.reason, entityType: 'pid_sheet', entityId: sheet.id,
    });
  });
}

// ── Import of a tag list (plan before write) ──────────────────────────────────────────────────────────────────────

const StageForm = z.object({ sheet: uuid, revision: upper.refine(isRevision), origin: z.string().trim().min(1).max(60), list: z.string().min(1).max(1_000_000) });

/**
 * Stages an import of a tag list pasted or exported from the drawing tool (AutoCAD P&ID, EPLAN, a spreadsheet): the rows it
 * gives are kept with their refusals, the plan (new, changed, unchanged, absent) is shown before anything is written.
 */
export async function stageImportAction(_p: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const f = StageForm.safeParse(fields(fd));
  if (!f.success) return { ok: false, error: INVALID };
  const parsed = parseTagList(f.data.list);
  if (!parsed.rows.length) return { ok: false, error: parsed.refusals[0]?.reason ?? IMPORT_REASONS.noHeader };
  return write(fd.get('project'), async (c, tx, _today, now) => {
    if (!mapsTags(actor(c))) refuse(FORBIDDEN);
    const sheet = await sheetOf(tx, c, f.data.sheet);
    if (sheet.status === 'obsolete') refuse(PID_REFUSALS.obsolete);
    const [open] = await tx.select({ id: pidImports.id }).from(pidImports).where(and(eq(pidImports.sheetId, sheet.id), eq(pidImports.status, 'staged')));
    if (open) refuse('An import of this sheet is already waiting: apply or discard it first');
    const [row] = await tx.insert(pidImports).values({
      sheetId: sheet.id, projectCode: c.project.code, revision: f.data.revision, origin: f.data.origin, status: 'staged', rows: parsed.rows, refusals: parsed.refusals,
      stagedAt: now, stagedByName: c.viewer.name,
    }).returning({ id: pidImports.id });
    await writeAudit(tx, {
      ...actorOf(c), objectRef: `${c.project.code} ${sheet.number}`, change: `tag list staged (rev ${f.data.revision}, ${parsed.rows.length} lines kept, ${parsed.refusals.length} refused)`,
      entityType: 'pid_import', entityId: row.id,
    });
  });
}

const ImportForm = z.object({ id: uuid });

/**
 * Applies a staged import once: new tags created (source `import`), changed ones updated field by field (an empty optional
 * value of the list keeps the current one), absent ones kept. A list of a new revision moves the sheet to it and restarts its
 * validation from « Tags extracted » (done now).
 */
export async function applyImportAction(_p: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const f = ImportForm.safeParse(fields(fd));
  if (!f.success) return { ok: false, error: INVALID };
  return write(fd.get('project'), async (c, tx, today, now) => {
    if (!mapsTags(actor(c))) refuse(FORBIDDEN);
    const [imp] = await tx.select().from(pidImports).where(and(eq(pidImports.id, f.data.id), eq(pidImports.projectCode, c.project.code))).for('update');
    if (!imp) refuse('Import not found');
    if (imp.status !== 'staged') refuse('This import is already closed');
    const sheet = await sheetOf(tx, c, imp.sheetId);
    if (sheet.status === 'obsolete') refuse(PID_REFUSALS.obsolete);
    const current = await tx.select().from(pidTags).where(eq(pidTags.sheetId, sheet.id));
    const asCurrent = current.map((t) => ({ ...t, kind: t.kind as never, scope: t.scope as never, role: t.role as never, plcType: t.plcType as never }));
    const plan = planTagImport(imp.rows, asCurrent);
    // A tag of the list that another sheet of the project already holds is refused (a tag is unique in its project).
    const others = new Set((await tx.select({ tag: pidTags.tag }).from(pidTags).where(and(eq(pidTags.projectCode, c.project.code), inArray(pidTags.tag, imp.rows.map((r) => r.tag))))).map((x) => x.tag));
    let created = 0, changed = 0, skipped = 0;
    for (const r of imp.rows) {
      const cur = current.find((t) => t.tag === r.tag);
      if (!cur) {
        if (others.has(r.tag)) { skipped++; continue; }
        await tx.insert(pidTags).values({
          sheetId: sheet.id, projectCode: c.project.code, tag: r.tag, description: r.description, kind: r.kind, scope: r.scope, partRef: r.scope === 'client' ? null : r.partRef,
          activityCode: r.activityCode, plcType: r.plcType, role: r.role, folio: r.folio, note: r.note, stateFeedback: r.stateFeedback,
          mappedAt: r.partRef && r.scope !== 'client' ? now : null, mappedByName: r.partRef && r.scope !== 'client' ? c.viewer.name : null, source: 'import', createdAt: now, updatedAt: now,
        });
        created++;
        continue;
      }
      const diff = tagChanges({ ...cur, kind: cur.kind as never, scope: cur.scope as never, role: cur.role as never, plcType: cur.plcType as never }, r);
      if (!diff.length) continue;
      const part = r.scope === 'client' ? null : (r.partRef ?? cur.partRef);
      await tx.update(pidTags).set({
        description: r.description, kind: r.kind, scope: r.scope, role: r.role, partRef: part,
        mappedAt: part ? (part === cur.partRef ? cur.mappedAt : now) : null, mappedByName: part ? (part === cur.partRef ? cur.mappedByName : c.viewer.name) : null,
        activityCode: r.activityCode ?? cur.activityCode, plcType: r.plcType ?? cur.plcType, folio: r.folio ?? cur.folio, note: r.note ?? cur.note,
        stateFeedback: r.stateFeedback ?? cur.stateFeedback, rowVersion: cur.rowVersion + 1, updatedAt: now,
      }).where(eq(pidTags.id, cur.id));
      changed++;
    }
    const newRevision = imp.revision !== sheet.revision;
    if (newRevision) {
      // The validation restarts on the new revision: tags extracted now, the following steps to do again.
      await tx.update(pidValidationSteps).set({ state: 'todo', doneOn: null, doneByName: null, note: `Rév. ${imp.revision} importée`, updatedAt: now }).where(eq(pidValidationSteps.sheetId, sheet.id));
      const [ex] = await tx.select().from(pidValidationSteps).where(and(eq(pidValidationSteps.sheetId, sheet.id), eq(pidValidationSteps.kind, 'extracted')));
      if (ex) await tx.update(pidValidationSteps).set({ state: 'done', doneOn: today, doneByName: c.viewer.name, updatedAt: now }).where(eq(pidValidationSteps.id, ex.id));
      else await tx.insert(pidValidationSteps).values({ sheetId: sheet.id, kind: 'extracted', state: 'done', doneOn: today, doneByName: c.viewer.name, source: 'ingenium', createdAt: now, updatedAt: now });
    }
    await tx.update(pidSheets).set({
      revision: imp.revision, issuedOn: newRevision ? today : sheet.issuedOn, status: newRevision && sheet.status !== 'wip' ? 'under_review' : sheet.status,
      rowVersion: sheet.rowVersion + 1, updatedAt: now,
    }).where(eq(pidSheets.id, sheet.id));
    const counts = { new: created, changed, unchanged: plan.counts.unchanged, missing: plan.counts.missing, skipped, refused: imp.refusals.length };
    await tx.update(pidImports).set({ status: 'applied', counts, closedAt: now, closedByName: c.viewer.name }).where(eq(pidImports.id, imp.id));
    await writeAudit(tx, {
      ...actorOf(c), objectRef: `${c.project.code} ${sheet.number}`, change: `tag list applied: ${created} new, ${changed} changed, ${plan.counts.missing} absent kept${newRevision ? `, sheet moved to rev ${imp.revision}` : ''}`,
      entityType: 'pid_import', entityId: imp.id, after: counts,
    });
  });
}

/** Discards a staged import (nothing written to the tags; the import stays in the journal). */
export async function discardImportAction(_p: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const f = ImportForm.safeParse(fields(fd));
  if (!f.success) return { ok: false, error: INVALID };
  return write(fd.get('project'), async (c, tx, _today, now) => {
    if (!mapsTags(actor(c))) refuse(FORBIDDEN);
    const [imp] = await tx.select().from(pidImports).where(and(eq(pidImports.id, f.data.id), eq(pidImports.projectCode, c.project.code))).for('update');
    if (!imp) refuse('Import not found');
    if (imp.status !== 'staged') refuse('This import is already closed');
    await tx.update(pidImports).set({ status: 'discarded', closedAt: now, closedByName: c.viewer.name }).where(eq(pidImports.id, imp.id));
    await writeAudit(tx, { ...actorOf(c), objectRef: c.project.code, change: 'tag list discarded', entityType: 'pid_import', entityId: imp.id });
  });
}
