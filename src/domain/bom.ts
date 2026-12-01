// Engineering bill of materials (delivery 3; docs/spec/03 § 4, docs/spec/04 § 2, ING-07, ING-08): the BOM of each equipment of a
// project (R-185 of Keystone: a project supplies several machines of different types and quantities), in revisions — one working
// revision at a time, a released revision frozen — started from the BOM frozen at the sale in Modulus (ING-08) and completed by
// the engineering; its gap with the sold BOM is computed on read, never stored. No price: prices, valuation and shortages stay in
// Keystone, which reads the BOM through ingenium.pub_nomenclatures. Pure rules and vocabularies (labels are EN source strings).
import { PID_SCOPES, PID_SCOPE_LABEL, isActivityCode, isPartRef, type PidScope } from './pid';
import { REGISTER_FORMATS } from './register';
import { equipmentOf, TRANSFER_GAPS } from './transfer';
import { can } from './rights';
import type { RoleKey } from '@/config/roles';
import type { DisciplineCode } from './vocab';

export { PID_SCOPES as BOM_SCOPES, PID_SCOPE_LABEL as BOM_SCOPE_LABEL, type PidScope as BomScope };

/** State of a revision of an equipment's BOM: the working one (one at most), released (frozen), superseded by a later release. */
export const BOM_REVISION_STATES = ['working', 'released', 'superseded'] as const;
export type BomRevisionState = (typeof BOM_REVISION_STATES)[number];
export const BOM_REVISION_STATE_LABEL: Record<BomRevisionState, string> = { working: 'Working', released: 'Released', superseded: 'Superseded' };

/** Where a BOM row comes from: Keystone's mirror (before the switch-over), the demonstration's simulation, or Ingenium. */
export const BOM_SOURCES = ['keystone', 'simulation', 'ingenium'] as const;
export type BomSource = (typeof BOM_SOURCES)[number];

/** Where a line comes from: the sold BOM of Modulus (ING-08), the engineering, or Keystone (transfer). */
export const BOM_LINE_ORIGINS = ['sold', 'engineering', 'keystone'] as const;
export type BomLineOrigin = (typeof BOM_LINE_ORIGINS)[number];
export const BOM_LINE_ORIGIN_LABEL: Record<BomLineOrigin, string> = { sold: 'Sold BOM', engineering: 'Engineering', keystone: 'Keystone' };

export const BOM_FORMATS = {
  /** Equipment of a Keystone project (EQ-01), R-185. */
  equipment: '^EQ-[0-9]{2,3}$',
  revision: REGISTER_FORMATS.revision,
  /** Keystone's stage code (etudes, fabrication_assemblage). */
  stage: '^[a-z][a-z_]{1,39}$',
  /** Machine code of Modulus's catalogue (UPR-40, TRL-25T). */
  machine: '^[A-Z][A-Z0-9]{0,7}(-[A-Z0-9]{1,8}){0,3}$',
} as const;
export const isEquipmentRef = (v: unknown): v is string => typeof v === 'string' && new RegExp(BOM_FORMATS.equipment).test(v);

export const BOM_REFUSALS = {
  notFound: 'Bill of materials not found',
  heldInKeystone: 'Held in Keystone until the BOM’s switch-over: read only here',
  noWorking: 'No working revision: start a new revision first',
  working: 'A working revision is already open',
  frozen: 'A released revision is frozen',
  lineExists: 'This part is already on the BOM at this place: change its quantity',
  lineNotFound: 'BOM line not found',
  unknownPart: 'Unknown part reference',
  partRetired: 'An obsolete part is never added to a BOM',
  parentNotOnBom: 'The parent assembly is not on this BOM',
  empty: 'An empty BOM is not released',
  notSeedable: 'The working revision already has lines: the sold BOM starts an empty BOM only',
  noSold: 'No sold BOM for this equipment',
  equipment: 'Unknown equipment of the project',
} as const;

// ── Rights ────────────────────────────────────────────────────────────────────────────────────────────────────────

export interface BomActor { roles: readonly RoleKey[]; disciplines: readonly DisciplineCode[] }

/** Edits the working BOM: an engineer or designer on the project's team, or the engineering lead (spec 02). */
export const writesBom = (a: BomActor) => can(a.roles, 'validate_parts') || ((can(a.roles, 'engineering') || can(a.roles, 'parts')) && a.disciplines.length > 0);
/** Releases a revision (freezes it): the engineering lead. */
export const releasesBom = (a: BomActor) => can(a.roles, 'validate_parts');

