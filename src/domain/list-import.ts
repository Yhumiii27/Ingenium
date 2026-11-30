// The import assistant of the discipline lists (delivery 2, lot 2b-bis; docs/spec/03 § 4, ING-04, ING-D3): a discipline imports
// the list its tool exports (instrument list of AutoCAD P&ID, device tag list of EPLAN, PLC tag table of TIA Portal, bill of
// materials of SolidWorks), through the tool's column mapping kept by the administration; the import is staged with the rows
// it gave and their refusals, its differences with the previous revision of the same list and the consistency checks it reveals
// are shown before anything is written, then it is applied once (« freeze this revision as input ») or discarded. Pure: reading
// the native exports (delimited text or XML, no dependency), mapping, differences and detection. The formats read here are
// those of the fictitious exports of the beta (owner, 30 Nov 2026: fictitious data only, docs/DONNEES.md); a real export
// replaces them by a change of the tool's mapping (administration), or of its reader when its structure differs.
import { isPartRef, isTag, splitLine, type PidRole, type PidScope, type PidTagKind, type PlcType } from './pid';
import type { DisciplineCode } from './vocab';

// ── Vocabularies ──────────────────────────────────────────────────────────────────────────────────────────────────

/** The kinds of list a tool exports (one per tool). */
export const LIST_KINDS = ['instrument_list', 'device_list', 'plc_tags', 'bom'] as const;
export type ListKind = (typeof LIST_KINDS)[number];
export const LIST_KIND_LABEL: Record<ListKind, string> = {
  instrument_list: 'Instrument list', device_list: 'Device tag list', plc_tags: 'PLC tag table', bom: 'Bill of materials',
};
/** The discipline that produces each kind of list. */
export const LIST_KIND_DISCIPLINE: Record<ListKind, DisciplineCode> = {
  instrument_list: 'process', device_list: 'electrical', plc_tags: 'automation', bom: 'mechanical',
};

/** The fields of Ingenium a column of an export maps to. */
export const LIST_FIELDS = ['tag', 'name', 'item', 'description', 'type', 'line', 'loop', 'area', 'part', 'power', 'address', 'page', 'data_type', 'quantity', 'material', 'revision'] as const;
export type ListField = (typeof LIST_FIELDS)[number];
export const LIST_FIELD_LABEL: Record<ListField, string> = {
  tag: 'Tag', name: 'Variable name', item: 'Item', description: 'Description', type: 'Type', line: 'Line', loop: 'Loop', area: 'Plant area', part: 'Part',
  power: 'Power (kW)', address: 'Address', page: 'Page', data_type: 'Data type', quantity: 'Quantity', material: 'Material', revision: 'Revision',
};
export const isListField = (v: unknown): v is ListField => typeof v === 'string' && (LIST_FIELDS as readonly string[]).includes(v);

/** The key of each kind of list (one row per key) and the fields it may hold. */
export const LIST_SHAPE: Record<ListKind, { key: ListField; fields: readonly ListField[] }> = {
  instrument_list: { key: 'tag', fields: ['tag', 'description', 'type', 'line', 'loop', 'area'] },
  device_list: { key: 'tag', fields: ['tag', 'description', 'part', 'power', 'address', 'page'] },
  plc_tags: { key: 'name', fields: ['name', 'tag', 'description', 'data_type', 'address'] },
  bom: { key: 'item', fields: ['item', 'part', 'description', 'quantity', 'material', 'revision', 'tag'] },
};

/** The structure of a tool's export: delimited text (separator detected) or XML (one element per row, attributes as columns). */
export const EXPORT_FORMATS = ['csv', 'xml'] as const;
export type ExportFormat = (typeof EXPORT_FORMATS)[number];
export const EXPORT_FORMAT_LABEL: Record<ExportFormat, string> = { csv: 'Delimited text (CSV)', xml: 'XML' };

