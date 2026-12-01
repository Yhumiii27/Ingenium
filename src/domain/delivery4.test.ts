// Pure rules of delivery 4 by value: the pack (standard list, completeness, the fictitious list ING-D4, transfer), the interfaces
// (numbers, due state, steps, rights, transfer), the CE file (readiness, lists, transfer), the design reviews and the own tasks.
import { describe, expect, it } from 'vitest';
import { FICTITIOUS_PACK_TEMPLATE_CSV } from '@/server/db/seed/fictitious/company';
import { CE_DEFAULTS, ceReadiness, type CeItem, parseRequirement, planCeTransfer, underRegulation } from './ce';
import { interfaceCounts, interfaceDue, interfaceStepsFrom, mayTakeInterfaceStep, nextInterfaceNumber, planInterfacesTransfer, writesInterface } from './interfaces';
import { computeOwnTasks, type TaskProject } from './own-tasks';
import {
  DEFAULT_PACK_DOCUMENT_TYPES, PACK_WEIGHTS_ERROR, PROVISIONAL_PACK, packCompleteness, packFamilyOf, packPieces, packStandardError, parsePackTemplateCsv,
  planPackTransfer, projectPackStandard,
} from './pack';
import { closesFinding, findingLate, nextReviewNumber, reviewCloseRefusal } from './reviews';
import { studyOf } from './safety-studies';

const UPR = parsePackTemplateCsv(FICTITIOUS_PACK_TEMPLATE_CSV).rows.map((r) => ({ family: r.family, weight: r.weight, minExpected: r.minExpected }));

describe('engineering pack', () => {
  it('reads the fictitious standard list of ING-D4 with its French family names', () => {
    expect(UPR).toEqual([
      { family: 'pid', weight: 25, minExpected: 1 }, { family: 'bom', weight: 25, minExpected: 1 }, { family: 'layout', weight: 20, minExpected: 1 },
      { family: 'electrique', weight: 20, minExpected: 2 }, { family: 'analyse_fonctionnelle', weight: 10, minExpected: 1 },
    ]);
    expect(packStandardError(UPR)).toBeNull();
    expect(packStandardError(UPR.map((r, i) => (i === 0 ? { ...r, weight: 30 } : r)))).toBe(PACK_WEIGHTS_ERROR);
    expect(packFamilyOf('Nomenclature')).toBe('bom');
    expect(packFamilyOf('cuisine')).toBeNull();
  });
  it('merges the lists of several equipments: weight of the main one, highest minimum', () => {
    const lev = PROVISIONAL_PACK.map((r) => (r.family === 'pid' ? { ...r, weight: 0 } : { ...r, minExpected: r.family === 'bom' ? 3 : 1 }));
    const std = projectPackStandard([UPR, lev]);
    expect(std.find((r) => r.family === 'bom')).toEqual({ family: 'bom', weight: 25, minExpected: 3 });
    expect(projectPackStandard([lev]).some((r) => r.family === 'pid')).toBe(false);
  });
  it('computes the weighted completeness like Keystone (K-08): expected = max(minimum, documents), obsolete excluded', () => {
    const pieces = packPieces([
      { number: 'PID-HLT-026', title: 'P&ID', status: 'released', revision: 'D' },
      { number: 'GA-HLT-026', title: 'Plan', status: 'released', revision: 'C' },
      { number: 'BOM-MEC-026', title: 'Nomenclature', status: 'frozen', revision: 'D' },
      { number: 'BOM-OLD-026', title: 'Ancienne', status: 'obsolete', revision: 'A' },
      { number: 'LST-INS-026', title: 'Liste', status: 'released', revision: 'D' },
    ], DEFAULT_PACK_DOCUMENT_TYPES);
    expect(pieces.map((p) => p.number)).toEqual(['PID-HLT-026', 'GA-HLT-026', 'BOM-MEC-026', 'BOM-OLD-026']);
    const c = packCompleteness(UPR, pieces);
    expect(c.families.find((f) => f.family === 'bom')).toMatchObject({ expected: 1, validated: 0 });
    expect(c.families.find((f) => f.family === 'electrique')).toMatchObject({ expected: 2, validated: 0 });
    expect(c.pct).toBe(45);
    expect(c.meetsTarget).toBe(false);
    expect(packCompleteness([], []).measured).toBe(false);
  });
  it('plans the transfer from Keystone: refusals with a reason, never a guess', () => {
    const plan = planPackTransfer([
      { nature: 'liste_type', donnees: { type_machine: 'upr', famille: 'implantation', poids: 20, minimum: 1 } },
      { nature: 'liste_type', donnees: { type_machine: 'UPR', famille: 'layout', poids: 20, minimum: 1 } },
      { nature: 'equipement', projet_code: 'HLT-026', donnees: { equipement: 'UPR-026-01', type_machine: 'UPR', position: 0 } },
      { nature: 'equipement', projet_code: 'ZZZ-999', donnees: { equipement: 'X', type_machine: 'UPR' } },
      { nature: 'type_document', donnees: { type: 'PID', famille: 'pid' } },
      { nature: 'autre', donnees: {} },
    ], new Set(['HLT-026']));
    expect(plan.records.templates).toHaveLength(1);
    expect(plan.records.equipments).toEqual([expect.objectContaining({ projectCode: 'HLT-026', equipmentRef: 'UPR-026-01', machineType: 'UPR', position: 0 })]);
    expect(plan.refusals.map((r) => r.reason)).toEqual(['Duplicate', 'Project not published by Keystone', 'Unknown nature']);
  });
});

