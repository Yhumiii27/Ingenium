import 'server-only';
// The equipments of Keystone's projects (delivery 3; R-185 of Keystone: a project supplies several machines of different types and
// quantities). Read in keystone.pub_equipements_projet (request DI-K3: projet_code, ref, type_machine, quantite, libelle, position,
// code_catalogue, maj_le) in mode `views`, or in the demonstration's simulation. Written only here (equipment_mirror), rewritten on
// each read of Keystone; a view that cannot be read is a state: the mirror keeps its rows (the BOM then shows « common to the
// project » only for a project Keystone has not described). Never writes to Keystone.
import { asc, sql } from 'drizzle-orm';
import { BOM_FORMATS, isEquipmentRef } from '@/domain/bom';
import { projectEquipmentsOf, type ProjectEquipments } from '@/domain/transfer';
import type { ConnectorMode } from '@/domain/vocab';
import { equipmentMirror, projectMirror } from '@/server/db/schema';
import type { DB, Tx } from '@/server/db/types';
import { log } from '@/server/log';

export const EQUIPMENTS_VIEW = 'keystone.pub_equipements_projet';

export interface MirrorEquipment { projectCode: string; ref: string; machineTypeCode: string | null; quantity: number; label: string | null; position: number; catalogueCode: string | null }

/**
 * Keystone's demonstration equipments (fictitious): HLT-026 supplies a transfer unit and two hoisting winches, NDC-031 an
 * electrical room, FTU-052 (confidential) its climatic test bench. Catalogue codes are those of the simulated sold configurations of Modulus.
 */
export const KEYSTONE_DEMO_EQUIPMENTS: readonly Record<string, unknown>[] = [
  { projet_code: 'HLT-026', ref: 'EQ-01', type_machine: 'UPR', quantite: 1, libelle: 'Unité de transfert du terminal', position: 0, code_catalogue: 'UPR-40' },
  { projet_code: 'HLT-026', ref: 'EQ-02', type_machine: 'TRL', quantite: 2, libelle: 'Treuils de levage 25 t · quai 4', position: 1, code_catalogue: 'TRL-25T' },
  { projet_code: 'NDC-031', ref: 'EQ-01', type_machine: 'LTE', quantite: 1, libelle: 'Local électrique TGBT', position: 0, code_catalogue: null },
  { projet_code: 'FTU-052', ref: 'EQ-01', type_machine: 'BES', quantite: 1, libelle: 'Banc d’essai climatique des boîtiers télématiques', position: 0, code_catalogue: null },
];

/** A row of keystone.pub_equipements_projet, else null. */
export function equipmentFromKeystone(r: Record<string, unknown>, projects: ReadonlySet<string>): MirrorEquipment | null {
  const s = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null);
  const projectCode = s(r.projet_code);
  const ref = s(r.ref ?? r.reference);
  const qty = Number(r.quantite ?? 1);
  const pos = Number(r.position ?? 0);
  const cat = s(r.code_catalogue);
  if (!projectCode || !projects.has(projectCode) || !isEquipmentRef(ref) || !Number.isInteger(qty) || qty < 1 || qty > 999 || !Number.isInteger(pos) || pos < 0 || pos > 999) return null;
  return {
    projectCode, ref, machineTypeCode: s(r.type_machine), quantity: qty, label: s(r.libelle), position: pos,
    catalogueCode: cat && new RegExp(BOM_FORMATS.machine).test(cat) ? cat : null,
  };
}

/** Rewrites the mirror of the equipments with the rows read (caller's transaction). */
export async function writeEquipments(tx: Tx, raw: readonly Record<string, unknown>[], source: 'keystone' | 'simulation', at: Date): Promise<number> {
  const projects = new Set((await tx.select({ code: projectMirror.code }).from(projectMirror)).map((p) => p.code));
  const rows = [...new Map(raw.map((r) => equipmentFromKeystone(r, projects)).filter((e): e is MirrorEquipment => !!e).map((e) => [`${e.projectCode} ${e.ref}`, e])).values()];
  await tx.delete(equipmentMirror);
  for (const e of rows) await tx.insert(equipmentMirror).values({ ...e, source, syncedAt: at });
  return rows.length;
}

/** Reads the equipments and rewrites the mirror. Never throws; null when the view cannot be read. */
export async function refreshEquipments(db: DB, opts: { mode: Exclude<ConnectorMode, 'off'>; now?: Date }): Promise<number | null> {
  try {
    const raw = opts.mode === 'simulation' ? KEYSTONE_DEMO_EQUIPMENTS : ((await db.execute(sql.raw(`select * from ${EQUIPMENTS_VIEW}`))).rows as Record<string, unknown>[]);
    const at = opts.now ?? new Date();
    return await db.transaction((tx) => writeEquipments(tx, raw, opts.mode === 'views' ? 'keystone' : 'simulation', at));
  } catch (e) {
    log.info('Keystone equipments not read (keystone.pub_equipements_projet absent or not granted, DI-K3)', { component: 'keystone', error: e instanceof Error ? e.message : String(e) });
    return null;
  }
}

/** The equipments of each project in the mirror (project code → refs, by position): to attach the lines Keystone gives without one. */
export async function projectEquipments(q: DB | Tx): Promise<ProjectEquipments> {
  const rows = await q.select({ projectCode: equipmentMirror.projectCode, ref: equipmentMirror.ref }).from(equipmentMirror).orderBy(asc(equipmentMirror.projectCode), asc(equipmentMirror.position), asc(equipmentMirror.ref));
  return projectEquipmentsOf(rows);
}
