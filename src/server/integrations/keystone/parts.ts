import 'server-only';
// Keystone's technical reference (delivery 3; docs/spec/06, ING-06, ING-26). Read in the temporary transfer view
// keystone.pub_reprise_articles (requests DI-K2, DI-M2; mode `views`) — or, while it is not published, in keystone.pub_articles
// (reference, name, revision, status, type, make or buy only) — or in the demonstration's simulation (./parts-demo.ts). Until the
// parts' switch-over the connector rewrites the mirror rows (parts, equivalents, structures) on each read and every Server
// Function of the reference refuses to write; the switch-over is a transfer run applied once (dry run first), after which
// Ingenium is the only writer of the parts and Keystone's views are never read for them again. Never writes to Keystone.
import { and, inArray, isNull, sql } from 'drizzle-orm';
import { planPartsTransfer, type PartsPlan, type PartsRecords } from '@/domain/parts';
import type { ConnectorMode } from '@/domain/vocab';
import { writeAudit } from '@/server/db/helpers';
import { assemblyLinks, objectSwitchovers, partEquivalents, partRevisions, parts, transferRuns } from '@/server/db/schema';
import type { DB, Tx } from '@/server/db/types';
import { log } from '@/server/log';
import { simulatedKeystoneParts } from './parts-demo';
import { PARTS_VIEW } from './pid';
import { switchoverOf } from './register';

export const PARTS_TRANSFER_VIEW = 'keystone.pub_reprise_articles';
const MIRRORED = ['keystone', 'simulation'] as const;
type Q = DB | Tx;

/** The rows of the transfer view; while Keystone does not publish it, the parts of keystone.pub_articles (throws when neither is readable). */
export async function readPartRows(q: Q, mode: Exclude<ConnectorMode, 'off'>): Promise<Record<string, unknown>[]> {
  if (mode === 'simulation') return simulatedKeystoneParts();
  try {
    const r = await q.execute(sql.raw(`select nature, keystone_id, donnees from ${PARTS_TRANSFER_VIEW}`));
    return r.rows as Record<string, unknown>[];
  } catch (e) {
    log.info('keystone.pub_reprise_articles not read: parts from keystone.pub_articles', { component: 'keystone', error: e instanceof Error ? e.message : String(e) });
    const r = await q.execute(sql.raw(`select ref, name, revision, status, part_type, make_buy from ${PARTS_VIEW}`));
    return (r.rows as Record<string, unknown>[]).map((d, i) => ({ nature: 'article', keystone_id: `pub_articles:${i + 1}`, donnees: d }));
  }
}

/** Replaces Keystone's mirror of the parts with `records` (caller's transaction). `importedAt`: the applied transfer. */
/** `replace` false (the demonstration top-up, IN-S09): only inserts the records, never deletes or changes a row. */
export async function writePartsMirror(tx: Tx, records: PartsRecords, source: 'keystone' | 'simulation', at: Date, importedAt: Date | null = null, opts: { replace?: boolean } = {}): Promise<void> {
  const mirrored = (await tx.select({ ref: parts.ref }).from(parts).where(and(inArray(parts.source, [...MIRRORED]), isNull(parts.importedAt)))).map((p) => p.ref);
  if (mirrored.length && opts.replace !== false) {
    await tx.delete(assemblyLinks).where(inArray(assemblyLinks.parentRef, mirrored));
    await tx.delete(partEquivalents).where(inArray(partEquivalents.partRef, mirrored));
    await tx.delete(parts).where(inArray(parts.ref, mirrored));
  }
  for (const p of records.parts)
    await tx.insert(parts).values({
      ref: p.ref, name: p.name, revision: p.revision, status: p.status, partType: p.partType, makeBuy: p.makeBuy, unit: p.unit, family: p.family, hsCode: p.hsCode,
      hsNotApplicable: p.hsNotApplicable, exportRestriction: p.exportRestriction, exportReviewed: p.exportReviewed, manufacturerName: p.manufacturerName,
      manufacturerRef: p.manufacturerRef, leadWeeks: p.leadWeeks, wearSpare: p.wearSpare, material: p.material, massKg: p.massKg, technicalNote: p.technicalNote,
      source, keystoneId: p.keystoneId, importedAt, syncedAt: at, createdAt: at, updatedAt: at,
    });
  for (const e of records.equivalents) await tx.insert(partEquivalents).values({ ...e, byName: 'Keystone', createdAt: at });
  for (const s of records.structures) await tx.insert(assemblyLinks).values({ ...s, byName: 'Keystone', createdAt: at, updatedAt: at });
}

