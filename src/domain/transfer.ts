// Transfer of an object from Keystone to Ingenium (docs/spec/06 § 1 and § 2, ING-26 default: temporary views
// keystone.pub_reprise_*, one import per object, dry run then applied once, journalled). Pure: what a row of a transfer view
// becomes in Ingenium, and the plan of a run (rows kept, rows refused with their reason — a gap is a motivated refusal, never
// an overwrite). Lot 2a transfers the engineering register (keystone.pub_reprise_registre_ingenierie, shape asked of Keystone in
// DI-K2: one row per object, columns `nature`, `projet_code`, `keystone_id`, `donnees` jsonb).
import {
  CHECK_SEVERITIES, CHECK_STATUSES, DELIVERABLE_STATUSES, disciplineOf, isDocumentNumber, isRevision, isRuleCode, partyOf,
  REGISTER_FORMATS, type CheckSeverity, type CheckStatus, type DeliverableStatus, type Party,
} from './register';
import {
  isActivityCode, isPartRef, isTag, PID_ROLES, PID_SCOPES, PID_SHEET_STATUSES, PID_STEP_KINDS, PID_STEP_STATES, PID_TAG_KINDS, PLC_TYPES,
  type PidRole, type PidScope, type PidSheetStatus, type PidStepKind, type PidStepState, type PidTagKind, type PlcType,
} from './pid';
import { isProjectCode, type DisciplineCode } from './vocab';

/** The objects that switch over one by one (order of docs/spec/06 § 2, phase 2). Lot 2a builds the register's, lot 2b the P&ID's. */
export const TRANSFER_OBJECTS = ['register', 'pid', 'drawings', 'pack', 'interfaces', 'ce', 'parts', 'bom'] as const;
export type TransferObject = (typeof TRANSFER_OBJECTS)[number];
export const TRANSFER_OBJECT_LABEL: Record<TransferObject, string> = {
  register: 'Engineering register', pid: 'P&ID validation', drawings: 'Drawings', pack: 'Engineering pack', interfaces: 'Interfaces',
  ce: 'CE technical file', parts: 'Parts', bom: 'Engineering bill of materials',
};
export const TRANSFER_MODES = ['dry_run', 'applied'] as const;
export type TransferMode = (typeof TRANSFER_MODES)[number];

/** Natures of the rows of keystone.pub_reprise_registre_ingenierie. */
export const REGISTER_NATURES = ['regle', 'entree', 'livrable', 'liste', 'controle', 'changement'] as const;
export type RegisterNature = (typeof REGISTER_NATURES)[number];

export interface RuleRec { code: string; label: string }
export interface InputRec { projectCode: string; keystoneId: string | null; consumer: DisciplineCode; documentNumber: string; externalParty: Party | null; externalTitle: string | null; revisionInUse: string; acknowledged: boolean; acknowledgedAt: string | null }
export interface DeliverableRec { projectCode: string; keystoneId: string | null; number: string; title: string; discipline: DisciplineCode; equipmentRef: string | null; revision: string; status: DeliverableStatus; issuedOn: string; authorName: string; recipients: Party[] }
export interface OutputRec { projectCode: string; keystoneId: string | null; number: string; discipline: DisciplineCode; name: string; recipients: Party[]; sourceDeliverable: string | null; sourceText: string | null; generatedAt: string | null; generatedByName: string | null; generatedFromRevision: string | null }
export interface CheckRec { projectCode: string; keystoneId: string | null; number: string; ruleCode: string; severity: CheckSeverity; title: string; detail: string | null; owner: DisciplineCode; status: CheckStatus; note: string | null; closedAt: string | null; closedByName: string | null }
export interface ChangeRec { projectCode: string; occurredOn: string; text: string; recipients: Party[] }

export interface RegisterRecords { rules: RuleRec[]; inputs: InputRec[]; deliverables: DeliverableRec[]; outputs: OutputRec[]; checks: CheckRec[]; changes: ChangeRec[] }
export interface Refusal { nature: string; key: string; reason: string }
/**
 * A gap of a transfer run: a row read and kept (or, when Ingenium has no equivalent, noted in the run's journal with its content
 * in `key`), whose data does not fit Ingenium exactly. Never a row dropped silently: a gap is shown with the run (« Activity and
 * integrations ») and kept in `transfer_runs.gaps`.
 */
