// What the demonstration adds from the fictitious company of the beta (owner, 30 Nov 2026: fictitious data only): the profile of
// its design offices (ING-D1), the history of the import assistant on HLT-026 (instrument list rev C and device list rev B
// applied; instrument list rev D and PLC tag table rev A staged, their plans to check), and its drawings — Keystone's simulated
// mirror switched over to Ingenium (dry run, then applied), then one synchronisation of the simulated PDM vault.
import { addDays } from '@norma/charte/ds/task-rules';
import { parseNativeExport, type ImportTool } from '@/domain/list-import';
import { DISCIPLINE_CODES } from '@/domain/vocab';
import { runDrawingsTransferTx } from '@/server/integrations/keystone/drawings';
import { simulatedKeystoneDrawings } from '@/server/integrations/keystone/drawings-demo';
import { syncVaultTx } from '@/server/integrations/pdm/vault';
import { simulatedVault } from '@/server/integrations/pdm/vault-demo';
import { and, eq } from 'drizzle-orm';
import { nextPartRef, parseNumberingFile } from '@/domain/parts';
import { writeAudit } from '@/server/db/helpers';
import { runBomTransferTx } from '@/server/integrations/keystone/bom';
import { simulatedKeystoneBom } from '@/server/integrations/keystone/bom-demo';
import { KEYSTONE_DEMO_EQUIPMENTS, writeEquipments } from '@/server/integrations/keystone/equipments';
import { runPartsTransferTx } from '@/server/integrations/keystone/parts';
import { simulatedKeystoneParts } from '@/server/integrations/keystone/parts-demo';
import { bomLines, bomRevisions, disciplines, ecrRequests, engImports, partRevisions, parts } from '../../schema';
import type { Tx } from '../../types';
import { FICTITIOUS_DISCIPLINES, FICTITIOUS_NUMBERING_XML, TOOL_SEEDS } from './company';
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
    { tool: 'autocad-pid', discipline: 'process', doc: 'LST-INS-026', rev: 'C', file: 'autocad-pid_liste-instruments_LST-INS-026_rev-C.csv', text: INSTRUMENT_LIST_REV_C, by: 'Léa Marchand', staged: 80, applied: 79 },
    { tool: 'eplan-devices', discipline: 'electrical', doc: 'SCH-ELE-026', rev: 'B', file: 'eplan_liste-appareils_SCH-ELE-026_rev-B.csv', text: EPLAN_DEVICE_LIST, by: 'Pauline Noguès', staged: 57, applied: 57 },
    { tool: 'autocad-pid', discipline: 'process', doc: 'LST-INS-026', rev: 'D', file: 'autocad-pid_liste-instruments_LST-INS-026_rev-D.csv', text: INSTRUMENT_LIST_REV_D, by: 'Léa Marchand', staged: 1, applied: null },
    { tool: 'tia-tags', discipline: 'automation', doc: 'VAR-PLC-026', rev: 'A', file: 'tia-portal_variables-api_VAR-PLC-026_rev-A.xml', text: TIA_PLC_TAGS, by: 'Hélène Sauvage', staged: 0, applied: null },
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
  await seedReferenceAndBom(tx, now, actor);
}

/**
 * Delivery 3: the equipments of Keystone's projects (R-185), then the technical reference and the BOMs switched over like the other
 * objects (dry run, then applied: parts first, BOMs after), then a few writes in Ingenium — the BOM of HLT-026's winches released
 * at rev A and its rev B started, a part created from the numbering file by the designer (data to complete), a change request
 * simulated for Vigie.
 */
