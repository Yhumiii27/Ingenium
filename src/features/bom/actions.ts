'use server';
// Server Functions of the engineering BOM (delivery 3). Each one validates its input, reads the project in the viewer's scope
// (outside it: « Project not found »), refuses while Keystone holds the BOMs (one source per object), checks the right
// (src/domain/bom.ts: an engineer or designer of the project's team edits the working revision, the engineering lead releases it),
// re-reads the revision inside its transaction (a released revision is frozen, also by the database), writes, journals and rewrites
// the projection of the tasks. Quantities are per unit of the equipment; prices never come here (they stay in Keystone).
import { and, asc, desc, eq, isNull, sql } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import type { ActionResult } from '@/components/app/ActionForm';
import { BOM_REFUSALS, BOM_SCOPES, isEquipmentRef, releasesBom, soldBomByEquipment, writesBom } from '@/domain/bom';
import { isActivityCode, isPartRef } from '@/domain/pid';
import { nextRevision } from '@/domain/parts';
import { HELD_IN_KEYSTONE, STALE } from '@/domain/register';
import { FORBIDDEN } from '@/domain/rights';
import { getConfig } from '@/server/config';
import { getDb } from '@/server/db/client';
import { writeAudit } from '@/server/db/helpers';
import { bomLines, bomRevisions, equipmentMirror, parts } from '@/server/db/schema';
import type { Tx } from '@/server/db/types';
import { soldBomOf } from '@/server/integrations/modulus/sold-bom';
import { registerContext, type RegisterContext } from '@/server/register/guard';
import { rebuildPublishedTasks } from '@/server/tasks/projection';

type Ok = Extract<RegisterContext, { ok: true }>;
const INVALID = 'Some fields are missing or invalid';
const AREA = 'Engineering BOM';

class Refused extends Error {}
const refuse = (m: string): never => { throw new Refused(m); };

const fields = (fd: FormData) => Object.fromEntries([...fd.keys()].map((k) => [k, fd.get(k) ?? undefined]));
const optText = (max: number) => z.string().trim().max(max).optional().transform((v) => (v ? v : null));
const upper = z.string().trim().toUpperCase();
const equipment = upper.refine((v) => v === '' || isEquipmentRef(v)).optional().transform((v) => (v ? v : null));
const quantity = z.coerce.number().positive().max(1_000_000).transform((n) => Math.round(n * 1000) / 1000);

