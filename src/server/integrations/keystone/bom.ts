import 'server-only';
// Keystone's project BOMs (delivery 3; docs/spec/06, ING-07, ING-26). Read in the temporary transfer view
// keystone.pub_reprise_nomenclatures (requests DI-K2, DI-M2; mode `views`) or in the demonstration's simulation (./bom-demo.ts).
// Keystone keeps one BOM per project without revisions: each equipment's lines (R-185) are mirrored as its working revision A.
// Until the BOM's switch-over the connector rewrites those rows on each read and every Server Function of the BOM refuses to
// write; the switch-over — after the parts' (docs/spec/06 § 2: articles, then nomenclature) — is a transfer run applied once,
// after which Ingenium is the BOM's only writer. Never writes to Keystone.
import { and, inArray, isNull, sql } from 'drizzle-orm';
import { planBomTransfer, type BomLineRec, type BomPlan } from '@/domain/bom';
import type { ConnectorMode } from '@/domain/vocab';
import { writeAudit } from '@/server/db/helpers';
import { bomLines, bomRevisions, equipmentMirror, objectSwitchovers, parts, projectMirror, transferRuns } from '@/server/db/schema';
import type { DB, Tx } from '@/server/db/types';
import { log } from '@/server/log';
import { simulatedKeystoneBom } from './bom-demo';
import { switchoverOf } from './register';

export const BOM_VIEW = 'keystone.pub_reprise_nomenclatures';
const MIRRORED = ['keystone', 'simulation'] as const;
type Q = DB | Tx;

export async function readBomRows(q: Q, mode: Exclude<ConnectorMode, 'off'>): Promise<Record<string, unknown>[]> {
  if (mode === 'simulation') return simulatedKeystoneBom();
  const r = await q.execute(sql.raw(`select nature, projet_code, keystone_id, donnees from ${BOM_VIEW}`));
  return r.rows as Record<string, unknown>[];
}

async function planOf(q: Q, rows: Record<string, unknown>[]): Promise<BomPlan> {
  const [projects, known, equipments] = await Promise.all([
    q.select({ code: projectMirror.code }).from(projectMirror), q.select({ ref: parts.ref }).from(parts), q.select().from(equipmentMirror),
  ]);
  return planBomTransfer(rows, new Set(projects.map((p) => p.code)), new Set(known.map((p) => p.ref)), new Map(equipments.map((e) => [`${e.projectCode} ${e.ref}`, e.quantity])));
}

/** Replaces the mirror rows of the BOMs with `lines` (caller's transaction): one working revision A per project and equipment. */
/** `replace` false (the demonstration top-up, IN-S09): only inserts the records, never deletes or changes a row. */
export async function writeBomMirror(tx: Tx, lines: readonly BomLineRec[], source: 'keystone' | 'simulation', at: Date, importedAt: Date | null = null, opts: { replace?: boolean } = {}): Promise<void> {
  const mirrored = (await tx.select({ id: bomRevisions.id }).from(bomRevisions).where(and(inArray(bomRevisions.source, [...MIRRORED]), isNull(bomRevisions.importedAt)))).map((r) => r.id);
  if (mirrored.length && opts.replace !== false) {
    await tx.delete(bomLines).where(inArray(bomLines.revisionId, mirrored));
    await tx.delete(bomRevisions).where(inArray(bomRevisions.id, mirrored));
  }
  const groups = new Map<string, BomLineRec[]>();
  for (const l of lines) groups.set(`${l.projectCode}|${l.equipmentRef ?? ''}`, [...(groups.get(`${l.projectCode}|${l.equipmentRef ?? ''}`) ?? []), l]);
  for (const g of groups.values()) {
    const [rev] = await tx.insert(bomRevisions).values({
      projectCode: g[0].projectCode, equipmentRef: g[0].equipmentRef, revision: 'A', state: 'working', source, importedAt, createdAt: at, updatedAt: at,
    }).returning({ id: bomRevisions.id });
    for (const l of g)
      await tx.insert(bomLines).values({
        revisionId: rev.id, partRef: l.partRef, parentRef: l.parentRef, quantity: l.quantity, scope: l.scope, activityCode: l.activityCode, note: l.note,
        position: l.position, origin: 'keystone', keystoneId: l.keystoneId, createdAt: at, updatedAt: at,
      });
  }
}

