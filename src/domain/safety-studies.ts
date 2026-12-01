// Process safety studies of Vigie shown on the project and its CE file (ING-14, default: the studies stay in Vigie; Ingenium
// reads them). Read in vigie.pub_etudes_securite (contract of Vigie's docs/specs/etudes-securite.md § 6) — one row per study,
// cancelled ones included. Pure: the labels of Vigie's codes and the parsing of a row (nothing guessed).
import { isProjectCode } from './vocab';

export const STUDY_TYPES = ['hazid', 'hazop', 'amdec', 'controle_chantier', 'pssr', 'rspdi', 'aspd'] as const;
export const STUDY_TYPE_LABEL: Record<string, string> = {
  hazid: 'HazID', hazop: 'HazOp', amdec: 'FMEA', controle_chantier: 'Site check', pssr: 'PSSR', rspdi: 'RSPDI', aspd: 'ASPD audit',
};
export const STUDY_STATUS_LABEL: Record<string, string> = { planifiee: 'Planned', realisee: 'Held', validee: 'Validated', annulee: 'Cancelled' };

export interface SafetyStudy {
  ref: string; projectCode: string | null; milestone: string; type: string; status: string; sessionOn: string | null; concludedOn: string | null;
  conclusion: string | null; facilitator: string | null; reportRef: string | null; recommendations: number; openRecommendations: number;
  lateRecommendations: number; blockingReserves: number; link: string | null;
}

const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);
const day = (v: unknown): string | null => (v instanceof Date ? v.toISOString().slice(0, 10) : typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : null);
const int = (v: unknown) => (Number.isFinite(Number(v)) ? Math.max(0, Math.trunc(Number(v))) : 0);

/** A row of vigie.pub_etudes_securite, else null. */
export function studyOf(r: Record<string, unknown>): SafetyStudy | null {
  const ref = str(r.etude_ref), type = str(r.type), status = str(r.statut), milestone = str(r.jalon);
  const project = str(r.projet_code);
  if (!ref || !type || !status || !milestone || (project && !isProjectCode(project))) return null;
  return {
    ref, projectCode: project, milestone, type, status, sessionOn: day(r.seance_le), concludedOn: day(r.conclue_le), conclusion: str(r.conclusion),
    facilitator: str(r.animateur), reportRef: str(r.rapport_ref), recommendations: int(r.recommandations), openRecommendations: int(r.recommandations_ouvertes),
    lateRecommendations: int(r.recommandations_en_retard), blockingReserves: int(r.reserves_bloquantes), link: str(r.lien),
  };
}

export const studyTypeLabel = (type: string) => STUDY_TYPE_LABEL[type] ?? type;
export const studyStatusLabel = (status: string) => STUDY_STATUS_LABEL[status] ?? status;
