// Technical reference of the parts (delivery 3; docs/spec/03 § 4, docs/spec/04 § 2, ING-06): a part's technical data — never a
// price nor a stock, which stay in Keystone —, its status and revision, its equivalents, the assemblies it is made of (structures)
// and whether it is a wear or a spare part. References (ART-…) never change; a new reference comes from the numbering file of the
// design offices (ING-D5, D9-18 of Keystone). Pure rules and vocabularies, shared by the schema (CHECK constraints), the data
// layer, the Keystone transfer and the pages (labels are EN source strings translated through t()). Origin: Keystone's PLM screen
// (`parts`, `part_equivalents`, `assembly_links`, R-102), rewritten for Ingenium.
import { PART_STATUSES, PID_FORMATS, isPartRef, type PartStatus } from './pid';
import { REGISTER_FORMATS } from './register';
import { can } from './rights';
import type { RoleKey } from '@/config/roles';

export { PART_STATUSES, isPartRef, type PartStatus };

// ── Vocabularies (Keystone's codes, so that ingenium.pub_articles publishes the same values as keystone.pub_articles) ─────

/** Part types: the 13 codes of Keystone's `parts.part_type`, in Keystone's order. */
export const PART_TYPES = [
  'structural', 'heavy_equipment', 'electrical', 'hvac', 'fire_safety', 'architectural', 'medical', 'mechanical', 'electronics', 'it_hardware',
  'assembly', 'consumable', 'software',
] as const;
export type PartType = (typeof PART_TYPES)[number];
export const PART_TYPE_LABEL: Record<PartType, string> = {
  structural: 'Structural', heavy_equipment: 'Heavy equipment', electrical: 'Electrical', hvac: 'HVAC', fire_safety: 'Fire & safety', architectural: 'Architectural',
  medical: 'Medical', mechanical: 'Mechanical', electronics: 'Electronics', it_hardware: 'IT hardware', assembly: 'Assembly', consumable: 'Consumable', software: 'Software',
};
export const isPartType = (v: unknown): v is PartType => typeof v === 'string' && (PART_TYPES as readonly string[]).includes(v);

export const MAKE_BUY = ['manufactured', 'purchased'] as const;
export type MakeBuy = (typeof MAKE_BUY)[number];
export const MAKE_BUY_LABEL: Record<MakeBuy, string> = { manufactured: 'Manufactured', purchased: 'Purchased' };

export const PART_UNITS = ['pc', 'm', 'kg', 'set'] as const;
export type PartUnit = (typeof PART_UNITS)[number];
export const PART_UNIT_LABEL: Record<PartUnit, string> = { pc: 'Piece', m: 'Metre', kg: 'Kilogram', set: 'Set' };

/** Wear part (PU) or spare part (PR), Keystone's codes. */
export const WEAR_SPARE = ['PU', 'PR'] as const;
export type WearSpare = (typeof WEAR_SPARE)[number];
export const WEAR_SPARE_LABEL: Record<WearSpare, string> = { PU: 'Wear part (PU)', PR: 'Spare part (PR)' };

/** Equivalent (interchangeable) or replacement (supersedes the part, one way). */
export const EQUIVALENT_KINDS = ['equivalent', 'replacement'] as const;
export type EquivalentKind = (typeof EQUIVALENT_KINDS)[number];
export const EQUIVALENT_KIND_LABEL: Record<EquivalentKind, string> = { equivalent: 'Equivalent', replacement: 'Replaced by' };

/** Where a part comes from: Keystone's mirror (before the switch-over), the demonstration's simulation, or Ingenium. */
export const PART_SOURCES = ['keystone', 'simulation', 'ingenium'] as const;
export type PartSource = (typeof PART_SOURCES)[number];

/** Numbering families of the numbering file (ING-D5); a part created in Ingenium takes its number in its family's range. */
export const PART_FAMILY_FORMAT = '^[a-z][a-z0-9_-]{1,29}$';