export type Gap = Refusal;
export interface RegisterPlan { records: RegisterRecords; counts: Record<string, number>; refusals: Refusal[]; gaps: Gap[] }

/** Gap reasons common to the transfers (EN source strings, translated on display). */
export const TRANSFER_GAPS = {
  toAttach: 'Equipment to attach: Keystone gives none and the project has not exactly one equipment',
} as const;

/** The equipments of each project (keystone.pub_equipements_projet, Ingenium's mirror): project code → equipment refs. */
export type ProjectEquipments = ReadonlyMap<string, readonly string[]>;

/**
 * The equipment of a line Keystone gives without one (deliverable, P&ID tag, interface, BOM line; Keystone ties only its BOM lines
 * and CE files to an equipment): the project's only equipment when it has exactly one (counted `equipment_attached`), else none —
 * the line is kept « to attach » and a gap is noted (counted `equipment_to_attach`). An equipment given by Keystone is kept as is.
 */
export function equipmentOf(given: string | null, projectCode: string, equipments: ProjectEquipments, note: { nature: string; key: string; gaps: Gap[]; counts: Record<string, number> }): string | null {
  if (given) return given;
  const refs = equipments.get(projectCode) ?? [];
  if (refs.length === 1) {
    note.counts.equipment_attached = (note.counts.equipment_attached ?? 0) + 1;
    return refs[0];
  }
  note.counts.equipment_to_attach = (note.counts.equipment_to_attach ?? 0) + 1;
  note.gaps.push({ nature: note.nature, key: note.key, reason: TRANSFER_GAPS.toAttach });
  return null;
}

/** Project → equipment refs, from rows { projectCode, ref } (in their order). */
export function projectEquipmentsOf(rows: readonly { projectCode: string; ref: string }[]): ProjectEquipments {
  const m = new Map<string, string[]>();
  for (const r of rows) m.set(r.projectCode, [...(m.get(r.projectCode) ?? []), r.ref]);
  return m;
}

const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);
const day = (v: unknown): string | null => {
  const s = typeof v === 'string' ? v.slice(0, 10) : v instanceof Date ? v.toISOString().slice(0, 10) : null;
  return s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) ? s : null;
};
const instant = (v: unknown): string | null => {
  if (v instanceof Date) return v.toISOString();
  return typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? new Date(v).toISOString() : null;
};
const parties = (v: unknown): Party[] | null => {
  const list = Array.isArray(v) ? v : typeof v === 'string' ? v.split(/[,;]/) : [];
  const out = list.map((x) => partyOf(typeof x === 'string' ? x.trim() : x));
  return out.every((p): p is Party => !!p) ? [...new Set(out)] : null;
};
const oneOf = <T extends string>(list: readonly T[], v: unknown): T | null => (typeof v === 'string' && (list as readonly string[]).includes(v) ? (v as T) : null);
const reCheck = new RegExp(REGISTER_FORMATS.checkNumber);
const reOutput = new RegExp(REGISTER_FORMATS.outputNumber);

/** Keystone's check states (Open, In progress, Resolved, Sent back) or Ingenium's codes. */
function checkStatusOf(v: unknown): CheckStatus | null {
  const s = typeof v === 'string' ? v.trim().toLowerCase().replace(/\s+/g, '_') : '';
  return oneOf(CHECK_STATUSES, s) ?? ({ resolu: 'resolved', ouvert: 'open', en_cours: 'in_progress', renvoye: 'sent_back' } as Record<string, CheckStatus>)[s] ?? null;
}
function deliverableStatusOf(v: unknown): DeliverableStatus | null {
  const s = typeof v === 'string' ? v.trim().toLowerCase().replace(/\s+/g, '_') : '';
  return oneOf(DELIVERABLE_STATUSES, s) ?? ({ brouillon: 'draft', fige: 'frozen', diffuse: 'released', obsolete: 'obsolete' } as Record<string, DeliverableStatus>)[s] ?? null;
}

