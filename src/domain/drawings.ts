// Drawings of the PDM / 3DEXPERIENCE vault (delivery 2, lot 2c; docs/spec/04 § 2, ING-09): a read-only mirror of the vault
// (number, title, revision, state, linked part, project, ECO), written only by its connectors — Keystone's transfer view
// keystone.pub_reprise_plans until the drawings' switch-over (one source per object, docs/spec/06), then Ingenium's PDM connector,
// simulated until the IT department validates the real one (Norma § 9: no data leaves the internal server). Pure: vocabularies,
// formats, the plan of a vault synchronisation (new, revised, absent drawings) and of the transfer, filters and indicators.
import type { Gap, Refusal } from './transfer';
import { isPartRef } from './pid';
import { isRevision } from './register';
import { isProjectCode } from './vocab';

export const DRAWING_STATES = ['wip', 'under_review', 'released', 'obsolete'] as const;
export type DrawingState = (typeof DRAWING_STATES)[number];
export const DRAWING_STATE_LABEL: Record<DrawingState, string> = { wip: 'Work in progress', under_review: 'Under review', released: 'Released', obsolete: 'Obsolete' };
export const isDrawingState = (v: unknown): v is DrawingState => typeof v === 'string' && (DRAWING_STATES as readonly string[]).includes(v);

/**
 * Where a drawing row comes from: Keystone's mirror (keystone | simulation) until the switch-over, then the PDM connector
 * (pdm: the real vault; pdm_simulation: the simulated vault of the demonstration and of the beta, ING-09).
 */
export const DRAWING_SOURCES = ['keystone', 'simulation', 'pdm', 'pdm_simulation'] as const;
export type DrawingSource = (typeof DRAWING_SOURCES)[number];
export const HELD_DRAWING_SOURCES = ['pdm', 'pdm_simulation'] as const;

/** Files kept in the vault for a drawing (shown; Ingenium keeps no file). */
export const DRAWING_FILE_FORMATS = ['SLDDRW', 'SLDPRT', 'SLDASM', 'PDF', 'DXF', 'DWG', 'STEP'] as const;
export type DrawingFileFormat = (typeof DRAWING_FILE_FORMATS)[number];

export const DRAWING_FORMATS = {
  /**
   * Number of a drawing of the vault: the document number of the register, with a last segment of one character admitted and up
   * to four segments (`DWG-MC-0031-2`, a sheet of a drawing in Keystone's vault). Business identifier: never changed at the transfer.
   */
  number: '^[A-Z][A-Z0-9]{1,5}(-[A-Z0-9]{1,8}){1,4}$',
  /** ECO of Vigie that drove the revision (ECO-2026-014). */
  eco: '^ECO-[0-9]{4}-[0-9]{3,4}$',
  /** Identifier of the document in the vault. */
  pdmId: '^[A-Za-z0-9][A-Za-z0-9:._-]{0,63}$',
} as const;
export const isDrawingNumber = (v: unknown): v is string => typeof v === 'string' && new RegExp(DRAWING_FORMATS.number).test(v);
export const isEco = (v: unknown): v is string => typeof v === 'string' && new RegExp(DRAWING_FORMATS.eco).test(v);

/** Modes of the PDM connector (INGENIUM_PDM): off, or the simulated vault until the IT department validates the real one. */
export const PDM_MODES = ['off', 'simulation'] as const;
export type PdmMode = (typeof PDM_MODES)[number];
export const PDM_SYNC_OUTCOMES = ['ok', 'unavailable'] as const;

/** A drawing as the vault (or Keystone's transfer view) gives it. */
export interface VaultDrawing {
  number: string;
  title: string;
  projectCode: string | null;
  partRef: string | null;
  revision: string;
  state: DrawingState;
  vaultPath: string;
  checkedInByName: string;
  checkedInOn: string;
  ecoNumber: string | null;
  formats: DrawingFileFormat[];
  pdmId: string | null;
}

/** A drawing of the mirror, as compared with the vault. */
export interface MirrorDrawing extends VaultDrawing { inVault: boolean }

export interface VaultSyncPlan {
  created: VaultDrawing[];
  /** Drawings whose revision, state or data changed; `revised` when a new revision or state is to be added to its history. */
  updated: { drawing: VaultDrawing; revised: boolean }[];
  /** Drawings of the mirror no longer in the vault (kept, marked absent: never deleted). */
  absent: string[];
  /** Drawings back in the vault. */
  back: string[];
  unchanged: number;
}

