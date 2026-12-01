'use server';
// Server Functions of the technical reference (delivery 3). Each one validates its input, checks the right (src/domain/parts.ts:
// designers, engineers and the engineering lead create parts and type their data, equivalents and structures; the engineering lead
// validates, or marks outdated or obsolete on an ECO released in Vigie), refuses while Keystone holds the parts (one source per
// object), re-reads the part inside its transaction (optimistic lock: `version`), writes, journals (append-only audit trail and the
// part's revision history) and rewrites the projection of the tasks in the same transaction. A part's reference never changes.
import { randomUUID } from 'node:crypto';
import { and, eq, sql } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import type { ActionResult } from '@/components/app/ActionForm';
import {
  EQUIVALENT_KINDS, MAKE_BUY, PART_MOVE_TO, PART_MOVES, PART_REFUSALS, PART_TYPES, PART_UNITS, WEAR_SPARE, compareRevisions, isHsCode, isPartRef, nextPartRef,
  ecoCheckRefusal, partMoveRefusal, validatesParts, validationGaps, wouldCycle, writesParts, type MakeBuy, type PartStatus,
} from '@/domain/parts';
import { isRevision, STALE } from '@/domain/register';
import { FORBIDDEN } from '@/domain/rights';
import { getConfig } from '@/server/config';
import { getDb } from '@/server/db/client';
import { writeAudit } from '@/server/db/helpers';
import { assemblyLinks, ecrRequests, partEquivalents, partRevisions, parts } from '@/server/db/schema';
import type { Tx } from '@/server/db/types';
import { switchoverOf } from '@/server/integrations/keystone/register';
import { deliverEcrRequests } from '@/server/integrations/vigie/ecr';
import { vigieEcoCheck } from '@/server/integrations/vigie/ecos';
import { readNumbering } from '@/server/parts/numbering';
import { getViewer, type Viewer } from '@/server/session';
import { rebuildPublishedTasks } from '@/server/tasks/projection';

const INVALID = 'Some fields are missing or invalid';
const AREA = 'Technical reference';

class Refused extends Error {}
const refuse = (m: string): never => { throw new Refused(m); };

const fields = (fd: FormData) => Object.fromEntries([...fd.keys()].map((k) => [k, fd.get(k) ?? undefined]));
const optText = (max: number) => z.string().trim().max(max).optional().transform((v) => (v ? v : null));
const upper = z.string().trim().toUpperCase();
const version = z.coerce.number().int().min(1);
const ref = upper.refine(isPartRef);
const check = z.enum(['on', 'off']).optional().transform((v) => v === 'on');

/** Runs a write of the reference: right, switch-over, transaction, projection, revalidation; a refusal is a translated message. */
async function write(need: 'write' | 'validate', run: (v: Viewer, tx: Tx, now: Date) => Promise<void>): Promise<ActionResult> {
  const viewer = await getViewer();
  if (need === 'write' ? !writesParts(viewer.roles) : !validatesParts(viewer.roles)) return { ok: false, error: FORBIDDEN };
  const db = await getDb();
  if (!(await switchoverOf(db, 'parts'))) return { ok: false, error: PART_REFUSALS.heldInKeystone };
  const now = new Date();
  try {
    await db.transaction(async (tx) => {
      await run(viewer, tx, now);
      await rebuildPublishedTasks(tx, now);
    });
  } catch (e) {
    if (e instanceof Refused) return { ok: false, error: e.message };
    throw e;
  }
  revalidatePath('/', 'layout');
  return { ok: true };
}

const actorOf = (v: Viewer) => ({ actorName: v.name, actorUserId: v.userId, actorRole: v.role, area: AREA });

async function partOf(tx: Tx, r: string) {
  const [p] = await tx.select().from(parts).where(eq(parts.ref, r)).for('update');
  if (!p) refuse(PART_REFUSALS.notFound);
  return p;
}

// ── Technical data ────────────────────────────────────────────────────────────────────────────────────────────────