async function write(code: unknown, need: 'write' | 'release', run: (c: Ok, tx: Tx, now: Date) => Promise<void>): Promise<ActionResult> {
  const c = await registerContext(code, 'bom');
  if (!c.ok) return c.error === HELD_IN_KEYSTONE ? { ok: false, error: BOM_REFUSALS.heldInKeystone } : c;
  if (need === 'write' ? !writesBom(c.actor) : !releasesBom(c.actor)) return { ok: false, error: FORBIDDEN };
  const now = new Date();
  try {
    await (await getDb()).transaction(async (tx) => {
      await run(c, tx, now);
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
const label = (c: Ok, eq: string | null) => `${c.project.code} ${eq ?? 'BOM'}`;
const eqCond = (eqRef: string | null) => (eqRef ? eq(bomRevisions.equipmentRef, eqRef) : isNull(bomRevisions.equipmentRef));

/** The equipment is one Keystone publishes for the project, or already has a BOM (null: common to the project). */
async function checkEquipment(tx: Tx, c: Ok, eqRef: string | null) {
  if (!eqRef) return;
  const [e] = await tx.select({ ref: equipmentMirror.ref }).from(equipmentMirror).where(and(eq(equipmentMirror.projectCode, c.project.code), eq(equipmentMirror.ref, eqRef)));
  if (e) return;
  const [r] = await tx.select({ id: bomRevisions.id }).from(bomRevisions).where(and(eq(bomRevisions.projectCode, c.project.code), eqCond(eqRef)));
  if (!r) refuse(BOM_REFUSALS.equipment);
}

async function revisionsOf(tx: Tx, c: Ok, eqRef: string | null) {
  return tx.select().from(bomRevisions).where(and(eq(bomRevisions.projectCode, c.project.code), eqCond(eqRef))).orderBy(desc(bomRevisions.createdAt)).for('update');
}

/** The working revision of the equipment's BOM; a first revision A is opened when the equipment has none yet. */
async function workingOf(tx: Tx, c: Ok, eqRef: string | null, now: Date) {
  await checkEquipment(tx, c, eqRef);
  const revs = await revisionsOf(tx, c, eqRef);
  const w = revs.find((r) => r.state === 'working');
  if (w) return w;
  if (revs.length) refuse(BOM_REFUSALS.noWorking);
  const [row] = await tx.insert(bomRevisions).values({ projectCode: c.project.code, equipmentRef: eqRef, revision: 'A', state: 'working', source: 'ingenium', createdAt: now, updatedAt: now }).returning();
  await writeAudit(tx, { ...actorOf(c), objectRef: label(c, eqRef), change: 'BOM opened at rev A', entityType: 'bom_revision', entityId: row.id });
  return row;
}

async function lineOf(tx: Tx, c: Ok, id: string) {
  const [l] = await tx.select({ line: bomLines, revision: bomRevisions }).from(bomLines).innerJoin(bomRevisions, eq(bomRevisions.id, bomLines.revisionId))
    .where(and(eq(bomLines.id, id), eq(bomRevisions.projectCode, c.project.code))).for('update');
  if (!l) refuse(BOM_REFUSALS.lineNotFound);
  if (l.revision.state !== 'working') refuse(BOM_REFUSALS.frozen);
  return l;
}

// ── Lines ─────────────────────────────────────────────────────────────────────────────────────────────────────────

const LineForm = z.object({
  equipment, part: upper.refine(isPartRef), quantity, scope: z.enum(BOM_SCOPES),
  activity: upper.refine((v) => v === '' || isActivityCode(v)).optional().transform((v) => (v ? v : null)),
  parent: upper.refine((v) => v === '' || isPartRef(v)).optional().transform((v) => (v ? v : null)),
  note: optText(200),
});

/** Adds a part to the working BOM of an equipment (a part of the reference, never an obsolete one). */
export async function addBomLineAction(_p: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const f = LineForm.safeParse(fields(fd));
  if (!f.success) return { ok: false, error: INVALID };
  return write(fd.get('project'), 'write', async (c, tx, now) => {
    const [p] = await tx.select({ status: parts.status }).from(parts).where(eq(parts.ref, f.data.part));
    if (!p) refuse(BOM_REFUSALS.unknownPart);
    if (p.status === 'obsolete') refuse(BOM_REFUSALS.partRetired);
    const w = await workingOf(tx, c, f.data.equipment, now);
    const lines = await tx.select().from(bomLines).where(eq(bomLines.revisionId, w.id));
    if (f.data.parent && !lines.some((l) => l.partRef === f.data.parent)) refuse(BOM_REFUSALS.parentNotOnBom);
    if (lines.some((l) => l.partRef === f.data.part && l.parentRef === f.data.parent)) refuse(BOM_REFUSALS.lineExists);
    const position = Math.max(0, ...lines.map((l) => l.position)) + 1;
    await tx.insert(bomLines).values({
      revisionId: w.id, partRef: f.data.part, parentRef: f.data.parent, quantity: f.data.quantity, scope: f.data.scope, activityCode: f.data.activity, note: f.data.note,
      position, origin: 'engineering', createdAt: now, updatedAt: now,
    });
    await tx.update(bomRevisions).set({ updatedAt: now }).where(eq(bomRevisions.id, w.id));
    await writeAudit(tx, { ...actorOf(c), objectRef: label(c, f.data.equipment), change: `${f.data.part} × ${f.data.quantity} added to rev ${w.revision}`, entityType: 'bom_revision', entityId: w.id });
  });
}

const EditLineForm = z.object({
  id: z.string().uuid(), version: z.coerce.number().int().min(1), quantity, scope: z.enum(BOM_SCOPES),
  activity: upper.refine((v) => v === '' || isActivityCode(v)).optional().transform((v) => (v ? v : null)), note: optText(200),
});

/** Changes the quantity, scope, activity or note of a line of the working revision. */
export async function editBomLineAction(_p: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const f = EditLineForm.safeParse(fields(fd));
  if (!f.success) return { ok: false, error: INVALID };
  return write(fd.get('project'), 'write', async (c, tx, now) => {
    const { line, revision } = await lineOf(tx, c, f.data.id);
    if (line.rowVersion !== f.data.version) refuse(STALE);
    const after = { quantity: f.data.quantity, scope: f.data.scope, activityCode: f.data.activity, note: f.data.note };
    if (Number(line.quantity) === after.quantity && line.scope === after.scope && line.activityCode === after.activityCode && line.note === after.note) refuse('Nothing changed');
    await tx.update(bomLines).set({ ...after, rowVersion: line.rowVersion + 1, updatedAt: now }).where(eq(bomLines.id, line.id));
    await tx.update(bomRevisions).set({ updatedAt: now }).where(eq(bomRevisions.id, revision.id));
    await writeAudit(tx, {
      ...actorOf(c), objectRef: label(c, revision.equipmentRef), change: `${line.partRef} edited in rev ${revision.revision}`, entityType: 'bom_line', entityId: line.id,
      before: { quantity: Number(line.quantity), scope: line.scope, activityCode: line.activityCode, note: line.note }, after,
    });
  });
}

/** Removes a line of the working revision (and the lines under it), journalled; the released revisions keep theirs. */
export async function removeBomLineAction(_p: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const id = z.string().uuid().safeParse(fd.get('id'));
  if (!id.success) return { ok: false, error: INVALID };
  return write(fd.get('project'), 'write', async (c, tx, now) => {
    const { line, revision } = await lineOf(tx, c, id.data);
    const under = await tx.select({ id: bomLines.id }).from(bomLines).where(and(eq(bomLines.revisionId, revision.id), eq(bomLines.parentRef, line.partRef)));
    if (under.length) refuse('Remove the lines under this assembly first');
    await tx.delete(bomLines).where(eq(bomLines.id, line.id));
    await tx.update(bomRevisions).set({ updatedAt: now }).where(eq(bomRevisions.id, revision.id));
    await writeAudit(tx, {
      ...actorOf(c), objectRef: label(c, revision.equipmentRef), change: `${line.partRef} removed from rev ${revision.revision}`, entityType: 'bom_revision', entityId: revision.id,
      before: { part: line.partRef, quantity: Number(line.quantity), scope: line.scope },
    });
  });
}

// ── Revisions ─────────────────────────────────────────────────────────────────────────────────────────────────────

/**
 * Starts the BOM of an equipment from the BOM sold in Modulus (ING-08): the lines of the sold line in force, per unit of the
 * equipment, on an empty working revision. Parts unknown to the reference are left out and counted in the journal.
 */
export async function seedFromSoldAction(_p: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const f = z.object({ equipment }).safeParse(fields(fd));
  if (!f.success || !f.data.equipment) return { ok: false, error: INVALID };
  const eqRef = f.data.equipment;
  return write(fd.get('project'), 'write', async (c, tx, now) => {
    const sold = await soldBomOf(tx, c.project.code, getConfig().connectors.modulus);
    const equipments = await tx.select().from(equipmentMirror).where(eq(equipmentMirror.projectCode, c.project.code));
    const mine = soldBomByEquipment(equipments.map((e) => ({ ref: e.ref, catalogueCode: e.catalogueCode, position: e.position, quantity: e.quantity })), sold.rows).get(eqRef);
    if (!mine) refuse(BOM_REFUSALS.noSold);
    const w = await workingOf(tx, c, eqRef, now);
    const [{ n }] = await tx.select({ n: sql<number>`count(*)::int` }).from(bomLines).where(eq(bomLines.revisionId, w.id));
    if (n > 0) refuse(BOM_REFUSALS.notSeedable);
    const known = new Set((await tx.select({ ref: parts.ref }).from(parts)).map((p) => p.ref));
    const kept = mine!.lines.filter((l) => known.has(l.article));
    let position = 0;
    for (const l of kept)
      await tx.insert(bomLines).values({ revisionId: w.id, partRef: l.article, quantity: l.quantity, scope: 'engineering', position: ++position, origin: 'sold', createdAt: now, updatedAt: now });
    await tx.update(bomRevisions).set({ seededFrom: mine!.configurationRef, seededVersion: mine!.version, updatedAt: now }).where(eq(bomRevisions.id, w.id));
    await writeAudit(tx, {
      ...actorOf(c), objectRef: label(c, eqRef), entityType: 'bom_revision', entityId: w.id,
      change: `started from the sold BOM ${mine!.configurationRef} v${mine!.version} line ${mine!.line} (${kept.length} lines${kept.length < mine!.lines.length ? `, ${mine!.lines.length - kept.length} parts unknown to the reference left out` : ''})`,
    });
  });
}

const ReleaseForm = z.object({ equipment, version: z.coerce.number().int().min(1), note: optText(500) });

/** Releases the working revision (engineering lead): it is frozen; the revision released before it is superseded. */
export async function releaseBomAction(_p: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const f = ReleaseForm.safeParse(fields(fd));
  if (!f.success) return { ok: false, error: INVALID };
  return write(fd.get('project'), 'release', async (c, tx, now) => {
    const revs = await revisionsOf(tx, c, f.data.equipment);
    const w = revs.find((r) => r.state === 'working') ?? refuse(BOM_REFUSALS.noWorking);
    if (w.rowVersion !== f.data.version) refuse(STALE);
    const [{ n }] = await tx.select({ n: sql<number>`count(*)::int` }).from(bomLines).where(eq(bomLines.revisionId, w.id));
    if (!n) refuse(BOM_REFUSALS.empty);
    for (const r of revs.filter((x) => x.state === 'released')) await tx.update(bomRevisions).set({ state: 'superseded', rowVersion: r.rowVersion + 1, updatedAt: now }).where(eq(bomRevisions.id, r.id));
    await tx.update(bomRevisions).set({ state: 'released', releasedAt: now, releasedByName: c.viewer.name, note: f.data.note ?? w.note, rowVersion: w.rowVersion + 1, updatedAt: now })
      .where(eq(bomRevisions.id, w.id));
    await writeAudit(tx, { ...actorOf(c), objectRef: label(c, f.data.equipment), change: `rev ${w.revision} released (${n} lines)`, entityType: 'bom_revision', entityId: w.id });
  });
}

const NewRevisionForm = z.object({ equipment, note: z.string().trim().min(1).max(500) });

/** Starts the next revision from the last released one (its lines copied), once no working revision is open. */
export async function newBomRevisionAction(_p: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const f = NewRevisionForm.safeParse(fields(fd));
  if (!f.success) return { ok: false, error: 'A reason is required' };
  return write(fd.get('project'), 'write', async (c, tx, now) => {
    const revs = await revisionsOf(tx, c, f.data.equipment);
    if (revs.some((r) => r.state === 'working')) refuse(BOM_REFUSALS.working);
    const last = revs.find((r) => r.state === 'released') ?? refuse(BOM_REFUSALS.notFound);
    const [row] = await tx.insert(bomRevisions).values({
      projectCode: c.project.code, equipmentRef: f.data.equipment, revision: nextRevision(last.revision), state: 'working', seededFrom: last.seededFrom, seededVersion: last.seededVersion,
      note: f.data.note, source: 'ingenium', createdAt: now, updatedAt: now,
    }).returning();
    const lines = await tx.select().from(bomLines).where(eq(bomLines.revisionId, last.id)).orderBy(asc(bomLines.position));
    for (const l of lines)
      await tx.insert(bomLines).values({
        revisionId: row.id, partRef: l.partRef, parentRef: l.parentRef, quantity: Number(l.quantity), scope: l.scope, activityCode: l.activityCode, note: l.note, position: l.position,
        origin: l.origin, keystoneId: l.keystoneId, createdAt: now, updatedAt: now,
      });
    await writeAudit(tx, { ...actorOf(c), objectRef: label(c, f.data.equipment), change: `rev ${row.revision} started from rev ${last.revision}: ${f.data.note}`, entityType: 'bom_revision', entityId: row.id });
  });
}
