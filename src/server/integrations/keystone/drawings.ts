import 'server-only';
// Keystone's drawings (lot 2c; docs/spec/06, ING-26). Read in the temporary transfer view keystone.pub_reprise_plans (requests
// DI-K2, DI-M2; mode `views`) or in the demonstration's simulation (./drawings-demo.ts): until the drawings' switch-over the
// connector rewrites the mirror rows (source keystone | simulation) on each read; the switch-over is a transfer run applied once
// (dry run first), after which Ingenium's PDM connector (../pdm/vault.ts) is the drawings' only writer and Keystone's view is
// never read again. A view that cannot be read is a state: the mirror keeps its rows. Never writes to Keystone.
import { inArray, sql } from 'drizzle-orm';
import { planDrawingsTransfer, type DrawingsPlan, type DrawingsRecords } from '@/domain/drawings';
import type { ConnectorMode } from '@/domain/vocab';
import { writeAudit } from '@/server/db/helpers';
import { drawingRevisions, drawings, objectSwitchovers, projectMirror, transferRuns } from '@/server/db/schema';
import type { DB, Tx } from '@/server/db/types';
import { log } from '@/server/log';
import { simulatedKeystoneDrawings } from './drawings-demo';
import { switchoverOf } from './register';

export const DRAWINGS_VIEW = 'keystone.pub_reprise_plans';
const MIRRORED = ['keystone', 'simulation'] as const;
type Q = DB | Tx;

export async function readDrawingRows(q: Q, mode: Exclude<ConnectorMode, 'off'>, today: string): Promise<Record<string, unknown>[]> {
  if (mode === 'simulation') return simulatedKeystoneDrawings(today);
  const r = await q.execute(sql.raw(`select nature, projet_code, keystone_id, donnees from ${DRAWINGS_VIEW}`));
  return r.rows as Record<string, unknown>[];
}

async function planOf(q: Q, rows: Record<string, unknown>[]): Promise<DrawingsPlan> {
  const projects = new Set((await q.select({ code: projectMirror.code }).from(projectMirror)).map((p) => p.code));
  return planDrawingsTransfer(rows, projects);
}

/** Replaces the mirror rows of the drawings with `records` (caller's transaction). `importedAt`: the applied transfer. */
/** `replace` false (the demonstration top-up, IN-S09): only inserts the records, never deletes or changes a row. */
export async function writeDrawingsMirror(tx: Tx, records: DrawingsRecords, source: 'keystone' | 'simulation', at: Date, importedAt: Date | null = null, opts: { replace?: boolean } = {}): Promise<void> {
  const mirrored = await tx.select({ id: drawings.id }).from(drawings).where(inArray(drawings.source, [...MIRRORED]));
  const ids = mirrored.map((m) => m.id);
  if (ids.length && opts.replace !== false) {
    await tx.delete(drawingRevisions).where(inArray(drawingRevisions.drawingId, ids));
    await tx.delete(drawings).where(inArray(drawings.id, ids));
  }
  for (const d of records.drawings) {
    const [row] = await tx.insert(drawings).values({
      number: d.number, title: d.title, projectCode: d.projectCode, partRef: d.partRef, revision: d.revision, state: d.state, vaultPath: d.vaultPath,
      checkedInByName: d.checkedInByName, checkedInOn: d.checkedInOn, ecoNumber: d.ecoNumber, formats: d.formats, pdmId: d.pdmId, inVault: true,
      source, keystoneId: d.keystoneId, importedAt, syncedAt: at, createdAt: at, updatedAt: at,
    }).returning({ id: drawings.id });
    const past = records.revisions.filter((r) => r.number === d.number).sort((a, b) => (a.checkedInOn ?? '').localeCompare(b.checkedInOn ?? ''));
    for (const r of past) await tx.insert(drawingRevisions).values({ drawingId: row.id, revision: r.revision, state: r.state, checkedInOn: r.checkedInOn, ecoNumber: r.ecoNumber, recordedAt: at });
    await tx.insert(drawingRevisions).values({ drawingId: row.id, revision: d.revision, state: d.state, checkedInOn: d.checkedInOn, ecoNumber: d.ecoNumber, recordedAt: at });
  }
}