/** Formats (POSIX regular expressions, also the CHECK constraints). */
export const PART_FORMATS = {
  partRef: PID_FORMATS.partRef,
  revision: REGISTER_FORMATS.revision,
  /** Customs (HS) code: 4 to 10 digits, dots allowed (8504.40). */
  hsCode: '^[0-9]{4}(\\.?[0-9]{2}){0,3}$',
  /** ECO of Vigie (ECO-2026-014). */
  eco: '^ECO-[0-9]{4}-[0-9]{3,5}$',
  family: PART_FAMILY_FORMAT,
} as const;
export const isHsCode = (v: unknown): v is string => typeof v === 'string' && new RegExp(PART_FORMATS.hsCode).test(v);
export const isEcoNumber = (v: unknown): v is string => typeof v === 'string' && new RegExp(PART_FORMATS.eco).test(v);

// ── Rights ────────────────────────────────────────────────────────────────────────────────────────────────────────

/** Creates a part, types its technical data, its equivalents and structure (designers, engineers, engineering lead). */
export const writesParts = (roles: readonly RoleKey[]) => can(roles, 'parts');
/** Validates a part, marks it outdated or obsolete (engineering lead). */
export const validatesParts = (roles: readonly RoleKey[]) => can(roles, 'validate_parts');

// ── Validation (spec 02 § 3, Keystone R-102) ────────────────────────────────────────────────────────────────────────

export interface PartFacts {
  name: string;
  revision: string | null;
  makeBuy: MakeBuy;
  hsCode: string | null;
  hsNotApplicable: boolean;
  exportReviewed: boolean;
  leadWeeks: number | null;
  manufacturerRef: string | null;
}

export const VALIDATION_GAP = {
  revision: 'No revision',
  hsCode: 'No customs (HS) code, nor « not applicable »',
  export: 'Export control not reviewed',
  leadTime: 'No lead time',
  manufacturerRef: 'No manufacturer reference',
} as const;
export type ValidationGap = keyof typeof VALIDATION_GAP;

/**
 * What a part lacks to be validated (spec 02: refused without an HS code, an export review, a lead time, a manufacturer
 * reference): the lead time and the manufacturer reference are asked of a purchased part only (a manufactured part's reference
 * is its drawing). Empty = may be validated.
 */
export function validationGaps(p: PartFacts): ValidationGap[] {
  const out: ValidationGap[] = [];
  if (!p.revision) out.push('revision');
  if (!p.hsNotApplicable && !isHsCode(p.hsCode)) out.push('hsCode');
  if (!p.exportReviewed) out.push('export');
  if (p.makeBuy === 'purchased' && (p.leadWeeks == null || p.leadWeeks < 0)) out.push('leadTime');
  if (p.makeBuy === 'purchased' && !p.manufacturerRef?.trim()) out.push('manufacturerRef');
  return out;
}

/** The changes of a part's history written by Ingenium (EN source strings); any other is a reason as typed (a new revision). */
export const PART_HISTORY_CHANGES = ['Part created', 'Transferred from Keystone', 'Validated', 'Marked outdated', 'Marked obsolete'] as const;
export const isHistoryChange = (v: string) => (PART_HISTORY_CHANGES as readonly string[]).includes(v);

/** Status changes an engineering lead may make (spec 04: outdated and obsolete only through an ECO released in Vigie). */
export const PART_MOVES = ['validate', 'outdate', 'obsolete'] as const;
export type PartMove = (typeof PART_MOVES)[number];
export const PART_MOVE_LABEL: Record<PartMove, string> = { validate: 'Validate', outdate: 'Mark outdated', obsolete: 'Mark obsolete' };
export const PART_MOVE_TO: Record<PartMove, PartStatus> = { validate: 'validated', outdate: 'outdated', obsolete: 'obsolete' };

export const PART_REFUSALS = {
  notFound: 'Part not found',
  heldInKeystone: 'Held in Keystone until the parts’ switch-over: read only here',
  duplicate: 'A part already has this reference',
  gaps: 'The part cannot be validated yet: complete its data first',
  notFromState: 'This change is not open in the part’s state',
  eco: 'Give the number of the ECO released in Vigie (ECO-2026-014)',
  ecoUnknown: 'This ECO is not in Vigie',
  ecoNotReleased: 'This ECO is not released in Vigie yet',
  ecoUnavailable: 'Vigie is unavailable (source unavailable): the ECO cannot be checked, try again later',
  frozen: 'A validated part changes through a new revision',
  revision: 'The new revision must follow the current one',
  self: 'A part cannot be its own equivalent nor its own component',
  unknownPart: 'Unknown part reference',
  cycle: 'This link would make the part a component of itself',
  linkExists: 'This link already exists',
  numbering: 'No free number left in this family of the numbering file',
  family: 'Unknown numbering family',
  refFormat: 'Part reference outside its format',
} as const;

