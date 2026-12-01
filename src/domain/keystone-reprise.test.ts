// The transfer plans read rows exactly as Keystone's reference queries publish them (Keystone#97, DI-K2:
// src/server/publications/definitions.ts of Keystone, `REPRISE_DEFINITIONS`): the gaps Keystone pointed out (§ 3 of its note
// docs/delivery-9/notes-di-k2-k3.md) are accepted without losing a row — kept, or noted in the run, never dropped silently.
import { describe, expect, it } from 'vitest';
import { planBomTransfer } from './bom';
import { planCeTransfer } from './ce';
import { DRAWING_FORMATS, isDrawingNumber, planDrawingsTransfer } from './drawings';
import { planInterfacesTransfer } from './interfaces';
import { planPartsTransfer } from './parts';
import { equipmentOf, planPidTransfer, planRegisterTransfer, projectEquipmentsOf, TRANSFER_GAPS } from './transfer';

const projects = new Set(['HLT-026', 'NDC-031']);
/** HLT-026 supplies two equipment lines, NDC-031 one (keystone.pub_equipements_projet). */
const equipments = projectEquipmentsOf([
  { projectCode: 'HLT-026', ref: 'EQ-01' }, { projectCode: 'HLT-026', ref: 'EQ-02' }, { projectCode: 'NDC-031', ref: 'EQ-01' },
]);

/** An article row as pubRepriseArticlesDefinition builds it (every column of `parts` but the prices). */
const article = (ref: string, usure_rechange: 'PU' | 'PR' | null, id: number) => ({
  nature: 'article', projet_code: null, keystone_id: String(id), confidentialite: null,
  donnees: {
    ref, name: `Article ${ref}`, revision: 'A', status: 'validated', part_type: 'mechanical', make_buy: 'purchased', unit: 'pc', hs_code: '8483.40',
    hs_non_applicable: false, export_restriction: null, controle_export: null, export_verifie: true, fabricant: 'Transmissions Leroux (fictif)',
    ref_fabricant: 'TL-RED-63', delai_semaines: 14, usure_rechange, valide_le: '2026-10-02T09:00:00+00:00', position: id,
  },
});