const DataForm = z.object({
  name: z.string().trim().min(1).max(200),
  type: z.enum(PART_TYPES), makeBuy: z.enum(MAKE_BUY), unit: z.enum(PART_UNITS),
  hs: upper.refine((v) => v === '' || isHsCode(v)).optional().transform((v) => (v ? v : null)), hsNa: check,
  exportRestriction: optText(200), exportReviewed: check,
  manufacturer: optText(120), manufacturerRef: optText(60),
  lead: z.union([z.literal(''), z.coerce.number().int().min(0).max(520)]).optional().transform((v) => (v === '' || v == null ? null : v)),
  wearSpare: z.union([z.enum(WEAR_SPARE), z.literal('')]).optional().transform((v) => (v ? v : null)),
  material: optText(80),
  mass: z.union([z.literal(''), z.coerce.number().min(0).max(1_000_000)]).optional().transform((v) => (v === '' || v == null ? null : v)),
  note: optText(1000),
});
type Data = z.output<typeof DataForm>;

const dataColumns = (d: Data) => ({
  name: d.name, partType: d.type, makeBuy: d.makeBuy, unit: d.unit, hsCode: d.hsNa ? null : d.hs, hsNotApplicable: d.hsNa, exportRestriction: d.exportRestriction,
  exportReviewed: d.exportReviewed, manufacturerName: d.manufacturer, manufacturerRef: d.manufacturerRef, leadWeeks: d.lead, wearSpare: d.wearSpare, material: d.material,
  massKg: d.mass, technicalNote: d.note,
});

const CreateForm = DataForm.extend({
  family: z.string().trim().optional().transform((v) => (v ? v : null)),
  ref: upper.optional().transform((v) => (v ? v : null)),
  revision: upper.refine(isRevision),
});

/**
 * Creates a part: its reference is the next free number of the chosen family of the numbering file (ING-D5), or the reference typed
 * when no numbering file is read. Not validated until the engineering lead validates it.
 */