/** A move of the status, or the refusal (EN source string). */
export function partMoveRefusal(move: PartMove, status: PartStatus, gaps: readonly ValidationGap[], eco: string | null): string | null {
  if (move === 'validate') {
    if (status !== 'not_validated') return PART_REFUSALS.notFromState;
    return gaps.length ? PART_REFUSALS.gaps : null;
  }
  if (move === 'outdate' && status !== 'validated') return PART_REFUSALS.notFromState;
  if (move === 'obsolete' && status !== 'validated' && status !== 'outdated') return PART_REFUSALS.notFromState;
  return isEcoNumber(eco) ? null : PART_REFUSALS.eco;
}

/** An ECO as Vigie publishes it (vigie.pub_ordres_modification: `number`, `status`). */
export interface VigieEco { number: string; status: string }

/** What the Vigie connector read for an ECO number: `off` = not read (format only, INGENIUM_VIGIE=off). */
export type EcoCheck = { source: 'off' | 'unavailable'; eco: null } | { source: 'vigie' | 'simulation'; eco: VigieEco | null };

/** Refusal of the ECO a part is retired on, once its format is right: it must exist and be released in Vigie (null = accepted). */
export function ecoCheckRefusal(c: EcoCheck): string | null {
  if (c.source === 'off') return null;
  if (c.source === 'unavailable') return PART_REFUSALS.ecoUnavailable;
  if (!c.eco) return PART_REFUSALS.ecoUnknown;
  return c.eco.status === 'released' ? null : PART_REFUSALS.ecoNotReleased;
}

/** The revision after `rev`: A → B, Z → AA, 1 → 2, AZ → BA. */
export function nextRevision(rev: string | null): string {
  if (!rev) return 'A';
  if (/^[0-9]+$/.test(rev)) return String(Number(rev) + 1);
  const chars = rev.split('');
  let i = chars.length - 1;
  while (i >= 0) {
    if (chars[i] !== 'Z' && /[A-Y]/.test(chars[i])) {
      chars[i] = String.fromCharCode(chars[i].charCodeAt(0) + 1);
      return chars.join('');
    }
    chars[i] = 'A';
    i--;
  }
  return `A${chars.join('')}`;
}

/** Compares two revisions in their order (A < B < … < Z < AA; numbers by value). */
export function compareRevisions(a: string, b: string): number {
  if (/^[0-9]+$/.test(a) && /^[0-9]+$/.test(b)) return Number(a) - Number(b);
  return a.length - b.length || a.localeCompare(b);
}

// ── Structures (assembly links) ─────────────────────────────────────────────────────────────────────────────────────

export interface AssemblyLink { parentRef: string; childRef: string; quantity: number; position: number }

/** True when linking `child` under `parent` would make a part a component of itself (directly or through its components). */
export function wouldCycle(links: readonly Pick<AssemblyLink, 'parentRef' | 'childRef'>[], parent: string, child: string): boolean {
  if (parent === child) return true;
  const children = new Map<string, string[]>();
  for (const l of links) children.set(l.parentRef, [...(children.get(l.parentRef) ?? []), l.childRef]);
  const seen = new Set<string>();
  const stack = [child];
  while (stack.length) {
    const x = stack.pop()!;
    if (x === parent) return true;
    if (seen.has(x)) continue;
    seen.add(x);
    stack.push(...(children.get(x) ?? []));
  }
  return false;
}

export interface TreeNode { ref: string; quantity: number; position: number; depth: number; path: string }

