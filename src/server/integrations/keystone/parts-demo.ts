// Keystone's technical reference as simulated in the demonstration (INGENIUM_KEYSTONE=simulation): rows shaped like the transfer
// view keystone.pub_reprise_articles asked in DI-K2 (`nature` article | equivalent | structure, `keystone_id`, `donnees`). The parts
// are those keystone.pub_articles serves in the simulation (Keystone's demonstration parts and the parts ART-… of the fictitious
// company Orvane Industries) with their technical data — customs code, export review, manufacturer, lead time, wear or spare —,
// two assemblies of the fictitious company and the equivalents Keystone registered. Entirely fictitious. Never served on the
// shared server.
import { KEYSTONE_DEMO_PARTS } from './pid-demo';

type Row = { nature: string; projet_code: null; keystone_id: string; donnees: Record<string, unknown> };

/** Technical data of the simulated parts: [ref, hs code | 'na', export reviewed, manufacturer, manufacturer ref, lead weeks, wear/spare, family, material, mass kg, unit]. */
const DATA: readonly [string, string | null, boolean, string | null, string | null, number | null, 'PU' | 'PR' | null, string | null, string | null, number | null, string?][] = [
  ['EL-PLC-S7', '8537.10', true, 'Automatismes Delvaux (fictif)', 'DVX-SPLC-1500', 10, 'PR', null, null, 2.4],
  ['CTL-WIND-SN', null, false, 'Météo Instruments (fictif)', null, null, null, null, null, 1.1],
  ['CR-MOT-15K', '8501.52', true, 'Moteurs Garnier (fictif)', 'MG-15-4P-B3', 8, 'PR', null, null, 112],
  ['EL-VFD-200', '8504.40', true, 'Variateurs Ostral (fictif)', 'OST-V200-400', 12, 'PR', null, null, 96],
  ['HST-MOT-160', '8501.53', true, 'Moteurs Garnier (fictif)', 'MG-160-6P-B3', 16, null, null, null, 890],
  ['CTL-ANT-COL', '9015.80', true, 'Optisense (fictif)', 'OPS-LDR-40', 6, null, null, null, 3.2],
  ['CTL-CAM-OCR', '8525.89', true, 'Optisense (fictif)', 'OPS-OCR-12', 6, null, null, null, 1.8],
  ['EL-HMI-15', '8471.41', true, 'Automatismes Delvaux (fictif)', 'DVX-HMI-15T', 4, null, null, null, 5.6],
  ['EL-HMI-10', '8471.41', true, 'Automatismes Delvaux (fictif)', 'DVX-HMI-10T', 4, null, null, null, 3.9],
  ['FD-DET-OPT', '8531.10', true, 'Sécurifeu (fictif)', 'SF-OPT-2', 2, 'PR', null, null, 0.2],
  ['FD-DET-OPT2', '8531.10', true, 'Sécurifeu (fictif)', 'SF-OPT-3', 2, 'PR', null, null, 0.2],
  ['EL-SWG-11KV', '8537.20', true, 'Tableaux Hennion (fictif)', 'TH-11-8W', 26, null, null, null, 2400],
  ['EL-TRF-2MVA', '8504.23', true, 'Tableaux Hennion (fictif)', 'TH-TR-2000', 30, null, null, null, 5200],
  ['EL-UPS-500', '8504.40', true, 'Variateurs Ostral (fictif)', 'OST-UPS-500M', 14, null, null, null, 1450],
  ['HST-BRK-DSC', '8708.30', false, 'Freinage Morvan (fictif)', null, null, 'PU', null, null, 64],
  ['ART-100214', '8413.70', true, 'Pompes Valrive (fictif)', 'PV-CN40-316', 9, null, 'mecanique', 'Inox 316L', 74],
  ['ART-100230', '7308.90', true, null, null, null, null, 'mecanique', 'S355', 210],
  ['ART-100231', '8483.60', true, 'Transmissions Leroux (fictif)', 'TL-ACC-15', 3, 'PU', 'mecanique', null, 6.5],
  ['ART-100245', null, false, null, null, null, null, 'mecanique', 'Inox 304L', 38],
  ['ART-100302', '8425.31', true, null, null, null, null, 'mecanique', null, 4800],
  ['ART-100303', '8431.10', true, null, null, null, 'PR', 'mecanique', 'S355', 1150],
  ['ART-100304', '8483.40', true, 'Transmissions Leroux (fictif)', 'TL-RED-63', 14, null, 'mecanique', null, 640],
  ['ART-100318', '7308.90', true, null, null, null, null, 'mecanique', 'Acier galvanisé', 42],
  ['ART-100320', null, false, null, null, null, null, 'mecanique', 'Tôle S235', 55],
  ['ART-200110', '8537.10', true, null, null, null, null, 'electrique', null, 320],
  ['ART-200140', '8481.80', true, 'Fluidis (fictif)', 'FL-EV-DN50-24', 5, 'PR', 'electrique', 'Laiton', 2.1],
  ['ART-300010', 'na', true, 'Visserie du Centre (fictif)', 'VDC-A4-LOT', 1, null, 'quincaillerie', 'Inox A4', 4, 'set'],
];