/** Formats (POSIX regular expressions, also the CHECK constraints). */
export const IMPORT_FORMATS = {
  toolCode: '^[a-z][a-z0-9-]{1,39}$',
  xmlElement: '^[A-Za-z_][A-Za-z0-9_.-]{0,63}$',
  plcName: '^[A-Za-z_][A-Za-z0-9_]{0,63}$',
} as const;
export const isToolCode = (v: unknown): v is string => typeof v === 'string' && new RegExp(IMPORT_FORMATS.toolCode).test(v);
export const isXmlElement = (v: unknown): v is string => typeof v === 'string' && new RegExp(IMPORT_FORMATS.xmlElement).test(v);

/** A tool of the assistant and its mapping (column of the export → field of Ingenium), as the administration keeps it. */
export interface ImportTool {
  code: string;
  label: string;
  discipline: DisciplineCode;
  listKind: ListKind;
  format: ExportFormat;
  /** XML element of one row (`PlcTag`), null for delimited text. */
  xmlElement: string | null;
  mappings: readonly { column: string; field: ListField }[];
}

// ── Refusals (EN source strings) ──────────────────────────────────────────────────────────────────────────────────

export const LIST_REASONS = {
  unreadable: 'File not readable for this tool (check its format)',
  noKey: 'Key column not found: check the tool’s column mapping',
  emptyKey: 'Empty key',
  key: 'Key outside its format',
  duplicate: 'Duplicate key in the list',
  part: 'Part reference outside its format',
  quantity: 'Quantity is not a positive number',
  power: 'Power is not a number',
  tooMany: 'Too many lines: the rest of the file is refused',
} as const;
/** Lines a list may hold. */
export const MAX_LIST_LINES = 5000;

// ── Reading a native export ───────────────────────────────────────────────────────────────────────────────────────

export const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

export interface RawTable { headers: string[]; records: { line: number; cells: string[] }[] }

/**
 * Delimited text: the header line is the first line naming one of `expected` (folded), so that the metadata lines an export
 * puts above its table (EPLAN's report heading) are skipped; separator detected on it (tab, semicolon or comma).
 */
export function readDelimited(text: string, expected: readonly string[]): RawTable | null {
  const lines = text.replace(/^﻿/, '').split(/\r?\n/);
  const want = new Set(expected.map(fold));
  const sepOf = (l: string) => (l.includes('\t') ? '\t' : l.split(';').length >= l.split(',').length ? ';' : ',');
  const head = lines.findIndex((l) => l.trim() !== '' && splitLine(l, sepOf(l)).some((c) => want.has(fold(c))));
  if (head < 0) return null;
  const sep = sepOf(lines[head]);
  const headers = splitLine(lines[head], sep);
  const records: RawTable['records'] = [];
  for (let n = head + 1; n < lines.length; n++) if (lines[n].trim() !== '') records.push({ line: n + 1, cells: splitLine(lines[n], sep) });
  return { headers, records };
}

const decodeXml = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, '\'').replace(/&#(\d+);/g, (_m, d) => String.fromCharCode(Number(d))).replace(/&amp;/g, '&');

/** XML: every `<element …/>` (or `<element …>`) is a row, its attributes the columns (in the order first seen). */
export function readXmlElements(text: string, element: string): RawTable | null {
  if (!isXmlElement(element) || !/^\s*(<\?xml[^>]*\?>\s*)?</.test(text.replace(/^﻿/, ''))) return null;
  const re = new RegExp(`<${element.replace(/[.]/g, '\\.')}((?:\\s+[A-Za-z_][\\w.:-]*\\s*=\\s*"[^"]*")*)\\s*/?>`, 'g');
  const headers: string[] = [];
  const rows: { line: number; values: Map<string, string> }[] = [];
  for (const m of text.matchAll(re)) {
    const values = new Map<string, string>();
    for (const a of m[1].matchAll(/([A-Za-z_][\w.:-]*)\s*=\s*"([^"]*)"/g)) {
      if (!headers.includes(a[1])) headers.push(a[1]);
      values.set(a[1], decodeXml(a[2]).trim());
    }
    rows.push({ line: text.slice(0, m.index).split('\n').length, values });
  }
  if (!rows.length) return null;
  return { headers, records: rows.map((r) => ({ line: r.line, cells: headers.map((h) => r.values.get(h) ?? '') })) };
}

