// The engineering pack (delivery 4; docs/spec/01 § 1, ING-12, contract K-08 of Arche): the share of the pack the group's
// engineering delivers on a project, measured against a standard list per machine type (families, weights, minimum number of
// documents expected), published to Arche for its G2 criterion « engineering pack > 80 % » under exactly the columns of
// keystone.pub_pack_ingenierie. Origin: Keystone's src/domain/engineering-pack.ts (R-191), rewritten for Ingenium:
//
//   Families       the five codes of the contract (pid, bom, layout, electrique, analyse_fonctionnelle), in contract order.
//   Standard list  one row per machine type and family (pack_templates): weight (whole %, a type totals 100 %) and minimum.
//                  The beta holds the fictitious list of ING-D4 (type UPR: 25 / 25 / 20 / 20 / 10 %) and the provisional list
//                  of Keystone (five families at 20 %, one document each) for the other types.
//   Equipments     the machine type of each equipment of the project (pack_equipments; R-185: a project supplies several
//                  machines); until Keystone publishes keystone.pub_equipements_projet (DI-K3) they come with the transfer from
//                  Keystone, then the engineering lead sets them.
//   Pieces         the deliverables of the project's engineering register whose Codex type (the prefix of the number: PID-…,
//                  BOM-…) maps to a family (pack_document_types); obsolete ones excluded; validated = released.
//   Formula        % = Σ weight × validated / expected ÷ Σ weight over the families with something expected, rounded to 0.1;
//                  expected = max(minimum, documents); a project without equipment has no pack. Computed on read, never stored.
import type { Gap, Refusal } from './transfer';
import { isDocumentNumber, type DeliverableStatus } from './register';
import { isProjectCode } from './vocab';

export const PACK_FAMILIES = ['pid', 'bom', 'layout', 'electrique', 'analyse_fonctionnelle'] as const;
export type PackFamily = (typeof PACK_FAMILIES)[number];
export const isPackFamily = (v: unknown): v is PackFamily => typeof v === 'string' && (PACK_FAMILIES as readonly string[]).includes(v);

/** EN source labels (t()). */
export const PACK_FAMILY_LABEL: Record<PackFamily, string> = {
  pid: 'P&ID', bom: 'Bill of materials', layout: 'Layout · machine plot plan', electrique: 'Electrical schematics & power balance', analyse_fonctionnelle: 'Functional analysis',
};

/** The family of a code read from an outside row or a file (the French words of the fictitious list ING-D4 included), else null. */
export function packFamilyOf(v: unknown): PackFamily | null {
  if (isPackFamily(v)) return v;
  const s = typeof v === 'string' ? v.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[\s-]+/g, '_') : '';
  const alias: Record<string, PackFamily> = {
    nomenclature: 'bom', implantation: 'layout', plan_d_ensemble: 'layout', electrical: 'electrique', schemas_electriques: 'electrique',
    functional_analysis: 'analyse_fonctionnelle', analyse: 'analyse_fonctionnelle', p_id: 'pid',
  };
  return isPackFamily(s) ? s : alias[s] ?? null;
}

/** G2 target of DIG-PRODI (pack above 80 %). */
export const PACK_TARGET_PCT = 80;
export const MAX_PACK_MIN_EXPECTED = 99;

export const PACK_FORMATS = {
  /** Code of a machine type (UPR, EMP, MEMU), as Keystone and Modulus name them. */
  machineType: '^[A-Z][A-Z0-9]{1,7}$',
  /** Code of a Codex document type (PID, BOM, GA). */
  codexType: '^[A-Z][A-Z0-9]{1,5}$',
} as const;
export const isMachineType = (v: unknown): v is string => typeof v === 'string' && new RegExp(PACK_FORMATS.machineType).test(v);
export const isCodexType = (v: unknown): v is string => typeof v === 'string' && new RegExp(PACK_FORMATS.codexType).test(v);