// ── Lines, gap and comparison ─────────────────────────────────────────────────────────────────────────────────────

export interface BomLineLike { partRef: string; parentRef: string | null; quantity: number; scope: PidScope }

/** Total quantity per part reference (per unit of the equipment). */
export function quantitiesByPart(lines: readonly Pick<BomLineLike, 'partRef' | 'quantity'>[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const l of lines) m.set(l.partRef, round(Number(m.get(l.partRef) ?? 0) + Number(l.quantity)));
  return m;
}

const round = (n: number) => Math.round(n * 1000) / 1000;

export const GAP_KINDS = ['same', 'quantity', 'added', 'removed'] as const;
export type GapKind = (typeof GAP_KINDS)[number];
export const GAP_KIND_LABEL: Record<GapKind, string> = { same: 'As sold', quantity: 'Quantity changed', added: 'Added by the engineering', removed: 'Sold, not in the BOM' };

export interface GapLine { partRef: string; kind: GapKind; sold: number; engineering: number; designation: string | null }

/**
 * The gap between the BOM sold (Modulus, per unit of the equipment) and the engineering BOM (per unit): one line per part, kind
 * same / quantity / added / removed. Computed on read (docs/spec/04 § 1), never stored.
 */
export function bomGap(sold: readonly { article: string; quantity: number; designation?: string | null }[], engineering: readonly Pick<BomLineLike, 'partRef' | 'quantity'>[]): GapLine[] {
  const s = new Map<string, { q: number; d: string | null }>();
  for (const l of sold) {
    const cur = s.get(l.article);
    s.set(l.article, { q: round((cur?.q ?? 0) + Number(l.quantity)), d: cur?.d ?? l.designation ?? null });
  }
  const e = quantitiesByPart(engineering);
  const refs = [...new Set([...s.keys(), ...e.keys()])].sort();
  return refs.map((ref) => {
    const sq = s.get(ref)?.q ?? 0;
    const eq = e.get(ref) ?? 0;
    const kind: GapKind = !s.has(ref) ? 'added' : !e.has(ref) ? 'removed' : sq === eq ? 'same' : 'quantity';
    return { partRef: ref, kind, sold: sq, engineering: eq, designation: s.get(ref)?.d ?? null };
  });
}

export const DIFF_KINDS = ['added', 'removed', 'quantity'] as const;
export type DiffKind = (typeof DIFF_KINDS)[number];
export const DIFF_KIND_LABEL: Record<DiffKind, string> = { added: 'Part added', removed: 'Part removed', quantity: 'Quantity' };

/** The comparison of two revisions of a BOM (from → to): parts added, removed, or whose quantity changed. */
export function compareBom(from: readonly Pick<BomLineLike, 'partRef' | 'quantity'>[], to: readonly Pick<BomLineLike, 'partRef' | 'quantity'>[]) {
  const a = quantitiesByPart(from);
  const b = quantitiesByPart(to);
  const out: { partRef: string; kind: DiffKind; from: number; to: number }[] = [];
  for (const ref of [...new Set([...a.keys(), ...b.keys()])].sort()) {
    const qa = a.get(ref);
    const qb = b.get(ref);
    if (qa == null) out.push({ partRef: ref, kind: 'added', from: 0, to: qb! });
    else if (qb == null) out.push({ partRef: ref, kind: 'removed', from: qa, to: 0 });
    else if (qa !== qb) out.push({ partRef: ref, kind: 'quantity', from: qa, to: qb });
  }
  return out;
}

export interface BomTreeLine<L> { line: L; depth: number }

/** The lines as an assembly tree: roots (no parent) first in position order, each followed by the lines under it. */
export function bomTree<L extends BomLineLike & { position: number }>(lines: readonly L[]): BomTreeLine<L>[] {
  const out: BomTreeLine<L>[] = [];
  const sorted = [...lines].sort((a, b) => a.position - b.position || a.partRef.localeCompare(b.partRef));
  const placed = new Set<L>();
  const walk = (parent: string | null, depth: number, path: readonly string[]) => {
    for (const l of sorted.filter((x) => x.parentRef === parent)) {
      if (placed.has(l) || path.includes(l.partRef)) continue;
      placed.add(l);
      out.push({ line: l, depth });
      walk(l.partRef, depth + 1, [...path, l.partRef]);
    }
  };
  walk(null, 0, []);
  // A line whose parent is not on the BOM is shown at the root (it is refused on entry; a Keystone row may carry one).
  for (const l of sorted) if (!placed.has(l)) out.push({ line: l, depth: 0 });
  return out;
}