/**
 * The plan of a transfer of the register: every row of the view parsed, refused with a reason when it cannot be imported
 * (unknown nature, project not published by Keystone, a value outside its format, a duplicate key, a check on an unknown
 * rule). `projects` are the codes of Keystone's mirror; `knownRules` the rules already held by Ingenium.
 */
export function planRegisterTransfer(rows: readonly Record<string, unknown>[], projects: ReadonlySet<string>, knownRules: ReadonlySet<string> = new Set(), equipments: ProjectEquipments = new Map()): RegisterPlan {
  const records: RegisterRecords = { rules: [], inputs: [], deliverables: [], outputs: [], checks: [], changes: [] };
  const refusals: Refusal[] = [];
  const gaps: Gap[] = [];
  const counts: Record<string, number> = { read: rows.length };
  const seen = new Set<string>();
  const refuse = (nature: string, key: string, reason: string) => refusals.push({ nature, key, reason });
  const rules = new Set(knownRules);
  const ordered = [...rows].sort((a, b) => Number(a.nature !== 'regle') - Number(b.nature !== 'regle'));
  for (const r of ordered) {
    const nature = oneOf(REGISTER_NATURES, r.nature);
    const d = (r.donnees && typeof r.donnees === 'object' ? r.donnees : {}) as Record<string, unknown>;
    const keystoneId = r.keystone_id == null ? null : String(r.keystone_id);
    if (!nature) { refuse(String(r.nature ?? '?'), keystoneId ?? '?', 'Unknown nature'); continue; }
    if (nature === 'regle') {
      const code = str(d.code);
      const label = str(d.libelle);
      if (!code || !isRuleCode(code) || !label) { refuse(nature, code ?? keystoneId ?? '?', 'A value is outside its format'); continue; }
      if (seen.has(`regle|${code}`)) { refuse(nature, code, 'Duplicate'); continue; }
      seen.add(`regle|${code}`);
      rules.add(code);
      records.rules.push({ code, label });
      continue;
    }
    const projectCode = str(r.projet_code);
    if (!projectCode || !isProjectCode(projectCode) || !projects.has(projectCode)) { refuse(nature, keystoneId ?? '?', 'Project not published by Keystone'); continue; }
    if (nature === 'entree') {
      const consumer = disciplineOf(d.consommateur);
      const documentNumber = str(d.document);
      const revision = str(d.revision);
      const party = d.fournisseur == null || d.fournisseur === '' ? null : partyOf(d.fournisseur);
      const external = party && !disciplineOf(party) ? party : null;
      const key = `${projectCode} ${consumer ?? '?'} ${documentNumber ?? '?'}`;
      if (!consumer || !documentNumber || !isDocumentNumber(documentNumber) || !revision || !isRevision(revision) || (d.fournisseur && !party) || (external && !str(d.titre))) { refuse(nature, key, 'A value is outside its format'); continue; }
      if (seen.has(`entree|${key}`)) { refuse(nature, key, 'Duplicate'); continue; }
      seen.add(`entree|${key}`);
      records.inputs.push({ projectCode, keystoneId, consumer, documentNumber, externalParty: external, externalTitle: external ? str(d.titre) : null, revisionInUse: revision, acknowledged: d.confirmee === true, acknowledgedAt: d.confirmee === true ? instant(d.confirmee_le) : null });
    } else if (nature === 'livrable') {
      const number = str(d.numero);
      const discipline = disciplineOf(d.discipline);
      const revision = str(d.revision);
      const status = deliverableStatusOf(d.etat);
      const issuedOn = day(d.date);
      const recipients = parties(d.destinataires ?? []);
      const key = `${projectCode} ${number ?? '?'}`;
      if (!number || !isDocumentNumber(number) || !str(d.titre) || !discipline || !revision || !isRevision(revision) || !status || !issuedOn || !str(d.auteur) || !recipients) { refuse(nature, key, 'A value is outside its format'); continue; }
      if (seen.has(`livrable|${key}`)) { refuse(nature, key, 'Duplicate'); continue; }
      seen.add(`livrable|${key}`);
      const equipmentRef = equipmentOf(str(d.equipement), projectCode, equipments, { nature, key, gaps, counts });
      records.deliverables.push({ projectCode, keystoneId, number, title: str(d.titre)!, discipline, equipmentRef, revision, status, issuedOn, authorName: str(d.auteur)!, recipients });
    } else if (nature === 'liste') {
      const number = str(d.numero);
      const discipline = disciplineOf(d.discipline);
      const recipients = parties(d.destinataires ?? []);
      const sourceDeliverable = str(d.document_source);
      const generatedAt = d.genere_le == null ? null : instant(d.genere_le);
      const from = str(d.revision_source);
      const key = `${projectCode} ${number ?? '?'}`;
      if (!number || !reOutput.test(number) || !discipline || !str(d.nom) || !recipients || (sourceDeliverable && !isDocumentNumber(sourceDeliverable)) || (d.genere_le != null && !generatedAt) || (from && !isRevision(from))) { refuse(nature, key, 'A value is outside its format'); continue; }
      if (seen.has(`liste|${key}`)) { refuse(nature, key, 'Duplicate'); continue; }
      seen.add(`liste|${key}`);
      records.outputs.push({
        projectCode, keystoneId, number, discipline, name: str(d.nom)!, recipients, sourceDeliverable, sourceText: str(d.source),
        generatedAt, generatedByName: generatedAt ? str(d.genere_par) ?? 'Keystone' : null, generatedFromRevision: generatedAt ? from : null,
      });
    } else if (nature === 'controle') {
      const number = str(d.numero);
      const ruleCode = str(d.regle);
      const severity = oneOf(CHECK_SEVERITIES, d.gravite);
      const owner = disciplineOf(d.discipline);
      const status = checkStatusOf(d.etat);
      const key = `${projectCode} ${number ?? '?'}`;
      if (!number || !reCheck.test(number) || !ruleCode || !severity || !str(d.titre) || !owner || !status) { refuse(nature, key, 'A value is outside its format'); continue; }
      if (!rules.has(ruleCode)) { refuse(nature, key, 'Unknown consistency rule'); continue; }
      if (seen.has(`controle|${key}`)) { refuse(nature, key, 'Duplicate'); continue; }
      seen.add(`controle|${key}`);
      const closed = status === 'resolved' || status === 'cancelled';
      const note = str(d.note) ?? (closed || status === 'sent_back' ? 'Repris de Keystone' : null);
      records.checks.push({
        projectCode, keystoneId, number, ruleCode, severity, title: str(d.titre)!, detail: str(d.detail), owner, status, note,
        // A closed check without its date is dated by the run that mirrors it (the writer).
        closedAt: closed ? instant(d.ferme_le) : null,
        closedByName: closed ? str(d.ferme_par) ?? 'Keystone' : null,
      });
    } else {
      const occurredOn = day(d.date);
      const text = str(d.texte);
      const recipients = parties(d.destinataires ?? []);
      if (!occurredOn || !text || !recipients) { refuse(nature, `${projectCode} ${keystoneId ?? '?'}`, 'A value is outside its format'); continue; }
      records.changes.push({ projectCode, occurredOn, text, recipients });
    }
  }
  counts.rules = records.rules.length;
  counts.inputs = records.inputs.length;
  counts.deliverables = records.deliverables.length;
  counts.outputs = records.outputs.length;
  counts.checks = records.checks.length;
  counts.changes = records.changes.length;
  counts.refused = refusals.length;
  return { records, counts, refusals, gaps };
}

