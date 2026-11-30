// What the demonstration adds from the fictitious company of the beta (owner, 30 Nov 2026: fictitious data only): the profile of
// its design offices (ING-D1), the history of the import assistant on HLT-026 (instrument list rev C and device list rev B
// applied; instrument list rev D and PLC tag table rev A staged, their plans to check), and its drawings — Keystone's simulated
// mirror switched over to Ingenium (dry run, then applied), then one synchronisation of the simulated PDM vault.
import { addDays } from '@norma/charte/ds/task-rules';
import { eq } from 'drizzle-orm';
import { parseNativeExport, type ImportTool } from '@/domain/list-import';
import { DISCIPLINE_CODES } from '@/domain/vocab';
import { runDrawingsTransferTx } from '@/server/integrations/keystone/drawings';
import { simulatedKeystoneDrawings } from '@/server/integrations/keystone/drawings-demo';
import { syncVaultTx } from '@/server/integrations/pdm/vault';
import { simulatedVault } from '@/server/integrations/pdm/vault-demo';
import { disciplines, engImports } from '../../schema';
import type { Tx } from '../../types';
import { FICTITIOUS_DISCIPLINES, TOOL_SEEDS } from './company';
import { EPLAN_DEVICE_LIST, INSTRUMENT_LIST_REV_C, INSTRUMENT_LIST_REV_D, TIA_PLC_TAGS } from './exports';

const toolOf = (code: string): ImportTool => {
  const t = TOOL_SEEDS.find((x) => x.code === code)!;
  return { ...t, mappings: t.mappings.map(([column, field]) => ({ column, field })) };
};

export async function seedFictitiousEngineering(tx: Tx, now: Date, today: string): Promise<void> {
  for (const d of DISCIPLINE_CODES) {
    const p = FICTITIOUS_DISCIPLINES[d];
    await tx.update(disciplines).set({ leadRole: p.leadRole, engineers: p.engineers, designers: p.designers, tools: [...p.tools] }).where(eq(disciplines.code, d));
  }
  const at = (daysAgo: number, hour = 10) => new Date(`${addDays(today, -daysAgo)}T${String(hour).padStart(2, '0')}:00:00Z`);
  const imports: { tool: string; discipline: string; doc: string; rev: string; file: string; text: string; by: string; staged: number; applied: number | null }[] = [
    { tool: 'autocad-pid', discipline: 'process', doc: 'LST-INS-026', rev: 'C', file: 'autocad-pid_liste-instruments_LST-INS-026_rev-C.csv', text: INSTRUMENT_LIST_REV_C, by: 'Claire Renaud', staged: 80, applied: 79 },
    { tool: 'eplan-devices', discipline: 'electrical', doc: 'SCH-ELE-026', rev: 'B', file: 'eplan_liste-appareils_SCH-ELE-026_rev-B.csv', text: EPLAN_DEVICE_LIST, by: 'Inès Barbier', staged: 57, applied: 57 },
    { tool: 'autocad-pid', discipline: 'process', doc: 'LST-INS-026', rev: 'D', file: 'autocad-pid_liste-instruments_LST-INS-026_rev-D.csv', text: INSTRUMENT_LIST_REV_D, by: 'Claire Renaud', staged: 1, applied: null },
    { tool: 'tia-tags', discipline: 'automation', doc: 'VAR-PLC-026', rev: 'A', file: 'tia-portal_variables-api_VAR-PLC-026_rev-A.xml', text: TIA_PLC_TAGS, by: 'Hugo Lemaire', staged: 0, applied: null },
  ];
  for (const i of imports) {
    const tool = toolOf(i.tool);
    const parsed = parseNativeExport(i.text, tool);
    const applied = i.applied != null;
    await tx.insert(engImports).values({
      projectCode: 'HLT-026', discipline: i.discipline, toolCode: tool.code, listKind: tool.listKind, documentNumber: i.doc, revision: i.rev, fileName: i.file,
      status: applied ? 'applied' : 'staged', rows: parsed.rows, refusals: parsed.refusals, mapping: parsed.mapping, unmapped: parsed.unmapped,
      counts: applied ? { new: parsed.rows.length, changed: 0, unchanged: 0, removed: 0, refused: parsed.refusals.length, checks: 0 } : null,
      frozen: applied ? false : null, consumers: applied ? [] : null, openedChecks: applied ? [] : null,
      stagedAt: at(i.staged, 9), stagedByName: i.by, closedAt: applied ? at(i.applied!) : null, closedByName: applied ? i.by : null,
    });
  }
  // Lot 2c: the drawings switched over like the register and the P&ID, then the simulated vault read once.
  const actor = { userId: null, name: 'Jeu de démonstration', role: null };
  const rows = simulatedKeystoneDrawings(today);
  await runDrawingsTransferTx(tx, { rows, source: 'simulation', apply: false, at: new Date(now.getTime() - 120_000), actor });
  await runDrawingsTransferTx(tx, { rows, source: 'simulation', apply: true, at: new Date(now.getTime() - 60_000), actor });
  await syncVaultTx(tx, { vault: simulatedVault(today), mode: 'simulation', at: now });
}