describe('interfaces', () => {
  it('numbers IF-nn without reuse, and computes lateness with the business day', () => {
    expect(nextInterfaceNumber(['IF-01', 'IF-07'])).toBe('IF-08');
    expect(nextInterfaceNumber([])).toBe('IF-01');
    expect(interfaceDue({ status: 'open', neededBy: '2026-11-20' }, '2026-11-24')).toBe('late');
    expect(interfaceDue({ status: 'frozen', neededBy: '2026-12-08' }, '2026-11-24')).toBe('due_soon');
    expect(interfaceDue({ status: 'open', neededBy: '2026-12-09' }, '2026-11-24')).toBe('later');
    expect(interfaceDue({ status: 'received', neededBy: '2026-11-01' }, '2026-11-24')).toBe('received');
    expect(interfaceCounts([{ status: 'open', neededBy: '2026-11-01', openPoints: 2 }, { status: 'cancelled', neededBy: '2026-11-01', openPoints: 1 }], '2026-11-24'))
      .toEqual({ total: 1, received: 0, late: 1, dueSoon: 0, openPoints: 2 });
  });
  it('steps and rights: the side’s engineers write, the lead reopens and cancels', () => {
    expect(interfaceStepsFrom('open')).toEqual(['freeze', 'receive', 'cancel']);
    const elec = { roles: ['engineer' as const], disciplines: ['electrical' as const] };
    const lead = { roles: ['engineering_lead' as const], disciplines: [] };
    expect(writesInterface(elec, 'electrical')).toBe(true);
    expect(writesInterface(elec, 'mechanical')).toBe(false);
    expect(writesInterface(elec, 'site')).toBe(false);
    expect(writesInterface(lead, 'site')).toBe(true);
    expect(mayTakeInterfaceStep(elec, 'receive', 'electrical')).toBe(true);
    expect(mayTakeInterfaceStep(elec, 'cancel', 'electrical')).toBe(false);
    expect(writesInterface({ roles: ['reader'], disciplines: ['electrical'] }, 'electrical')).toBe(false);
  });
  it('plans the transfer: interfaces, then their points; an unknown interface or project is refused', () => {
    const plan = planInterfacesTransfer([
      { nature: 'point', projet_code: 'HLT-026', donnees: { interface: 'IF-01', texte: 'Q ?', leve_le: '2026-11-01', leve_par: 'X' } },
      { nature: 'interface', projet_code: 'HLT-026', keystone_id: 'k1', donnees: { numero: 'IF-01', titre: 'T', cote: 'elec', autre_partie: 'Client', donnee_attendue: 'D', date_besoin: '2026-12-01', etat: 'figée', responsable: 'Inès' } },
      { nature: 'point', projet_code: 'HLT-026', donnees: { interface: 'IF-09', texte: 'Q', leve_le: '2026-11-01', leve_par: 'X' } },
      { nature: 'interface', projet_code: 'HLT-026', donnees: { numero: 'IF-2', titre: 'T', cote: 'elec', autre_partie: 'C', donnee_attendue: 'D', date_besoin: '2026-12-01', etat: 'open', responsable: 'I' } },
    ], new Set(['HLT-026']));
    expect(plan.records.interfaces).toEqual([expect.objectContaining({ number: 'IF-01', side: 'electrical', status: 'frozen', receivedOn: null })]);
    expect(plan.records.points).toHaveLength(1);
    expect(plan.refusals.map((r) => r.reason)).toEqual(['A value is outside its format', 'Unknown interface']);
  });
});