/** The structure under `root`, depth first in position order (a cycle stops at the repeated part). */
export function structureTree(links: readonly AssemblyLink[], root: string, maxDepth = 8): TreeNode[] {
  const out: TreeNode[] = [];
  const walk = (ref: string, depth: number, path: string[]) => {
    if (depth > maxDepth) return;
    const kids = links.filter((l) => l.parentRef === ref).sort((a, b) => a.position - b.position || a.childRef.localeCompare(b.childRef));
    for (const k of kids) {
      if (path.includes(k.childRef)) continue;
      out.push({ ref: k.childRef, quantity: k.quantity, position: k.position, depth, path: [...path, k.childRef].join('/') });
      walk(k.childRef, depth + 1, [...path, k.childRef]);
    }
  };
  walk(root, 1, [root]);
  return out;
}

/** The assemblies a part is a component of (where-used in the reference). */
export const parentsOf = (links: readonly AssemblyLink[], ref: string) => links.filter((l) => l.childRef === ref);

// ── Numbering file (ING-D5) ─────────────────────────────────────────────────────────────────────────────────────────

export interface NumberingRange { family: string; start: number; end: number }
export interface Numbering { system: string | null; prefix: string; digits: number; next: number | null; ranges: NumberingRange[]; articles: { ref: string; family: string | null; label: string | null }[] }

const attr = (tag: string, name: string): string | null => {
  const m = new RegExp(`\\b${name}="([^"]*)"`).exec(tag);
  return m ? m[1].replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&') : null;
};

/**
 * Reads the XML numbering file of the design offices (format of the fictitious file of the beta, ING-D5):
 * `<numerotation systeme prefixe chiffres prochain>` with `<plage famille debut fin/>` and `<article ref famille libelle/>`.
 * Null when the file is not of this shape.
 */
export function parseNumberingFile(xml: string): Numbering | null {
  const root = /<numerotation\b[^>]*>/.exec(xml)?.[0];
  if (!root) return null;
  const prefix = attr(root, 'prefixe');
  const digits = Number(attr(root, 'chiffres'));
  if (!prefix || !/^[A-Z][A-Z0-9]{0,5}-$/.test(prefix) || !Number.isInteger(digits) || digits < 3 || digits > 10) return null;
  const nextRaw = attr(root, 'prochain');
  const next = nextRaw && /^[0-9]+$/.test(nextRaw) ? Number(nextRaw) : null;
  const ranges: NumberingRange[] = [];
  for (const m of xml.matchAll(/<plage\b[^>]*\/?>/g)) {
    const family = attr(m[0], 'famille');
    const start = Number(attr(m[0], 'debut'));
    const end = Number(attr(m[0], 'fin'));
    if (family && new RegExp(PART_FAMILY_FORMAT).test(family) && Number.isInteger(start) && Number.isInteger(end) && start <= end) ranges.push({ family, start, end });
  }
  const articles = [...xml.matchAll(/<article\b[^>]*\/?>/g)].map((m) => ({ ref: attr(m[0], 'ref') ?? '', family: attr(m[0], 'famille'), label: attr(m[0], 'libelle') }))
    .filter((a) => isPartRef(a.ref));
  return { system: attr(root, 'systeme'), prefix, digits, next, ranges, articles };
}

/**
 * The next free reference of a family: above every number already taken in the family's range (the references held by Ingenium
 * and those the file lists) and not below the file's `prochain` when it falls in the range. Null when the range is full or the
 * family unknown.
 */
export function nextPartRef(n: Numbering, family: string, taken: Iterable<string>): string | null {
  const range = n.ranges.find((r) => r.family === family);
  if (!range) return null;
  const re = new RegExp(`^${n.prefix.replace(/[-]/g, '\\-')}([0-9]{${n.digits}})$`);
  let max = range.start - 1;
  for (const ref of [...taken, ...n.articles.map((a) => a.ref)]) {
    const m = re.exec(ref);
    if (!m) continue;
    const v = Number(m[1]);
    if (v >= range.start && v <= range.end && v > max) max = v;
  }
  let candidate = max + 1;
  if (n.next != null && n.next >= range.start && n.next <= range.end && n.next > candidate) candidate = n.next;
  if (candidate > range.end) return null;
  return `${n.prefix}${String(candidate).padStart(n.digits, '0')}`;
}

// ── Keystone's labels and the transfer of the parts ─────────────────────────────────────────────────────────────────

const norm = (v: unknown) => (typeof v === 'string' ? v.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[\s&-]+/g, '_') : '');