// ── Sold BOM (Modulus, ING-08) ────────────────────────────────────────────────────────────────────────────────────

/** A line of the sold BOM as modulus.pub_bom_configurations_vendues gives it (asked in DI-O1): one row per article of a sold line. */
export interface SoldBomRow {
  configurationRef: string; version: number; inForce: boolean; projectCode: string | null; line: number; machineCode: string; machineQuantity: number;
  article: string; designation: string | null; quantity: number; unit: string | null; origin: string | null;
}

/** A row of modulus.pub_bom_configurations_vendues, else null. */
export function soldRowOf(r: Record<string, unknown>): SoldBomRow | null {
  const s = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null);
  const n = (v: unknown) => (typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v) : NaN);
  const article = s(r.article);
  const machine = s(r.machine_code);
  const qty = n(r.quantite);
  const mq = n(r.quantite_machines);
  const line = n(r.ligne);
  const version = n(r.version);
  if (!s(r.configuration_ref) || !article || !isPartRef(article) || !machine || !Number.isFinite(qty) || qty <= 0 || !Number.isInteger(line) || !Number.isInteger(version)) return null;
  return {
    configurationRef: s(r.configuration_ref)!, version, inForce: r.en_vigueur !== false, projectCode: s(r.projet_code), line, machineCode: machine,
    machineQuantity: Number.isInteger(mq) && mq > 0 ? mq : 1, article, designation: s(r.designation), quantity: qty, unit: s(r.unite), origin: s(r.origine),
  };
}

export interface EquipmentLike { ref: string; catalogueCode: string | null; position: number; quantity: number }

/**
 * Which sold line each equipment of a project matches (the version in force of the configuration ordered for the project): the
 * equipment's catalogue code of Modulus is the sold line's machine; several equipments of the same machine take the sold lines
 * in order. Returns, per equipment, the sold BOM **per unit** of the equipment (the sold quantities divided by the machines sold).
 */
export function soldBomByEquipment(equipments: readonly EquipmentLike[], rows: readonly SoldBomRow[]): Map<string, { configurationRef: string; version: number; line: number; machineCode: string; lines: { article: string; designation: string | null; quantity: number }[] }> {
  const live = rows.filter((r) => r.inForce);
  const lines = [...new Map(live.map((r) => [`${r.configurationRef}|${r.line}`, r])).values()].sort((a, b) => a.configurationRef.localeCompare(b.configurationRef) || a.line - b.line);
  const used = new Set<string>();
  const out = new Map<string, { configurationRef: string; version: number; line: number; machineCode: string; lines: { article: string; designation: string | null; quantity: number }[] }>();
  for (const e of [...equipments].sort((a, b) => a.position - b.position)) {
    if (!e.catalogueCode) continue;
    const l = lines.find((x) => x.machineCode === e.catalogueCode && !used.has(`${x.configurationRef}|${x.line}`));
    if (!l) continue;
    used.add(`${l.configurationRef}|${l.line}`);
    const per = Math.max(1, l.machineQuantity);
    out.set(e.ref, {
      configurationRef: l.configurationRef, version: l.version, line: l.line, machineCode: l.machineCode,
      lines: live.filter((r) => r.configurationRef === l.configurationRef && r.line === l.line).map((r) => ({ article: r.article, designation: r.designation, quantity: round(r.quantity / per) })),
    });
  }
  return out;
}

// ── Keystone's BOM and its transfer ───────────────────────────────────────────────────────────────────────────────

const SCOPE_OF: Record<string, PidScope> = { keystone: 'engineering', engineering: 'engineering', ingenierie: 'engineering', overlay: 'overlay', surcouche: 'overlay', client: 'client' };