/** Refreshes Keystone's mirror of the drawings while Keystone holds them. Never throws; null when nothing was read. */
export async function refreshDrawingsMirror(db: DB, opts: { mode: Exclude<ConnectorMode, 'off'>; today: string; now?: Date }): Promise<number | null> {
  if (await switchoverOf(db, 'drawings')) return null;
  try {
    const rows = await readDrawingRows(db, opts.mode, opts.today);
    const at = opts.now ?? new Date();
    return await db.transaction(async (tx) => {
      const plan = await planOf(tx, rows);
      await writeDrawingsMirror(tx, plan.records, opts.mode === 'views' ? 'keystone' : 'simulation', at);
      return plan.records.drawings.length;
    });
  } catch (e) {
    log.info('Keystone drawings not read (transfer view absent or not granted)', { component: 'keystone', error: e instanceof Error ? e.message : String(e) });
    return null;
  }
}

export interface DrawingsTransferResult { ok: boolean; error?: string; plan?: DrawingsPlan; runId?: string }

/** A transfer run of the drawings: a dry run (journalled, nothing changed) or the one import that switches them over to Ingenium. */
export async function transferDrawings(db: DB, opts: {
  mode: ConnectorMode; apply: boolean; today: string; now?: Date; actor: { userId: string | null; name: string; role: string | null };
}): Promise<DrawingsTransferResult> {
  if (opts.mode === 'off') return { ok: false, error: 'The Keystone connector is off (INGENIUM_KEYSTONE=off)' };
  if (await switchoverOf(db, 'drawings')) return { ok: false, error: 'The drawings are already held by Ingenium' };
  let rows: Record<string, unknown>[];
  try {
    rows = await readDrawingRows(db, opts.mode, opts.today);
  } catch (e) {
    log.warn('Keystone drawings not read', { component: 'keystone', error: e instanceof Error ? e.message : String(e) });
    return { ok: false, error: 'Transfer view of Keystone not readable (keystone.pub_reprise_plans: requests DI-K2, DI-M2)' };
  }
  const at = opts.now ?? new Date();
  return db.transaction((tx) => runDrawingsTransferTx(tx, { rows, source: opts.mode === 'views' ? 'keystone' : 'simulation', apply: opts.apply, actor: opts.actor, at }));
}

/** The transfer run itself, in the caller's transaction (also used by the demonstration seed). */
export async function runDrawingsTransferTx(tx: Tx, opts: {
  rows: Record<string, unknown>[]; source: 'keystone' | 'simulation'; apply: boolean; at: Date; actor: { userId: string | null; name: string; role: string | null };
}): Promise<DrawingsTransferResult> {
  if (await switchoverOf(tx, 'drawings')) return { ok: false, error: 'The drawings are already held by Ingenium' };
  const { at, source } = opts;
  const plan = await planOf(tx, opts.rows);
  const [run] = await tx.insert(transferRuns).values({
    object: 'drawings', mode: opts.apply ? 'applied' : 'dry_run', source, occurredAt: at, byName: opts.actor.name, byUserId: opts.actor.userId,
    counts: plan.counts, refused: plan.refusals.length, refusals: plan.refusals, gaps: plan.gaps,
  }).returning({ id: transferRuns.id });
  if (opts.apply) {
    await writeDrawingsMirror(tx, plan.records, source, at, at);
    await tx.insert(objectSwitchovers).values({ object: 'drawings', switchedAt: at, byName: opts.actor.name, transferRunId: run.id });
  }
  await writeAudit(tx, {
    occurredAt: at, actorName: opts.actor.name, actorUserId: opts.actor.userId, actorRole: opts.actor.role, objectRef: 'Drawings', area: 'Transfer',
    change: `${opts.apply ? 'transfer applied: held by Ingenium from now on' : 'dry run'} (${plan.counts.read - plan.counts.refused} rows kept, ${plan.counts.refused} refused, ${plan.gaps.length} gaps)`,
    entityType: 'transfer_run', entityId: run.id, after: plan.counts,
  });
  return { ok: true, plan, runId: run.id };
}

/** Drawings mirrored from Keystone (counts shown before the switch-over). */
export async function mirroredDrawingsCount(q: Q): Promise<number> {
  const [r] = await q.select({ n: sql<number>`count(*)::int` }).from(drawings).where(inArray(drawings.source, [...MIRRORED]));
  return r.n;
}
