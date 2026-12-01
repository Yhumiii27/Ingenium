import 'server-only';
// Keystone's P&ID and parts (lot 2b; docs/spec/06, ING-26). The P&ID is read in the temporary transfer view keystone.pub_reprise_pid
// (requests DI-K2, DI-M2; mode `views`) or in the demonstration's simulation (./pid-demo.ts): until the P&ID's switch-over the
// connector rewrites the mirror rows (source keystone | simulation) on each read and every Server Function of the P&ID refuses to
// write; the switch-over is a transfer run applied once (dry run first), after which the connector never touches the P&ID again.
// The parts are read in keystone.pub_articles (the reference the tags map to) until the technical reference comes to Ingenium
// (delivery 3): a mirror rewritten on each read. A view that cannot be read is a state: the mirror keeps its rows. Never writes
// to Keystone.
import { and, inArray, notInArray, sql } from 'drizzle-orm';
import { PART_STATUSES, isPartRef, type PartStatus } from '@/domain/pid';
import { planPidTransfer, type PidPlan, type PidRecords } from '@/domain/transfer';
import type { ConnectorMode } from '@/domain/vocab';
import { writeAudit } from '@/server/db/helpers';
import { objectSwitchovers, partMirror, parts, pidSheets, pidTags, pidValidationSteps, projectMirror, transferRuns } from '@/server/db/schema';
import type { DB, Tx } from '@/server/db/types';
import { log } from '@/server/log';
import { KEYSTONE_DEMO_PARTS, simulatedKeystonePid } from './pid-demo';
import { projectEquipments } from './equipments';
import { switchoverOf } from './register';

export const PID_VIEW = 'keystone.pub_reprise_pid';
export const PARTS_VIEW = 'keystone.pub_articles';
const MIRRORED = ['keystone', 'simulation'] as const;

type Q = DB | Tx;

/** The rows of the transfer view of the P&ID (throws when it cannot be read). */
export async function readPidRows(q: Q, mode: Exclude<ConnectorMode, 'off'>, today: string): Promise<Record<string, unknown>[]> {
  if (mode === 'simulation') return simulatedKeystonePid(today);
  const r = await q.execute(sql.raw(`select nature, projet_code, keystone_id, donnees from ${PID_VIEW}`));
  return r.rows as Record<string, unknown>[];
}

async function planOf(q: Q, rows: Record<string, unknown>[]): Promise<PidPlan> {
  const projects = new Set((await q.select({ code: projectMirror.code }).from(projectMirror)).map((p) => p.code));
  return planPidTransfer(rows, projects, await projectEquipments(q));
}

/** Replaces the mirror rows of the P&ID with `records` (in the caller's transaction). `importedAt`: the applied transfer. */
/** `replace` false (the demonstration top-up, IN-S09): only inserts the records, never deletes or changes a row. */
export async function writePidMirror(tx: Tx, records: PidRecords, source: 'keystone' | 'simulation', at: Date, importedAt: Date | null = null, opts: { replace?: boolean } = {}): Promise<void> {
  const mirrored = await tx.select({ id: pidSheets.id }).from(pidSheets).where(inArray(pidSheets.source, [...MIRRORED]));
  const ids = mirrored.map((m) => m.id);
  if (ids.length && opts.replace !== false) {
    await tx.delete(pidValidationSteps).where(inArray(pidValidationSteps.sheetId, ids));
    await tx.delete(pidTags).where(inArray(pidTags.sheetId, ids));
    await tx.delete(pidSheets).where(inArray(pidSheets.id, ids));
  }
  const common = { source, importedAt, createdAt: at, updatedAt: at };
  const sheetId = new Map<string, string>();
  for (const s of records.sheets) {
    const [row] = await tx.insert(pidSheets).values({
      ...common, keystoneId: s.keystoneId, projectCode: s.projectCode, number: s.number, title: s.title, revision: s.revision, issuedOn: s.issuedOn,
      folios: s.folios, authorName: s.authorName, checkerName: s.checkerName, status: s.status,
    }).returning({ id: pidSheets.id });
    sheetId.set(`${s.projectCode} ${s.number}`, row.id);
  }
  for (const t of records.tags)
    await tx.insert(pidTags).values({
      ...common, keystoneId: t.keystoneId, sheetId: sheetId.get(`${t.projectCode} ${t.sheet}`)!, projectCode: t.projectCode, tag: t.tag, description: t.description,
      kind: t.kind, scope: t.scope, partRef: t.partRef, note: t.note, activityCode: t.activityCode, plcType: t.plcType, stateFeedback: t.stateFeedback, role: t.role,
      folio: t.folio, equipmentRef: t.equipmentRef, mappedByName: t.partRef ? t.mappedByName ?? 'Keystone' : null, mappedAt: t.partRef ? (t.mappedAt ? new Date(t.mappedAt) : at) : null,
    });
  for (const s of records.steps)
    await tx.insert(pidValidationSteps).values({
      ...common, sheetId: sheetId.get(`${s.projectCode} ${s.sheet}`)!, kind: s.kind, state: s.state, doneOn: s.doneOn, expectedBy: s.expectedBy,
      doneByName: s.state === 'done' ? s.expectedBy ?? 'Keystone' : null,
    });
}