describe('CE technical file', () => {
  const reqs = [...CE_DEFAULTS.ehsr.map((r) => ({ kind: 'ehsr' as const, code: r.code })), ...CE_DEFAULTS.techfile.map((r) => ({ kind: 'techfile' as const, code: r.code }))];
  const all = (status: 'met' | 'na', tech: 'done' | 'na'): CeItem[] => [
    ...CE_DEFAULTS.ehsr.map((r) => ({ kind: 'ehsr' as const, code: r.code, status, codexRef: null })),
    ...CE_DEFAULTS.techfile.map((r) => ({ kind: 'techfile' as const, code: r.code, status: tech, codexRef: 'RPT-HLT-040' })),
  ];
  const file = { regime: 'machinery' as const, route: 'module_a' as const, declarationRef: 'DEC-HLT-001', declarationOn: '2027-02-01', ceMarkingOn: null };
  it('is ready once every requirement is assessed and met or not applicable, every heading done with its document, and the declaration recorded', () => {
    expect(ceReadiness(file, all('met', 'done'), reqs)).toMatchObject({ fileComplete: true, ready: true, pct: 100 });
    expect(ceReadiness({ ...file, declarationRef: null, declarationOn: null }, all('met', 'done'), reqs)).toMatchObject({ fileComplete: true, ready: false });
    const items = all('met', 'done');
    items[3] = { ...items[3], status: 'applies' };
    items[items.length - 1] = { ...items[items.length - 1], codexRef: null };
    expect(ceReadiness(file, items, reqs)).toMatchObject({ ehsrToDemonstrate: 1, techWithoutRef: 1, fileComplete: false, ready: false });
    expect(ceReadiness(file, [], reqs)).toMatchObject({ ehsrToAssess: 12, techToDo: 11, pct: 0 });
  });
  it('the Regulation applies from 20 Jan 2027; a list entry is a number or a key and a short title', () => {
    expect(underRegulation('2027-01-20')).toBe(true);
    expect(underRegulation('2027-01-19')).toBe(false);
    expect(parseRequirement('ehsr', '1.1.9', 'Éclairage')).toEqual({ ok: true, value: { kind: 'ehsr', code: '1.1.9', title: 'Éclairage' } });
    expect(parseRequirement('techfile', 'Risk', 'x')).toMatchObject({ ok: false });
  });
  it('plans the transfer of the files with their assessments', () => {
    const plan = planCeTransfer([
      { nature: 'dossier', projet_code: 'HLT-026', donnees: { equipement: 'UPR-026-01', regime: 'machinery', exigences: { '1.1': 'met' }, rubriques: { tests: { statut: 'done', document_codex: 'rpt-hlt-050' } } } },
      { nature: 'dossier', projet_code: 'HLT-026', donnees: { equipement: 'X', regime: 'machine' } },
      { nature: 'exigence', donnees: { liste: 'ehsr', code: '1.8', titre: 'Ajout' } },
    ], new Set(['HLT-026']));
    expect(plan.records.files[0].items).toEqual([
      { kind: 'ehsr', code: '1.1', status: 'met', codexRef: null, deliverable: null, keystoneDeliverable: null }, { kind: 'techfile', code: 'tests', status: 'done', codexRef: 'RPT-HLT-050', deliverable: null, keystoneDeliverable: null },
    ]);
    expect(plan.records.requirements).toHaveLength(1);
    expect(plan.refusals).toHaveLength(1);
  });
});

