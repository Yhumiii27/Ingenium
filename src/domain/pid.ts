// P&ID validation (delivery 2, lot 2b; docs/spec/03 § 4, ING-05): the sheets of a project's P&ID (Codex references, never a
// file), their tags (instruments and equipments), the scope of each tag (the client's, the group engineering's, or the overlay
// agreed with the client), the mapping of every tag of the engineering's scope to a part — validated before the release for
// construction — and the validation steps up to that release. The tag list comes from Keystone (transfer), from an import of
// a list (plan before write), or is typed. Pure rules and vocabularies, shared by the schema (CHECK constraints), the data
// layer, the Keystone transfer and the pages (labels are EN source strings translated through t()). Every status below is
// computed on read, never stored (docs/spec/04 § 1). Origin: Keystone's P&ID screen (src/domain/pid.ts, pid-import.ts of
// Keystone), rewritten for Ingenium; the « Not in BOM » status of Keystone comes back with the engineering BOM (delivery 3).
import { can } from './rights';
import type { RegisterActor } from './register';
import { DISCIPLINE_CODES } from './vocab';

// ── Vocabularies ──────────────────────────────────────────────────────────────────────────────────────────────────

/** Whose scope a tag is in: the client's (free issue), the group engineering's, or the overlay agreed with the client. */
export const PID_SCOPES = ['engineering', 'overlay', 'client'] as const;
export type PidScope = (typeof PID_SCOPES)[number];
export const PID_SCOPE_LABEL: Record<PidScope, string> = { engineering: 'Group engineering', overlay: 'Overlay', client: 'Client' };
/** Scopes whose tags must map to a validated part before the release for construction. */
export const inOurScope = (s: PidScope) => s !== 'client';

export const PID_TAG_KINDS = ['instrument', 'equipment'] as const;
export type PidTagKind = (typeof PID_TAG_KINDS)[number];
export const PID_TAG_KIND_LABEL: Record<PidTagKind, string> = { instrument: 'Instrument', equipment: 'Equipment' };

/** Wired to the PLC: P (process), S (safety), L (link / bus); null = not wired. */
export const PLC_TYPES = ['P', 'S', 'L'] as const;
export type PlcType = (typeof PLC_TYPES)[number];

export const PID_ROLES = ['sensor', 'actuator', 'control', 'passive'] as const;
export type PidRole = (typeof PID_ROLES)[number];
export const PID_ROLE_LABEL: Record<PidRole, string> = { sensor: 'Sensor', actuator: 'Actuator', control: 'Control', passive: 'Passive' };

/** State of a P&ID sheet: work in progress, under review (validation started), released for construction, obsolete. */
export const PID_SHEET_STATUSES = ['wip', 'under_review', 'released', 'obsolete'] as const;
export type PidSheetStatus = (typeof PID_SHEET_STATUSES)[number];
export const PID_SHEET_STATUS_LABEL: Record<PidSheetStatus, string> = {
  wip: 'Work in progress', under_review: 'Under review', released: 'Released for construction', obsolete: 'Obsolete',
};

/** Status of a part as keystone.pub_articles publishes it (the technical reference comes to Ingenium with delivery 3). */
export const PART_STATUSES = ['validated', 'not_validated', 'outdated', 'obsolete'] as const;
export type PartStatus = (typeof PART_STATUSES)[number];
export const PART_STATUS_LABEL: Record<PartStatus, string> = { validated: 'Validated', not_validated: 'Not validated', outdated: 'Out of date', obsolete: 'Obsolete' };

/** Where a P&ID row comes from: Keystone (mirror, then the transfer), the demonstration's simulation, Ingenium, or an import of a list. */
export const PID_SOURCES = ['keystone', 'simulation', 'ingenium', 'import'] as const;
export type PidSource = (typeof PID_SOURCES)[number];

