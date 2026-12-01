import 'server-only';
// Keystone's engineering pack, interfaces and CE files (delivery 4; docs/spec/06, ING-26). Read in the temporary transfer views
// keystone.pub_reprise_pack, pub_reprise_interfaces and pub_reprise_ce (requests DI-K2, DI-M2; mode `views`) or the
// demonstration's simulation (./delivery4-demo.ts): until an object's switch-over the connector rewrites its mirror rows (source
// keystone | simulation) on each read and every write in Ingenium refuses; the switch-over is a transfer run applied once (dry
// run first), after which Ingenium is the object's only writer and Keystone's view is never read again. Never writes to Keystone.
import { and, inArray, sql } from 'drizzle-orm';
import { planCeTransfer, type CePlan } from '@/domain/ce';
import { planInterfacesTransfer, type InterfacesPlan } from '@/domain/interfaces';
import { planPackTransfer, type PackPlan } from '@/domain/pack';
import type { Refusal } from '@/domain/transfer';
import type { ConnectorMode } from '@/domain/vocab';
import { writeAudit } from '@/server/db/helpers';
import {
  ceFileItems, ceFiles, ceRequirements, interfacePoints, interfaces, objectSwitchovers, packDocumentTypes, packEquipments, packTemplates, projectMirror, transferRuns,
} from '@/server/db/schema';
import type { DB, Tx } from '@/server/db/types';
import { log } from '@/server/log';
import { simulatedKeystoneCe, simulatedKeystoneInterfaces, simulatedKeystonePack } from './delivery4-demo';
import { projectEquipments } from './equipments';
import { switchoverOf } from './register';

export type D4Object = 'pack' | 'interfaces' | 'ce';
type Q = DB | Tx;
type Source = 'keystone' | 'simulation';
const MIRRORED = ['keystone', 'simulation'];

export const D4_VIEWS: Record<D4Object, string> = { pack: 'keystone.pub_reprise_pack', interfaces: 'keystone.pub_reprise_interfaces', ce: 'keystone.pub_reprise_ce' };
const LABEL: Record<D4Object, string> = { pack: 'Engineering pack', interfaces: 'Interfaces', ce: 'CE technical file' };
export const D4_ALREADY: Record<D4Object, string> = {
  pack: 'The engineering pack is already held by Ingenium', interfaces: 'The interfaces are already held by Ingenium', ce: 'The CE files are already held by Ingenium',
};
export const D4_UNREADABLE: Record<D4Object, string> = {
  pack: 'Transfer view of Keystone not readable (keystone.pub_reprise_pack: requests DI-K2, DI-M2)',
  interfaces: 'Transfer view of Keystone not readable (keystone.pub_reprise_interfaces: requests DI-K2, DI-M2)',
  ce: 'Transfer view of Keystone not readable (keystone.pub_reprise_ce: requests DI-K2, DI-M2)',
};

async function readRows(q: Q, object: D4Object, mode: Exclude<ConnectorMode, 'off'>, today: string): Promise<Record<string, unknown>[]> {
  if (mode === 'simulation') return object === 'pack' ? simulatedKeystonePack() : object === 'interfaces' ? simulatedKeystoneInterfaces(today) : simulatedKeystoneCe(today);
  const r = await q.execute(sql.raw(`select nature, projet_code, keystone_id, donnees from ${D4_VIEWS[object]}`));
  return r.rows as Record<string, unknown>[];
}

type AnyPlan = { counts: Record<string, number>; refusals: Refusal[]; gaps: Refusal[] };
async function planOf(q: Q, object: D4Object, rows: Record<string, unknown>[]): Promise<PackPlan | InterfacesPlan | CePlan> {
  const projects = new Set((await q.select({ code: projectMirror.code }).from(projectMirror)).map((p) => p.code));
  return object === 'pack' ? planPackTransfer(rows, projects) : object === 'interfaces' ? planInterfacesTransfer(rows, projects, await projectEquipments(q)) : planCeTransfer(rows, projects);
}

/** Replaces the mirror rows of the pack with `plan.records` (caller's transaction). */
async function writePack(tx: Tx, plan: PackPlan, source: Source, at: Date, importedAt: Date | null, replace = true) {
  if (replace) {
    await tx.delete(packTemplates).where(inArray(packTemplates.source, MIRRORED));
    await tx.delete(packEquipments).where(inArray(packEquipments.source, MIRRORED));
    await tx.delete(packDocumentTypes).where(inArray(packDocumentTypes.source, MIRRORED));
  }
  for (const t of plan.records.templates)
    await tx.insert(packTemplates).values({ machineType: t.machineType, family: t.family, weight: t.weight, minExpected: t.minExpected, source, keystoneId: t.keystoneId, importedAt, createdAt: at, updatedAt: at }).onConflictDoNothing();
  for (const e of plan.records.equipments)
    await tx.insert(packEquipments).values({ projectCode: e.projectCode, equipmentRef: e.equipmentRef, machineType: e.machineType, position: e.position, source, keystoneId: e.keystoneId, importedAt, createdAt: at, updatedAt: at }).onConflictDoNothing();
  for (const d of plan.records.documentTypes)
    await tx.insert(packDocumentTypes).values({ codexType: d.codexType, family: d.family, source: importedAt ? 'ingenium' : source, createdAt: at, updatedAt: at }).onConflictDoNothing();
}