// ── Mapping and rows ──────────────────────────────────────────────────────────────────────────────────────────────

/** A row of an imported list: its key and the values of its fields (normalised; a tag read as Ingenium writes it). */
export interface ListRow { key: string; line: number; values: Partial<Record<ListField, string>> }
export interface ListRefusal { line: number; key: string; reason: string }
export interface ParsedExport {
  rows: ListRow[];
  refusals: ListRefusal[];
  /** The columns of the file used for each field. */
  mapping: { field: ListField; column: string }[];
  /** Columns of the file no field maps (shown, never read). */
  unmapped: string[];
}

/**
 * The P&ID tag a cell names: EPLAN's device tag `=FUNCTION+LOCATION-M-110` gives `M-110` (the structure identifiers before the
 * device tag are left out), a PLC variable `LT_101_PV` gives `LT-101`; null when no tag of the P&ID format can be read.
 */
export function tagOf(raw: string): string | null {
  const v = raw.trim().toUpperCase().replace(/\s+/g, '');
  if (!v) return null;
  if (isTag(v)) return v;
  const dt = /^(?:=[^+\-]+)?(?:\+[^-]+)?-(.+)$/.exec(v);
  if (dt && isTag(dt[1])) return dt[1];
  const plc = /^([A-Z]{1,8})_([A-Z0-9]{1,8})(?:_|$)/.exec(v);
  if (plc && isTag(`${plc[1]}-${plc[2]}`)) return `${plc[1]}-${plc[2]}`;
  return null;
}

const NUMBER = /^-?[0-9]+(?:[.,][0-9]+)?$/;

/**
 * Reads a native export with a tool's mapping: every row keyed (the key of the list kind), refused with its reason when it
 * cannot be read (a value outside its format is never guessed). Pure: nothing is written.
 */