/** Formats (POSIX regular expressions, also the CHECK constraints). */
export const PID_FORMATS = {
  /** A tag of the P&ID (LT-101, LSH-101, VFD-110, LIDAR-001, SIS-001). */
  tag: '^[A-Z][A-Z0-9]{0,7}-[A-Z0-9]{1,8}$',
  /** A part reference (ART-…, EL-PLC-S7, CR-MOT-15K, EL-SWG-11KV). */
  partRef: '^[A-Z][A-Z0-9]{0,5}(-[A-Z0-9]{1,8}){1,4}$',
  /** An activity code of Keystone's planning (A1410). */
  activity: '^[A-Z0-9][A-Z0-9._-]{0,19}$',
} as const;
const re = (k: keyof typeof PID_FORMATS) => new RegExp(PID_FORMATS[k]);
export const isTag = (v: unknown): v is string => typeof v === 'string' && re('tag').test(v);
export const isPartRef = (v: unknown): v is string => typeof v === 'string' && re('partRef').test(v);
export const isActivityCode = (v: unknown): v is string => typeof v === 'string' && re('activity').test(v);

// ── Tag status and coverage ───────────────────────────────────────────────────────────────────────────────────────

export const PID_TAG_STATUSES = ['linked', 'unmapped', 'unknown_ref', 'part_not_validated', 'part_outdated', 'part_obsolete', 'client'] as const;
export type PidTagStatus = (typeof PID_TAG_STATUSES)[number];
export const PID_TAG_STATUS_LABEL: Record<PidTagStatus, string> = {
  linked: 'Linked', unmapped: 'Not mapped', unknown_ref: 'Unknown part', part_not_validated: 'Part not validated', part_outdated: 'Part outdated',
  part_obsolete: 'Part obsolete', client: 'Client scope',
};

/**
 * Status of a tag (Keystone's `pidTagStatusOf`, without « Not in BOM » until the engineering BOM, delivery 3): Client scope;
 * no reference → not mapped; a reference no part has → unknown part; a part not validated, outdated or obsolete; else linked.
 */
export function pidTagStatusOf(scope: PidScope, ref: string | null | undefined, part: { status: PartStatus } | null | undefined): PidTagStatus {
  if (scope === 'client') return 'client';
  if (!ref) return 'unmapped';
  if (!part) return 'unknown_ref';
  if (part.status !== 'validated') return `part_${part.status}` as PidTagStatus;
  return 'linked';
}

export interface PidCoverage {
  /** Tags of the engineering's scope (engineering and overlay). */
  inScope: number;
  /** Among them, mapped to a validated part. */
  linked: number;
  /** Mapped to a reference, whatever its part's status. */
  mapped: number;
  /** 0 to 100; null when no tag is in scope. */
  share: number | null;
}

/** Coverage of the P&ID: share of the tags of our scope mapped to a validated part. */
export function pidCoverage(statuses: readonly PidTagStatus[]): PidCoverage {
  const scoped = statuses.filter((s) => s !== 'client');
  const linked = scoped.filter((s) => s === 'linked').length;
  const mapped = scoped.filter((s) => s !== 'unmapped').length;
  return { inScope: scoped.length, linked, mapped, share: scoped.length ? Math.floor((100 * linked) / scoped.length) : null };
}

// ── Revision gap with Codex ───────────────────────────────────────────────────────────────────────────────────────

/**
 * The revision the tags should come from: the revision in force in Codex when Codex is read, else the reference revision of the
 * project's register for the same document number, else none. A gap (Keystone R-109) asks to re-import the tag list.
 */
export function latestSheetRevision(codexInForce: string | null | undefined, registerReference: string | null | undefined): string | null {
  return codexInForce ?? registerReference ?? null;
}
export const sheetGap = (sheetRevision: string, latest: string | null): boolean => !!latest && latest !== sheetRevision;

// ── Validation steps ──────────────────────────────────────────────────────────────────────────────────────────────

/** The process validation of a sheet (Keystone's PID_STEPS): tags extracted → mapping → overlay agreed → review → release. */
export const PID_STEP_KINDS = ['extracted', 'mapping', 'overlay', 'review', 'release'] as const;
export type PidStepKind = (typeof PID_STEP_KINDS)[number];
export const PID_STEP_STATES = ['todo', 'doing', 'done'] as const;
export type PidStepState = (typeof PID_STEP_STATES)[number];
export const PID_STEP_STATE_LABEL: Record<PidStepState, string> = { todo: 'To do', doing: 'In progress', done: 'Done' };