async function seedReferenceAndBom(tx: Tx, now: Date, actor: { userId: null; name: string; role: null }) {
  await writeEquipments(tx, KEYSTONE_DEMO_EQUIPMENTS, 'simulation', now);
  const partRows = simulatedKeystoneParts();
  await runPartsTransferTx(tx, { rows: partRows, source: 'simulation', apply: false, at: new Date(now.getTime() - 50_000), actor });
  await runPartsTransferTx(tx, { rows: partRows, source: 'simulation', apply: true, at: new Date(now.getTime() - 40_000), actor });
  const bomRows = simulatedKeystoneBom();
  await runBomTransferTx(tx, { rows: bomRows, source: 'simulation', apply: false, at: new Date(now.getTime() - 30_000), actor });
  await runBomTransferTx(tx, { rows: bomRows, source: 'simulation', apply: true, at: new Date(now.getTime() - 20_000), actor });

  const lead = 'Antoine Girard';
  const designer = { name: 'Julien Wagner', email: 'julien.wagner@atrium.example' };
  // The winches' BOM: rev A released by the engineering lead, rev B started (guard-rails brought back to the sold quantity).
  const [winches] = await tx.select().from(bomRevisions).where(and(eq(bomRevisions.projectCode, 'HLT-026'), eq(bomRevisions.equipmentRef, 'EQ-02')));
  const releasedAt = new Date(now.getTime() - 10_000);
  await tx.update(bomRevisions).set({ state: 'released', releasedAt, releasedByName: lead, note: 'Diffusée pour les achats longs délais', rowVersion: 2, updatedAt: releasedAt }).where(eq(bomRevisions.id, winches.id));
  const [revB] = await tx.insert(bomRevisions).values({
    projectCode: 'HLT-026', equipmentRef: 'EQ-02', revision: 'B', state: 'working', note: 'Garde-corps ramenés à 3 modules par treuil (implantation du quai 4)', source: 'ingenium', createdAt: now, updatedAt: now,
  }).returning({ id: bomRevisions.id });
  for (const l of await tx.select().from(bomLines).where(eq(bomLines.revisionId, winches.id)))
    await tx.insert(bomLines).values({
      revisionId: revB.id, partRef: l.partRef, parentRef: l.parentRef, quantity: l.partRef === 'ART-100318' ? 3 : Number(l.quantity), scope: l.scope, activityCode: l.activityCode,
      note: l.note, position: l.position, origin: l.origin, keystoneId: l.keystoneId, createdAt: now, updatedAt: now,
    });
  await tx.insert(bomLines).values({ revisionId: revB.id, partRef: 'ART-100320', quantity: 1, scope: 'engineering', position: 4, origin: 'engineering', createdAt: now, updatedAt: now });
  await writeAudit(tx, { occurredAt: releasedAt, actorName: lead, actorUserId: null, objectRef: 'HLT-026 EQ-02', area: 'Engineering BOM', change: 'rev A released (3 lines)' });
  await writeAudit(tx, { occurredAt: now, actorName: designer.name, actorUserId: null, objectRef: 'HLT-026 EQ-02', area: 'Engineering BOM', change: 'rev B started from rev A' });

  // A part created by the designer from the numbering file of the fictitious company (its customs code and export review to come).
  const numbering = parseNumberingFile(FICTITIOUS_NUMBERING_XML)!;
  const taken = (await tx.select({ ref: parts.ref }).from(parts)).map((p) => p.ref);
  const ref = nextPartRef(numbering, 'mecanique', taken)!;
  await tx.insert(parts).values({
    ref, name: 'Support de capteur de niveau LT-101', revision: 'A', status: 'not_validated', partType: 'mechanical', makeBuy: 'manufactured', unit: 'pc', family: 'mecanique',
    material: 'Inox 316L', massKg: 1.8, createdByName: designer.name, createdByEmail: designer.email, source: 'ingenium', createdAt: now, updatedAt: now,
  });
  await tx.insert(partRevisions).values({ partRef: ref, revision: 'A', status: 'not_validated', change: 'Part created', byName: designer.name, occurredAt: now });
  await writeAudit(tx, { occurredAt: now, actorName: designer.name, actorUserId: null, objectRef: ref, area: 'Technical reference', change: 'part created at rev A', entityType: 'part' });

  // A change request asked of Vigie from a part (simulated: nothing sent; Vigie's number is a simulated one).
  await tx.insert(ecrRequests).values({
    externalId: 'ingenium-demo-ecr-1', partRef: 'ART-100318', projectCode: 'HLT-026', reason: 'Garde-corps périmé : passer au module 2 m galvanisé sur les deux treuils',
    requestedByName: designer.name, state: 'simulated', ecrNumber: `ECR-${now.getUTCFullYear()}-901`, attempts: 1, sentAt: now, createdAt: now, updatedAt: now,
  });
}
