// Reference data of every new database, demonstration or production: the four engineering disciplines (docs/spec/01; the real
// list, leads and headcount come with ING-D1). Labels in French, typed data (shown as typed).
import { DISCIPLINE_CODES, type DisciplineCode } from '@/domain/vocab';
import { CE_DEFAULTS, CE_KINDS } from '@/domain/ce';
import { ceRequirements, columnMappings, consistencyRules, disciplines, importTools } from '../schema';
import { TOOL_SEEDS } from './fictitious/company';
import type { Tx } from '../types';

export const DISCIPLINE_SEEDS: Readonly<Record<DisciplineCode, string>> = {
  process: 'Process', mechanical: 'Mécanique', electrical: 'Électrique', automation: 'Automatisme',
};

/** Consistency rules between disciplines (Keystone's six rules; ING-D2 gives the real list). French labels, typed data. */
export const RULE_SEEDS: readonly [string, string][] = [
  ['process-mechanical', 'Process ↔ Mécanique'], ['process-electrical', 'Process ↔ Électrique'], ['electrical-automation', 'Électrique ↔ Automatisme'],
  ['process-automation', 'Process ↔ Automatisme'], ['mechanical-electrical', 'Mécanique ↔ Électrique'], ['revision', 'Alignement des révisions'],
];

export async function seedReference(tx: Tx): Promise<void> {
  let position = 0;
  for (const code of DISCIPLINE_CODES) await tx.insert(disciplines).values({ code, label: DISCIPLINE_SEEDS[code], position: ++position });
  position = 0;
  for (const [code, label] of RULE_SEEDS) await tx.insert(consistencyRules).values({ code, label, position: ++position });
  await seedImportTools(tx);
  await seedCeRequirements(tx);
}

/** The lists of the CE file (delivery 4): Annex III and Annex IV headings by number and short title (EN source strings). */
export async function seedCeRequirements(tx: Tx): Promise<void> {
  let position = 0;
  for (const kind of CE_KINDS)
    for (const r of CE_DEFAULTS[kind]) await tx.insert(ceRequirements).values({ kind, code: r.code, title: r.title, position: ++position, isDefault: true }).onConflictDoNothing();
}

/**
 * The tools of the import assistant and their column mapping (lot 2b-bis): the fictitious formats of the beta (ING-D3, owner
 * 30 Nov 2026), a starting point the administration changes when a real export differs.
 */
export async function seedImportTools(tx: Tx): Promise<void> {
  let position = 0;
  for (const t of TOOL_SEEDS) {
    await tx.insert(importTools).values({ code: t.code, label: t.label, discipline: t.discipline, listKind: t.listKind, format: t.format, xmlElement: t.xmlElement, position: ++position });
    for (const [sourceColumn, targetField] of t.mappings) await tx.insert(columnMappings).values({ toolCode: t.code, sourceColumn, targetField });
  }
}