export function parseNativeExport(text: string, tool: ImportTool): ParsedExport {
  const shape = LIST_SHAPE[tool.listKind];
  const allowed = tool.mappings.filter((m) => shape.fields.includes(m.field));
  const table = tool.format === 'xml' ? readXmlElements(text, tool.xmlElement ?? '') : readDelimited(text, allowed.map((m) => m.column));
  if (!table) return { rows: [], refusals: [{ line: 1, key: '—', reason: LIST_REASONS.unreadable }], mapping: [], unmapped: [] };
  const index = new Map<ListField, number>();
  const mapping: ParsedExport['mapping'] = [];
  for (const m of allowed) {
    const i = table.headers.findIndex((h) => fold(h) === fold(m.column));
    if (i >= 0 && !index.has(m.field)) { index.set(m.field, i); mapping.push({ field: m.field, column: table.headers[i] }); }
  }
  const used = new Set(index.values());
  const unmapped = table.headers.filter((h, i) => !used.has(i) && h.trim() !== '');
  if (!index.has(shape.key)) return { rows: [], refusals: [{ line: 1, key: '—', reason: LIST_REASONS.noKey }], mapping, unmapped };
  const rows: ListRow[] = [];
  const refusals: ListRefusal[] = [];
  const seen = new Set<string>();
  let count = 0;
  for (const r of table.records) {
    if (++count > MAX_LIST_LINES) { refusals.push({ line: r.line, key: '—', reason: LIST_REASONS.tooMany }); break; }
    const cell = (f: ListField) => (index.has(f) ? (r.cells[index.get(f)!] ?? '').trim() : '');
    const rawKey = cell(shape.key);
    if (!rawKey) { refusals.push({ line: r.line, key: '—', reason: LIST_REASONS.emptyKey }); continue; }
    let key: string | null;
    if (shape.key === 'tag') key = tagOf(rawKey);
    else if (shape.key === 'item') key = /^[0-9]{1,5}(\.[0-9]{1,3}){0,3}$/.test(rawKey) ? rawKey : null;
    else key = new RegExp(IMPORT_FORMATS.plcName).test(rawKey) ? rawKey : null;
    if (!key) { refusals.push({ line: r.line, key: rawKey.slice(0, 40), reason: LIST_REASONS.key }); continue; }
    if (seen.has(key)) { refusals.push({ line: r.line, key, reason: LIST_REASONS.duplicate }); continue; }
    const values: ListRow['values'] = {};
    for (const f of shape.fields) {
      const v = cell(f);
      if (v) values[f] = v.slice(0, 200);
    }
    values[shape.key] = key;
    if (values.part) {
      values.part = values.part.toUpperCase().replace(/\s+/g, '');
      if (!isPartRef(values.part)) { refusals.push({ line: r.line, key, reason: LIST_REASONS.part }); continue; }
    }
    if (values.quantity && !(NUMBER.test(values.quantity) && Number(values.quantity.replace(',', '.')) > 0)) { refusals.push({ line: r.line, key, reason: LIST_REASONS.quantity }); continue; }
    if (values.power && !NUMBER.test(values.power)) { refusals.push({ line: r.line, key, reason: LIST_REASONS.power }); continue; }
    if (values.quantity) values.quantity = String(Number(values.quantity.replace(',', '.')));
    if (values.power) values.power = String(Number(values.power.replace(',', '.')));
    // The P&ID tag of a row that is not keyed by it (a PLC variable, a BOM line): read from its column, else from the key.
    if (shape.key !== 'tag') {
      const t = tagOf(values.tag ?? '') ?? (shape.key === 'name' ? tagOf(key) : null);
      if (t) values.tag = t;
      else delete values.tag;
    }
    seen.add(key);
    rows.push({ key, line: r.line, values });
  }
  return { rows, refusals, mapping, unmapped };
}

// ── Differences with the previous revision ────────────────────────────────────────────────────────────────────────

export type DeltaAction = 'new' | 'changed' | 'unchanged';
export interface DeltaLine { key: string; action: DeltaAction; changes: { field: ListField; before: string | null; after: string | null }[] }
export interface ListDelta { lines: DeltaLine[]; removed: string[]; counts: { new: number; changed: number; unchanged: number; removed: number } }

/** The differences of a list with the previous applied revision of the same document (null: a first import, every row is new). */
export function diffList(previous: readonly ListRow[] | null, rows: readonly ListRow[]): ListDelta {
  const before = new Map((previous ?? []).map((r) => [r.key, r]));
  const lines = rows.map((r): DeltaLine => {
    const p = before.get(r.key);
    if (!p) return { key: r.key, action: 'new', changes: [] };
    const fields = [...new Set([...Object.keys(p.values), ...Object.keys(r.values)])] as ListField[];
    const changes = fields.filter((f) => (p.values[f] ?? null) !== (r.values[f] ?? null)).map((f) => ({ field: f, before: p.values[f] ?? null, after: r.values[f] ?? null }));
    return { key: r.key, action: changes.length ? 'changed' : 'unchanged', changes };
  });
  const keys = new Set(rows.map((r) => r.key));
  const removed = [...before.keys()].filter((k) => !keys.has(k));
  const count = (a: DeltaAction) => lines.filter((l) => l.action === a).length;
  return { lines, removed, counts: { new: count('new'), changed: count('changed'), unchanged: count('unchanged'), removed: removed.length } };
}

// ── Consistency checks detected at import (ING-D2: the fictitious company's rules of the beta) ──────────────────────