async function writeInterfaces(tx: Tx, plan: InterfacesPlan, source: Source, at: Date, importedAt: Date | null, replace = true) {
  const mirrored = await tx.select({ id: interfaces.id }).from(interfaces).where(inArray(interfaces.source, MIRRORED));
  const ids = mirrored.map((m) => m.id);
  if (ids.length && replace) {
    await tx.delete(interfacePoints).where(inArray(interfacePoints.interfaceId, ids));
    await tx.delete(interfaces).where(inArray(interfaces.id, ids));
  }
  const idOf = new Map<string, string>();
  for (const i of plan.records.interfaces) {
    const [row] = await tx.insert(interfaces).values({
      projectCode: i.projectCode, number: i.number, title: i.title, side: i.side, otherParty: i.otherParty, dataExpected: i.dataExpected, neededBy: i.neededBy,
      receivedOn: i.receivedOn, status: i.status, ownerName: i.ownerName, ownerEmail: i.ownerEmail, equipmentRef: i.equipmentRef, deliverables: i.deliverables,
      reason: i.status === 'cancelled' ? 'Annulée dans Keystone' : null, source, keystoneId: i.keystoneId, importedAt, createdAt: at, updatedAt: at,
    }).onConflictDoNothing().returning({ id: interfaces.id });
    if (row) idOf.set(`${i.projectCode} ${i.number}`, row.id);
  }
  for (const p of plan.records.points) {
    const interfaceId = idOf.get(`${p.projectCode} ${p.number}`);
    if (!interfaceId) continue;
    const closed = !!p.closedOn && !!p.answer;
    await tx.insert(interfacePoints).values({
      interfaceId, text: p.text, raisedOn: p.raisedOn, raisedByName: p.raisedByName, answer: closed ? p.answer : null, closedOn: closed ? p.closedOn : null,
      closedByName: closed ? 'Keystone' : null, createdAt: at,
    });
  }
}

async function writeCe(tx: Tx, plan: CePlan, source: Source, at: Date, importedAt: Date | null, replace = true) {
  const mirrored = await tx.select({ id: ceFiles.id }).from(ceFiles).where(inArray(ceFiles.source, MIRRORED));
  const ids = mirrored.map((m) => m.id);
  if (ids.length && replace) {
    await tx.delete(ceFileItems).where(inArray(ceFileItems.fileId, ids));
    await tx.delete(ceFiles).where(inArray(ceFiles.id, ids));
  }
  if (importedAt) {
    const [{ n }] = await tx.select({ n: sql<number>`coalesce(max(${ceRequirements.position}), 0)::int` }).from(ceRequirements);
    let position = n;
    for (const r of plan.records.requirements)
      await tx.insert(ceRequirements).values({ kind: r.kind, code: r.code, title: r.title, position: ++position, createdAt: at, updatedAt: at }).onConflictDoNothing();
  }
  for (const f of plan.records.files) {
    const [row] = await tx.insert(ceFiles).values({
      projectCode: f.projectCode, equipmentRef: f.equipmentRef, regime: f.regime, category: f.category, route: f.route, standards: f.standards,
      riskAssessmentRef: f.riskAssessmentRef, instructionsRef: f.instructionsRef, declarationRef: f.declarationRef, declarationSignatory: f.declarationSignatory,
      declarationOn: f.declarationRef ? f.declarationOn : null, ceMarkingOn: f.declarationRef && f.declarationOn ? f.ceMarkingOn : null, placedOnMarketOn: f.placedOnMarketOn,
      source, keystoneId: f.keystoneId, importedAt, createdAt: at, updatedAt: at,
    }).onConflictDoNothing().returning({ id: ceFiles.id });
    if (!row) continue;
    for (const i of f.items)
      await tx.insert(ceFileItems).values({ fileId: row.id, kind: i.kind, code: i.code, status: i.status, codexRef: i.codexRef, deliverable: i.deliverable, keystoneDeliverable: i.keystoneDeliverable, updatedByName: 'Keystone', createdAt: at, updatedAt: at });
  }
}

async function writeMirror(tx: Tx, object: D4Object, plan: AnyPlan, source: Source, at: Date, importedAt: Date | null, replace = true) {
  if (object === 'pack') return writePack(tx, plan as PackPlan, source, at, importedAt, replace);
  if (object === 'interfaces') return writeInterfaces(tx, plan as InterfacesPlan, source, at, importedAt, replace);
  return writeCe(tx, plan as CePlan, source, at, importedAt, replace);
}

