// The CE technical file of each machine a project supplies (delivery 4; docs/spec/01 § 1, ING-11; Keystone's R-160). One file
// per equipment of the project (R-185): regime, Annex I category and conformity route (choice lists only: Ingenium gives no legal
// advice), the assessment of each essential requirement (Annex III headings by number and short title — never the text of the
// Regulation), the headings of the technical file with the Codex reference of the document that holds each (Codex hosts every
// file), and the EU declaration (its Codex reference, signatory, date) and the CE marking. Readiness is computed on read, never
// stored. ING-11 default: the CE file leaves Keystone only once Ingenium's is ready and without delaying anything before the
// Machinery Regulation applies (20 Jan 2027): in production the switch-over is refused until the day after (ING-62).
import { can } from './rights';
import type { Gap, Refusal } from './transfer';
import { isDocumentNumber, type RegisterActor } from './register';
import { isProjectCode } from './vocab';

/** Date of application of Regulation (EU) 2023/1230 (Art. 54). */
export const CE_APPLICATION_DATE = '2027-01-20';
/** First day the CE file may switch over from Keystone in production (ING-11 default, ING-62). */
export const CE_SWITCH_FROM = '2027-01-21';

export const CE_REGIMES = ['machinery', 'partly_completed'] as const;
export type CeRegime = (typeof CE_REGIMES)[number];
export const CE_REGIME_LABEL: Record<CeRegime, string> = { machinery: 'Machinery', partly_completed: 'Partly completed machinery' };
export const CE_CATEGORIES = ['not_listed', 'annex_i_a', 'annex_i_b'] as const;
export type CeCategory = (typeof CE_CATEGORIES)[number];
export const CE_CATEGORY_LABEL: Record<CeCategory, string> = { not_listed: 'Not listed in Annex I', annex_i_a: 'Annex I · Part A', annex_i_b: 'Annex I · Part B' };
export const CE_ROUTES = ['module_a', 'module_b_c', 'module_h', 'module_g'] as const;
export type CeRoute = (typeof CE_ROUTES)[number];
export const CE_ROUTE_LABEL: Record<CeRoute, string> = {
  module_a: 'Internal production control (module A)', module_b_c: 'EU type-examination + conformity to type (modules B + C)',
  module_h: 'Full quality assurance (module H)', module_g: 'Unit verification (module G)',
};

export const CE_KINDS = ['ehsr', 'techfile'] as const;
export type CeKind = (typeof CE_KINDS)[number];
export const CE_KIND_LABEL: Record<CeKind, string> = { ehsr: 'Essential health and safety requirements (Annex III)', techfile: 'Technical file contents (Annex IV)' };
export const isCeKind = (v: unknown): v is CeKind => typeof v === 'string' && (CE_KINDS as readonly string[]).includes(v);

export const EHSR_STATUSES = ['todo', 'applies', 'met', 'na'] as const;
export const TECH_STATUSES = ['todo', 'done', 'na'] as const;
export type CeItemStatus = (typeof EHSR_STATUSES)[number] | (typeof TECH_STATUSES)[number];
export const CE_ITEM_STATUS_LABEL: Record<CeItemStatus, string> = {
  todo: 'Not assessed', applies: 'Applicable · to demonstrate', met: 'Applicable · met', na: 'Not applicable', done: 'Done',
};
export const statusesOf = (kind: CeKind): readonly CeItemStatus[] => (kind === 'ehsr' ? EHSR_STATUSES : TECH_STATUSES);
export const isItemStatus = (kind: CeKind, v: unknown): v is CeItemStatus => typeof v === 'string' && (statusesOf(kind) as readonly string[]).includes(v);

export interface CeRequirementDefault { code: string; title: string }