describe('equipment of a line Keystone gives without one', () => {
  it('the project’s only equipment, else none and a gap « to attach »; an equipment given is kept', () => {
    const gaps: { nature: string; key: string; reason: string }[] = [];
    const counts: Record<string, number> = {};
    expect(equipmentOf(null, 'NDC-031', equipments, { nature: 'livrable', key: 'k1', gaps, counts })).toBe('EQ-01');
    expect(equipmentOf(null, 'HLT-026', equipments, { nature: 'livrable', key: 'k2', gaps, counts })).toBeNull();
    expect(equipmentOf(null, 'ZZZ-999', equipments, { nature: 'livrable', key: 'k3', gaps, counts })).toBeNull();
    expect(equipmentOf('EQ-02', 'HLT-026', equipments, { nature: 'livrable', key: 'k4', gaps, counts })).toBe('EQ-02');
    expect(counts).toEqual({ equipment_attached: 1, equipment_to_attach: 2 });
    expect(gaps).toEqual([{ nature: 'livrable', key: 'k2', reason: TRANSFER_GAPS.toAttach }, { nature: 'livrable', key: 'k3', reason: TRANSFER_GAPS.toAttach }]);
  });

  it('register: deliverables published with `equipement` null are kept, attached when the project has one equipment', () => {
    const livrable = (projet_code: string, numero: string) => ({
      nature: 'livrable', projet_code, keystone_id: numero, confidentialite: 'normal',
      donnees: {
        numero, titre: 'Note de calcul', type: 'CAL', discipline: 'meca', revision: 'B', etat: 'released', date: '2026-10-12', auteur: 'Julien Wagner',
        destinataires: ['elec'], equipement: null,
      },
    });
    const entree = {
      nature: 'entree', projet_code: 'NDC-031', keystone_id: '9', confidentialite: 'normal',
      donnees: { consommateur: 'elec', document: 'PID-NDC-031', revision: 'C', confirmee: true, confirmee_le: '2026-10-20T08:30:00+00:00', fournisseur: 'process', titre: 'P&ID', position: 0 },
    };
    const p = planRegisterTransfer([livrable('NDC-031', 'CAL-MEC-031'), livrable('HLT-026', 'CAL-MEC-026'), entree], projects, new Set(), equipments);
    expect(p.refusals).toEqual([]);
    expect(p.records.deliverables.map((d) => [d.number, d.equipmentRef])).toEqual([['CAL-MEC-031', 'EQ-01'], ['CAL-MEC-026', null]]);
    expect(p.gaps).toEqual([{ nature: 'livrable', key: 'HLT-026 CAL-MEC-026', reason: TRANSFER_GAPS.toAttach }]);
    expect(p.counts).toMatchObject({ deliverables: 2, inputs: 1, equipment_attached: 1, equipment_to_attach: 1, refused: 0 });
    expect(p.records.inputs[0]).toMatchObject({ acknowledged: true, acknowledgedAt: '2026-10-20T08:30:00.000Z' });
  });

  it('P&ID: tags published with `equipement` null and role `ctrl` are kept', () => {
    const rows = [
      { nature: 'feuille', projet_code: 'NDC-031', keystone_id: '1', confidentialite: 'normal', donnees: { numero: 'PID-NDC-031', titre: 'P&ID', revision: 'B', date: '2026-09-01', folios: 2, auteur: 'Léa Marchand', verificateur: null, etat: 'under_review' } },
      {
        nature: 'repere', projet_code: 'NDC-031', keystone_id: '2', confidentialite: 'normal',
        donnees: { feuille: 'PID-NDC-031', repere: 'PLC-001', description: 'Automate', type: 'equipment', perimetre: 'keystone', article: null, note: null, activite: null, automate: null, retour_etat: null, role: 'ctrl', folio: 1, equipement: null, rattache_par: null, rattache_le: null, position: 0 },
      },
      { nature: 'etape', projet_code: 'NDC-031', keystone_id: null, confidentialite: 'normal', donnees: { feuille: 'PID-NDC-031', position: 0, libelle: 'Émission', etat: 'done', date: '2026-09-01', qui: 'Léa Marchand' } },
    ];
    const p = planPidTransfer(rows, projects, equipments);
    expect(p.refusals).toEqual([]);
    expect(p.records.tags[0]).toMatchObject({ tag: 'PLC-001', role: 'control', scope: 'engineering', equipmentRef: 'EQ-01' });
    expect(p.counts).toMatchObject({ sheets: 1, tags: 1, steps: 1, equipment_attached: 1 });
  });

  it('interfaces: `equipement` null and `livrables` empty are kept, « to attach » when the project has several equipments', () => {
    const row = (projet_code: string, numero: string) => ({
      nature: 'interface', projet_code, keystone_id: numero, confidentialite: 'normal',
      donnees: {
        numero, titre: 'Charges au sol', cote: 'meca', autre_partie: 'Client', donnee_attendue: 'Plan des massifs', date_besoin: '2026-12-15', recue_le: null,
        etat: 'open', responsable: 'Julien Wagner', email_responsable: 'julien.wagner@atrium.example', equipement: null, livrables: [], position: 0,
      },
    });
    const p = planInterfacesTransfer([row('HLT-026', 'IF-01'), row('NDC-031', 'IF-01')], projects, equipments);
    expect(p.refusals).toEqual([]);
    expect(p.records.interfaces.map((i) => [i.projectCode, i.equipmentRef])).toEqual([['HLT-026', null], ['NDC-031', 'EQ-01']]);
    expect(p.gaps.map((g) => g.key)).toEqual(['HLT-026 IF-01']);
  });
});

