// Keystone's project BOMs as simulated in the demonstration (INGENIUM_KEYSTONE=simulation): rows shaped like the transfer view
// keystone.pub_reprise_nomenclatures asked in DI-K2 (`nature` ligne, `projet_code`, `keystone_id`, `donnees` with `article`,
// `quantite` for the whole project, `perimetre`, `activite`, `equipement`, `note`). Built on the parts of the simulated reference
// and the equipments of keystone.pub_equipements_projet (R-185): HLT-026 (a transfer unit and two winches, plus lines common to
// the project), NDC-031 and the confidential FTU-052. Entirely fictitious. Never served on the shared server.

type Row = { nature: string; projet_code: string; keystone_id: string; donnees: Record<string, unknown> };

/** [project, equipment, part, quantity for the project, scope, activity, note] */
const LINES: readonly [string, string | null, string, number, string, string | null, string | null][] = [
  ['HLT-026', 'EQ-01', 'ART-100200', 1, 'Keystone', 'A1410', null],
  ['HLT-026', 'EQ-01', 'ART-100245', 1, 'Keystone', 'A1410', null],
  ['HLT-026', 'EQ-01', 'ART-200110', 1, 'Keystone', 'A1420', null],
  ['HLT-026', 'EQ-01', 'EL-PLC-S7', 1, 'Keystone', 'A1430', null],
  ['HLT-026', 'EQ-01', 'EL-VFD-200', 1, 'Keystone', 'A1420', null],
  ['HLT-026', 'EQ-01', 'ART-200140', 2, 'Keystone', 'A1410', null],
  ['HLT-026', 'EQ-01', 'EL-HMI-15', 1, 'Keystone', 'A1430', 'Remplace le pupitre 10″ vendu (obsolète)'],
  ['HLT-026', 'EQ-01', 'FD-DET-OPT', 2, 'Overlay', 'A1430', null],
  ['HLT-026', 'EQ-01', 'CTL-WIND-SN', 1, 'Keystone', 'A1430', null],
  ['HLT-026', 'EQ-02', 'ART-100302', 2, 'Keystone', 'A1320', null],
  ['HLT-026', 'EQ-02', 'EL-VFD-200', 2, 'Keystone', 'A1420', null],
  ['HLT-026', 'EQ-02', 'ART-100318', 8, 'Keystone', 'A1320', null],
  ['HLT-026', null, 'EL-SWG-11KV', 1, 'Client', 'A1410', 'Fourni par le client'],
  ['HLT-026', null, 'EL-TRF-2MVA', 1, 'Keystone', 'A1410', null],
  ['HLT-026', null, 'EL-UPS-500', 1, 'Keystone', 'A1410', null],
  ['NDC-031', 'EQ-01', 'EL-SWG-11KV', 1, 'Keystone', null, null],
  ['NDC-031', 'EQ-01', 'EL-TRF-2MVA', 2, 'Keystone', null, null],
  ['NDC-031', 'EQ-01', 'EL-UPS-500', 2, 'Keystone', null, null],
  ['FTU-052', 'EQ-01', 'ART-100214', 1, 'Keystone', null, null],
  ['FTU-052', 'EQ-01', 'EL-PLC-S7', 1, 'Keystone', null, null],
  ['FTU-052', 'EQ-01', 'ART-200140', 3, 'Keystone', null, null],
];

export function simulatedKeystoneBom(): Row[] {
  return LINES.map(([projet_code, equipement, article, quantite, perimetre, activite, note], i) => ({
    nature: 'ligne', projet_code, keystone_id: `ks-bom-${i + 1}`, donnees: { article, quantite, perimetre, activite, equipement, note },
  }));
}