/** Refreshes Keystone's mirror of the P&ID while Keystone holds it. Never throws; null when nothing was read. */
export async function refreshPidMirror(db: DB, opts: { mode: Exclude<ConnectorMode, 'off'>; today: string; now?: Date }): Promise<number | null> {
  if (await switchoverOf(db, 'pid')) return null;
  try {
    const rows = await readPidRows(db, opts.mode, opts.today);
    const at = opts.now ?? new Date();
    return await db.transaction(async (tx) => {
      const plan = await planOf(tx, rows);
      await writePidMirror(tx, plan.records, opts.mode === 'views' ? 'keystone' : 'simulation', at);
      return plan.counts.read - plan.counts.refused;
    });
  } catch (e) {
    log.info('Keystone P&ID not read (transfer view absent or not granted)', { component: 'keystone', error: e instanceof Error ? e.message : String(e) });
    return null;
  }
}

export interface PidTransferResult { ok: boolean; error?: string; plan?: PidPlan; runId?: string }

/** A transfer run of the P&ID: a dry run (journalled, nothing changed) or the one import that switches the P&ID over to Ingenium. */
export async function transferPid(db: DB, opts: {
  mode: ConnectorMode; apply: boolean; today: string; now?: Date;
  actor: { userId: string | null; name: string; role: string | null };
  afterApply?: (tx: Tx) => Promise<void>;
}): Promise<PidTransferResult> {
  if (opts.mode === 'off') return { ok: false, error: 'The Keystone connector is off (INGENIUM_KEYSTONE=off)' };
  if (await switchoverOf(db, 'pid')) return { ok: false, error: 'The P&ID validation is already held by Ingenium' };
  let rows: Record<string, unknown>[];
  try {
    rows = await readPidRows(db, opts.mode, opts.today);
  } catch (e) {
    log.warn('Keystone P&ID not read', { component: 'keystone', error: e instanceof Error ? e.message : String(e) });
    return { ok: false, error: 'Transfer view of Keystone not readable (keystone.pub_reprise_pid: requests DI-K2, DI-M2)' };
  }
  const at = opts.now ?? new Date();
  return db.transaction((tx) => runPidTransferTx(tx, { rows, source: opts.mode === 'views' ? 'keystone' : 'simulation', apply: opts.apply, actor: opts.actor, at, afterApply: opts.afterApply }));
}

/** The transfer run itself, in the caller's transaction (also used by the demonstration seed). */
export async function runPidTransferTx(tx: Tx, opts: {
  rows: Record<string, unknown>[]; source: 'keystone' | 'simulation'; apply: boolean; at: Date;
  actor: { userId: string | null; name: string; role: string | null }; afterApply?: (tx: Tx) => Promise<void>;
}): Promise<PidTransferResult> {
  if (await switchoverOf(tx, 'pid')) return { ok: false, error: 'The P&ID validation is already held by Ingenium' };
  const { at, source } = opts;
  const plan = await planOf(tx, opts.rows);
  const [run] = await tx.insert(transferRuns).values({
    object: 'pid', mode: opts.apply ? 'applied' : 'dry_run', source, occurredAt: at, byName: opts.actor.name, byUserId: opts.actor.userId,
    counts: plan.counts, refused: plan.refusals.length, refusals: plan.refusals, gaps: plan.gaps,
  }).returning({ id: transferRuns.id });
  if (opts.apply) {
    await writePidMirror(tx, plan.records, source, at, at);
    await tx.insert(objectSwitchovers).values({ object: 'pid', switchedAt: at, byName: opts.actor.name, transferRunId: run.id });
    await opts.afterApply?.(tx);
  }
  await writeAudit(tx, {
    occurredAt: at, actorName: opts.actor.name, actorUserId: opts.actor.userId, actorRole: opts.actor.role, objectRef: 'P&ID validation', area: 'Transfer',
    change: `${opts.apply ? 'transfer applied: held by Ingenium from now on' : 'dry run'} (${plan.counts.read - plan.counts.refused} rows kept, ${plan.counts.refused} refused, ${plan.gaps.length} gaps)`,
    entityType: 'transfer_run', entityId: run.id, after: plan.counts,
  });
  return { ok: true, plan, runId: run.id };
}

