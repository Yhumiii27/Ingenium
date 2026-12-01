import { describe, expect, it } from 'vitest';
import { bomGap, bomTree, compareBom, planBomTransfer, releasesBom, soldBomByEquipment, soldRowOf, writesBom } from './bom';

describe('engineering BOM', () => {
  it('the gap with the sold BOM is computed per part (ING-08)', () => {
    const gap = bomGap(
      [{ article: 'A-1', quantity: 1 }, { article: 'B-1', quantity: 2 }, { article: 'C-1', quantity: 1, designation: 'Pupitre' }],
      [{ partRef: 'A-1', quantity: 1 }, { partRef: 'B-1', quantity: 3 }, { partRef: 'D-1', quantity: 1 }],
    );
    expect(gap.map((g) => [g.partRef, g.kind, g.sold, g.engineering])).toEqual([['A-1', 'same', 1, 1], ['B-1', 'quantity', 2, 3], ['C-1', 'removed', 1, 0], ['D-1', 'added', 0, 1]]);
  });
  it('two revisions are compared part by part', () => {
    expect(compareBom([{ partRef: 'A-1', quantity: 4 }, { partRef: 'B-1', quantity: 1 }], [{ partRef: 'A-1', quantity: 3 }, { partRef: 'C-1', quantity: 1 }]))
      .toEqual([{ partRef: 'A-1', kind: 'quantity', from: 4, to: 3 }, { partRef: 'B-1', kind: 'removed', from: 1, to: 0 }, { partRef: 'C-1', kind: 'added', from: 0, to: 1 }]);
  });
  it('the lines read as an assembly tree', () => {
    const l = (partRef: string, parentRef: string | null, position: number) => ({ partRef, parentRef, position, quantity: 1, scope: 'engineering' as const });
    const tree = bomTree([l('C-1', 'A-1', 2), l('A-1', null, 1), l('B-1', 'A-1', 1), l('D-1', 'Z-9', 3)]);
    expect(tree.map((x) => [x.line.partRef, x.depth])).toEqual([['A-1', 0], ['B-1', 1], ['C-1', 1], ['D-1', 0]]);
  });
  it('each equipment takes its sold line by the machine of Modulus’s catalogue, per unit (R-185)', () => {
    const rows = [
      { configuration_ref: 'CFG-1', version: 2, en_vigueur: true, projet_code: 'HLT-026', ligne: 1, machine_code: 'UPR-40', quantite_machines: 1, article: 'ART-100200', quantite: 1 },
      { configuration_ref: 'CFG-1', version: 2, en_vigueur: true, projet_code: 'HLT-026', ligne: 2, machine_code: 'TRL-25T', quantite_machines: 2, article: 'ART-100302', quantite: 2 },
      { configuration_ref: 'CFG-1', version: 1, en_vigueur: false, projet_code: 'HLT-026', ligne: 2, machine_code: 'TRL-25T', quantite_machines: 2, article: 'ART-999999', quantite: 2 },
      { configuration_ref: 'CFG-1', version: 2, en_vigueur: true, projet_code: 'HLT-026', ligne: 3, machine_code: 'TRL-25T', quantite_machines: 1, article: 'bad ref', quantite: 2 },
    ].map(soldRowOf).filter((r) => !!r);
    expect(rows).toHaveLength(3);
    const by = soldBomByEquipment([{ ref: 'EQ-01', catalogueCode: 'UPR-40', position: 0, quantity: 1 }, { ref: 'EQ-02', catalogueCode: 'TRL-25T', position: 1, quantity: 2 }, { ref: 'EQ-03', catalogueCode: null, position: 2, quantity: 1 }], rows);
    expect(by.get('EQ-02')).toMatchObject({ line: 2, version: 2, lines: [{ article: 'ART-100302', quantity: 1 }] });
    expect(by.get('EQ-01')?.lines).toEqual([{ article: 'ART-100200', designation: null, quantity: 1 }]);
    expect(by.has('EQ-03')).toBe(false);
  });
  it('Keystone’s project BOM becomes one revision per equipment, per unit, refused with a reason', () => {
    const plan = planBomTransfer([
      { nature: 'ligne', projet_code: 'HLT-026', keystone_id: '1', donnees: { article: 'ART-100302', quantite: 2, perimetre: 'Keystone', equipement: 'EQ-02' } },
      { nature: 'ligne', projet_code: 'HLT-026', keystone_id: '2', donnees: { article: 'EL-SWG-11KV', quantite: 1, perimetre: 'Client' } },
      { nature: 'ligne', projet_code: 'HLT-026', keystone_id: '3', donnees: { article: 'ART-100302', quantite: 1, equipement: 'EQ-09' } },
      { nature: 'ligne', projet_code: 'XYZ-001', keystone_id: '4', donnees: { article: 'ART-100302', quantite: 1 } },
      { nature: 'ligne', projet_code: 'HLT-026', keystone_id: '5', donnees: { article: 'ART-123456', quantite: 1 } },
    ], new Set(['HLT-026']), new Set(['ART-100302', 'EL-SWG-11KV']), new Map([['HLT-026 EQ-02', 2]]));
    expect(plan.lines.map((l) => [l.partRef, l.equipmentRef, l.quantity, l.scope])).toEqual([['ART-100302', 'EQ-02', 1, 'engineering'], ['EL-SWG-11KV', null, 1, 'client']]);
    expect(plan.refusals.map((r) => r.reason)).toEqual(['Unknown equipment of the project', 'Project not published by Keystone', 'Unknown part reference']);
  });
  it('rights: the project’s team edits, the engineering lead releases', () => {
    expect(writesBom({ roles: ['designer'], disciplines: ['mechanical'] })).toBe(true);
    expect(writesBom({ roles: ['designer'], disciplines: [] })).toBe(false);
    expect(writesBom({ roles: ['reader'], disciplines: ['mechanical'] })).toBe(false);
    expect(releasesBom({ roles: ['engineer'], disciplines: ['process'] })).toBe(false);
    expect(releasesBom({ roles: ['engineering_lead'], disciplines: [] })).toBe(true);
  });
});