/** Annex III headings by number and short title only (Keystone's list, to be validated by QHSE against the Official Journal). */
export const DEFAULT_EHSR: readonly CeRequirementDefault[] = [
  { code: '1.1', title: 'General remarks' }, { code: '1.2', title: 'Control systems' }, { code: '1.3', title: 'Protection against mechanical hazards' },
  { code: '1.4', title: 'Required characteristics of guards and protective devices' }, { code: '1.5', title: 'Risks due to other hazards' },
  { code: '1.6', title: 'Maintenance' }, { code: '1.7', title: 'Information' }, { code: '2', title: 'Supplementary requirements for certain categories of machinery' },
  { code: '3', title: 'Mobility of machinery' }, { code: '4', title: 'Lifting operations' }, { code: '5', title: 'Machinery intended for underground work' },
  { code: '6', title: 'Machinery presenting particular hazards due to the lifting of persons' },
];
/** Annex IV (Part A) headings, short titles. */
export const DEFAULT_TECHFILE: readonly CeRequirementDefault[] = [
  { code: 'description', title: 'General description of the machinery and its intended use' },
  { code: 'risk_assessment', title: 'Risk assessment and protective measures' },
  { code: 'drawings', title: 'Design and manufacturing drawings, calculation notes and circuit diagrams' },
  { code: 'explanations', title: 'Descriptions and explanations of the drawings and of the operation' },
  { code: 'standards', title: 'Harmonised standards and technical specifications applied' },
  { code: 'tests', title: 'Test reports and results' },
  { code: 'instructions', title: 'Instructions for use' },
  { code: 'incorporated', title: 'Declarations of incorporated partly completed machinery and products' },
  { code: 'declaration', title: 'Copy of the EU declaration of conformity' },
  { code: 'series', title: 'Measures ensuring the conformity of series production' },
  { code: 'software', title: 'Safety-related software (source code or programming logic)' },
];
export const CE_DEFAULTS: Record<CeKind, readonly CeRequirementDefault[]> = { ehsr: DEFAULT_EHSR, techfile: DEFAULT_TECHFILE };

export const CE_FORMATS = { ehsrCode: '^[0-9]{1,2}(\\.[0-9]{1,2}){0,3}$', techCode: '^[a-z][a-z0-9_]{0,39}$' } as const;

/** A requirement typed in « CE lists »: number (Annex III) or key (Annex IV) and short title. */
export function parseRequirement(kind: unknown, code: unknown, title: unknown): { ok: true; value: { kind: CeKind; code: string; title: string } } | { ok: false; error: string } {
  if (!isCeKind(kind)) return { ok: false, error: 'Unknown list' };
  const c = typeof code === 'string' ? code.trim() : '';
  const tt = typeof title === 'string' ? title.trim() : '';
  if (!new RegExp(kind === 'ehsr' ? CE_FORMATS.ehsrCode : CE_FORMATS.techCode).test(c)) return { ok: false, error: kind === 'ehsr' ? 'A number reads "1.1.9"' : 'A key reads "lowercase_letters"' };
  if (!tt || tt.length > 160) return { ok: false, error: 'Title is required (160 characters at most)' };
  return { ok: true, value: { kind, code: c, title: tt } };
}

// ── Readiness ─────────────────────────────────────────────────────────────────────────────────────────────────────

export interface CeItem { kind: CeKind; code: string; status: CeItemStatus; codexRef: string | null }
export interface CeFileLike { regime: CeRegime | null; route: CeRoute | null; declarationRef: string | null; declarationOn: string | null; ceMarkingOn: string | null }

export interface CeReadiness {
  ehsrTotal: number; ehsrToAssess: number; ehsrToDemonstrate: number;
  techTotal: number; techToDo: number; techWithoutRef: number;
  /** Everything assessed, nothing left to demonstrate, every heading done (with its Codex document) or not applicable. */
  fileComplete: boolean;
  /** The file is complete, the regime and route chosen and the EU declaration recorded. */
  ready: boolean;
  /** Share of the headings settled, 0–100. */
  pct: number;
}