export interface BomLineRec { projectCode: string; equipmentRef: string | null; partRef: string; parentRef: string | null; quantity: number; scope: PidScope; activityCode: string | null; note: string | null; position: number; keystoneId: string | null }
export interface BomPlan { lines: BomLineRec[]; counts: Record<string, number>; refusals: { nature: string; key: string; reason: string }[]; gaps: { nature: string; key: string; reason: string }[] }
export const BOM_NATURES = ['ligne', 'racine', 'comparaison'] as const;
export const BOM_TRANSFER_REASONS = ['Unknown equipment of the project'] as const;
/**
 * Gaps of the BOM's transfer. Keystone's root assemblies (`racine`, project_assembly_roots) are, in Ingenium, the lines without a
 * parent: a root that is a line of the project is kept by that line (counted `racine`); one that is not is noted in the run with
 * its quantity. Keystone's revision comparisons (`comparaison`, revision_diffs) are computed by Ingenium, never stored: each is
 * noted in the run with its lines.
 */
export const BOM_TRANSFER_GAPS = {
  root: 'Root assembly of Keystone that is not a line of the project: noted in this run',
  comparison: 'Revision comparison of Keystone: Ingenium computes its own, Keystone’s is noted in this run',
} as const;

/**
 * The plan of a transfer of the BOM from keystone.pub_reprise_nomenclatures (DI-K2: `nature` ligne, `projet_code`, `keystone_id`,
 * `donnees` with `article`, `quantite`, `perimetre`, `activite`, `equipement`, `note`, `parent`). Keystone keeps one BOM per project
 * and no revision: each equipment's lines become its working revision A; `equipments` are the equipments of each project
 * published by Keystone (an unknown equipment is refused; none = common to the project). Every quantity is per unit of the
 * equipment (Keystone's project quantity divided by the equipment's quantity).
 */