describe('drawings: Keystone’s numbers and drawings without a project', () => {
  it('DWG-MC-0031-2 is a drawing number (identifier unchanged); a drawing without project is a standard drawing', () => {
    expect(isDrawingNumber('DWG-MC-0031-2')).toBe(true);
    expect(isDrawingNumber('GA-HLT-026')).toBe(true);
    expect(isDrawingNumber('dwg-1')).toBe(false);
    expect(new RegExp(DRAWING_FORMATS.number).test('DWG-MC-0031-')).toBe(false);
    const p = planDrawingsTransfer([
      {
        nature: 'plan', projet_code: null, keystone_id: '7', confidentialite: null,
        donnees: { numero: 'DWG-MC-0031-2', titre: 'Châssis — feuille 2', article: 'ART-100230', revision: 'C', etat: 'released', chemin: '/Coffre/MC/DWG-MC-0031-2.SLDDRW', depose_par: 'Julien Wagner', depose_le: '2026-10-03', eco: null, formats: ['PDF', 'DWG'], pdm_id: null },
      },
      { nature: 'revision', projet_code: null, keystone_id: '7/B', confidentialite: null, donnees: { plan: 'DWG-MC-0031-2', revision: 'B', etat: 'obsolete', depose_le: '2026-06-01', eco: 'ECO-2026-014' } },
    ], projects);
    expect(p.refusals).toEqual([]);
    expect(p.records.drawings[0]).toMatchObject({ number: 'DWG-MC-0031-2', projectCode: null, partRef: 'ART-100230' });
    expect(p.records.revisions).toHaveLength(1);
    expect(p.counts).toMatchObject({ plan: 1, revision: 1, without_project: 1, refused: 0 });
  });
});

describe('parts: Keystone’s spare lists (`rechange`)', () => {
  it('each line is noted in the run with its content; a list that disagrees with the part’s flag is pointed out', () => {
    const rows = [
      article('ART-100302', null, 1), article('ART-100231', 'PU', 2), article('ART-100304', null, 3),
      { nature: 'equivalent', projet_code: null, keystone_id: '2/3', confidentialite: null, donnees: { article: 'ART-100231', equivalent: 'ART-100304', type: 'equivalent', position: 0 } },
      { nature: 'structure', projet_code: null, keystone_id: '11', confidentialite: null, donnees: { parent: 'ART-100302', enfant: 'ART-100231', quantite: 2, position: 1 } },
      { nature: 'rechange', projet_code: null, keystone_id: '21', confidentialite: null, donnees: { systeme: 'ART-100302', article: 'ART-100231', type: 'PU', quantite_par_systeme: 2, note: null, position: 0 } },
      { nature: 'rechange', projet_code: null, keystone_id: '22', confidentialite: null, donnees: { systeme: 'ART-100302', article: 'ART-100304', type: 'PR', quantite_par_systeme: 1, note: 'Réducteur de secours', position: 1 } },
      { nature: 'rechange', projet_code: null, keystone_id: '23', confidentialite: null, donnees: { systeme: 'ART-100302', article: 'ART-999999', type: 'PR', quantite_par_systeme: 1, note: null, position: 2 } },
    ];
    const p = planPartsTransfer(rows);
    expect(p.records.parts).toHaveLength(3);
    expect(p.records.equivalents).toHaveLength(1);
    expect(p.records.structures).toHaveLength(1);
    expect(p.counts).toMatchObject({ article: 3, equivalent: 1, structure: 1, rechange: 2, refused: 1 });
    expect(p.refusals).toEqual([{ nature: 'rechange', key: 'ART-100302 > ART-999999', reason: 'Unknown part reference' }]);
    expect(p.gaps.map((g) => g.key)).toEqual([
      'ART-100302 > ART-100231 · PU × 2',
      'ART-100302 > ART-100304 · PR × 1 · Réducteur de secours',
      'ART-100304 : — ≠ PR',
    ]);
    // The part is kept as Keystone gives it: no flag invented from the list.
    expect(p.records.parts.find((x) => x.ref === 'ART-100304')?.wearSpare).toBeNull();
  });
});