describe('design reviews', () => {
  it('closes a held review with a conclusion once no major finding is open', () => {
    expect(nextReviewNumber(['REV-01', 'REV-03'], 'REV')).toBe('REV-04');
    expect(reviewCloseRefusal({ status: 'planned' }, [], 'ok')).toBe('A review is closed once held');
    expect(reviewCloseRefusal({ status: 'held' }, [{ severity: 'major', status: 'open' }], 'ok')).toBe('A major finding is still open');
    expect(reviewCloseRefusal({ status: 'held' }, [{ severity: 'minor', status: 'open' }], 'ok')).toBeNull();
    expect(reviewCloseRefusal({ status: 'held' }, [], ' ')).toBe('A conclusion is required');
    expect(findingLate({ status: 'open', dueOn: '2026-11-20' }, '2026-11-24')).toBe(true);
    expect(closesFinding({ roles: ['engineer'], disciplines: ['process'], email: 'Lea.Marchand@atrium.example' }, { ownerEmail: 'lea.marchand@atrium.example' })).toBe(true);
    expect(closesFinding({ roles: ['engineer'], disciplines: ['process'], email: 'x@demo.example' }, { ownerEmail: 'lea.marchand@atrium.example' })).toBe(false);
  });
});

describe('own tasks of delivery 4', () => {
  const project: TaskProject = {
    code: 'HLT-026', label: '#026 · HLT-026', confidential: false, inputs: [], checks: [], deliverables: [], outputs: [],
    team: [
      { email: 'lead@demo.example', personName: 'L', discipline: null, activity: 'Responsable ingénierie' },
      { email: 'elec@demo.example', personName: 'E', discipline: 'electrical', activity: 'Ingénierie électrique' },
    ],
    interfaces: [
      { number: 'IF-01', side: 'electrical', status: 'open', neededBy: '2026-11-20', ownerEmail: null, title: 'Raccordement' },
      { number: 'IF-02', side: 'electrical', status: 'open', neededBy: '2027-03-01', ownerEmail: 'elec@demo.example', title: 'Plus tard' },
    ],
    reviews: [{ number: 'REV-02', status: 'held', plannedOn: '2026-11-18', chairEmail: 'lead@demo.example', findings: [{ number: 'F-01', severity: 'minor', status: 'open', ownerEmail: 'elec@demo.example', dueOn: '2026-11-30' }] }],
    ceFiles: [{ equipmentRef: 'UPR-026-01', ready: false, placedOnMarketOn: '2027-02-01' }, { equipmentRef: 'LEV-026-01', ready: false, placedOnMarketOn: '2027-12-01' }],
  };
  it('an interface due soon or late, an open finding, a review to close, a CE file close to the market', () => {
    const tasks = computeOwnTasks([project], [], new Date('2026-11-24T10:00:00Z'), undefined, '2026-11-24');
    expect(tasks.filter((x) => x.type === 'interface_expected')).toEqual([expect.objectContaining({ taskId: 'interface:HLT-026:IF-01', recipientEmail: 'elec@demo.example', priority: 'haute', dueOn: '2026-11-20' })]);
    expect(tasks.find((x) => x.type === 'review_finding')).toMatchObject({ recipientEmail: 'elec@demo.example', dueOn: '2026-11-30' });
    expect(tasks.find((x) => x.type === 'review_to_close')).toMatchObject({ recipientEmail: 'lead@demo.example', nature: 'approbation' });
    expect(tasks.filter((x) => x.type === 'ce_file_to_complete').map((x) => x.objectRef)).toEqual(['HLT-026 UPR-026-01']);
  });
});

describe('Vigie studies', () => {
  it('reads a row of vigie.pub_etudes_securite, else nothing', () => {
    expect(studyOf({ etude_ref: 'ES-014', projet_code: 'HLT-026', jalon: 'HS3', type: 'hazop', statut: 'validee', recommandations_ouvertes: '2' })).toMatchObject({ ref: 'ES-014', openRecommendations: 2 });
    expect(studyOf({ etude_ref: 'ES-1', projet_code: 'bad', jalon: 'HS3', type: 'hazop', statut: 'validee' })).toBeNull();
  });
});