export function planBomTransfer(rows: readonly Record<string, unknown>[], projects: ReadonlySet<string>, parts: ReadonlySet<string>, equipments: ReadonlyMap<string, number>): BomPlan {
  const lines: BomLineRec[] = [];
  const refusals: BomPlan['refusals'] = [];
  const gaps: BomPlan['gaps'] = [];
  const counts: Record<string, number> = { read: rows.length };
  const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null);
  const byProject = new Map<string, string[]>();
  for (const k of equipments.keys()) { const [p, ref] = k.split(' '); byProject.set(p, [...(byProject.get(p) ?? []), ref]); }
  const later: Record<string, unknown>[] = [];
  // Lines Keystone ties to an equipment first, so that attaching a line without one never makes Keystone's own line a duplicate.
  const hasEq = (r: Record<string, unknown>) => Number(!str(((r.donnees ?? {}) as Record<string, unknown>).equipement));
  for (const r of [...rows].sort((a, b) => hasEq(a) - hasEq(b))) {
    if (r.nature === 'racine' || r.nature === 'comparaison') { later.push(r); continue; }
    const d = (r.donnees && typeof r.donnees === 'object' ? r.donnees : {}) as Record<string, unknown>;
    const project = str(r.projet_code);
    const part = str(d.article);
    const key = `${project ?? '—'} ${part ?? str(r.keystone_id) ?? '—'}`;
    if (r.nature !== 'ligne') { refusals.push({ nature: String(r.nature ?? '—'), key, reason: 'Unknown nature' }); continue; }
    if (!project || !projects.has(project)) { refusals.push({ nature: 'ligne', key, reason: 'Project not published by Keystone' }); continue; }
    const eqGiven = str(d.equipement);
    const qty = typeof d.quantite === 'number' ? d.quantite : Number(str(d.quantite)?.replace(',', '.'));
    const scope = SCOPE_OF[(str(d.perimetre) ?? 'keystone').toLowerCase()];
    const activity = str(d.activite);
    const parent = str(d.parent);
    if (!part || !isPartRef(part) || !Number.isFinite(qty) || qty <= 0 || !scope || (activity && !isActivityCode(activity)) || (eqGiven && !isEquipmentRef(eqGiven)) || (parent && !isPartRef(parent))) {
      refusals.push({ nature: 'ligne', key, reason: 'A value is outside its format' }); continue;
    }
    if (!parts.has(part)) { refusals.push({ nature: 'ligne', key, reason: 'Unknown part reference' }); continue; }
    if (eqGiven && !equipments.has(`${project} ${eqGiven}`)) { refusals.push({ nature: 'ligne', key, reason: 'Unknown equipment of the project' }); continue; }
    // A line Keystone gives without equipment: the project's only equipment, else common to the project and « to attach ».
    const same = (eq: string | null) => lines.some((l) => l.projectCode === project && l.equipmentRef === eq && l.partRef === part && l.parentRef === parent);
    let eqRaw = equipmentOf(eqGiven, project, byProject, { nature: 'ligne', key, gaps, counts });
    // The only equipment already has this part (Keystone's own line), or Keystone's project quantity does not split evenly into its
    // units: the line stays common to the project, « to attach », rather than refused or turned into a fraction of a part.
    if (!eqGiven && eqRaw && ((same(eqRaw) && !same(null)) || qty % Math.max(1, equipments.get(`${project} ${eqRaw}`) ?? 1) !== 0)) {
      counts.equipment_attached -= 1;
      counts.equipment_to_attach = (counts.equipment_to_attach ?? 0) + 1;
      gaps.push({ nature: 'ligne', key, reason: TRANSFER_GAPS.toAttach });
      eqRaw = null;
    }
    if (lines.some((l) => l.projectCode === project && l.equipmentRef === eqRaw && l.partRef === part && l.parentRef === parent)) { refusals.push({ nature: 'ligne', key, reason: 'Duplicate' }); continue; }
    const per = eqRaw ? Math.max(1, equipments.get(`${project} ${eqRaw}`) ?? 1) : 1;
    lines.push({
      projectCode: project, equipmentRef: eqRaw, partRef: part, parentRef: parent, quantity: round(qty / per), scope, activityCode: activity, note: str(d.note),
      position: lines.filter((l) => l.projectCode === project && l.equipmentRef === eqRaw).length + 1, keystoneId: str(r.keystone_id),
    });
  }
  for (const r of later) {
    const d = (r.donnees && typeof r.donnees === 'object' ? r.donnees : {}) as Record<string, unknown>;
    if (r.nature === 'racine') {
      const project = str(r.projet_code);
      const part = str(d.article);
      const qty = typeof d.quantite === 'number' ? d.quantite : Number(str(d.quantite)?.replace(',', '.'));
      const key = `${project ?? '—'} ${part ?? str(r.keystone_id) ?? '—'}`;
      if (!project || !projects.has(project)) { refusals.push({ nature: 'racine', key, reason: 'Project not published by Keystone' }); continue; }
      if (!part || !isPartRef(part) || !Number.isFinite(qty) || qty <= 0) { refusals.push({ nature: 'racine', key, reason: 'A value is outside its format' }); continue; }
      if (!parts.has(part)) { refusals.push({ nature: 'racine', key, reason: 'Unknown part reference' }); continue; }
      counts.racine = (counts.racine ?? 0) + 1;
      if (!lines.some((l) => l.projectCode === project && l.partRef === part && !l.parentRef)) gaps.push({ nature: 'racine', key: `${key} × ${qty}`, reason: BOM_TRANSFER_GAPS.root });
    } else {
      const assembly = str(d.assemblage);
      const from = str(d.de), to = str(d.a);
      const key = `${assembly ?? str(r.keystone_id) ?? '—'} ${from ?? '?'} → ${to ?? '?'}`;
      if (!assembly || !isPartRef(assembly) || !from || !to) { refusals.push({ nature: 'comparaison', key, reason: 'A value is outside its format' }); continue; }
      const diff = Array.isArray(d.lignes) ? (d.lignes as Record<string, unknown>[]) : [];
      const text = diff.slice(0, 40).map((l) => `${str(l.chemin) ?? str(l.libelle) ?? '?'} ${l.quantite_de ?? '—'}→${l.quantite_a ?? '—'}${str(l.type) ? ` ${str(l.type)}` : ''}`).join(' ; ');
      counts.comparaison = (counts.comparaison ?? 0) + 1;
      gaps.push({ nature: 'comparaison', key: `${key}${str(d.date) ? ` · ${str(d.date)!.slice(0, 10)}` : ''}${str(d.eco) ? ` · ${str(d.eco)}` : ''} · ${diff.length} : ${text}`.slice(0, 2000), reason: BOM_TRANSFER_GAPS.comparison });
    }
  }
  Object.assign(counts, { ligne: lines.length, refused: refusals.length });
  return { lines, counts, refusals, gaps };
}
