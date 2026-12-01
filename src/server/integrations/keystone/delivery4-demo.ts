// Keystone's engineering pack, interfaces and CE files as simulated in the demonstration (INGENIUM_KEYSTONE=simulation): rows
// shaped like the transfer views keystone.pub_reprise_pack, pub_reprise_interfaces and pub_reprise_ce asked in DI-K2 (`nature`,
// `projet_code`, `keystone_id`, `donnees`). The fictitious company Orvane Industries: the standard list of its process units
// (type UPR, ING-D4 fictitious) and Keystone's provisional list for its winches, electrical rooms and test rigs (TRL, LTE, BES), the equipments of HLT-026,
// NDC-031 and of the confidential R&D project FTU-052. Entirely fictitious; dates counted from the business day. Never served on
// the shared server.
import { addDays } from '@norma/charte/ds/task-rules';
import { FICTITIOUS_PACK_TEMPLATE_CSV } from '@/server/db/seed/fictitious/company';
import { parsePackTemplateCsv, PROVISIONAL_PACK, DEFAULT_PACK_DOCUMENT_TYPES } from '@/domain/pack';

type Row = { nature: string; projet_code: string | null; keystone_id: string; donnees: Record<string, unknown> };

/**
 * Equipments of the demonstration projects, as Keystone's simulated keystone.pub_equipements_projet gives them (delivery 3,
 * KEYSTONE_DEMO_EQUIPMENTS): [project, reference, machine type, position].
 */
export const DEMO_EQUIPMENTS: readonly [string, string, string, number][] = [
  ['HLT-026', 'EQ-01', 'UPR', 0],
  ['HLT-026', 'EQ-02', 'TRL', 1],
  ['NDC-031', 'EQ-01', 'LTE', 0],
  ['FTU-052', 'EQ-01', 'BES', 0],
];

export function simulatedKeystonePack(): Row[] {
  let k = 0;
  const out: Row[] = parsePackTemplateCsv(FICTITIOUS_PACK_TEMPLATE_CSV).rows.map((r) => ({
    nature: 'liste_type', projet_code: null, keystone_id: `ks-pack-${++k}`, donnees: { type_machine: r.machineType, famille: r.family, poids: r.weight, minimum: r.minExpected },
  }));
  for (const type of ['TRL', 'LTE', 'BES'])
    for (const r of PROVISIONAL_PACK) out.push({ nature: 'liste_type', projet_code: null, keystone_id: `ks-pack-${++k}`, donnees: { type_machine: type, famille: r.family, poids: r.weight, minimum: r.minExpected } });
  for (const [type, famille] of Object.entries(DEFAULT_PACK_DOCUMENT_TYPES)) out.push({ nature: 'type_document', projet_code: null, keystone_id: `ks-pack-${++k}`, donnees: { type, famille } });
  for (const [projet_code, equipement, type_machine, position] of DEMO_EQUIPMENTS)
    out.push({ nature: 'equipement', projet_code, keystone_id: `ks-pack-${++k}`, donnees: { equipement, type_machine, position } });
  return out;
}

const OWNER = { process: ['Léa Marchand', 'lea.marchand@atrium.example'], mechanical: ['Julien Wagner', 'julien.wagner@atrium.example'], electrical: ['Pauline Noguès', 'pauline.nogues@atrium.example'], automation: ['Hélène Sauvage', 'helene.sauvage@atrium.example'], site: ['Antoine Girard', 'antoine.girard@atrium.example'] } as const;