/**
 * Each step: its label (EN source), who records it (`writer`: an engineer of the process discipline on the project, or the
 * engineering lead; `lead`: the engineering lead, ING-19 / spec 02: « Bon pour construction … responsable ingénierie, après
 * toutes les étapes ») and what it needs.
 */
export const PID_STEP: Record<PidStepKind, { label: string; who: 'writer' | 'lead'; needsCoverage: boolean; needsNoGap: boolean }> = {
  extracted: { label: 'Tags extracted from the P&ID', who: 'writer', needsCoverage: false, needsNoGap: false },
  mapping: { label: 'Every tag of our scope mapped to a validated part', who: 'writer', needsCoverage: true, needsNoGap: false },
  overlay: { label: 'Overlay scope agreed with the client', who: 'writer', needsCoverage: false, needsNoGap: false },
  review: { label: 'Process validation review', who: 'lead', needsCoverage: false, needsNoGap: true },
  release: { label: 'P&ID released for construction', who: 'lead', needsCoverage: true, needsNoGap: true },
};
export const isPidStepKind = (v: unknown): v is PidStepKind => typeof v === 'string' && (PID_STEP_KINDS as readonly string[]).includes(v);

export const PID_STEP_ACTIONS = ['start', 'complete', 'reopen'] as const;
export type PidStepAction = (typeof PID_STEP_ACTIONS)[number];
export const isPidStepAction = (v: unknown): v is PidStepAction => typeof v === 'string' && (PID_STEP_ACTIONS as readonly string[]).includes(v);
export const PID_STEP_ACTION_LABEL: Record<PidStepAction, string> = { start: 'Start', complete: 'Record as done', reopen: 'Reopen' };

/** Refusals of a step (EN source strings). */
export const PID_REFUSALS = {
  order: 'The previous steps are not done yet',
  state: 'This step is not open in its state',
  coverage: 'Every tag of our scope must first be mapped to a validated part',
  gap: 'The tags come from an older revision than Codex’s: import the tag list of the latest revision first',
  obsolete: 'This P&ID sheet is obsolete',
  reason: 'A reason is required',
} as const;

export interface StepFacts {
  steps: readonly { kind: PidStepKind; state: PidStepState }[];
  coverage: PidCoverage;
  gap: boolean;
  sheetStatus: PidSheetStatus;
}

/**
 * Why `action` on step `kind` is refused (an EN source string), or null. Steps follow one another: a step starts or is done once
 * every previous one is done; the mapping needs every tag of our scope linked, the review and the release need no revision gap
 * with Codex, the release needs the coverage too. Reopening a done step (the lead, with a reason) reopens the following ones.
 */
export function pidStepRefusal(kind: PidStepKind, action: PidStepAction, f: StepFacts): string | null {
  if (f.sheetStatus === 'obsolete') return PID_REFUSALS.obsolete;
  const i = PID_STEP_KINDS.indexOf(kind);
  const state = f.steps.find((s) => s.kind === kind)?.state ?? 'todo';
  if (action === 'reopen') return state === 'done' ? null : PID_REFUSALS.state;
  if (state === 'done' || (action === 'start' && state === 'doing')) return PID_REFUSALS.state;
  const before = PID_STEP_KINDS.slice(0, i);
  if (before.some((k) => (f.steps.find((s) => s.kind === k)?.state ?? 'todo') !== 'done')) return PID_REFUSALS.order;
  if (action === 'complete') {
    const def = PID_STEP[kind];
    if (def.needsNoGap && f.gap) return PID_REFUSALS.gap;
    if (def.needsCoverage && f.coverage.inScope > 0 && f.coverage.linked < f.coverage.inScope) return PID_REFUSALS.coverage;
  }
  return null;
}

