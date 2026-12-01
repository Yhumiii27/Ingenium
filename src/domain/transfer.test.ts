import { describe, expect, it } from 'vitest';
import { simulatedKeystoneRegister } from '@/server/integrations/keystone/register-demo';
import { planRegisterTransfer } from './transfer';

const projects = new Set(['HLT-026', 'NDC-031', 'FTU-052']);

describe('transfer of the engineering register from Keystone', () => {
  it('the demonstration register is kept whole (Keystone’s short codes mapped)', () => {
    const p = planRegisterTransfer(simulatedKeystoneRegister('2026-11-24'), projects);
    expect(p.refusals).toEqual([]);
    expect(p.counts).toMatchObject({ rules: 6, deliverables: 23, inputs: 20, checks: 14, outputs: 8, changes: 6, refused: 0 });
    expect(p.records.deliverables.find((d) => d.number === 'BOM-MEC-026')).toMatchObject({ discipline: 'mechanical', status: 'frozen', recipients: ['purchasing'] });
    expect(p.records.inputs.find((i) => i.documentNumber === 'BOD-CLI-026')).toMatchObject({ externalParty: 'client', externalTitle: 'Basis of design du client' });
    expect(p.records.checks.find((c) => c.number === 'C-10')).toMatchObject({ status: 'resolved', closedByName: 'Antoine Girard' });
  });
  it('a gap is a motivated refusal, never an overwrite', () => {
    const p = planRegisterTransfer([
      { nature: 'livrable', projet_code: 'ZZZ-999', keystone_id: 1, donnees: {} },
      { nature: 'livrable', projet_code: 'HLT-026', keystone_id: 2, donnees: { numero: 'bad number', titre: 'x', discipline: 'process', revision: 'A', etat: 'draft', date: '2026-11-01', auteur: 'X' } },
      { nature: 'controle', projet_code: 'HLT-026', keystone_id: 3, donnees: { numero: 'C-01', regle: 'unknown', gravite: 'info', titre: 'x', discipline: 'elec', etat: 'Open' } },
      { nature: 'entree', projet_code: 'HLT-026', keystone_id: 4, donnees: { consommateur: 'elec', document: 'PID-HLT-026', revision: 'C' } },
      { nature: 'entree', projet_code: 'HLT-026', keystone_id: 5, donnees: { consommateur: 'elec', document: 'PID-HLT-026', revision: 'D' } },
      { nature: 'mystery', projet_code: 'HLT-026', keystone_id: 6, donnees: {} },
    ], projects);
    expect(p.refusals.map((r) => r.reason)).toEqual(['Project not published by Keystone', 'A value is outside its format', 'Unknown consistency rule', 'Duplicate', 'Unknown nature']);
    expect(p.records.inputs).toHaveLength(1);
    expect(p.counts).toMatchObject({ read: 6, refused: 5 });
  });
});

describe('transfer of the P&ID (lot 2b)', () => {
  it('reads sheets, tags and steps; refuses an unknown sheet, a bad value or a project not published', async () => {
    const { planPidTransfer } = await import('./transfer');
    const rows = [
      { nature: 'repere', projet_code: 'HLT-026', keystone_id: '2', donnees: { feuille: 'PID-HLT-026', repere: 'LT-101', description: 'Level', type: 'Instrument', perimetre: 'Overlay', article: 'EL-PLC-S7', role: 'sensor', automate: 'P', folio: 1 } },
      { nature: 'feuille', projet_code: 'HLT-026', keystone_id: '1', donnees: { numero: 'PID-HLT-026', revision: 'C', date: '2026-09-12', folios: 4, auteur: 'Léa Marchand', etat: 'Under review' } },
      { nature: 'repere', projet_code: 'HLT-026', keystone_id: '3', donnees: { feuille: 'PID-HLT-026', repere: 'SIS-001', description: 'Safety PLC', type: 'Equipment', perimetre: 'Keystone', role: 'ctrl' } },
      { nature: 'repere', projet_code: 'HLT-026', keystone_id: '4', donnees: { feuille: 'PID-XXX-000', repere: 'PT-1', description: 'x', type: 'Instrument', perimetre: 'Client', role: 'sensor' } },
      { nature: 'repere', projet_code: 'HLT-026', keystone_id: '5', donnees: { feuille: 'PID-HLT-026', repere: 'PT-2', description: 'x', type: 'Instrument', perimetre: 'Mars', role: 'sensor' } },
      { nature: 'etape', projet_code: 'HLT-026', keystone_id: '6', donnees: { feuille: 'PID-HLT-026', position: 0, etat: 'done', date: '2026-09-12', qui: 'Léa Marchand' } },
      { nature: 'etape', projet_code: 'HLT-026', keystone_id: '7', donnees: { feuille: 'PID-HLT-026', etape: 'mapping', etat: 'doing' } },
      { nature: 'feuille', projet_code: 'ZZZ-999', keystone_id: '8', donnees: { numero: 'PID-ZZZ-999', revision: 'A', date: '2026-09-12', auteur: 'x', etat: 'wip' } },
    ];
    const plan = planPidTransfer(rows, new Set(['HLT-026']));
    expect(plan.counts).toMatchObject({ read: 8, sheets: 1, tags: 2, steps: 2, refused: 3 });
    expect(plan.records.sheets[0]).toMatchObject({ number: 'PID-HLT-026', status: 'under_review', folios: 4 });
    expect(plan.records.tags.find((t) => t.tag === 'SIS-001')).toMatchObject({ scope: 'engineering', role: 'control', partRef: null });
    expect(plan.records.steps.map((s) => s.kind)).toEqual(['extracted', 'mapping']);
    expect(plan.refusals.map((r) => r.reason).sort()).toEqual(['A value is outside its format', 'Project not published by Keystone', 'Unknown P&ID sheet']);
  });
});