/** The readiness of a file against the active lists (an item absent from the file counts « not assessed »). */
export function ceReadiness(file: CeFileLike, items: readonly CeItem[], requirements: readonly { kind: CeKind; code: string }[]): CeReadiness {
  const of = (kind: CeKind, code: string) => items.find((i) => i.kind === kind && i.code === code);
  const ehsr = requirements.filter((r) => r.kind === 'ehsr').map((r) => of('ehsr', r.code));
  const tech = requirements.filter((r) => r.kind === 'techfile').map((r) => of('techfile', r.code));
  const ehsrToAssess = ehsr.filter((i) => !i || i.status === 'todo').length;
  const ehsrToDemonstrate = ehsr.filter((i) => i?.status === 'applies').length;
  const techToDo = tech.filter((i) => !i || i.status === 'todo').length;
  const techWithoutRef = tech.filter((i) => i?.status === 'done' && !i.codexRef).length;
  const fileComplete = ehsrToAssess === 0 && ehsrToDemonstrate === 0 && techToDo === 0 && techWithoutRef === 0;
  const total = ehsr.length + tech.length;
  const settled = ehsr.filter((i) => i && (i.status === 'met' || i.status === 'na')).length + tech.filter((i) => i && ((i.status === 'done' && i.codexRef) || i.status === 'na')).length;
  return {
    ehsrTotal: ehsr.length, ehsrToAssess, ehsrToDemonstrate, techTotal: tech.length, techToDo, techWithoutRef, fileComplete,
    ready: fileComplete && !!file.regime && !!file.route && !!file.declarationRef && !!file.declarationOn,
    pct: total ? Math.round((100 * settled) / total) : 0,
  };
}

/** The Regulation applies to a machine placed on the market from 20 Jan 2027. */
export const underRegulation = (placedOn: string | null) => !!placedOn && placedOn >= CE_APPLICATION_DATE;

// ── Rights ────────────────────────────────────────────────────────────────────────────────────────────────────────

/** The engineers of the project's team and the engineering lead assess the requirements and fill the headings. */
export const assessesCe = (a: RegisterActor) => can(a.roles, 'validate_parts') || (can(a.roles, 'engineering') && a.disciplines.length > 0);
/** The engineering lead opens a file, sets regime, category and route and records the declaration. */
export const leadsCe = (a: RegisterActor) => can(a.roles, 'validate_parts');

// ── Transfer from Keystone (keystone.pub_reprise_ce, request DI-K2) ───────────────────────────────────────────────

export const CE_NATURES = ['dossier', 'exigence'] as const;
export interface CeFileRec {
  projectCode: string; keystoneId: string | null; equipmentRef: string; regime: CeRegime | null; category: CeCategory | null; route: CeRoute | null;
  standards: string[]; riskAssessmentRef: string | null; instructionsRef: string | null; declarationRef: string | null; declarationSignatory: string | null;
  declarationOn: string | null; ceMarkingOn: string | null; placedOnMarketOn: string | null;
  items: { kind: CeKind; code: string; status: CeItemStatus; codexRef: string | null; deliverable: string | null; keystoneDeliverable: string | null }[];
}
export interface CePlan { records: { files: CeFileRec[]; requirements: { kind: CeKind; code: string; title: string }[] }; counts: Record<string, number>; refusals: Refusal[]; gaps: Gap[] }

/**
 * A contractual deliverable of Keystone named by a heading of a CE file (« D-021 », `livrable_keystone` of keystone.pub_reprise_ce):
 * not a Codex number, kept as Keystone gives it beside the heading (`ce_file_items.keystone_deliverable`).
 */
export const KEYSTONE_DELIVERABLE_FORMAT = '^[A-Z0-9][A-Z0-9._/-]{0,39}$';
export const isKeystoneDeliverable = (v: unknown): v is string => typeof v === 'string' && new RegExp(KEYSTONE_DELIVERABLE_FORMAT).test(v);

const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);
const day = (v: unknown): string | null => {
  const s = typeof v === 'string' ? v.slice(0, 10) : null;
  return s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) ? s : null;
};
const oneOf = <T extends string>(list: readonly T[], v: unknown): T | null | undefined => (v == null || v === '' ? null : (list as readonly string[]).includes(v as string) ? (v as T) : undefined);
const ref = (v: unknown): string | null | undefined => { const s = str(v)?.toUpperCase(); return s == null ? null : isDocumentNumber(s) ? s : undefined; };