/** The state of each step after `action` on `kind` (reopen sends the step and every following one back to « to do »). */
export function stepStatesAfter(kind: PidStepKind, action: PidStepAction, steps: readonly { kind: PidStepKind; state: PidStepState }[]): Map<PidStepKind, PidStepState> {
  const out = new Map(PID_STEP_KINDS.map((k) => [k, steps.find((s) => s.kind === k)?.state ?? ('todo' as PidStepState)]));
  if (action === 'start') out.set(kind, 'doing');
  else if (action === 'complete') out.set(kind, 'done');
  else for (const k of PID_STEP_KINDS.slice(PID_STEP_KINDS.indexOf(kind))) out.set(k, 'todo');
  return out;
}

/** The sheet's state from its steps: released once the release step is done, under review once a step has started. */
export function sheetStatusOf(states: ReadonlyMap<PidStepKind, PidStepState>, current: PidSheetStatus): PidSheetStatus {
  if (current === 'obsolete') return current;
  if (states.get('release') === 'done') return 'released';
  return [...states.values()].some((s) => s !== 'todo') ? 'under_review' : 'wip';
}

// ── Rights ────────────────────────────────────────────────────────────────────────────────────────────────────────

/**
 * Who maps a tag, imports a tag list or types a tag: an engineer on the project's team (any discipline: the process engineer
 * draws the P&ID, the electrical and automation engineers choose the instruments), or the engineering lead.
 */
export const mapsTags = (a: RegisterActor): boolean =>
  can(a.roles, 'engineering') && (can(a.roles, 'validate_parts') || a.disciplines.length > 0);

/** Who records a step: `writer` = an engineer of the process discipline (owner of the P&ID) or the lead; `lead` = the lead. */
export function mayTakePidStep(a: RegisterActor, who: 'writer' | 'lead'): boolean {
  if (can(a.roles, 'validate_parts')) return true;
  return who === 'writer' && can(a.roles, 'engineering') && a.disciplines.includes('process');
}

// ── Import of a tag list (plan before write) ──────────────────────────────────────────────────────────────────────

/** A tag as a list gives it (a line of the file), normalised. */
export interface ParsedTag {
  line: number;
  tag: string;
  description: string;
  kind: PidTagKind;
  scope: PidScope;
  /** Reference in the list; null when the list gives none (an existing mapping is then kept). */
  partRef: string | null;
  activityCode: string | null;
  plcType: PlcType | null;
  role: PidRole;
  folio: number | null;
  note: string | null;
  stateFeedback: string | null;
}

export interface ParsedList {
  /** The columns recognised, by field (header as written in the file). */
  columns: Partial<Record<TagField, string>>;
  rows: ParsedTag[];
  refusals: { line: number; key: string; reason: string }[];
}

export const TAG_FIELDS = ['tag', 'description', 'kind', 'scope', 'part', 'activity', 'plc', 'role', 'folio', 'note', 'feedback'] as const;
export type TagField = (typeof TAG_FIELDS)[number];
export const TAG_FIELD_LABEL: Record<TagField, string> = {
  tag: 'Tag', description: 'Description', kind: 'Kind', scope: 'Supply scope', part: 'Part', activity: 'Activity', plc: 'PLC', role: 'Role', folio: 'Sheet',
  note: 'Note', feedback: 'State feedback',
};

/** Refusal reasons of a line of a list (EN source strings). */
export const IMPORT_REASONS = {
  noHeader: 'No column « Tag » and « Description » in the first line',
  tooMany: 'More than 2,000 lines: split the list',
  tag: 'Tag outside its format',
  description: 'Description missing',
  part: 'Part reference outside its format',
  value: 'A value is outside its format',
  duplicate: 'Tag twice in the list',
} as const;

/** Lines a list may hold (the rest of the file is refused). */
export const MAX_IMPORT_LINES = 2000;

const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** Headers recognised per field, folded (accents, case and punctuation left out): the exports of AutoCAD P&ID, EPLAN, Keystone. */
const HEADER_ALIASES: Record<TagField, readonly string[]> = {
  tag: ['tag', 'tag number', 'tag no', 'repere', 'item', 'item tag'],
  description: ['description', 'designation', 'libelle', 'service'],
  kind: ['kind', 'type', 'nature', 'class'],
  scope: ['scope', 'perimetre', 'supply', 'fourniture'],
  part: ['part', 'part ref', 'part reference', 'article', 'reference', 'ref', 'reference article', 'code article'],
  activity: ['activity', 'activite', 'activity code'],
  plc: ['plc', 'plc type', 'automate', 'type api', 'io type'],
  role: ['role', 'function', 'fonction'],
  folio: ['sheet', 'folio', 'feuille', 'page'],
  note: ['note', 'remarque', 'remarks', 'comment', 'commentaire'],
  feedback: ['feedback', 'state feedback', 'retour d etat', 'retour etat'],
};