/** Keystone's part type, as a code (structural) or its label (« Fire & safety »), else null. */
export function partTypeOf(v: unknown): PartType | null {
  const s = norm(v);
  if (isPartType(s)) return s;
  return ({ fire_safety: 'fire_safety', it_hardware: 'it_hardware', heavy_equipment: 'heavy_equipment', mecanique: 'mechanical', electrique: 'electrical', electronique: 'electronics', structure: 'structural', consommable: 'consumable', ensemble: 'assembly', logiciel: 'software' } as Record<string, PartType>)[s] ?? null;
}

/** Make / buy as Keystone gives it (manufactured, purchased, « Made », « Purchased »), else null. */
export function makeBuyOf(v: unknown): MakeBuy | null {
  const s = norm(v);
  if (s === 'manufactured' || s === 'made' || s === 'fabrique' || s === 'make') return 'manufactured';
  if (s === 'purchased' || s === 'buy' || s === 'achete') return 'purchased';
  return null;
}

/** Keystone's status codes or labels (« Not validated »), else null. */
export function partStatusOf(v: unknown): PartStatus | null {
  const s = norm(v);
  if ((PART_STATUSES as readonly string[]).includes(s)) return s as PartStatus;
  return ({ out_of_date: 'outdated', perime: 'outdated', non_valide: 'not_validated', valide: 'validated', obsolete: 'obsolete' } as Record<string, PartStatus>)[s] ?? null;
}

export interface PartRec {
  ref: string; name: string; revision: string | null; status: PartStatus; partType: PartType; makeBuy: MakeBuy; unit: PartUnit; family: string | null;
  hsCode: string | null; hsNotApplicable: boolean; exportRestriction: string | null; exportReviewed: boolean; manufacturerName: string | null; manufacturerRef: string | null;
  leadWeeks: number | null; wearSpare: WearSpare | null; material: string | null; massKg: number | null; technicalNote: string | null; keystoneId: string | null;
}
export interface EquivalentRec { partRef: string; equivalentRef: string; kind: EquivalentKind; note: string | null }
export interface StructureRec { parentRef: string; childRef: string; quantity: number; position: number; note: string | null }
export interface PartsRecords { parts: PartRec[]; equivalents: EquivalentRec[]; structures: StructureRec[] }
export interface PartsPlan { records: PartsRecords; counts: Record<string, number>; refusals: { nature: string; key: string; reason: string }[]; gaps: { nature: string; key: string; reason: string }[] }

/** Natures of the rows of keystone.pub_reprise_articles (asked in DI-K2). */
export const PARTS_NATURES = ['article', 'equivalent', 'structure', 'rechange'] as const;
/**
 * Gaps of the parts' transfer: Keystone's recommended spare lists per system (`rechange`, table spare_list_lines) have no table in
 * Ingenium (delivery 3: the wear / spare flag is the part's, spare orders and stock stay in Keystone; question ING-70): each line is
 * noted in the run with its content, and a list that disagrees with the part's flag is pointed out.
 */
export const PARTS_TRANSFER_GAPS = {
  spareList: 'Spare list of a system: no list in Ingenium, the line is noted in this run (spare orders stay in Keystone, ING-70)',
  spareFlag: 'The spare list gives another wear / spare flag than the part (the part is kept as Keystone gives it)',
} as const;
export const PARTS_TRANSFER_REASONS = ['Unknown nature', 'A value is outside its format', 'Duplicate', 'Unknown part reference', 'This link would make the part a component of itself'] as const;

const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);
const num = (v: unknown): number | null => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v.replace(',', '.')) : NaN;
  return Number.isFinite(n) ? n : null;
};
const bool = (v: unknown) => v === true || v === 'true' || v === 't' || v === 1 || v === 'oui';