/** Refusal reasons (EN source strings, translated on display). */
export const TRANSFER_REASONS = ['Unknown nature', 'Project not published by Keystone', 'A value is outside its format', 'Duplicate', 'Unknown consistency rule'] as const;

// ── P&ID (lot 2b): keystone.pub_reprise_pid ─────────────────────────────────────────────────────────────────────────

/** Natures of the rows of keystone.pub_reprise_pid (shape asked of Keystone in DI-K2, made precise with lot 2b). */
export const PID_NATURES = ['feuille', 'repere', 'etape'] as const;

export interface PidSheetRec { projectCode: string; keystoneId: string | null; number: string; title: string; revision: string; issuedOn: string; folios: number; authorName: string; checkerName: string | null; status: PidSheetStatus }
export interface PidTagRec {
  projectCode: string; keystoneId: string | null; sheet: string; tag: string; description: string; kind: PidTagKind; scope: PidScope; partRef: string | null;
  note: string | null; activityCode: string | null; plcType: PlcType | null; stateFeedback: string | null; role: PidRole; folio: number | null; equipmentRef: string | null;
  mappedByName: string | null; mappedAt: string | null;
}
export interface PidStepRec { projectCode: string; sheet: string; kind: PidStepKind; state: PidStepState; doneOn: string | null; expectedBy: string | null }
export interface PidRecords { sheets: PidSheetRec[]; tags: PidTagRec[]; steps: PidStepRec[] }
export interface PidPlan { records: PidRecords; counts: Record<string, number>; refusals: Refusal[]; gaps: Gap[] }

