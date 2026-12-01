// Keystone's P&ID and parts as simulated in the demonstration (INGENIUM_KEYSTONE=simulation): rows shaped like the transfer view
// keystone.pub_reprise_pid asked in DI-K2 (`nature` feuille | repere | etape, `projet_code`, `keystone_id`, `donnees`) and like
// keystone.pub_articles (ref, name, revision, status, part_type, make_buy). Built on Keystone's own demonstration P&ID of
// HLT-026 (sheet PID-HLT-026 rev C under review while the register holds rev D: the revision gap, R-109; 24 tags, 5 steps), the
// chilled-water loop of NDC-031 and a few tags of the confidential R&D project FTU-052. Entirely fictitious; the people are the
// people of Keystone's demonstration teams (IN-S07). Dates are counted back from the business day. Never served on the shared server.
import { addDays } from '@norma/charte/ds/task-rules';
import { FICTITIOUS_PARTS } from '@/server/db/seed/fictitious/company';

type Row = { nature: string; projet_code: string; keystone_id: string; donnees: Record<string, unknown> };

/** [tag, description, kind, scope, part, note, activity, plc, state feedback, role] — Keystone's PID_TAGS of HLT-026. */
const HLT_TAGS: readonly [string, string, string, string, string, string, string, string, string, string][] = [
  ['LT-101', 'Level transmitter — RM tank T-101', 'Instrument', 'Overlay', 'EL-PLC-S7', '', 'A1410', 'P', '', 'sensor'],
  ['LSH-101', 'Level switch high — RM tank T-101', 'Instrument', 'Overlay', 'CTL-WIND-SN', '', 'A1410', 'S', '', 'sensor'],
  ['TT-102', 'Temperature transmitter — RM tank T-101', 'Instrument', 'Overlay', '', '', 'A1410', 'P', '', 'sensor'],
  ['T-101', 'Raw material tank 40 m³', 'Equipment', 'Client', '', 'Client scope — free issue', 'A1410', '', '', 'passive'],
  ['T-201', 'Finished product tank 25 m³', 'Equipment', 'Client', '', 'Client scope — free issue', 'A1420', '', '', 'passive'],
  ['LT-201', 'Level transmitter — FP tank T-201', 'Instrument', 'Overlay', 'EL-PLC-S7', '', 'A1420', 'P', '', 'sensor'],
  ['PT-201', 'Pressure transmitter — FP line', 'Instrument', 'Overlay', '', '', 'A1420', 'P', '', 'sensor'],
  ['P-110', 'Transfer pump RM → process', 'Equipment', 'Keystone', 'CR-MOT-15K', '', 'A1410', 'P', 'VFD-110 · Run status · FT-110 · Flow', 'actuator'],
  ['M-110', 'Motor 15 kW — pump P-110', 'Equipment', 'Keystone', 'CR-MOT-15K', '', 'A1410', 'P', 'Thermistor → VFD-110', 'actuator'],
  ['VFD-110', 'Frequency drive — P-110', 'Equipment', 'Keystone', 'EL-VFD-200', '', 'A1420', 'P', 'Status word (bus)', 'actuator'],
  ['FT-110', 'Flow meter — transfer line', 'Instrument', 'Keystone', '', '', 'A1410', 'P', '', 'sensor'],
  ['XV-111', 'Automatic valve — transfer line', 'Instrument', 'Keystone', '', '', 'A1410', 'P', '', 'actuator'],
  ['M-310', 'Hoist motor 160 kW', 'Equipment', 'Keystone', 'HST-MOT-160', '', 'A1320', 'P', 'VFD-310 · Run status · ZS-310 · Upper limit', 'actuator'],
  ['VFD-310', 'Frequency drive — hoist', 'Equipment', 'Keystone', 'EL-VFD-200', '', 'A1420', 'P', 'Status word (bus)', 'actuator'],
  ['ZS-310', 'Limit switch — hoist upper', 'Instrument', 'Keystone', '', '', 'A1320', 'S', '', 'sensor'],
  ['SIS-001', 'Safety PLC — E-stop loop', 'Equipment', 'Keystone', 'EL-PLC-S7', '', 'A1430', 'P', 'Safety status word', 'ctrl'],
  ['ESD-001', 'Emergency stop pushbuttons ×6', 'Instrument', 'Keystone', '', '', 'A1430', 'S', '', 'sensor'],
  ['WS-001', 'Anemometer — wind alarm', 'Instrument', 'Keystone', 'CTL-WIND-SN', '', 'A1430', 'S', '', 'sensor'],
  ['LIDAR-001', 'Anti-collision lidar ×4', 'Instrument', 'Keystone', 'CTL-ANT-COL', '', 'A1430', 'S', '', 'sensor'],
  ['CAM-001', 'OCR camera ×6', 'Instrument', 'Keystone', 'CTL-CAM-OCR', '', 'A1430', 'L', '', 'sensor'],
  ['HMI-001', 'Operator HMI 15″', 'Equipment', 'Keystone', 'EL-HMI-15', '', 'A1430', 'P', '', 'ctrl'],
  ['FD-001', 'Smoke detectors ×2 — E-house', 'Instrument', 'Keystone', 'FD-DET-OPT', '', 'A1430', 'S', '', 'sensor'],
  ['SW-001', '11 kV switchgear', 'Equipment', 'Keystone', 'EL-SWG-11KV', '', 'A1410', 'P', 'Position contacts', 'actuator'],
  ['TR-001', 'Transformer 2 MVA', 'Equipment', 'Keystone', 'EL-TRF-2MVA', '', 'A1410', 'P', 'Temperature alarm · Buchholz', 'passive'],
];

