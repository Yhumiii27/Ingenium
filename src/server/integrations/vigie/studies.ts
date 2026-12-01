import 'server-only';
// Vigie connector, reading side (delivery 4; ING-14, default: the process safety studies stay in Vigie, Ingenium reads them and
// shows them on the project and on its CE file). vigie.pub_etudes_securite (Vigie's contract, docs/specs/etudes-securite.md § 6)
// read at display time (mode `views` of INGENIUM_VIGIE, once Matrix grants the reading to ingenium_app — DI-M1), or the
// demonstration's simulation. A source that cannot be read is a state (« Vigie unavailable »), never a page error. Deep links:
// the view's `lien` prefixed with NEXT_PUBLIC_VIGIE_URL. Never writes to Vigie.
import { sql } from 'drizzle-orm';
import { studyOf, type SafetyStudy } from '@/domain/safety-studies';
import type { ConnectorMode } from '@/domain/vocab';
import type { DB, Tx } from '@/server/db/types';
import { log } from '@/server/log';
import { addDays } from '@norma/charte/ds/task-rules';

export const VIGIE_STUDIES_VIEW = 'vigie.pub_etudes_securite';
export type StudiesSource = 'off' | 'vigie' | 'simulation' | 'unavailable';

/** vigie.pub_etudes_securite as simulated in the demonstration (fictitious studies of HLT-026 and of the confidential RDP-072). */
export function simulatedVigieStudies(today: string): Record<string, unknown>[] {
  const d = (n: number) => addDays(today, n);
  const row = (etude_ref: string, projet_code: string, jalon: string, type: string, statut: string, extra: Record<string, unknown> = {}) => ({
    etude_ref, capex_code: null, projet_code, jalon, type, statut, seance_le: null, conclue_le: null, conclusion: null, animateur: 'Animateur QHSE (Vigie)',
    rapport_ref: null, recommandations: 0, recommandations_ouvertes: 0, recommandations_en_retard: 0, reserves_bloquantes: 0, lien: `/risques?vue=etudes&etude=${etude_ref}`,
    maj_le: d(-1), ...extra,
  });
  return [
    row('ES-014', 'HLT-026', 'HS3', 'hazop', 'validee', { seance_le: d(-30), conclue_le: d(-21), conclusion: 'Validée avec réserves', rapport_ref: 'RPT-HLT-041', recommandations: 6, recommandations_ouvertes: 2, recommandations_en_retard: 1, reserves_bloquantes: 1 }),
    row('ES-015', 'HLT-026', 'HS3', 'amdec', 'planifiee', { seance_le: d(12) }),
    row('ES-021', 'RDP-072', 'HS2', 'hazid', 'realisee', { seance_le: d(-5), recommandations: 3, recommandations_ouvertes: 3 }),
  ];
}

/** The studies of some projects in Vigie (never throws). */
export async function vigieStudies(q: DB | Tx, projectCodes: readonly string[], mode: ConnectorMode, today: string): Promise<{ source: StudiesSource; studies: SafetyStudy[] }> {
  if (mode === 'off') return { source: 'off', studies: [] };
  const wanted = new Set(projectCodes);
  if (mode === 'simulation') return { source: 'simulation', studies: simulatedVigieStudies(today).map(studyOf).filter((s): s is SafetyStudy => !!s && !!s.projectCode && wanted.has(s.projectCode)) };
  try {
    const r = await q.execute(sql`select * from vigie.pub_etudes_securite where projet_code = any(${[...wanted]}::text[]) order by seance_le nulls last, etude_ref`);
    return { source: 'vigie', studies: (r.rows as Record<string, unknown>[]).map(studyOf).filter((s): s is SafetyStudy => !!s) };
  } catch (e) {
    log.info('vigie.pub_etudes_securite not read (view absent or not granted)', { component: 'vigie', error: e instanceof Error ? e.message : String(e) });
    return { source: 'unavailable', studies: [] };
  }
}

/** Deep link to a study in Vigie (the view's path prefixed with NEXT_PUBLIC_VIGIE_URL), else null. */
export function vigieStudyUrl(link: string | null): string | null {
  const base = process.env.NEXT_PUBLIC_VIGIE_URL?.trim();
  return base && link ? `${base.replace(/\/+$/, '')}${link.startsWith('/') ? '' : '/'}${link}` : null;
}