/** Tags of the P&ID mirrored from Keystone (counts shown before the switch-over). */
export async function mirroredPidCount(q: Q): Promise<number> {
  const [r] = await q.select({ n: sql<number>`count(*)::int` }).from(pidTags).where(and(inArray(pidTags.source, [...MIRRORED])));
  return r.n;
}

// ── Parts (keystone.pub_articles) ─────────────────────────────────────────────────────────────────────────────────

export interface PartRec { ref: string; name: string; revision: string | null; status: PartStatus; partType: string | null; makeBuy: string | null }

/** A row of keystone.pub_articles as Ingenium keeps it (Keystone's labels « Validated »… accepted), else null. */
export function partFromKeystone(r: Record<string, unknown>): PartRec | null {
  const ref = typeof r.ref === 'string' ? r.ref.trim() : '';
  const name = typeof r.name === 'string' ? r.name.trim() : '';
  const raw = typeof r.status === 'string' ? r.status.trim().toLowerCase().replace(/\s+/g, '_') : '';
  const status = (PART_STATUSES as readonly string[]).includes(raw) ? (raw as PartStatus) : null;
  const rev = typeof r.revision === 'string' && /^[A-Z0-9]{1,3}$/.test(r.revision.trim()) ? r.revision.trim() : null;
  const text = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null);
  if (!isPartRef(ref) || !name || !status) return null;
  return { ref, name, revision: rev, status, partType: text(r.part_type), makeBuy: text(r.make_buy) };
}

/** Rewrites the parts mirror (in the caller's transaction). Returns the number of parts kept. */
export async function refreshParts(tx: Tx, mode: Exclude<ConnectorMode, 'off'>, at: Date): Promise<number> {
  const q = tx;
  const raw = mode === 'simulation' ? KEYSTONE_DEMO_PARTS : ((await q.execute(sql.raw(`select ref, name, revision, status, part_type, make_buy from ${PARTS_VIEW}`))).rows as Record<string, unknown>[]);
  const parts = [...new Map(raw.map(partFromKeystone).filter((p): p is PartRec => !!p).map((p) => [p.ref, p])).values()];
  const source = mode === 'views' ? 'keystone' : 'simulation';
  {
    for (const p of parts)
      await tx.insert(partMirror).values({ ...p, source, syncedAt: at })
        .onConflictDoUpdate({ target: partMirror.ref, set: { name: p.name, revision: p.revision, status: p.status, partType: p.partType, makeBuy: p.makeBuy, source, syncedAt: at } });
    if (parts.length) await tx.delete(partMirror).where(notInArray(partMirror.ref, parts.map((p) => p.ref)));
    else await tx.delete(partMirror);
  }
  return parts.length;
}

/** Refreshes the parts without throwing (the Keystone read): null when the view cannot be read. */
export async function refreshPartsSafe(db: DB, mode: Exclude<ConnectorMode, 'off'>, at: Date): Promise<number | null> {
  try {
    return await db.transaction((tx) => refreshParts(tx, mode, at));
  } catch (e) {
    log.info('Keystone parts not read (keystone.pub_articles absent or not granted)', { component: 'keystone', error: e instanceof Error ? e.message : String(e) });
    return null;
  }
}

/**
 * Every part of the technical reference, by reference (delivery 3: the table `parts`, Keystone's mirror until the parts'
 * switch-over, Ingenium's afterwards — the P&ID maps its tags to them).
 */
export async function partsByRef(q: Q) {
  const rows = await q.select().from(parts);
  return new Map(rows.map((p) => [p.ref, { ref: p.ref, name: p.name, revision: p.revision, status: p.status as PartStatus }]));
}