export function simulatedKeystonePid(today: string): Row[] {
  const d = (n: number) => addDays(today, -n);
  let k = 0;
  const row = (nature: string, projet_code: string, donnees: Record<string, unknown>): Row => ({ nature, projet_code, keystone_id: `ks-pid-${++k}`, donnees });
  const H = 'HLT-026';
  const out: Row[] = [
    row('feuille', H, { numero: 'PID-HLT-026', titre: 'P&ID — transfert matière première et levage', revision: 'C', date: d(79), folios: 4, auteur: 'Léa Marchand', verificateur: 'Antoine Girard', etat: 'Under review' }),
    ...HLT_TAGS.map(([repere, description, type, perimetre, article, note, activite, automate, retour_etat, role], i) =>
      row('repere', H, {
        feuille: 'PID-HLT-026', repere, description, type, perimetre, article, note, activite, automate, retour_etat, role, folio: 1 + (i % 4),
        ...(article ? { rattache_par: 'Antoine Girard', rattache_le: `${d(70)}T09:00:00Z` } : {}),
      })),
    ...([
      ['extracted', 'done', d(79), 'Léa Marchand'], ['mapping', 'doing', null, 'Antoine Girard'], ['overlay', 'todo', null, 'Antoine Girard · Romain Aubert'],
      ['review', 'todo', null, 'Qualité · Ingénierie'], ['release', 'todo', null, 'Antoine Girard'],
    ] as const).map(([etape, etat, date, qui]) => row('etape', H, { feuille: 'PID-HLT-026', etape, etat, date, qui })),
    // NDC-031: the chilled-water loop of the IT rooms (sheet released for review, tags mapped to parts in progress).
    row('feuille', 'NDC-031', { numero: 'PID-NDC-031', titre: 'P&ID — boucle d’eau glacée des salles IT', revision: 'B', date: d(21), folios: 2, auteur: 'Léa Marchand', verificateur: 'Antoine Girard', etat: 'Under review' }),
    ...([
      ['P-401', 'Pompe d’eau glacée — boucle A', 'Equipment', 'Keystone', 'CR-MOT-15K', 'P', 'Variateur · état marche', 'actuator', 1],
      ['P-402', 'Pompe d’eau glacée — boucle B (secours)', 'Equipment', 'Keystone', 'CR-MOT-15K', 'P', 'Variateur · état marche', 'actuator', 1],
      ['TT-401', 'Transmetteur de température — départ eau glacée', 'Instrument', 'Keystone', '', 'P', '', 'sensor', 1],
      ['TT-402', 'Transmetteur de température — retour eau glacée', 'Instrument', 'Keystone', '', 'P', '', 'sensor', 1],
      ['PDT-403', 'Transmetteur de pression différentielle — boucle A', 'Instrument', 'Keystone', '', 'P', '', 'sensor', 1],
      ['FT-404', 'Débitmètre — départ eau glacée', 'Instrument', 'Keystone', '', 'P', '', 'sensor', 2],
      ['XV-405', 'Vanne d’isolement motorisée — salle IT 2', 'Instrument', 'Keystone', '', 'P', '', 'actuator', 2],
      ['LSL-406', 'Détecteur de niveau bas — vase d’expansion', 'Instrument', 'Keystone', '', 'S', '', 'sensor', 2],
      ['UPS-410', 'Onduleur 500 kVA — alimentation des pompes', 'Equipment', 'Client', 'EL-UPS-500', '', 'Défaut onduleur (contact sec)', 'passive', 2],
    ] as const).map(([repere, description, type, perimetre, article, automate, retour_etat, role, folio]) =>
      row('repere', 'NDC-031', {
        feuille: 'PID-NDC-031', repere, description, type, perimetre, article, automate, retour_etat, role, folio,
        ...(article ? { rattache_par: 'Antoine Girard', rattache_le: `${d(15)}T09:00:00Z` } : {}),
      })),
    ...([
      ['extracted', 'done', d(21), 'Léa Marchand'], ['mapping', 'done', d(15), 'Antoine Girard'], ['overlay', 'doing', null, 'Antoine Girard'],
      ['review', 'todo', null, 'Qualité · Ingénierie'], ['release', 'todo', null, 'Antoine Girard'],
    ] as const).map(([etape, etat, date, qui]) => row('etape', 'NDC-031', { feuille: 'PID-NDC-031', etape, etat, date, qui })),
    // The confidential R&D project (ING-29): seen by its team only.
    row('feuille', 'FTU-052', { numero: 'PID-FTU-052', titre: 'P&ID — banc d’essai climatique des boîtiers télématiques', revision: 'A', date: d(30), folios: 1, auteur: 'Antoine Girard', etat: 'wip' }),
    ...([
      ['PT-001', 'Temperature transmitter — climatic chamber', 'Instrument', 'Keystone', '', 'P', 'sensor'],
      ['FV-002', 'Control valve — gas outlet', 'Instrument', 'Keystone', '', 'P', 'actuator'],
      ['V-001', 'Climatic test chamber', 'Equipment', 'Keystone', '', '', 'passive'],
    ] as const).map(([repere, description, type, perimetre, article, automate, role]) =>
      row('repere', 'FTU-052', { feuille: 'PID-FTU-052', repere, description, type, perimetre, article, automate, role, folio: 1 })),
    row('etape', 'FTU-052', { feuille: 'PID-FTU-052', etape: 'extracted', etat: 'doing', qui: 'Antoine Girard' }),
  ];
  return out;
}