export interface PackStandardRow { family: PackFamily; weight: number; minExpected: number }

/** Keystone's provisional list (owner, 25 Oct 2026, pending C-9): the five families at 20 %, one document each. */
export const PROVISIONAL_PACK: readonly PackStandardRow[] = PACK_FAMILIES.map((family) => ({ family, weight: 20, minExpected: 1 }));

/** Keystone's provisional mapping of Codex's document types to the families (document_types.pack_family). */
export const DEFAULT_PACK_DOCUMENT_TYPES: Readonly<Record<string, PackFamily>> = { PID: 'pid', BOM: 'bom', GA: 'layout', SCH: 'electrique', FDS: 'analyse_fonctionnelle' };

export const PACK_WEIGHTS_ERROR = 'The weights of the engineering pack must total 100 %';
export const PACK_INVALID_ERROR = 'Each family needs a whole weight from 0 to 100 % and a minimum from 0 to 99';

export const packWeightTotal = (rows: readonly { weight: number }[]) => rows.reduce((s, r) => s + (Number.isFinite(r.weight) ? r.weight : 0), 0);

/** A machine type's list as typed: every family once, whole weights 0–100 totalling 100, whole minimums 0–99. EN refusal or null. */
export function packStandardError(rows: readonly { family: unknown; weight: unknown; minExpected: unknown }[]): string | null {
  if (rows.length !== PACK_FAMILIES.length) return PACK_INVALID_ERROR;
  const seen = new Set<string>();
  for (const r of rows) {
    if (!isPackFamily(r.family) || seen.has(r.family)) return PACK_INVALID_ERROR;
    seen.add(r.family);
    if (typeof r.weight !== 'number' || !Number.isInteger(r.weight) || r.weight < 0 || r.weight > 100) return PACK_INVALID_ERROR;
    if (typeof r.minExpected !== 'number' || !Number.isInteger(r.minExpected) || r.minExpected < 0 || r.minExpected > MAX_PACK_MIN_EXPECTED) return PACK_INVALID_ERROR;
  }
  return packWeightTotal(rows as readonly PackStandardRow[]) === 100 ? null : PACK_WEIGHTS_ERROR;
}

/** Rows in contract order, missing families at weight 0 (a type always shows the five families). */
export function normalisePackRows(rows: readonly PackStandardRow[]): PackStandardRow[] {
  return PACK_FAMILIES.map((family) => rows.find((r) => r.family === family) ?? { family, weight: 0, minExpected: 0 });
}

/**
 * The standard list of a project from its equipments' types, in equipment order (the main one first): a family is in the pack
 * when one type weighs it; weight of the first type that has it, minimum = the highest among those types.
 */
export function projectPackStandard(typesInOrder: readonly (readonly PackStandardRow[])[]): PackStandardRow[] {
  const out: PackStandardRow[] = [];
  for (const family of PACK_FAMILIES) {
    const having = typesInOrder.map((rows) => rows.find((r) => r.family === family)).filter((r): r is PackStandardRow => !!r && r.weight > 0);
    if (!having.length) continue;
    out.push({ family, weight: having[0].weight, minExpected: Math.max(...having.map((r) => r.minExpected)) });
  }
  return out;
}

/** The Codex type of a document number: its prefix (PID-HLT-026 → PID). */
export const codexTypeOfNumber = (number: string): string => number.split('-')[0] ?? '';

/** A deliverable of the register counted by the pack. */
export interface PackPiece { number: string; title: string; family: PackFamily; status: DeliverableStatus; revision: string }

/** The deliverables of a project counted by the pack (their type maps to a family), obsolete ones included (shown, not counted). */
export function packPieces(deliverables: readonly { number: string; title: string; status: DeliverableStatus; revision: string }[], mapping: Readonly<Record<string, PackFamily>>): PackPiece[] {
  return deliverables.flatMap((d) => {
    const family = mapping[codexTypeOfNumber(d.number)];
    return family ? [{ number: d.number, title: d.title, family, status: d.status, revision: d.revision }] : [];
  });
}