/** Assemblies of the fictitious company that Keystone does not publish in pub_articles (they exist only in the transfer view). */
export const DEMO_ASSEMBLIES: readonly Record<string, unknown>[] = [
  {
    ref: 'ART-100200', name: 'Groupe de pompage P-110 · ensemble', revision: 'B', status: 'validated', part_type: 'assembly', make_buy: 'manufactured', famille: 'mecanique',
    hs_code: '8413.70', export_reviewed: true, masse_kg: 420, note_technique: 'Pompe, châssis, accouplement et moteur assemblés et alignés en atelier.',
  },
];

/** [parent, child, quantity] — the structures of the fictitious company's assemblies, in position order. */
const STRUCTURES: readonly [string, string, number][] = [
  ['ART-100200', 'ART-100214', 1], ['ART-100200', 'ART-100230', 1], ['ART-100200', 'ART-100231', 1], ['ART-100200', 'CR-MOT-15K', 1], ['ART-100200', 'ART-300010', 1],
  ['ART-100302', 'ART-100303', 1], ['ART-100302', 'ART-100304', 1], ['ART-100302', 'HST-MOT-160', 1], ['ART-100302', 'HST-BRK-DSC', 2], ['ART-100302', 'ART-100320', 1],
  ['ART-100302', 'ART-300010', 2],
];

/** [part, equivalent, kind] — the equivalents registered in Keystone. */
const EQUIVALENTS: readonly [string, string, 'equivalent' | 'replacement'][] = [
  ['FD-DET-OPT', 'FD-DET-OPT2', 'replacement'], ['EL-HMI-10', 'EL-HMI-15', 'replacement'],
];

/** The rows of keystone.pub_reprise_articles as the simulation serves them. */
export function simulatedKeystoneParts(): Row[] {
  let k = 0;
  const data = new Map(DATA.map((d) => [d[0], d]));
  const parts = [...KEYSTONE_DEMO_PARTS, ...DEMO_ASSEMBLIES].map((p) => {
    const d = data.get(p.ref as string);
    const extra = d ? {
      hs_code: d[1] === 'na' ? null : d[1], hs_non_applicable: d[1] === 'na', export_reviewed: d[2], fabricant: d[3], ref_fabricant: d[4], delai_semaines: d[5],
      usure_rechange: d[6], famille: d[7], matiere: d[8], masse_kg: d[9], unite: d[10] ?? 'pc',
    } : {};
    return { nature: 'article', projet_code: null, keystone_id: `ks-part-${++k}`, donnees: { ...p, ...extra } } as Row;
  });
  return [
    ...parts,
    ...EQUIVALENTS.map(([article, equivalent, type]) => ({ nature: 'equivalent', projet_code: null, keystone_id: `ks-part-${++k}`, donnees: { article, equivalent, type } } as Row)),
    ...STRUCTURES.map(([parent, enfant, quantite], i, all) => ({
      nature: 'structure', projet_code: null, keystone_id: `ks-part-${++k}`, donnees: { parent, enfant, quantite, position: all.slice(0, i).filter((x) => x[0] === parent).length + 1 },
    } as Row)),
  ];
}