const fold = (v: unknown) => (typeof v === 'string' ? v.normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase().replace(/[\s-]+/g, '_') : '');
const sheetStatusOf = (v: unknown): PidSheetStatus | null =>
  oneOf(PID_SHEET_STATUSES, fold(v)) ?? ({ en_revue: 'under_review', en_cours: 'wip', diffuse: 'released', bpe: 'released', released_for_construction: 'released' } as Record<string, PidSheetStatus>)[fold(v)] ?? null;
const scopeOf = (v: unknown): PidScope | null => oneOf(PID_SCOPES, fold(v)) ?? ({ keystone: 'engineering', overlay_surcouche: 'overlay', surcouche: 'overlay' } as Record<string, PidScope>)[fold(v)] ?? null;
const roleOf = (v: unknown): PidRole | null => oneOf(PID_ROLES, fold(v)) ?? (fold(v) === 'ctrl' ? 'control' : null);
/** A step: its code (`etape`), else Keystone's position (0 to 4, the order of PID_STEP_KINDS). */
const stepKindOf = (code: unknown, position: unknown): PidStepKind | null => {
  if (code != null && code !== '') return oneOf(PID_STEP_KINDS, fold(code));
  return /^[0-4]$/.test(String(position ?? '')) ? PID_STEP_KINDS[Number(position)] : null;
};

/**
 * The plan of a transfer of the P&ID (sheets, tags, steps), each row refused with its reason when it cannot be imported: unknown
 * nature, project not published by Keystone, a value outside its format, a duplicate, a tag or a step of an unknown sheet.
 * Keystone's step code or `position` (0 to 4) is accepted; Keystone's scope `keystone` is the group engineering's.
 */