export function simulatedKeystoneInterfaces(today: string): Row[] {
  const d = (n: number) => addDays(today, n);
  let k = 0;
  const iface = (projet_code: string, numero: string, titre: string, cote: keyof typeof OWNER, autre_partie: string, donnee_attendue: string, besoin: number, etat: string, extra: Record<string, unknown> = {}): Row => ({
    nature: 'interface', projet_code, keystone_id: `ks-if-${++k}`,
    donnees: { numero, titre, cote, autre_partie, donnee_attendue, date_besoin: d(besoin), etat, responsable: OWNER[cote][0], email_responsable: OWNER[cote][1], ...extra },
  });
  const point = (projet_code: string, numero: string, texte: string, ago: number, leve_par: string, reponse?: string, clos?: number): Row => ({
    nature: 'point', projet_code, keystone_id: `ks-if-${++k}`, donnees: { interface: numero, texte, leve_le: d(-ago), leve_par, reponse: reponse ?? null, clos_le: clos != null ? d(-clos) : null },
  });
  return [
    iface('HLT-026', 'IF-01', 'Raccordement électrique au poste du port', 'electrical', 'Client · autorité portuaire', 'Puissance disponible, régime de neutre, point de livraison', -20, 'received', { recue_le: d(-24), equipement: 'EQ-01', livrables: ['SCH-ELE-026'] }),
    iface('HLT-026', 'IF-02', 'Génie civil des massifs de la pompe P-110', 'mechanical', 'Client · génie civil', 'Plan des massifs, charges admissibles, réservations', -3, 'frozen', { equipement: 'EQ-01', livrables: ['GA-HLT-026'] }),
    iface('HLT-026', 'IF-03', 'Protocole d’échange avec la supervision du terminal', 'automation', 'Éditeur du système du terminal · tiers', 'Table d’échange Modbus TCP, adresses, cadence', 9, 'open', { equipement: 'EQ-01', livrables: ['VAR-PLC-026', 'FDS-HLT-026'] }),
    iface('HLT-026', 'IF-04', 'Caractéristiques du fluide transféré', 'process', 'Client · exploitation', 'Viscosité, température, plage de débit', -40, 'received', { recue_le: d(-45), livrables: ['PFD-HLT-026'] }),
    iface('HLT-026', 'IF-05', 'Charges du treuil sur la charpente', 'mechanical', 'Fournisseur · charpente métallique', 'Réactions d’appui du treuil 25 t, points d’ancrage', 6, 'open', { equipement: 'EQ-02' }),
    iface('HLT-026', 'IF-06', 'Accès grue et zone de levage', 'site', 'Client · capitainerie', 'Créneaux d’accès, zone d’exclusion', 30, 'open'),
    iface('HLT-026', 'IF-07', 'Instrumentation fournie par le client', 'process', 'Client · exploitation', 'Liste et fiches des transmetteurs fournis', 12, 'open', { livrables: ['LST-INS-026'] }),
    point('HLT-026', 'IF-02', 'Les charges dynamiques de la pompe sont-elles prises en compte dans les massifs ?', 10, 'Julien Wagner'),
    point('HLT-026', 'IF-03', 'Le tiers confirme-t-il la cadence de 500 ms ?', 6, 'Hélène Sauvage'),
    point('HLT-026', 'IF-01', 'Régime de neutre à confirmer (TT ou TN-S)', 35, 'Pauline Noguès', 'TN-S confirmé par le client', 24),
    iface('NDC-031', 'IF-01', 'Alimentation du TGBT depuis le poste HTA', 'electrical', 'Client · services généraux', 'Puissance de court-circuit au point de raccordement', 4, 'open', { equipement: 'EQ-01', livrables: ['SCH-ELE-031'] }),
    iface('NDC-031', 'IF-02', 'Supervision du bâtiment (GTB)', 'automation', 'Fournisseur · GTB', 'Liste des points remontés, protocole BACnet', 20, 'open'),
    iface('FTU-052', 'IF-01', 'Fluide caloporteur du banc climatique', 'process', 'R&D · laboratoire', 'Plage de température et propriétés de l’eau glycolée', 8, 'open', { equipement: 'EQ-01', livrables: ['PID-FTU-052'] }),
  ];
}

export function simulatedKeystoneCe(today: string): Row[] {
  const d = (n: number) => addDays(today, n);
  const ehsr = (met: string[], applies: string[], na: string[]) => Object.fromEntries([...met.map((c) => [c, 'met']), ...applies.map((c) => [c, 'applies']), ...na.map((c) => [c, 'na'])]);
  return [
    {
      nature: 'dossier', projet_code: 'HLT-026', keystone_id: 'ks-ce-1',
      donnees: {
        equipement: 'EQ-01', regime: 'machinery', categorie: 'not_listed', procedure: 'module_a', normes: ['EN ISO 12100', 'EN 60204-1', 'EN 809'],
        analyse_risques: 'RPT-HLT-040', notice: null, declaration: null, mise_sur_le_marche_le: d(75),
        exigences: ehsr(['1.1', '1.2', '1.3', '1.6'], ['1.4', '1.5'], ['3', '4', '5', '6']),
        rubriques: {
          description: { statut: 'done', document_codex: 'FDS-HLT-026' }, risk_assessment: { statut: 'done', document_codex: 'RPT-HLT-040' },
          drawings: { statut: 'done', document_codex: 'GA-HLT-026', livrable: 'GA-HLT-026' }, explanations: { statut: 'todo' }, standards: { statut: 'done', document_codex: 'NOT-HLT-012' },
          tests: { statut: 'todo' }, instructions: { statut: 'todo' }, incorporated: { statut: 'na' }, declaration: { statut: 'todo' }, series: { statut: 'na' }, software: { statut: 'todo' },
        },
      },
    },
    {
      nature: 'dossier', projet_code: 'HLT-026', keystone_id: 'ks-ce-2',
      donnees: {
        equipement: 'EQ-02', regime: 'machinery', categorie: 'not_listed', procedure: 'module_a', normes: ['EN ISO 12100', 'EN 14492-2'],
        analyse_risques: null, notice: null, declaration: null, mise_sur_le_marche_le: d(75),
        exigences: ehsr(['1.1'], ['1.3', '4'], ['3', '5', '6']), rubriques: { description: { statut: 'done', document_codex: 'GA-HLT-026' } },
      },
    },
    {
      nature: 'dossier', projet_code: 'FTU-052', keystone_id: 'ks-ce-3',
      donnees: { equipement: 'EQ-01', regime: 'partly_completed', categorie: 'not_listed', procedure: null, normes: ['EN ISO 12100'], exigences: {}, rubriques: {} },
    },
  ];
}