/**
 * The demonstration top-up (IN-S09): inserts the records of `plan` an object held by Ingenium does not have yet — a pack row, an
 * interface or a CE file already there is left as it is (each insert does nothing on conflict); never deletes or changes a row.
 */
export async function topUpDelivery4Tx(tx: Tx, object: D4Object, plan: AnyPlan, at: Date): Promise<void> {
  await writeMirror(tx, object, plan, 'simulation', at, at, false);
}

/** Refreshes Keystone's mirror of the pack, the interfaces and the CE files while Keystone holds them. Never throws. */
export async function refreshDelivery4Mirrors(db: DB, opts: { mode: Exclude<ConnectorMode, 'off'>; today: string; now?: Date }): Promise<void> {
  for (const object of ['pack', 'interfaces', 'ce'] as const) {
    if (await switchoverOf(db, object)) continue;
    try {
      const rows = await readRows(db, object, opts.mode, opts.today);
      const at = opts.now ?? new Date();
      await db.transaction(async (tx) => writeMirror(tx, object, await planOf(tx, object, rows), opts.mode === 'views' ? 'keystone' : 'simulation', at, null));
    } catch (e) {
      log.info(`Keystone ${object} not read (transfer view absent or not granted)`, { component: 'keystone', error: e instanceof Error ? e.message : String(e) });
    }
  }
}

export interface D4TransferResult { ok: boolean; error?: string; plan?: AnyPlan; runId?: string }

/** A transfer run: a dry run (journalled, nothing changed) or the one import that switches the object over to Ingenium. */
export async function transferDelivery4(db: DB, object: D4Object, opts: {
  mode: ConnectorMode; apply: boolean; today: string; now?: Date; actor: { userId: string | null; name: string; role: string | null }; afterApply?: (tx: Tx) => Promise<void>;
}): Promise<D4TransferResult> {
  if (opts.mode === 'off') return { ok: false, error: 'The Keystone connector is off (INGENIUM_KEYSTONE=off)' };
  if (await switchoverOf(db, object)) return { ok: false, error: D4_ALREADY[object] };
  let rows: Record<string, unknown>[];
  try {
    rows = await readRows(db, object, opts.mode, opts.today);
  } catch (e) {
    log.warn(`Keystone ${object} not read`, { component: 'keystone', error: e instanceof Error ? e.message : String(e) });
    return { ok: false, error: D4_UNREADABLE[object] };
  }
  return db.transaction((tx) => runDelivery4TransferTx(tx, object, { rows, source: opts.mode === 'views' ? 'keystone' : 'simulation', apply: opts.apply, actor: opts.actor, at: opts.now ?? new Date(), afterApply: opts.afterApply }));
}

/** The transfer run itself, in the caller's transaction (also used by the demonstration seed). */
export async function runDelivery4TransferTx(tx: Tx, object: D4Object, opts: {
  rows: Record<string, unknown>[]; source: Source; apply: boolean; at: Date; actor: { userId: string | null; name: string; role: string | null }; afterApply?: (tx: Tx) => Promise<void>;
}): Promise<D4TransferResult> {
  if (await switchoverOf(tx, object)) return { ok: false, error: D4_ALREADY[object] };
  const { at, source } = opts;
  const plan = await planOf(tx, object, opts.rows);
  const [run] = await tx.insert(transferRuns).values({
    object, mode: opts.apply ? 'applied' : 'dry_run', source, occurredAt: at, byName: opts.actor.name, byUserId: opts.actor.userId,
    counts: plan.counts, refused: plan.refusals.length, refusals: plan.refusals, gaps: plan.gaps,
  }).returning({ id: transferRuns.id });
  if (opts.apply) {
    await writeMirror(tx, object, plan, source, at, at);
    await tx.insert(objectSwitchovers).values({ object, switchedAt: at, byName: opts.actor.name, transferRunId: run.id });
    await opts.afterApply?.(tx);
  }
  await writeAudit(tx, {
    occurredAt: at, actorName: opts.actor.name, actorUserId: opts.actor.userId, actorRole: opts.actor.role, objectRef: LABEL[object], area: 'Transfer',
    change: `${opts.apply ? 'transfer applied: held by Ingenium from now on' : 'dry run'} (${plan.counts.read - plan.counts.refused} rows kept, ${plan.counts.refused} refused, ${plan.gaps.length} gaps)`,
    entityType: 'transfer_run', entityId: run.id, after: plan.counts,
  });
  return { ok: true, plan, runId: run.id };
}

/** Rows mirrored from Keystone, per object (shown before the switch-over). */
export async function mirroredDelivery4Counts(q: Q): Promise<Record<D4Object, number>> {
  const count = async (table: typeof packEquipments | typeof interfaces | typeof ceFiles) => {
    const [r] = await q.select({ n: sql<number>`count(*)::int` }).from(table).where(and(inArray(table.source, MIRRORED)));
    return r.n;
  };
  return { pack: await count(packEquipments), interfaces: await count(interfaces), ce: await count(ceFiles) };
}