/** A part as Keystone's transfer view or keystone.pub_articles gives it, else the reason it is refused. */
export function partFromRow(d: Record<string, unknown>, keystoneId: string | null = null): PartRec | string {
  const ref = str(d.ref ?? d.reference);
  const name = str(d.name ?? d.libelle ?? d.nom);
  const status = partStatusOf(d.status ?? d.statut);
  const partType = partTypeOf(d.part_type ?? d.type);
  const makeBuy = makeBuyOf(d.make_buy ?? d.fabrication_achat);
  const revRaw = str(d.revision);
  const revision = revRaw && new RegExp(PART_FORMATS.revision).test(revRaw) ? revRaw : null;
  const unitRaw = str(d.unit ?? d.unite) ?? 'pc';
  const unit = (PART_UNITS as readonly string[]).includes(unitRaw) ? (unitRaw as PartUnit) : null;
  const hs = str(d.hs_code ?? d.code_hs);
  const ws = str(d.wear_spare ?? d.usure_rechange);
  const lead = num(d.lead_weeks ?? d.delai_semaines);
  const family = str(d.famille ?? d.family);
  const mass = num(d.masse_kg ?? d.mass_kg);
  if (!ref || !isPartRef(ref) || !name || !status || !partType || !makeBuy || !unit) return 'A value is outside its format';
  if ((revRaw && !revision) || (hs && !isHsCode(hs)) || (ws && ws !== 'PU' && ws !== 'PR') || (lead != null && (!Number.isInteger(lead) || lead < 0 || lead > 520))
    || (family && !new RegExp(PART_FAMILY_FORMAT).test(family)) || (mass != null && (mass < 0 || mass > 1_000_000))) return 'A value is outside its format';
  return {
    ref, name, revision, status, partType, makeBuy, unit, family, hsCode: hs, hsNotApplicable: bool(d.hs_non_applicable ?? d.hs_not_applicable),
    exportRestriction: str(d.export_restriction ?? d.restriction_export), exportReviewed: bool(d.export_reviewed ?? d.export_verifie),
    manufacturerName: str(d.fabricant ?? d.manufacturer), manufacturerRef: str(d.ref_fabricant ?? d.manufacturer_ref), leadWeeks: lead, wearSpare: ws as WearSpare | null,
    material: str(d.matiere ?? d.material), massKg: mass, technicalNote: str(d.note_technique ?? d.technical_note), keystoneId,
  };
}

/**
 * The plan of a transfer of the parts from keystone.pub_reprise_articles (DI-K2: one row per object, `nature` article |
 * equivalent | structure, `keystone_id`, `donnees`): every row parsed, refused with its reason when it cannot be imported
 * (unknown nature, a value outside its format, a duplicate, a link to an unknown part, a cycle). Never an overwrite.
 */
