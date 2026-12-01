import 'server-only';
// Vigie connector, reading side: the engineering change orders (ECO). Vigie owns the ECR / ECO (CV-06); a part is marked outdated
// or obsolete only on an ECO released in Vigie (src/domain/parts.ts), so the number typed is checked against
// vigie.pub_ordres_modification (contract D12 v1, Vigie docs/specs/modifications-techniques.md; reading granted to ingenium_app by
// the link of DI-M1). Mode of INGENIUM_VIGIE: `off` = the number's format only (no reading), `simulation` = the fictitious orders of
// the demonstration, `views` = the view, read at the time of the write. A view that cannot be read is a state (« unavailable »),
// never an error: the caller refuses with a reason. Never writes to Vigie.
import { sql } from 'drizzle-orm';
import type { EcoCheck, VigieEco } from '@/domain/parts';
import type { ConnectorMode } from '@/domain/vocab';
import type { DB } from '@/server/db/types';
import { log } from '@/server/log';

export const VIGIE_ECO_VIEW = 'vigie.pub_ordres_modification';

/** vigie.pub_ordres_modification as simulated in the demonstration (fictitious orders, those the demo data cite). */
export const SIMULATED_VIGIE_ECOS: readonly VigieEco[] = [
  { number: 'ECO-2026-009', status: 'released' },
  { number: 'ECO-2026-014', status: 'released' },
  { number: 'ECO-2026-021', status: 'in_approval' },
  { number: 'ECO-2026-031', status: 'in_approval' },
];

/** The ECO `number` as Vigie publishes it, with the source it was read from (never throws). */
export async function vigieEcoCheck(db: DB, number: string, mode: ConnectorMode): Promise<EcoCheck> {
  if (mode === 'off') return { source: 'off', eco: null };
  if (mode === 'simulation') return { source: 'simulation', eco: SIMULATED_VIGIE_ECOS.find((e) => e.number === number) ?? null };
  try {
    const r = (await db.execute(sql`select v.number, v.status from ${sql.raw(VIGIE_ECO_VIEW)} v where v.number = ${number} limit 1`)) as unknown as { rows: { number: unknown; status: unknown }[] };
    const row = r.rows[0];
    return { source: 'vigie', eco: row ? { number: String(row.number), status: String(row.status ?? '') } : null };
  } catch (e) {
    log.info('vigie.pub_ordres_modification not read (view absent or not granted)', { component: 'vigie', error: e instanceof Error ? e.message : String(e) });
    return { source: 'unavailable', eco: null };
  }
}