/** keystone.pub_articles as simulated: the parts of Keystone's demonstration catalogue the P&ID tags map to, and a few more. */
export const KEYSTONE_DEMO_PARTS: readonly Record<string, unknown>[] = [
  ['EL-PLC-S7', 'Safety PLC', 'B', 'validated', 'Electronics', 'Purchased'],
  ['CTL-WIND-SN', 'Anemometer · heated', 'A', 'not_validated', 'Electronics', 'Purchased'],
  ['CR-MOT-15K', 'Travel motor 15 kW · geared', 'B', 'validated', 'Electrical', 'Purchased'],
  ['EL-VFD-200', 'Frequency drive 200 kW', 'C', 'validated', 'Electrical', 'Purchased'],
  ['HST-MOT-160', 'Hoist motor 160 kW', 'B', 'validated', 'Electrical', 'Purchased'],
  ['CTL-ANT-COL', 'Anti-collision lidar', 'B', 'validated', 'Electronics', 'Purchased'],
  ['CTL-CAM-OCR', 'OCR camera unit', 'A', 'validated', 'Electronics', 'Purchased'],
  ['EL-HMI-15', 'Operator HMI 15″', 'A', 'validated', 'Electronics', 'Purchased'],
  ['EL-HMI-10', 'Operator HMI 10″', 'C', 'obsolete', 'Electronics', 'Purchased'],
  ['FD-DET-OPT', 'Optical smoke detector', 'F', 'outdated', 'Fire & safety', 'Purchased'],
  ['FD-DET-OPT2', 'Optical smoke detector · gen 2', 'A', 'not_validated', 'Fire & safety', 'Purchased'],
  ['EL-SWG-11KV', '11 kV switchgear panel · 8-way', 'D', 'validated', 'Electrical', 'Purchased'],
  ['EL-TRF-2MVA', 'Transformer 2 MVA · 11/0.4 kV', 'B', 'validated', 'Electrical', 'Purchased'],
  ['EL-UPS-500', 'UPS 500 kVA modular', 'C', 'validated', 'Electrical', 'Purchased'],
  ['HST-BRK-DSC', 'Disc brake · fail-safe', 'A', 'not_validated', 'Mechanical', 'Purchased'],
].map(([ref, name, revision, status, part_type, make_buy]) => ({ ref, name, revision, status, part_type, make_buy }))
  // The fictitious company's own parts (ART-…, src/server/db/seed/fictitious/company.ts), served the same way.
  .concat(FICTITIOUS_PARTS.map((p) => ({ ref: p.ref, name: p.name, revision: p.revision, status: p.status, part_type: p.partType, make_buy: p.makeBuy })));