/** What a detection compares a list with: the project's P&ID tags and the latest applied list of every other kind. */
export interface DetectionContext {
  pidTags: readonly { tag: string; kind: PidTagKind; scope: PidScope; role: PidRole; plcType: PlcType | null; sheetRevision: string }[];
  latest: Partial<Record<ListKind, { revision: string; rows: readonly ListRow[] }>>;
  /** Codes of the active consistency rules (a detection of an inactive rule is not proposed). */
  activeRules: ReadonlySet<string>;
}
export interface DetectedCheck { rule: string; severity: 'blocking' | 'warning'; title: string; detail: string }

/** Tag prefixes of the electrical devices drawn on the P&ID (motors, drives, valves' solenoids, switchgear, transformers, PLC, HMI). */
export const ELECTRICAL_PREFIXES = ['M', 'VFD', 'XV', 'SW', 'TR', 'SIS', 'HMI'] as const;
/** Tag prefixes of the mechanical equipment drawn on the P&ID (pumps, motors, tanks, vessels, agitators, conveyors). */
export const MECHANICAL_PREFIXES = ['P', 'M', 'T', 'V', 'AG', 'CV'] as const;
const prefixOf = (tag: string) => tag.split('-')[0];
const listOf = (tags: readonly string[], max = 8) => [...tags].sort().slice(0, max).join(', ') + (tags.length > max ? ` (+${tags.length - max})` : '');

const LIST_NOUN: Record<ListKind, string> = {
  instrument_list: 'la liste des instruments', device_list: 'la liste des appareils', plc_tags: 'la table des variables', bom: 'la nomenclature',
};

/**
 * The consistency checks a list reveals against the P&ID and the other disciplines' lists (rules of ING-D2; the fictitious
 * company's rules for the beta, docs/DONNEES.md): the instrument list against the P&ID's instruments (`revision`), the device
 * list against the P&ID's electrical devices (`process-electrical`) and the PLC addresses (`electrical-automation`), the PLC tag
 * table against the P&ID's tags wired to a PLC (`process-automation`) and the device addresses (`electrical-automation`), the
 * mechanical BOM against the P&ID's mechanical equipment (`process-mechanical`). Titles and details are written in French: they
 * become the typed text of a check (shown as typed).
 */
