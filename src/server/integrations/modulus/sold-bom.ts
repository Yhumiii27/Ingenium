import 'server-only';
// The BOM sold in Modulus (delivery 3; ING-08, request DI-O1): Modulus freezes, at the order, the BOM of each line of the sold
// configuration (base BOM of the standard machine and the deltas of its options). Ingenium reads it — never a budget, a cost or a
// price — in modulus.pub_bom_configurations_vendues (mode `views`, shape asked in DI-O1: configuration_ref, version, en_vigueur,
// projet_code, ligne, machine_code, quantite_machines, article, designation, quantite, unite, origine), or in the
// demonstration's simulation, at display time: the gap with the engineering BOM is computed on read, never stored. A view that
// cannot be read is a state (« source unavailable »), never a page error.
import { sql } from 'drizzle-orm';
import { soldRowOf, type SoldBomRow } from '@/domain/bom';
import type { ConnectorMode } from '@/domain/vocab';
import type { DB, Tx } from '@/server/db/types';
import { log } from '@/server/log';

export const SOLD_BOM_VIEW = 'modulus.pub_bom_configurations_vendues';
export type SoldBomSource = 'modulus' | 'simulation' | 'off' | 'unavailable';

/** [configuration, version, in force, line, machine, machines sold, article, designation, quantity for the line, origin] — fictitious. */
const DEMO: readonly [string, number, boolean, number, string, number, string, string, number, string | null][] = [
  ['CFG-2026-014', 1, false, 1, 'UPR-40', 1, 'ART-100200', 'Groupe de pompage P-110', 1, null],
  ['CFG-2026-014', 2, true, 1, 'UPR-40', 1, 'ART-100200', 'Groupe de pompage P-110', 1, null],
  ['CFG-2026-014', 2, true, 1, 'UPR-40', 1, 'ART-100245', 'Tuyauterie d’aspiration DN100', 1, null],
  ['CFG-2026-014', 2, true, 1, 'UPR-40', 1, 'ART-200110', 'Armoire de commande équipée', 1, null],
  ['CFG-2026-014', 2, true, 1, 'UPR-40', 1, 'EL-PLC-S7', 'Automate de sécurité', 1, null],
  ['CFG-2026-014', 2, true, 1, 'UPR-40', 1, 'EL-VFD-200', 'Variateur 200 kW', 1, null],
  ['CFG-2026-014', 2, true, 1, 'UPR-40', 1, 'ART-200140', 'Électrovanne 24 V DC DN50', 2, null],
  ['CFG-2026-014', 2, true, 1, 'UPR-40', 1, 'EL-HMI-10', 'Pupitre opérateur 10″', 1, null],
  ['CFG-2026-014', 2, true, 1, 'UPR-40', 1, 'ART-300010', 'Visserie inox A4', 2, 'OPT-INOX'],
  ['CFG-2026-014', 2, true, 2, 'TRL-25T', 2, 'ART-100302', 'Treuil de levage 25 t', 2, null],
  ['CFG-2026-014', 2, true, 2, 'TRL-25T', 2, 'EL-VFD-200', 'Variateur 200 kW', 2, null],
  ['CFG-2026-014', 2, true, 2, 'TRL-25T', 2, 'ART-100318', 'Garde-corps de passerelle · module 2 m', 6, 'OPT-PASS'],
];

export function simulatedSoldBom(): Record<string, unknown>[] {
  return DEMO.map(([configuration_ref, version, en_vigueur, ligne, machine_code, quantite_machines, article, designation, quantite, origine]) => ({
    configuration_ref, version, en_vigueur, projet_code: 'HLT-026', ligne, machine_code, quantite_machines, article, designation, quantite, unite: 'pc', origine,
  }));
}

/** The sold BOM of a project (every version, the reader keeps the one in force), and where it was read. */
export async function soldBomOf(q: DB | Tx, projectCode: string, mode: ConnectorMode): Promise<{ rows: SoldBomRow[]; source: SoldBomSource }> {
  if (mode === 'off') return { rows: [], source: 'off' };
  try {
    const raw = mode === 'simulation'
      ? simulatedSoldBom()
      : ((await q.execute(sql`select * from ${sql.raw(SOLD_BOM_VIEW)} where projet_code = ${projectCode}`)).rows as Record<string, unknown>[]);
    const rows = raw.map(soldRowOf).filter((r): r is SoldBomRow => !!r && r.projectCode === projectCode);
    return { rows, source: mode === 'simulation' ? 'simulation' : 'modulus' };
  } catch (e) {
    log.info('Modulus sold BOM not read (modulus.pub_bom_configurations_vendues absent or not granted, DI-O1)', { component: 'modulus', error: e instanceof Error ? e.message : String(e) });
    return { rows: [], source: 'unavailable' };
  }
}