export interface PackFamilyResult { family: PackFamily; weight: number; minExpected: number; expected: number; validated: number; ratio: number }
export interface PackCompleteness { families: PackFamilyResult[]; pct: number; measured: boolean; meetsTarget: boolean }

const round1 = (x: number) => Math.round(x * 10 + 1e-9) / 10;

/** The weighted completeness of a project's pack (same formula as pub_pack_ingenierie.pct_pondere). */
export function packCompleteness(standard: readonly PackStandardRow[], pieces: readonly { family: PackFamily; status: DeliverableStatus }[]): PackCompleteness {
  const families = standard.map((s) => {
    const mine = pieces.filter((d) => d.family === s.family && d.status !== 'obsolete');
    const expected = Math.max(s.minExpected, mine.length);
    const validated = mine.filter((d) => d.status === 'released').length;
    return { family: s.family, weight: s.weight, minExpected: s.minExpected, expected, validated, ratio: expected > 0 ? validated / expected : 0 };
  });
  const counted = families.filter((f) => f.expected > 0);
  const den = counted.reduce((s, f) => s + f.weight, 0);
  const pct = den > 0 ? round1((100 * counted.reduce((s, f) => s + f.weight * f.ratio, 0)) / den) : 0;
  return { families, pct, measured: den > 0, meetsTarget: den > 0 && pct > PACK_TARGET_PCT };
}

// ── The standard list as a file (ING-D4: « type_machine;famille;poids_pct;minimum ») ──────────────────────────────

export interface TemplateRow { machineType: string; family: PackFamily; weight: number; minExpected: number }

/** Reads a standard list file (`;` or `,`, a header line), every type completed to the five families; refusals per line. */
export function parsePackTemplateCsv(text: string): { rows: TemplateRow[]; refusals: { line: number; reason: string }[] } {
  const lines = text.replace(/^﻿/, '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const rows: TemplateRow[] = [];
  const refusals: { line: number; reason: string }[] = [];
  lines.forEach((l, i) => {
    const cells = l.split(/[;,]/).map((c) => c.trim());
    if (i === 0 && !/^\d/.test(cells[2] ?? '')) return;
    const [type, fam, w, m] = cells;
    const family = packFamilyOf(fam);
    const weight = Number(w);
    const min = Number(m);
    if (!isMachineType(type) || !family || !Number.isInteger(weight) || weight < 0 || weight > 100 || !Number.isInteger(min) || min < 0 || min > MAX_PACK_MIN_EXPECTED)
      refusals.push({ line: i + 1, reason: 'A value is outside its format' });
    else rows.push({ machineType: type, family, weight, minExpected: min });
  });
  return { rows, refusals };
}

// ── Transfer from Keystone (keystone.pub_reprise_pack, request DI-K2) ─────────────────────────────────────────────

/** Natures of the rows of keystone.pub_reprise_pack: a row of a type's standard list, a project's equipment, a document type. */
export const PACK_NATURES = ['liste_type', 'equipement', 'type_document'] as const;
export interface PackEquipmentRec { projectCode: string; keystoneId: string | null; equipmentRef: string; machineType: string; position: number }
export interface PackRecords { templates: (TemplateRow & { keystoneId: string | null })[]; equipments: PackEquipmentRec[]; documentTypes: { codexType: string; family: PackFamily }[] }
export interface PackPlan { records: PackRecords; counts: Record<string, number>; refusals: Refusal[]; gaps: Gap[] }

const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : typeof v === 'number' ? String(v) : null);
export const EQUIPMENT_REF = '^[A-Za-z0-9][A-Za-z0-9 ._/#-]{0,59}$';
export const isEquipmentRef = (v: unknown): v is string => typeof v === 'string' && new RegExp(EQUIPMENT_REF).test(v);