export function detectChecks(kind: ListKind, revision: string, rows: readonly ListRow[], ctx: DetectionContext): DetectedCheck[] {
  const out: DetectedCheck[] = [];
  const ours = ctx.pidTags.filter((t) => t.scope !== 'client');
  const sheetRev = [...new Set(ours.map((t) => t.sheetRevision))].join(', ');
  const tagsIn = (rs: readonly ListRow[]) => new Set(rs.map((r) => r.values.tag).filter((t): t is string => !!t));
  const add = (rule: string, severity: DetectedCheck['severity'], title: string, detail: string) => {
    if (ctx.activeRules.has(rule)) out.push({ rule, severity, title, detail });
  };
  const name = `${LIST_NOUN[kind]} rév. ${revision}`;
  if (!ours.length && kind !== 'device_list' && kind !== 'plc_tags') return out;

  if (kind === 'instrument_list') {
    const listed = tagsIn(rows);
    const onPid = ours.filter((t) => t.kind === 'instrument').map((t) => t.tag);
    const missing = onPid.filter((t) => !listed.has(t));
    const extra = [...listed].filter((t) => !ours.some((p) => p.tag === t));
    if (extra.length) add('revision', 'warning', `Repères de ${name} absents du P&ID : ${listOf(extra)}`, `P&ID rév. ${sheetRev} · réimporter la liste de repères de la révision en vigueur`);
    if (missing.length) add('revision', 'warning', `Instruments du P&ID absents de ${name} : ${listOf(missing)}`, `P&ID rév. ${sheetRev}`);
  }
  if (kind === 'device_list') {
    const listed = tagsIn(rows);
    const expected = ours.filter((t) => (ELECTRICAL_PREFIXES as readonly string[]).includes(prefixOf(t.tag)) && t.role !== 'sensor').map((t) => t.tag);
    const missing = expected.filter((t) => !listed.has(t));
    if (missing.length) add('process-electrical', 'warning', `Appareils du P&ID absents de ${name} : ${listOf(missing)}`, `P&ID rév. ${sheetRev} · moteurs, variateurs, vannes, appareillage`);
    const plc = ctx.latest.plc_tags;
    if (plc) {
      const addresses = new Set(plc.rows.map((r) => r.values.address).filter(Boolean));
      const orphan = rows.filter((r) => r.values.address && !addresses.has(r.values.address)).map((r) => `${r.values.address} (${r.key})`);
      if (orphan.length) add('electrical-automation', 'warning', `Adresses de ${name} sans variable d’automate : ${listOf(orphan, 6)}`, `Table des variables rév. ${plc.revision}`);
    }
  }
  if (kind === 'plc_tags') {
    const listed = tagsIn(rows);
    const wired = ours.filter((t) => t.plcType).map((t) => t.tag);
    const missing = wired.filter((t) => !listed.has(t));
    const unknown = [...listed].filter((t) => !ours.some((p) => p.tag === t));
    if (missing.length) add('process-automation', 'blocking', `Repères du P&ID sans variable d’automate : ${listOf(missing)}`, `P&ID rév. ${sheetRev} · ${name}`);
    if (unknown.length) add('process-automation', 'warning', `Variables de ${name} sur des repères absents du P&ID : ${listOf(unknown)}`, `P&ID rév. ${sheetRev}`);
    const dev = ctx.latest.device_list;
    if (dev) {
      const addresses = new Set(rows.map((r) => r.values.address).filter(Boolean));
      const orphan = dev.rows.filter((r) => r.values.address && !addresses.has(r.values.address)).map((r) => `${r.values.address} (${r.key})`);
      if (orphan.length) add('electrical-automation', 'warning', `Adresses de la liste des appareils rév. ${dev.revision} sans variable dans ${name} : ${listOf(orphan, 6)}`, `Liste des appareils rév. ${dev.revision}`);
    }
  }
  if (kind === 'bom') {
    const listed = tagsIn(rows);
    const expected = ours.filter((t) => t.kind === 'equipment' && (MECHANICAL_PREFIXES as readonly string[]).includes(prefixOf(t.tag))).map((t) => t.tag);
    const missing = expected.filter((t) => !listed.has(t));
    if (missing.length) add('process-mechanical', 'warning', `Équipements du P&ID absents de ${name} : ${listOf(missing)}`, `P&ID rév. ${sheetRev} · colonne Repère de la nomenclature`);
  }
  return out;
}

// ── Import statuses ───────────────────────────────────────────────────────────────────────────────────────────────

export const LIST_IMPORT_STATUSES = ['staged', 'applied', 'discarded'] as const;
export type ListImportStatus = (typeof LIST_IMPORT_STATUSES)[number];
export const LIST_IMPORT_STATUS_LABEL: Record<ListImportStatus, string> = { staged: 'To apply', applied: 'Applied', discarded: 'Discarded' };

/** Refusals of the Server Functions of the assistant (EN source strings). */
export const LIST_IMPORT_REFUSALS = {
  tool: 'Unknown import tool, or not a tool of this discipline',
  document: 'No deliverable of this discipline has this number',
  revision: 'The list’s revision is not the deliverable’s current revision: start the new revision first',
  waiting: 'An import of this list is already waiting: apply or discard it first',
  nothing: 'The file gave no row: see the refusals',
  closed: 'This import is already closed',
  notFound: 'Import not found',
  consumers: 'Freeze this revision to give it as an input to other disciplines',
  file: 'Give a file, or paste its content',
  tooLarge: 'The file is too large (5 MB at most)',
  mapping: 'Each field maps one column at most, and the key field is required',
} as const;