const KIND_OF: Record<string, PidTagKind> = { instrument: 'instrument', equipment: 'equipment', equipement: 'equipment', materiel: 'equipment' };
const SCOPE_OF: Record<string, PidScope> = {
  engineering: 'engineering', keystone: 'engineering', ingenierie: 'engineering', groupe: 'engineering', group: 'engineering', nous: 'engineering',
  overlay: 'overlay', surcouche: 'overlay', 'overlay surcouche': 'overlay', client: 'client', 'client scope': 'client', 'free issue': 'client',
};
const ROLE_OF: Record<string, PidRole> = {
  sensor: 'sensor', capteur: 'sensor', actuator: 'actuator', actionneur: 'actuator', control: 'control', ctrl: 'control', commande: 'control',
  controle: 'control', passive: 'passive', passif: 'passive',
};

/** Splits a line of a delimited file (quotes as in CSV: "a;b" and "" for a quote). */
export function splitLine(line: string, sep: string): string[] {
  const out: string[] = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quoted) {
      if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (c === '"') quoted = false;
      else cur += c;
    } else if (c === '"' && cur.trim() === '') { quoted = true; cur = ''; }
    else if (c === sep) { out.push(cur); cur = ''; }
    else cur += c;
  }
  out.push(cur);
  return out.map((x) => x.trim());
}

const textOr = (v: string | undefined, max: number): string | null => {
  const s = v?.trim();
  return s ? s.slice(0, max) : null;
};

/**
 * Reads a tag list pasted or exported as delimited text (tab, semicolon or comma, detected on the first line; first line = the
 * column headers, recognised in French or English). A line outside its format is refused with its reason, never guessed; the
 * optional columns take a default (kind instrument, scope group engineering, role passive). Pure: nothing is written.
 */