describe('BOM: lines without equipment, roots and revision comparisons', () => {
  const parts = new Set(['ART-100302', 'ART-100231', 'ART-100304', 'ART-100230']);
  const eqQty = new Map([['HLT-026 EQ-01', 1], ['HLT-026 EQ-02', 2], ['NDC-031 EQ-01', 1]]);
  const ligne = (projet_code: string, ref: string, articleRef: string, quantite: number, equipement: string | null) => ({
    nature: 'ligne', projet_code, keystone_id: ref, confidentialite: 'normal',
    donnees: { article: articleRef, quantite, perimetre: 'keystone', activite: null, equipement, note: null, parent: null, position: 0 },
  });
  it('every published nature is read: lines kept, roots kept by their line or noted, comparisons noted', () => {
    const rows = [
      ligne('HLT-026', 'l1', 'ART-100302', 4, 'EQ-02'),
      ligne('HLT-026', 'l2', 'ART-100230', 1, null),
      ligne('NDC-031', 'l3', 'ART-100304', 1, null),
      ligne('NDC-031', 'l4', 'ART-100304', 1, 'EQ-01'),
      ligne('NDC-031', 'l5', 'ART-100231', 3, null),
      { nature: 'racine', projet_code: 'HLT-026', keystone_id: 'r1', confidentialite: 'normal', donnees: { article: 'ART-100302', quantite: 2, position: 0 } },
      { nature: 'racine', projet_code: 'HLT-026', keystone_id: 'r2', confidentialite: 'normal', donnees: { article: 'ART-100231', quantite: 1, position: 1 } },
      {
        nature: 'comparaison', projet_code: null, keystone_id: 'd1', confidentialite: null,
        donnees: {
          assemblage: 'ART-100302', de: 'A', a: 'B', date: '2026-10-05', eco: 'ECO-2026-014',
          lignes: [{ chemin: 'ART-100302/ART-100231', libelle: 'Accouplement', quantite_de: 2, quantite_a: 4, type: 'changed' }],
        },
      },
    ];
    const p = planBomTransfer(rows, projects, parts, eqQty);
    expect(p.refusals).toEqual([]);
    expect(p.lines.map((l) => [l.projectCode, l.partRef, l.equipmentRef, l.quantity])).toEqual([
      ['HLT-026', 'ART-100302', 'EQ-02', 2],
      ['NDC-031', 'ART-100304', 'EQ-01', 1],
      // HLT-026 has two equipments: the line without one stays common to the project, « to attach »…
      ['HLT-026', 'ART-100230', null, 1],
      // …in NDC-031 (one equipment) a line without one that would duplicate Keystone's line on EQ-01 stays common too…
      ['NDC-031', 'ART-100304', null, 1],
      // …and any other is attached to the project's only equipment.
      ['NDC-031', 'ART-100231', 'EQ-01', 3],
    ]);
    expect(p.counts).toMatchObject({ read: 8, ligne: 5, racine: 2, comparaison: 1, equipment_attached: 1, equipment_to_attach: 2, refused: 0 });
    expect(p.gaps.map((g) => [g.nature, g.key])).toEqual([
      ['ligne', 'HLT-026 ART-100230'],
      ['ligne', 'NDC-031 ART-100304'],
      ['racine', 'HLT-026 ART-100231 × 1'],
      ['comparaison', 'ART-100302 A → B · 2026-10-05 · ECO-2026-014 · 1 : ART-100302/ART-100231 2→4 changed'],
    ]);
  });
});

describe('CE file: Keystone’s deliverable of a heading', () => {
  it('`livrable_keystone` is kept beside the heading, never taken for a Codex number', () => {
    const p = planCeTransfer([{
      nature: 'dossier', projet_code: 'HLT-026', keystone_id: 'cf1', confidentialite: 'normal',
      donnees: {
        equipement: 'EQ-01', regime: 'machinery', categorie: 'not_listed', procedure: 'module_a', normes: ['EN ISO 12100'], analyse_risques: null, notice: null,
        declaration: null, signataire: null, declaration_le: null, marquage_le: null, mise_sur_le_marche_le: null, exigences: { '1.1': 'met' },
        rubriques: {
          drawings: { statut: 'done', document_codex: 'GA-HLT-026', livrable_keystone: 'D-021' },
          tests: { statut: 'todo', document_codex: null, livrable_keystone: null },
        },
      },
    }], projects);
    expect(p.refusals).toEqual([]);
    const items = p.records.files[0].items;
    expect(items.find((i) => i.code === 'drawings')).toMatchObject({ codexRef: 'GA-HLT-026', deliverable: null, keystoneDeliverable: 'D-021' });
    expect(items.find((i) => i.code === 'tests')).toMatchObject({ keystoneDeliverable: null });
    expect(p.counts).toMatchObject({ dossier: 1, keystone_deliverable: 1 });
  });
});