export function planCeTransfer(rows: readonly Record<string, unknown>[], projects: ReadonlySet<string>): CePlan {
  const records: CePlan['records'] = { files: [], requirements: [] };
  const refusals: Refusal[] = [];
  const counts: Record<string, number> = { read: rows.length };
  const seen = new Set<string>();
  const refuse = (nature: string, key: string, reason: string) => refusals.push({ nature, key, reason });
  for (const r of rows) {
    const nature = typeof r.nature === 'string' ? r.nature : '';
    const d = (r.donnees && typeof r.donnees === 'object' ? r.donnees : {}) as Record<string, unknown>;
    if (!(CE_NATURES as readonly string[]).includes(nature)) { refuse(nature || '—', String(r.keystone_id ?? '—'), 'Unknown nature'); continue; }
    if (nature === 'exigence') {
      const p = parseRequirement(d.liste, d.code, d.titre);
      if (!p.ok) { refuse(nature, String(d.code ?? '—'), 'A value is outside its format'); continue; }
      records.requirements.push(p.value);
      counts.exigence = (counts.exigence ?? 0) + 1;
      continue;
    }
    const project = str(r.projet_code) ?? '';
    const eq = str(d.equipement);
    const key = `${project} ${eq ?? '—'}`;
    if (!isProjectCode(project) || !projects.has(project)) { refuse(nature, key, 'Project not published by Keystone'); continue; }
    const regime = oneOf(CE_REGIMES, d.regime), category = oneOf(CE_CATEGORIES, d.categorie), route = oneOf(CE_ROUTES, d.procedure);
    const risk = ref(d.analyse_risques), instr = ref(d.notice), decl = ref(d.declaration);
    const standards = Array.isArray(d.normes) ? d.normes.map((x) => String(x).trim()).filter(Boolean).slice(0, 40) : [];
    const items: CeFileRec['items'] = [];
    let bad = !eq || regime === undefined || category === undefined || route === undefined || risk === undefined || instr === undefined || decl === undefined;
    for (const [kind, src] of [['ehsr', d.exigences], ['techfile', d.rubriques]] as const) {
      for (const [code, v] of Object.entries((src && typeof src === 'object' ? src : {}) as Record<string, unknown>)) {
        const o = (v && typeof v === 'object' ? v : { statut: v }) as Record<string, unknown>;
        const status = o.statut;
        const codexRef = ref(o.document_codex);
        const deliverable = ref(o.livrable);
        const ksRaw = str(o.livrable_keystone)?.toUpperCase() ?? null;
        const keystoneDeliverable = ksRaw == null ? null : isKeystoneDeliverable(ksRaw) ? ksRaw : undefined;
        if (!isItemStatus(kind, status) || codexRef === undefined || deliverable === undefined || keystoneDeliverable === undefined) { bad = true; break; }
        if (keystoneDeliverable) counts.keystone_deliverable = (counts.keystone_deliverable ?? 0) + 1;
        items.push({ kind, code, status, codexRef, deliverable, keystoneDeliverable });
      }
    }
    if (bad) { refuse(nature, key, 'A value is outside its format'); continue; }
    if (seen.has(key)) { refuse(nature, key, 'Duplicate'); continue; }
    seen.add(key);
    records.files.push({
      projectCode: project, keystoneId: str(r.keystone_id), equipmentRef: eq!.slice(0, 60), regime: regime ?? null, category: category ?? null, route: route ?? null,
      standards, riskAssessmentRef: risk ?? null, instructionsRef: instr ?? null, declarationRef: decl ?? null, declarationSignatory: str(d.signataire),
      declarationOn: day(d.declaration_le), ceMarkingOn: day(d.marquage_le), placedOnMarketOn: day(d.mise_sur_le_marche_le), items,
    });
    counts.dossier = (counts.dossier ?? 0) + 1;
  }
  counts.refused = refusals.length;
  return { records, counts, refusals, gaps: [] };
}

export const CE_REFUSALS = {
  early: 'The CE file stays in Keystone until the Machinery Regulation applies (20 Jan 2027): switch-over from 21 Jan 2027 (ING-11)',
  duplicate: 'This equipment already has a CE file',
  file: 'CE file not found',
  requirement: 'Unknown requirement of the CE lists',
} as const;