export function parseTagList(text: string): ParsedList {
  const lines = text.replace(/^﻿/, '').split(/\r?\n/);
  const first = lines.findIndex((l) => l.trim() !== '');
  if (first < 0) return { columns: {}, rows: [], refusals: [{ line: 1, key: '—', reason: IMPORT_REASONS.noHeader }] };
  const head = lines[first];
  const sep = head.includes('\t') ? '\t' : head.split(';').length >= head.split(',').length ? ';' : ',';
  const headers = splitLine(head, sep);
  const index: Partial<Record<TagField, number>> = {};
  const columns: Partial<Record<TagField, string>> = {};
  headers.forEach((h, i) => {
    const f = fold(h);
    const field = TAG_FIELDS.find((k) => HEADER_ALIASES[k].includes(f));
    if (field && index[field] === undefined) { index[field] = i; columns[field] = h; }
  });
  const refusals: ParsedList['refusals'] = [];
  if (index.tag === undefined || index.description === undefined) return { columns, rows: [], refusals: [{ line: first + 1, key: '—', reason: IMPORT_REASONS.noHeader }] };
  const rows: ParsedTag[] = [];
  const seen = new Set<string>();
  let count = 0;
  for (let n = first + 1; n < lines.length; n++) {
    if (lines[n].trim() === '') continue;
    if (++count > MAX_IMPORT_LINES) { refusals.push({ line: n + 1, key: '—', reason: IMPORT_REASONS.tooMany }); break; }
    const cells = splitLine(lines[n], sep);
    const cell = (f: TagField) => (index[f] === undefined ? undefined : cells[index[f]!]);
    const tag = (cell('tag') ?? '').toUpperCase().replace(/\s+/g, '');
    const line = n + 1;
    if (!isTag(tag)) { refusals.push({ line, key: tag || '—', reason: IMPORT_REASONS.tag }); continue; }
    const description = textOr(cell('description'), 200);
    if (!description) { refusals.push({ line, key: tag, reason: IMPORT_REASONS.description }); continue; }
    const partRaw = (cell('part') ?? '').toUpperCase().replace(/\s+/g, '');
    if (partRaw && !isPartRef(partRaw)) { refusals.push({ line, key: tag, reason: IMPORT_REASONS.part }); continue; }
    const kindRaw = fold(cell('kind') ?? '');
    const scopeRaw = fold(cell('scope') ?? '');
    const roleRaw = fold(cell('role') ?? '');
    const plcRaw = (cell('plc') ?? '').trim().toUpperCase();
    const folioRaw = (cell('folio') ?? '').trim();
    const activity = (cell('activity') ?? '').trim().toUpperCase();
    const kind = kindRaw ? KIND_OF[kindRaw] : 'instrument';
    const scope = scopeRaw ? SCOPE_OF[scopeRaw] : 'engineering';
    const role = roleRaw ? ROLE_OF[roleRaw] : 'passive';
    const plcType = plcRaw ? ((PLC_TYPES as readonly string[]).includes(plcRaw) ? (plcRaw as PlcType) : undefined) : null;
    const folio = folioRaw ? (/^[0-9]{1,3}$/.test(folioRaw) && Number(folioRaw) >= 1 ? Number(folioRaw) : undefined) : null;
    if (!kind || !scope || !role || plcType === undefined || folio === undefined || (activity && !isActivityCode(activity))) {
      refusals.push({ line, key: tag, reason: IMPORT_REASONS.value });
      continue;
    }
    if (seen.has(tag)) { refusals.push({ line, key: tag, reason: IMPORT_REASONS.duplicate }); continue; }
    seen.add(tag);
    rows.push({
      line, tag, description, kind, scope, partRef: partRaw || null, activityCode: activity || null, plcType, role, folio,
      note: textOr(cell('note'), 200), stateFeedback: textOr(cell('feedback'), 200),
    });
  }
  return { columns, rows, refusals };
}

/** A tag of the sheet as it stands (compared with the list). */
export interface CurrentTag {
  tag: string;
  description: string;
  kind: PidTagKind;
  scope: PidScope;
  partRef: string | null;
  activityCode: string | null;
  plcType: PlcType | null;
  role: PidRole;
  folio: number | null;
  note: string | null;
  stateFeedback: string | null;
}

export type ImportAction = 'new' | 'changed' | 'unchanged';
export interface ImportLine { tag: string; line: number; action: ImportAction; changes: TagField[] }
export interface ImportPlan { lines: ImportLine[]; missing: string[]; counts: { new: number; changed: number; unchanged: number; missing: number } }

/** The fields of `row` that differ from `cur` (an empty optional value of the list keeps the current one). */
export function tagChanges(cur: CurrentTag, row: ParsedTag): TagField[] {
  const out: TagField[] = [];
  if (cur.description !== row.description) out.push('description');
  if (cur.kind !== row.kind) out.push('kind');
  if (cur.scope !== row.scope) out.push('scope');
  if (row.partRef && cur.partRef !== row.partRef) out.push('part');
  if (row.activityCode && cur.activityCode !== row.activityCode) out.push('activity');
  if (row.plcType && cur.plcType !== row.plcType) out.push('plc');
  if (cur.role !== row.role) out.push('role');
  if (row.folio && cur.folio !== row.folio) out.push('folio');
  if (row.note && cur.note !== row.note) out.push('note');
  if (row.stateFeedback && cur.stateFeedback !== row.stateFeedback) out.push('feedback');
  return out;
}

/**
 * What an import would do to the tags of a sheet: new tags, tags changed (and which fields), unchanged ones; tags of the sheet
 * absent from the list are listed, never removed (a tag leaves the P&ID through a change, not through a list).
 */