const sameData = (a: VaultDrawing, b: VaultDrawing) =>
  a.title === b.title && a.projectCode === b.projectCode && a.partRef === b.partRef && a.vaultPath === b.vaultPath && a.checkedInByName === b.checkedInByName
  && a.checkedInOn === b.checkedInOn && a.ecoNumber === b.ecoNumber && a.pdmId === b.pdmId && a.formats.join() === b.formats.join();

/** The plan of a synchronisation of the mirror with the vault: what is created, updated (and revised), absent, back. */
export function planVaultSync(mirror: readonly MirrorDrawing[], vault: readonly VaultDrawing[]): VaultSyncPlan {
  const byNumber = new Map(mirror.map((m) => [m.number, m]));
  const inVault = new Set(vault.map((v) => v.number));
  const plan: VaultSyncPlan = { created: [], updated: [], absent: [], back: [], unchanged: 0 };
  for (const v of vault) {
    const m = byNumber.get(v.number);
    if (!m) { plan.created.push(v); continue; }
    if (!m.inVault) plan.back.push(v.number);
    const revised = m.revision !== v.revision || m.state !== v.state;
    if (revised || !sameData(m, v)) plan.updated.push({ drawing: v, revised });
    else if (m.inVault) plan.unchanged++;
  }
  for (const m of mirror) if (m.inVault && !inVault.has(m.number)) plan.absent.push(m.number);
  return plan;
}

// ── Transfer from Keystone (keystone.pub_reprise_plans, request DI-K2) ───────────────────────────────────────────────

/** Natures of the rows of keystone.pub_reprise_plans: a drawing, and a past revision of a drawing. */
export const DRAWING_NATURES = ['plan', 'revision'] as const;
export interface DrawingRevisionRec { number: string; revision: string; state: DrawingState; checkedInOn: string | null; ecoNumber: string | null }
export interface DrawingsRecords { drawings: (VaultDrawing & { keystoneId: string | null })[]; revisions: DrawingRevisionRec[] }
export interface DrawingsPlan { records: DrawingsRecords; counts: Record<string, number>; refusals: Refusal[]; gaps: Gap[] }
export const DRAWING_TRANSFER_REASONS = ['Unknown drawing'] as const;

const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);
const day = (v: unknown): string | null => {
  const s = typeof v === 'string' ? v.slice(0, 10) : null;
  return s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) ? s : null;
};
/** Keystone's state labels (« Released », « WIP », « Under review », « Obsolete ») or Ingenium's codes. */
export function drawingStateOf(v: unknown): DrawingState | null {
  const s = typeof v === 'string' ? v.trim().toLowerCase().replace(/\s+/g, '_') : '';
  return isDrawingState(s) ? s : ({ diffuse: 'released', en_cours: 'wip', en_revue: 'under_review' } as Record<string, DrawingState>)[s] ?? null;
}
export function formatsOf(v: unknown): DrawingFileFormat[] | null {
  const list = Array.isArray(v) ? v : typeof v === 'string' ? v.split(/[·,;/]/) : [];
  const out = list.map((x) => (typeof x === 'string' ? x.trim().toUpperCase() : '')).filter(Boolean);
  return out.every((f) => (DRAWING_FILE_FORMATS as readonly string[]).includes(f)) ? [...new Set(out)] as DrawingFileFormat[] : null;
}

/** A drawing read from an outside row (the transfer view or the vault), else null with nothing guessed. */
export function vaultDrawingOf(d: Record<string, unknown>, projectCode: unknown): VaultDrawing | null {
  const number = str(d.numero)?.toUpperCase() ?? null;
  const title = str(d.titre);
  const revision = str(d.revision)?.toUpperCase() ?? null;
  const state = drawingStateOf(d.etat);
  const vaultPath = str(d.chemin);
  const by = str(d.depose_par);
  const on = day(d.depose_le);
  const part = str(d.article)?.toUpperCase() ?? null;
  const eco = str(d.eco);
  const formats = formatsOf(d.formats ?? []);
  const project = str(projectCode);
  const pdmId = str(d.pdm_id);
  if (!number || !isDrawingNumber(number) || !title || !revision || !isRevision(revision) || !state || !vaultPath || !by || !on || !formats) return null;
  if ((part && !isPartRef(part)) || (eco && !isEco(eco)) || (project && !isProjectCode(project)) || (pdmId && !new RegExp(DRAWING_FORMATS.pdmId).test(pdmId))) return null;
  return { number, title: title.slice(0, 200), projectCode: project, partRef: part, revision, state, vaultPath: vaultPath.slice(0, 200), checkedInByName: by.slice(0, 120), checkedInOn: on, ecoNumber: eco, formats, pdmId };
}