/** Refreshes Keystone's mirror of the BOMs while Keystone holds them. Never throws; null when nothing was read. */
export async function refreshBomMirror(db: DB, opts: { mode: Exclude<ConnectorMode, 'off'>; now?: Date }): Promise<number | null> {
  if (await switchoverOf(db, 'bom')) return null;
  try {
    const rows = await readBomRows(db, opts.mode);
    const at = opts.now ?? new Date();
    return await db.transaction(async (tx) => {
      const plan = await planOf(tx, rows);
      await writeBomMirror(tx, plan.lines, opts.mode === 'views' ? 'keystone' : 'simulation', at);
      return plan.lines.length;
    });
  } catch (e) {
    log.info('Keystone BOMs not read (transfer view absent or not granted)', { component: 'keystone', error: e instanceof Error ? e.message : String(e) });
    return null;
  }
}

export interface BomTransferResult { ok: boolean; error?: string; plan?: BomPlan; runId?: string }
type Actor = { userId: string | null; name: string; role: string | null };

/** A transfer run of the BOMs: a dry run, or the one import that switches them over (once the parts are held by Ingenium). */
export async function transferBom(db: DB, opts: { mode: ConnectorMode; apply: boolean; now?: Date; actor: Actor }): Promise<BomTransferResult> {
  if (opts.mode === 'off') return { ok: false, error: 'The Keystone connector is off (INGENIUM_KEYSTONE=off)' };
  if (await switchoverOf(db, 'bom')) return { ok: false, error: 'The bills of materials are already held by Ingenium' };
  let rows: Record<string, unknown>[];
  try {
    rows = await readBomRows(db, opts.mode);
  } catch (e) {
    log.warn('Keystone BOMs not read', { component: 'keystone', error: e instanceof Error ? e.message : String(e) });
    return { ok: false, error: 'Transfer view of Keystone not readable (keystone.pub_reprise_nomenclatures: requests DI-K2, DI-M2)' };
  }
  const at = opts.now ?? new Date();
  return db.transaction((tx) => runBomTransferTx(tx, { rows, source: opts.mode === 'views' ? 'keystone' : 'simulation', apply: opts.apply, actor: opts.actor, at }));
}

export async function runBomTransferTx(tx: Tx, opts: { rows: Record<string, unknown>[]; source: 'keystone' | 'simulation'; apply: boolean; at: Date; actor: Actor }): Promise<BomTransferResult> {
  if (await switchoverOf(tx, 'bom')) return { ok: false, error: 'The bills of materials are already held by Ingenium' };
  if (opts.apply && !(await switchoverOf(tx, 'parts'))) return { ok: false, error: 'Switch the parts over first: the BOM refers to them' };
  const { at, source } = opts;
  const plan = await planOf(tx, opts.rows);
  const [run] = await tx.insert(transferRuns).values({
    object: 'bom', mode: opts.apply ? 'applied' : 'dry_run', source, occurredAt: at, byName: opts.actor.name, byUserId: opts.actor.userId,
    counts: plan.counts, refused: plan.refusals.length, refusals: plan.refusals, gaps: plan.gaps,
  }).returning({ id: transferRuns.id });
  if (opts.apply) {
    await writeBomMirror(tx, plan.lines, source, at, at);
    await tx.insert(objectSwitchovers).values({ object: 'bom', switchedAt: at, byName: opts.actor.name, transferRunId: run.id });
  }
  await writeAudit(tx, {
    occurredAt: at, actorName: opts.actor.name, actorUserId: opts.actor.userId, actorRole: opts.actor.role, objectRef: 'Bills of materials', area: 'Transfer',
    change: `${opts.apply ? 'transfer applied: held by Ingenium from now on' : 'dry run'} (${plan.counts.read - plan.counts.refused} rows kept, ${plan.counts.refused} refused, ${plan.gaps.length} gaps)`,
    entityType: 'transfer_run', entityId: run.id, after: plan.counts,
  });
  return { ok: true, plan, runId: run.id };
}

export async function mirroredBomCount(q: Q): Promise<number> {
  const [r] = await q.select({ n: sql<number>`count(*)::int` }).from(bomLines).innerJoin(bomRevisions, sql`${bomRevisions.id} = ${bomLines.revisionId}`)
    .where(and(inArray(bomRevisions.source, [...MIRRORED]), isNull(bomRevisions.importedAt)));
  return r.n;
}