export function planPartsTransfer(rows: readonly Record<string, unknown>[]): PartsPlan {
  const records: PartsRecords = { parts: [], equivalents: [], structures: [] };
  const refusals: PartsPlan['refusals'] = [];
  const refuse = (nature: string, key: string, reason: string) => refusals.push({ nature, key, reason });
  const byNature = (n: string) => rows.filter((r) => r.nature === n);
  for (const r of rows) if (!(PARTS_NATURES as readonly string[]).includes(String(r.nature))) refuse(String(r.nature ?? '—'), String(r.keystone_id ?? '—'), 'Unknown nature');
  const data = (r: Record<string, unknown>) => (r.donnees && typeof r.donnees === 'object' ? (r.donnees as Record<string, unknown>) : {});
  for (const r of byNature('article')) {
    const p = partFromRow(data(r), str(r.keystone_id));
    if (typeof p === 'string') { refuse('article', String(data(r).ref ?? r.keystone_id ?? '—'), p); continue; }
    if (records.parts.some((x) => x.ref === p.ref)) { refuse('article', p.ref, 'Duplicate'); continue; }
    records.parts.push(p);
  }
  const known = new Set(records.parts.map((p) => p.ref));
  for (const r of byNature('equivalent')) {
    const d = data(r);
    const a = str(d.article);
    const b = str(d.equivalent);
    const kind = str(d.type) === 'replacement' || str(d.type) === 'remplacement' ? 'replacement' : 'equivalent';
    const key = `${a ?? '—'} ↔ ${b ?? '—'}`;
    if (!a || !b || !isPartRef(a) || !isPartRef(b) || a === b) { refuse('equivalent', key, 'A value is outside its format'); continue; }
    if (!known.has(a) || !known.has(b)) { refuse('equivalent', key, 'Unknown part reference'); continue; }
    if (records.equivalents.some((x) => x.partRef === a && x.equivalentRef === b)) { refuse('equivalent', key, 'Duplicate'); continue; }
    records.equivalents.push({ partRef: a, equivalentRef: b, kind, note: str(d.note) });
  }
  for (const r of byNature('structure')) {
    const d = data(r);
    const parent = str(d.parent);
    const child = str(d.enfant ?? d.child);
    const qty = num(d.quantite ?? d.quantity);
    const pos = num(d.position) ?? records.structures.filter((s) => s.parentRef === parent).length + 1;
    const key = `${parent ?? '—'} > ${child ?? '—'}`;
    if (!parent || !child || !isPartRef(parent) || !isPartRef(child) || qty == null || qty <= 0 || qty > 1_000_000 || !Number.isInteger(pos) || pos < 1 || pos > 9999) { refuse('structure', key, 'A value is outside its format'); continue; }
    if (!known.has(parent) || !known.has(child)) { refuse('structure', key, 'Unknown part reference'); continue; }
    if (records.structures.some((x) => x.parentRef === parent && x.childRef === child)) { refuse('structure', key, 'Duplicate'); continue; }
    if (wouldCycle(records.structures, parent, child)) { refuse('structure', key, 'This link would make the part a component of itself'); continue; }
    records.structures.push({ parentRef: parent, childRef: child, quantity: qty, position: pos, note: str(d.note) });
  }
  const gaps: PartsPlan['gaps'] = [];
  let spares = 0;
  for (const r of byNature('rechange')) {
    const d = data(r);
    const system = str(d.systeme);
    const part = str(d.article);
    const kind = str(d.type)?.toUpperCase() ?? null;
    const qty = num(d.quantite_par_systeme ?? d.quantite);
    const key = `${system ?? '—'} > ${part ?? '—'}`;
    if (!system || !part || !isPartRef(system) || !isPartRef(part) || (kind !== 'PU' && kind !== 'PR') || qty == null || qty <= 0 || qty > 1_000_000) { refuse('rechange', key, 'A value is outside its format'); continue; }
    if (!known.has(system) || !known.has(part)) { refuse('rechange', key, 'Unknown part reference'); continue; }
    const note = str(d.note);
    gaps.push({ nature: 'rechange', key: `${key} · ${kind} × ${qty}${note ? ` · ${note.slice(0, 120)}` : ''}`, reason: PARTS_TRANSFER_GAPS.spareList });
    const flag = records.parts.find((x) => x.ref === part)?.wearSpare ?? null;
    if (flag !== kind) gaps.push({ nature: 'rechange', key: `${part} : ${flag ?? '—'} ≠ ${kind}`, reason: PARTS_TRANSFER_GAPS.spareFlag });
    spares++;
  }
  const counts: Record<string, number> = {
    read: rows.length, article: records.parts.length, equivalent: records.equivalents.length, structure: records.structures.length, rechange: spares, refused: refusals.length,
  };
  return { records, counts, refusals, gaps };
}

// ── Lists and indicators ────────────────────────────────────────────────────────────────────────────────────────────

export interface PartLike { ref: string; name: string; status: PartStatus; partType: PartType; wearSpare: WearSpare | null; manufacturerRef: string | null; family: string | null }

/** Filter of the parts list: status, type, wear/spare, text (reference, name, manufacturer reference). */
export function filterParts<P extends PartLike>(rows: readonly P[], f: { status?: PartStatus | null; type?: PartType | null; spare?: boolean; q?: string }): P[] {
  const q = (f.q ?? '').trim().toLowerCase();
  return rows.filter((p) => (!f.status || p.status === f.status) && (!f.type || p.partType === f.type) && (!f.spare || !!p.wearSpare)
    && (!q || p.ref.toLowerCase().includes(q) || p.name.toLowerCase().includes(q) || (p.manufacturerRef ?? '').toLowerCase().includes(q)));
}

export function partCounts(rows: readonly (PartLike & { gaps: number })[]) {
  return {
    total: rows.length,
    validated: rows.filter((p) => p.status === 'validated').length,
    toValidate: rows.filter((p) => p.status === 'not_validated').length,
    incomplete: rows.filter((p) => p.status === 'not_validated' && p.gaps > 0).length,
    retired: rows.filter((p) => p.status === 'outdated' || p.status === 'obsolete').length,
    spares: rows.filter((p) => !!p.wearSpare).length,
  };
}