/** The plan of the transfer of the pack: every row parsed, refused with a reason when it cannot be imported. */
export function planPackTransfer(rows: readonly Record<string, unknown>[], projects: ReadonlySet<string>): PackPlan {
  const records: PackRecords = { templates: [], equipments: [], documentTypes: [] };
  const refusals: Refusal[] = [];
  const counts: Record<string, number> = { read: rows.length };
  const seen = new Set<string>();
  const refuse = (nature: string, key: string, reason: string) => refusals.push({ nature, key, reason });
  for (const r of rows) {
    const nature = typeof r.nature === 'string' ? r.nature : '';
    const d = (r.donnees && typeof r.donnees === 'object' ? r.donnees : {}) as Record<string, unknown>;
    if (!(PACK_NATURES as readonly string[]).includes(nature)) { refuse(nature || '—', String(r.keystone_id ?? '—'), 'Unknown nature'); continue; }
    if (nature === 'liste_type') {
      const type = str(d.type_machine)?.toUpperCase() ?? '';
      const family = packFamilyOf(d.famille);
      const weight = Number(d.poids);
      const min = Number(d.minimum ?? 0);
      const key = `${type}/${String(d.famille ?? '')}`;
      if (!isMachineType(type) || !family || !Number.isInteger(weight) || weight < 0 || weight > 100 || !Number.isInteger(min) || min < 0 || min > MAX_PACK_MIN_EXPECTED) { refuse(nature, key, 'A value is outside its format'); continue; }
      if (seen.has(`t:${type}/${family}`)) { refuse(nature, key, 'Duplicate'); continue; }
      seen.add(`t:${type}/${family}`);
      records.templates.push({ machineType: type, family, weight, minExpected: min, keystoneId: str(r.keystone_id) });
    } else if (nature === 'equipement') {
      const project = str(r.projet_code) ?? '';
      const ref = str(d.equipement) ?? '';
      const type = str(d.type_machine)?.toUpperCase() ?? '';
      const position = Number(d.position ?? 0);
      const key = `${project} ${ref}`;
      if (!isProjectCode(project) || !projects.has(project)) { refuse(nature, key, 'Project not published by Keystone'); continue; }
      if (!isEquipmentRef(ref) || !isMachineType(type) || !Number.isInteger(position) || position < 0) { refuse(nature, key, 'A value is outside its format'); continue; }
      if (seen.has(`e:${project}/${ref}`)) { refuse(nature, key, 'Duplicate'); continue; }
      seen.add(`e:${project}/${ref}`);
      records.equipments.push({ projectCode: project, keystoneId: str(r.keystone_id), equipmentRef: ref, machineType: type, position });
    } else {
      const type = str(d.type)?.toUpperCase() ?? '';
      const family = packFamilyOf(d.famille);
      if (!isCodexType(type) || !family) { refuse(nature, type || '—', 'A value is outside its format'); continue; }
      if (seen.has(`d:${type}`)) { refuse(nature, type, 'Duplicate'); continue; }
      seen.add(`d:${type}`);
      records.documentTypes.push({ codexType: type, family });
    }
    counts[nature] = (counts[nature] ?? 0) + 1;
  }
  // A type whose weights do not total 100 % is kept as Keystone gives it (Keystone's own rule); the administrator corrects it.
  counts.refused = refusals.length;
  return { records, counts, refusals, gaps: [] };
}

/** Documents of the register checked against the formats (a number of the mapping must be a document number). */
export const isPackDocument = (n: string) => isDocumentNumber(n);

/** Refusals of the Server Functions of the pack (EN source strings). */
export const PACK_REFUSALS = {
  unknownType: 'No standard list for this machine type: add it in « Pack templates » first',
  duplicateEquipment: 'This equipment already has a machine type: change it instead',
  equipment: 'Equipment not found',
} as const;