/**
 * The plan of the transfer of the drawings: every row of the view parsed, refused with a reason when it cannot be imported
 * (unknown nature, project not published by Keystone, a value outside its format, a duplicate, a revision of an unknown drawing).
 */
export function planDrawingsTransfer(rows: readonly Record<string, unknown>[], projects: ReadonlySet<string>): DrawingsPlan {
  const records: DrawingsRecords = { drawings: [], revisions: [] };
  const refusals: Refusal[] = [];
  const counts: Record<string, number> = { read: rows.length };
  const refuse = (nature: string, key: string, reason: string) => refusals.push({ nature, key, reason });
  const seen = new Set<string>();
  const ordered = [...rows].sort((a, b) => (a.nature === 'plan' ? 0 : 1) - (b.nature === 'plan' ? 0 : 1));
  for (const r of ordered) {
    const nature = typeof r.nature === 'string' ? r.nature : '';
    const d = (r.donnees && typeof r.donnees === 'object' ? r.donnees : {}) as Record<string, unknown>;
    const key = String(d.numero ?? d.plan ?? r.keystone_id ?? '—');
    if (!(DRAWING_NATURES as readonly string[]).includes(nature)) { refuse(nature || '—', key, 'Unknown nature'); continue; }
    if (nature === 'plan') {
      if (r.projet_code != null && r.projet_code !== '' && !projects.has(String(r.projet_code))) { refuse(nature, key, 'Project not published by Keystone'); continue; }
      const v = vaultDrawingOf(d, r.projet_code);
      if (!v) { refuse(nature, key, 'A value is outside its format'); continue; }
      if (seen.has(v.number)) { refuse(nature, key, 'Duplicate'); continue; }
      seen.add(v.number);
      records.drawings.push({ ...v, keystoneId: str(r.keystone_id) });
      if (!v.projectCode) counts.without_project = (counts.without_project ?? 0) + 1;
      counts.plan = (counts.plan ?? 0) + 1;
    } else {
      const number = str(d.plan)?.toUpperCase() ?? '';
      if (!seen.has(number)) { refuse(nature, key, 'Unknown drawing'); continue; }
      const revision = str(d.revision)?.toUpperCase() ?? '';
      const state = drawingStateOf(d.etat ?? 'obsolete');
      const eco = str(d.eco);
      if (!isRevision(revision) || !state || (eco && !isEco(eco))) { refuse(nature, `${number} ${revision}`, 'A value is outside its format'); continue; }
      records.revisions.push({ number, revision, state, checkedInOn: day(d.depose_le), ecoNumber: eco });
      counts.revision = (counts.revision ?? 0) + 1;
    }
  }
  counts.refused = refusals.length;
  return { records, counts, refusals, gaps: [] };
}

// ── Screen ────────────────────────────────────────────────────────────────────────────────────────────────────────

export interface DrawingLike { number: string; title: string; partRef: string | null; projectCode: string | null; state: DrawingState; inVault: boolean }

/** Rows matching the state filter (null = all) and the search (number, title, part, project; case-insensitive). */
export function filterDrawings<D extends DrawingLike>(rows: readonly D[], state: DrawingState | null, q: string): D[] {
  const needle = q.trim().toLowerCase();
  return rows.filter((d) => (!state || d.state === state) && (!needle || `${d.number} ${d.title} ${d.partRef ?? ''} ${d.projectCode ?? ''}`.toLowerCase().includes(needle)));
}

/** Indicators: drawings in the vault, released, being worked or reviewed, obsolete, linked to a part, absent from the vault. */
export function drawingCounts(rows: readonly DrawingLike[]) {
  const live = rows.filter((d) => d.inVault);
  return {
    inVault: live.length, released: live.filter((d) => d.state === 'released').length,
    inProgress: live.filter((d) => d.state === 'wip' || d.state === 'under_review').length, obsolete: live.filter((d) => d.state === 'obsolete').length,
    linked: live.filter((d) => d.partRef).length, absent: rows.length - live.length,
  };
}

/** Refusals of the Server Functions of the drawings (EN source strings). */
export const DRAWING_REFUSALS = {
  off: 'The PDM connector is off (INGENIUM_PDM=off)',
  held: 'Held in Keystone until the drawings’ switch-over: Keystone’s PDM mirror is the source',
} as const;