export function planPidTransfer(rows: readonly Record<string, unknown>[], projects: ReadonlySet<string>, equipments: ProjectEquipments = new Map()): PidPlan {
  const records: PidRecords = { sheets: [], tags: [], steps: [] };
  const refusals: Refusal[] = [];
  const gaps: Gap[] = [];
  const counts: Record<string, number> = { read: rows.length };
  const seen = new Set<string>();
  const refuse = (nature: string, key: string, reason: string) => refusals.push({ nature, key, reason });
  const order = (r: Record<string, unknown>) => ['feuille', 'repere', 'etape'].indexOf(String(r.nature));
  for (const r of [...rows].sort((a, b) => order(a) - order(b))) {
    const nature = oneOf(PID_NATURES, r.nature);
    const d = (r.donnees && typeof r.donnees === 'object' ? r.donnees : {}) as Record<string, unknown>;
    const keystoneId = r.keystone_id == null ? null : String(r.keystone_id);
    if (!nature) { refuse(String(r.nature ?? '?'), keystoneId ?? '?', 'Unknown nature'); continue; }
    const projectCode = str(r.projet_code);
    if (!projectCode || !isProjectCode(projectCode) || !projects.has(projectCode)) { refuse(nature, keystoneId ?? '?', 'Project not published by Keystone'); continue; }
    if (nature === 'feuille') {
      const number = str(d.numero);
      const revision = str(d.revision);
      const issuedOn = day(d.date);
      const folios = Number(d.folios ?? 1);
      const status = sheetStatusOf(d.etat);
      const key = `${projectCode} ${number ?? '?'}`;
      if (!number || !isDocumentNumber(number) || !revision || !isRevision(revision) || !issuedOn || !Number.isInteger(folios) || folios < 1 || folios > 999 || !str(d.auteur) || !status) { refuse(nature, key, 'A value is outside its format'); continue; }
      if (seen.has(`feuille|${key}`)) { refuse(nature, key, 'Duplicate'); continue; }
      seen.add(`feuille|${key}`);
      records.sheets.push({ projectCode, keystoneId, number, title: str(d.titre) ?? 'P&ID', revision, issuedOn, folios, authorName: str(d.auteur)!, checkerName: str(d.verificateur), status });
      continue;
    }
    const sheet = str(d.feuille);
    if (!sheet || !seen.has(`feuille|${projectCode} ${sheet}`)) { refuse(nature, `${projectCode} ${sheet ?? '?'}`, 'Unknown P&ID sheet'); continue; }
    if (nature === 'repere') {
      const tag = str(d.repere)?.toUpperCase() ?? null;
      const kind = oneOf(PID_TAG_KINDS, fold(d.type));
      const scope = scopeOf(d.perimetre);
      const partRef = str(d.article);
      const activity = str(d.activite);
      const plc = str(d.automate);
      const role = roleOf(d.role);
      const folio = d.folio == null || d.folio === '' ? null : Number(d.folio);
      const mappedAt = partRef && d.rattache_le != null ? instant(d.rattache_le) : null;
      const key = `${projectCode} ${tag ?? '?'}`;
      if (!tag || !isTag(tag) || !str(d.description) || !kind || !scope || !role || (partRef && !isPartRef(partRef)) || (activity && !isActivityCode(activity))
        || (plc && !(PLC_TYPES as readonly string[]).includes(plc)) || (folio !== null && (!Number.isInteger(folio) || folio < 1 || folio > 999))) { refuse(nature, key, 'A value is outside its format'); continue; }
      if (seen.has(`repere|${key}`)) { refuse(nature, key, 'Duplicate'); continue; }
      seen.add(`repere|${key}`);
      records.tags.push({
        projectCode, keystoneId, sheet, tag, description: str(d.description)!, kind, scope, partRef, note: str(d.note), activityCode: activity, plcType: (plc as PlcType | null),
        stateFeedback: str(d.retour_etat), role, folio, equipmentRef: equipmentOf(str(d.equipement), projectCode, equipments, { nature, key, gaps, counts }), mappedByName: partRef ? str(d.rattache_par) ?? 'Keystone' : null, mappedAt,
      });
    } else {
      const kind = stepKindOf(d.etape, d.position);
      const state = oneOf(PID_STEP_STATES, fold(d.etat));
      const key = `${projectCode} ${sheet} ${kind ?? '?'}`;
      const doneOn = state === 'done' ? day(d.date) : null;
      if (!kind || !state || (state === 'done' && !doneOn)) { refuse(nature, key, 'A value is outside its format'); continue; }
      if (seen.has(`etape|${key}`)) { refuse(nature, key, 'Duplicate'); continue; }
      seen.add(`etape|${key}`);
      records.steps.push({ projectCode, sheet, kind, state, doneOn, expectedBy: str(d.qui) });
    }
  }
  Object.assign(counts, { sheets: records.sheets.length, tags: records.tags.length, steps: records.steps.length, refused: refusals.length });
  return { records, counts, refusals, gaps };
}

/** Refusal reasons of the P&ID transfer (EN source strings, translated on display), beside TRANSFER_REASONS. */
export const PID_TRANSFER_REASONS = ['Unknown P&ID sheet'] as const;