/** Refreshes Keystone's mirror of the parts while Keystone holds them. Never throws; null when nothing was read. */
export async function refreshPartsMirror(db: DB, opts: { mode: Exclude<ConnectorMode, 'off'>; now?: Date }): Promise<number | null> {
  if (await switchoverOf(db, 'parts')) return null;
  try {
    const rows = await readPartRows(db, opts.mode);
    const at = opts.now ?? new Date();
    return await db.transaction(async (tx) => {
      const plan = planPartsTransfer(rows);
      await writePartsMirror(tx, plan.records, opts.mode === 'views' ? 'keystone' : 'simulation', at);
      return plan.records.parts.length;
    });
  } catch (e) {
    log.info('Keystone parts not read (transfer view and keystone.pub_articles absent or not granted)', { component: 'keystone', error: e instanceof Error ? e.message : String(e) });
    return null;
  }
}

export interface PartsTransferResult { ok: boolean; error?: string; plan?: PartsPlan; runId?: string }

type Actor = { userId: string | null; name: string; role: string | null };

/** A transfer run of the parts: a dry run (journalled, nothing changed) or the one import that switches them over to Ingenium. */
export async function transferParts(db: DB, opts: { mode: ConnectorMode; apply: boolean; now?: Date; actor: Actor }): Promise<PartsTransferResult> {
  if (opts.mode === 'off') return { ok: false, error: 'The Keystone connector is off (INGENIUM_KEYSTONE=off)' };
  if (await switchoverOf(db, 'parts')) return { ok: false, error: 'The parts are already held by Ingenium' };
  let rows: Record<string, unknown>[];
  try {
    rows = await readPartRows(db, opts.mode);
  } catch (e) {
    log.warn('Keystone parts not read', { component: 'keystone', error: e instanceof Error ? e.message : String(e) });
    return { ok: false, error: 'Transfer view of Keystone not readable (keystone.pub_reprise_articles: requests DI-K2, DI-M2)' };
  }
  const at = opts.now ?? new Date();
  return db.transaction((tx) => runPartsTransferTx(tx, { rows, source: opts.mode === 'views' ? 'keystone' : 'simulation', apply: opts.apply, actor: opts.actor, at }));
}

/** The transfer run itself, in the caller's transaction (also used by the demonstration seed). */
export async function runPartsTransferTx(tx: Tx, opts: { rows: Record<string, unknown>[]; source: 'keystone' | 'simulation'; apply: boolean; at: Date; actor: Actor }): Promise<PartsTransferResult> {
  if (await switchoverOf(tx, 'parts')) return { ok: false, error: 'The parts are already held by Ingenium' };
  const { at, source } = opts;
  const plan = planPartsTransfer(opts.rows);
  const [run] = await tx.insert(transferRuns).values({
    object: 'parts', mode: opts.apply ? 'applied' : 'dry_run', source, occurredAt: at, byName: opts.actor.name, byUserId: opts.actor.userId,
    counts: plan.counts, refused: plan.refusals.length, refusals: plan.refusals, gaps: plan.gaps,
  }).returning({ id: transferRuns.id });
  if (opts.apply) {
    await writePartsMirror(tx, plan.records, source, at, at);
    for (const p of plan.records.parts)
      await tx.insert(partRevisions).values({ partRef: p.ref, revision: p.revision, status: p.status, change: 'Transferred from Keystone', byName: opts.actor.name, occurredAt: at });
    await tx.insert(objectSwitchovers).values({ object: 'parts', switchedAt: at, byName: opts.actor.name, transferRunId: run.id });
  }
  await writeAudit(tx, {
    occurredAt: at, actorName: opts.actor.name, actorUserId: opts.actor.userId, actorRole: opts.actor.role, objectRef: 'Parts', area: 'Transfer',
    change: `${opts.apply ? 'transfer applied: held by Ingenium from now on' : 'dry run'} (${plan.counts.read - plan.counts.refused} rows kept, ${plan.counts.refused} refused, ${plan.gaps.length} gaps)`,
    entityType: 'transfer_run', entityId: run.id, after: plan.counts,
  });
  return { ok: true, plan, runId: run.id };
}

/** Parts mirrored from Keystone (counts shown before the switch-over). */
export async function mirroredPartsCount(q: Q): Promise<number> {
  const [r] = await q.select({ n: sql<number>`count(*)::int` }).from(parts).where(and(inArray(parts.source, [...MIRRORED]), isNull(parts.importedAt)));
  return r.n;
}