export function planTagImport(rows: readonly ParsedTag[], current: readonly CurrentTag[]): ImportPlan {
  const byTag = new Map(current.map((c) => [c.tag, c]));
  const lines = rows.map((r): ImportLine => {
    const cur = byTag.get(r.tag);
    if (!cur) return { tag: r.tag, line: r.line, action: 'new', changes: [] };
    const changes = tagChanges(cur, r);
    return { tag: r.tag, line: r.line, action: changes.length ? 'changed' : 'unchanged', changes };
  });
  const listed = new Set(rows.map((r) => r.tag));
  const missing = current.map((c) => c.tag).filter((t) => !listed.has(t));
  const count = (a: ImportAction) => lines.filter((l) => l.action === a).length;
  return { lines, missing, counts: { new: count('new'), changed: count('changed'), unchanged: count('unchanged'), missing: missing.length } };
}

export const IMPORT_STATUSES = ['staged', 'applied', 'discarded'] as const;
export type ImportStatus = (typeof IMPORT_STATUSES)[number];
export const IMPORT_STATUS_LABEL: Record<ImportStatus, string> = { staged: 'To apply', applied: 'Applied', discarded: 'Discarded' };

// ── Derived P&ID of a project ─────────────────────────────────────────────────────────────────────────────────────

export interface RawPidTag extends CurrentTag { id: string; sheetId: string; equipmentRef: string | null; mappedByName: string | null; mappedAt: Date | null; rowVersion: number; source: PidSource }
export interface RawPidSheet { id: string; number: string; title: string; revision: string; issuedOn: string; folios: number; authorName: string; checkerName: string | null; status: PidSheetStatus; rowVersion: number; source: PidSource }
export interface RawPidStep { sheetId: string; kind: PidStepKind; state: PidStepState; doneOn: string | null; expectedBy: string | null; doneByName: string | null; note: string | null }
export interface PartRow { ref: string; name: string; revision: string | null; status: PartStatus }

export interface DerivedPidTag extends RawPidTag { status: PidTagStatus; partName: string | null; partStatus: PartStatus | null }
export interface DerivedPidSheet extends RawPidSheet {
  tags: DerivedPidTag[];
  steps: { kind: PidStepKind; state: PidStepState; doneOn: string | null; expectedBy: string | null; doneByName: string | null; note: string | null }[];
  coverage: PidCoverage;
  /** The revision of Codex (or of the register), null when unknown. */
  latestRevision: string | null;
  gap: boolean;
}

/** Every computed state of a project's P&ID: tag statuses, coverage, steps in order and the revision gap of each sheet. */
export function derivePid(raw: {
  sheets: readonly RawPidSheet[]; tags: readonly RawPidTag[]; steps: readonly RawPidStep[]; parts: ReadonlyMap<string, PartRow>;
  latest: ReadonlyMap<string, string | null>;
}): DerivedPidSheet[] {
  return raw.sheets.map((s) => {
    const tags = raw.tags.filter((t) => t.sheetId === s.id).map((t): DerivedPidTag => {
      const part = t.partRef ? raw.parts.get(t.partRef) ?? null : null;
      return { ...t, status: pidTagStatusOf(t.scope, t.partRef, part), partName: part?.name ?? null, partStatus: part?.status ?? null };
    });
    const latestRevision = raw.latest.get(s.number) ?? null;
    return {
      ...s, tags,
      steps: PID_STEP_KINDS.map((kind) => {
        const st = raw.steps.find((x) => x.sheetId === s.id && x.kind === kind);
        return { kind, state: st?.state ?? 'todo', doneOn: st?.doneOn ?? null, expectedBy: st?.expectedBy ?? null, doneByName: st?.doneByName ?? null, note: st?.note ?? null };
      }),
      coverage: pidCoverage(tags.map((t) => t.status)),
      latestRevision,
      gap: sheetGap(s.revision, latestRevision),
    };
  });
}

/** Tags to map of a project (our scope, not linked) — the « P&ID tags not tied to a part » of the Home page. */
export const tagsToMap = (sheets: readonly DerivedPidSheet[]) =>
  sheets.filter((s) => s.status !== 'obsolete').flatMap((s) => s.tags.filter((t) => t.status !== 'linked' && t.status !== 'client'));

/** The discipline that owns the P&ID (its process engineers record the first steps). */
export const PID_OWNER = 'process' as const satisfies (typeof DISCIPLINE_CODES)[number];
