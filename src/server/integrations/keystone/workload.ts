import 'server-only';
// The workload of a project by discipline (delivery 3; ING-17, default answer: read only in Ingenium, from keystone.pub_affectations).
// Hours, assignments and the workload plan stay in Keystone and Cursus; Ingenium reads, at display time, the assignments of the
// project still running (`au` from today on: rotations and planning assignments, with their planned hours when Keystone gives
// them) — or the demonstration's simulation — and sums them per discipline. Computed on read, never stored. A view that cannot be
// read is a state (« source unavailable »), never a page error.
import { addDays } from '@norma/charte/ds/task-rules';
import { sql } from 'drizzle-orm';
import { disciplineOfActivity } from '@/domain/keystone';
import type { ConnectorMode, DisciplineCode } from '@/domain/vocab';
import type { DB } from '@/server/db/types';
import { log } from '@/server/log';
import { KEYSTONE_DEMO_ASSIGNMENTS } from './demo';

export interface WorkloadRow { personName: string; activity: string | null; discipline: DisciplineCode | null; from: string | null; to: string | null; plannedHours: number | null }
export type WorkloadSource = 'keystone' | 'simulation' | 'off' | 'unavailable';

const day = (v: unknown) => (v instanceof Date ? v.toISOString().slice(0, 10) : typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : null);

/** The demonstration's assignments of a project: every team member assigned to a task, for the coming weeks, with fictitious hours. */
function simulated(code: string, today: string): Record<string, unknown>[] {
  return KEYSTONE_DEMO_ASSIGNMENTS.filter((a) => a.projet_code === code && a.origine === 'affectation').map((a, i) => ({
    personne_nom: a.personne_nom, activite: a.activite, du: addDays(today, -7 * (i % 3)), au: addDays(today, 21 + 7 * (i % 4)), heures_prevues: 40 + 16 * (i % 5),
  }));
}

export async function workloadOf(db: DB, code: string, mode: ConnectorMode, today: string): Promise<{ rows: WorkloadRow[]; source: WorkloadSource }> {
  if (mode === 'off') return { rows: [], source: 'off' };
  try {
    const raw = mode === 'simulation'
      ? simulated(code, today)
      : ((await db.execute(sql`select personne_nom, activite, du, au, heures_prevues from keystone.pub_affectations where projet_code = ${code} and (au is null or au >= ${today}::date)`)).rows as Record<string, unknown>[]);
    const rows = raw.map((r): WorkloadRow => {
      const activity = typeof r.activite === 'string' && r.activite.trim() ? r.activite.trim() : null;
      const h = r.heures_prevues == null ? null : Number(r.heures_prevues);
      return {
        personName: typeof r.personne_nom === 'string' ? r.personne_nom : '—', activity, discipline: disciplineOfActivity(activity),
        from: day(r.du), to: day(r.au), plannedHours: h != null && Number.isFinite(h) ? h : null,
      };
    });
    return { rows, source: mode === 'simulation' ? 'simulation' : 'keystone' };
  } catch (e) {
    log.info('Keystone assignments not read (keystone.pub_affectations)', { component: 'keystone', error: e instanceof Error ? e.message : String(e) });
    return { rows: [], source: 'unavailable' };
  }
}