export async function createPartAction(_p: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const f = CreateForm.safeParse(fields(fd));
  if (!f.success) return { ok: false, error: INVALID };
  const { numbering } = await readNumbering();
  return write('write', async (v, tx, now) => {
    let partRef: string;
    if (numbering && f.data.family) {
      if (!numbering.ranges.some((r) => r.family === f.data.family)) refuse(PART_REFUSALS.family);
      // Serialises the allocations of a number (the reference is the primary key: a concurrent creation would fail anyway).
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext('ingenium.part_numbers'))`);
      const taken = (await tx.select({ ref: parts.ref }).from(parts)).map((p) => p.ref);
      partRef = nextPartRef(numbering, f.data.family, taken) ?? refuse(PART_REFUSALS.numbering);
    } else {
      if (!f.data.ref || !isPartRef(f.data.ref)) refuse(PART_REFUSALS.refFormat);
      partRef = f.data.ref!;
      const [dup] = await tx.select({ ref: parts.ref }).from(parts).where(eq(parts.ref, partRef));
      if (dup) refuse(PART_REFUSALS.duplicate);
    }
    await tx.insert(parts).values({
      ref: partRef, ...dataColumns(f.data), revision: f.data.revision, status: 'not_validated', family: numbering && f.data.family ? f.data.family : null,
      createdByName: v.name, createdByEmail: v.email.toLowerCase(), source: 'ingenium', createdAt: now, updatedAt: now,
    });
    await tx.insert(partRevisions).values({ partRef, revision: f.data.revision, status: 'not_validated', change: 'Part created', byName: v.name, occurredAt: now });
    await writeAudit(tx, { ...actorOf(v), objectRef: partRef, change: `part created at rev ${f.data.revision}`, entityType: 'part', after: dataColumns(f.data) });
  });
}

const EditForm = DataForm.extend({ part: ref, version });

/** Edits the technical data of a part not validated yet (a validated part changes through a new revision). */
export async function editPartAction(_p: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const f = EditForm.safeParse(fields(fd));
  if (!f.success) return { ok: false, error: INVALID };
  return write('write', async (v, tx, now) => {
    const p = await partOf(tx, f.data.part);
    if (p.rowVersion !== f.data.version) refuse(STALE);
    if (p.status !== 'not_validated') refuse(PART_REFUSALS.frozen);
    const after = dataColumns(f.data);
    await tx.update(parts).set({ ...after, rowVersion: p.rowVersion + 1, updatedAt: now }).where(eq(parts.ref, p.ref));
    await writeAudit(tx, {
      ...actorOf(v), objectRef: p.ref, change: 'technical data edited', entityType: 'part',
      before: { name: p.name, hsCode: p.hsCode, hsNotApplicable: p.hsNotApplicable, exportReviewed: p.exportReviewed, manufacturerRef: p.manufacturerRef, leadWeeks: p.leadWeeks, wearSpare: p.wearSpare }, after,
    });
  });
}

const RevisionForm = z.object({ part: ref, version, revision: upper.refine(isRevision), reason: z.string().trim().min(1).max(500) });

/** Starts a new revision of a part: it goes back to « not validated » until the engineering lead validates it again. */
export async function newPartRevisionAction(_p: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const f = RevisionForm.safeParse(fields(fd));
  if (!f.success) return { ok: false, error: INVALID };
  return write('write', async (v, tx, now) => {
    const p = await partOf(tx, f.data.part);
    if (p.rowVersion !== f.data.version) refuse(STALE);
    if (p.status === 'obsolete') refuse(PART_REFUSALS.notFromState);
    if (p.revision && compareRevisions(f.data.revision, p.revision) <= 0) refuse(PART_REFUSALS.revision);
    await tx.update(parts).set({ revision: f.data.revision, status: 'not_validated', validatedAt: null, validatedByName: null, retiredByEco: null, rowVersion: p.rowVersion + 1, updatedAt: now })
      .where(eq(parts.ref, p.ref));
    await tx.insert(partRevisions).values({ partRef: p.ref, revision: f.data.revision, status: 'not_validated', change: f.data.reason, byName: v.name, occurredAt: now });
    await writeAudit(tx, { ...actorOf(v), objectRef: p.ref, change: `new revision ${f.data.revision} (was ${p.revision ?? '—'})`, entityType: 'part', before: { revision: p.revision, status: p.status }, after: { revision: f.data.revision, status: 'not_validated' } });
  });
}

const MoveForm = z.object({ part: ref, version, move: z.enum(PART_MOVES), eco: upper.optional().transform((v) => (v ? v : null)) });

/** Validates a part (nothing missing), or marks it outdated or obsolete on an ECO released in Vigie (engineering lead). */
export async function movePartAction(_p: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const f = MoveForm.safeParse(fields(fd));
  if (!f.success) return { ok: false, error: INVALID };
  return write('validate', async (v, tx, now) => {
    const p = await partOf(tx, f.data.part);
    if (p.rowVersion !== f.data.version) refuse(STALE);
    const gaps = validationGaps({ ...p, makeBuy: p.makeBuy as MakeBuy });
    const r = partMoveRefusal(f.data.move, p.status as PartStatus, gaps, f.data.eco);
    if (r) refuse(r);
    // Outdated / obsolete: the ECO must exist and be released in Vigie (read on Ingenium's pool, outside this transaction, so an
    // unreadable view never aborts it; a source unavailable is a refusal with its reason).
    if (f.data.move !== 'validate' && f.data.eco) {
      const e = ecoCheckRefusal(await vigieEcoCheck(await getDb(), f.data.eco, getConfig().connectors.vigie));
      if (e) refuse(e);
    }
    const to = PART_MOVE_TO[f.data.move];
    const validate = f.data.move === 'validate';
    await tx.update(parts).set({
      status: to, validatedAt: validate ? now : p.validatedAt ?? now, validatedByName: validate ? v.name : p.validatedByName ?? v.name,
      retiredByEco: validate ? null : f.data.eco, rowVersion: p.rowVersion + 1, updatedAt: now,
    }).where(eq(parts.ref, p.ref));
    const change = validate ? 'Validated' : to === 'outdated' ? 'Marked outdated' : 'Marked obsolete';
    await tx.insert(partRevisions).values({ partRef: p.ref, revision: p.revision, status: to, change, byName: v.name, occurredAt: now });
    await writeAudit(tx, { ...actorOf(v), objectRef: p.ref, change: `${change.toLowerCase()}${f.data.eco ? ` by ${f.data.eco}` : ''}`, entityType: 'part', before: { status: p.status }, after: { status: to, eco: f.data.eco } });
  });
}

// ── Equivalents ───────────────────────────────────────────────────────────────────────────────────────────────────

const EquivalentForm = z.object({ part: ref, equivalent: ref, kind: z.enum(EQUIVALENT_KINDS), note: optText(200) });

export async function addEquivalentAction(_p: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const f = EquivalentForm.safeParse(fields(fd));
  if (!f.success) return { ok: false, error: INVALID };
  return write('write', async (v, tx, now) => {
    if (f.data.part === f.data.equivalent) refuse(PART_REFUSALS.self);
    await partOf(tx, f.data.part);
    const [other] = await tx.select({ ref: parts.ref }).from(parts).where(eq(parts.ref, f.data.equivalent));
    if (!other) refuse(PART_REFUSALS.unknownPart);
    const [dup] = await tx.select({ k: partEquivalents.kind }).from(partEquivalents)
      .where(sql`(${partEquivalents.partRef} = ${f.data.part} and ${partEquivalents.equivalentRef} = ${f.data.equivalent}) or (${partEquivalents.partRef} = ${f.data.equivalent} and ${partEquivalents.equivalentRef} = ${f.data.part})`);
    if (dup) refuse(PART_REFUSALS.linkExists);
    await tx.insert(partEquivalents).values({ partRef: f.data.part, equivalentRef: f.data.equivalent, kind: f.data.kind, note: f.data.note, byName: v.name, createdAt: now });
    await writeAudit(tx, { ...actorOf(v), objectRef: f.data.part, change: `${f.data.kind === 'replacement' ? 'replaced by' : 'equivalent'} ${f.data.equivalent}`, entityType: 'part' });
  });
}

const UnlinkForm = z.object({ part: ref, other: ref, reason: z.string().trim().min(1).max(500) });

/** Removes an equivalent (journalled with its reason). */
export async function removeEquivalentAction(_p: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const f = UnlinkForm.safeParse(fields(fd));
  if (!f.success) return { ok: false, error: 'A reason is required' };
  return write('write', async (v, tx) => {
    const del = await tx.delete(partEquivalents)
      .where(sql`(${partEquivalents.partRef} = ${f.data.part} and ${partEquivalents.equivalentRef} = ${f.data.other}) or (${partEquivalents.partRef} = ${f.data.other} and ${partEquivalents.equivalentRef} = ${f.data.part})`)
      .returning({ kind: partEquivalents.kind });
    if (!del.length) refuse(PART_REFUSALS.notFound);
    await writeAudit(tx, { ...actorOf(v), objectRef: f.data.part, change: `equivalent ${f.data.other} removed: ${f.data.reason}`, entityType: 'part', before: { equivalent: f.data.other, kind: del[0].kind } });
  });
}

// ── Structures ────────────────────────────────────────────────────────────────────────────────────────────────────

const ChildForm = z.object({ part: ref, child: ref, quantity: z.coerce.number().positive().max(1_000_000), note: optText(200) });

/** Adds a component to an assembly not validated yet (a validated assembly changes through a new revision); never a cycle. */
export async function addChildAction(_p: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const f = ChildForm.safeParse(fields(fd));
  if (!f.success) return { ok: false, error: INVALID };
  return write('write', async (v, tx, now) => {
    const p = await partOf(tx, f.data.part);
    if (p.status !== 'not_validated') refuse(PART_REFUSALS.frozen);
    const [c] = await tx.select({ ref: parts.ref, status: parts.status }).from(parts).where(eq(parts.ref, f.data.child));
    if (!c) refuse(PART_REFUSALS.unknownPart);
    const links = await tx.select({ parentRef: assemblyLinks.parentRef, childRef: assemblyLinks.childRef }).from(assemblyLinks);
    if (links.some((l) => l.parentRef === p.ref && l.childRef === f.data.child)) refuse(PART_REFUSALS.linkExists);
    if (wouldCycle(links, p.ref, f.data.child)) refuse(f.data.child === p.ref ? PART_REFUSALS.self : PART_REFUSALS.cycle);
    const [{ n }] = await tx.select({ n: sql<number>`coalesce(max(${assemblyLinks.position}), 0)::int` }).from(assemblyLinks).where(eq(assemblyLinks.parentRef, p.ref));
    await tx.insert(assemblyLinks).values({ parentRef: p.ref, childRef: f.data.child, quantity: f.data.quantity, position: n + 1, note: f.data.note, byName: v.name, createdAt: now, updatedAt: now });
    await writeAudit(tx, { ...actorOf(v), objectRef: p.ref, change: `component ${f.data.child} × ${f.data.quantity} added`, entityType: 'part' });
  });
}

const RemoveChildForm = z.object({ part: ref, child: ref });

/** Removes a component of an assembly not validated yet (journalled). */
export async function removeChildAction(_p: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const f = RemoveChildForm.safeParse(fields(fd));
  if (!f.success) return { ok: false, error: INVALID };
  return write('write', async (v, tx) => {
    const p = await partOf(tx, f.data.part);
    if (p.status !== 'not_validated') refuse(PART_REFUSALS.frozen);
    const del = await tx.delete(assemblyLinks).where(and(eq(assemblyLinks.parentRef, p.ref), eq(assemblyLinks.childRef, f.data.child))).returning({ quantity: assemblyLinks.quantity });
    if (!del.length) refuse(PART_REFUSALS.notFound);
    await writeAudit(tx, { ...actorOf(v), objectRef: p.ref, change: `component ${f.data.child} removed`, entityType: 'part', before: { child: f.data.child, quantity: Number(del[0].quantity) } });
  });
}

// ── Change request to Vigie (ECR) ─────────────────────────────────────────────────────────────────────────────────

const EcrForm = z.object({ part: ref, reason: z.string().trim().min(1).max(2000), description: optText(4000), project: z.string().trim().regex(/^[A-Z]{3}-[0-9]{3}$/).optional() });

/** « Request a change »: queues an ECR for Vigie (ING-13), then sends it after the transaction (simulated in the demonstration). */
export async function requestChangeAction(_p: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const f = EcrForm.safeParse(fields(fd));
  if (!f.success) return { ok: false, error: INVALID };
  const mode = getConfig().connectors.vigie;
  if (mode === 'off') return { ok: false, error: 'The Vigie connector is off (INGENIUM_VIGIE=off): open the request in Vigie' };
  const viewer = await getViewer();
  if (!writesParts(viewer.roles)) return { ok: false, error: FORBIDDEN };
  const db = await getDb();
  if (!(await switchoverOf(db, 'parts'))) return { ok: false, error: PART_REFUSALS.heldInKeystone };
  const id = randomUUID();
  const now = new Date();
  try {
    await db.transaction(async (tx) => {
      await partOf(tx, f.data.part);
      await tx.insert(ecrRequests).values({
        id, externalId: `ingenium-${id}`, partRef: f.data.part, projectCode: f.data.project ?? null, reason: f.data.reason, description: f.data.description,
        requestedByName: viewer.name, requestedByUserId: viewer.userId, state: 'queued', createdAt: now, updatedAt: now,
      });
      await writeAudit(tx, { ...actorOf(viewer), objectRef: f.data.part, change: 'change request queued for Vigie', entityType: 'ecr_request', entityId: id });
    });
  } catch (e) {
    if (e instanceof Refused) return { ok: false, error: e.message };
    throw e;
  }
  await deliverEcrRequests(db, { mode, id });
  revalidatePath('/', 'layout');
  return { ok: true };
}

