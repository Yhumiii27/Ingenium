// The fictitious company of the beta (owner, 30 Nov 2026: « La beta ne doit avoir que des données fictives. Crée donc des données
// pour une entreprise fictive. » — answer to ING-21 and to the data ING-D1 to ING-D5). « Orvane Industries » does not exist: it
// stands for the group's engineering in the demonstration, on Keystone's demonstration project codes (HLT-026, NDC-031,
// RDP-072…). Every value here is invented: the profile of its design offices (ING-D1), its consistency rules (ING-D2, made
// concrete by the detections of src/domain/list-import.ts), its tools and their export formats (ING-D3,
// ./exports.ts), a pack template (ING-D4) and a part numbering file (ING-D5). Real data replace them once the owner gives them.
// Pure: no import of the database. Never a real person, company, client or project.
import type { DisciplineCode } from '@/domain/vocab';
import type { ExportFormat, ListField, ListKind } from '@/domain/list-import';

export const FICTITIOUS_COMPANY = {
  name: 'Orvane Industries',
  activity: 'Conception et réalisation de machines de manutention et d’unités de procédé (entreprise fictive de la bêta)',
  site: 'Bureau d’études de Valgrange (fictif)',
  partNumbering: 'ART-NNNNNN (six chiffres, attribués par le coffre PDM fictif)',
  drawingNumbering: 'PLA-<projet>-NNNN pour un plan de projet, PLA-STD-NNNN pour un plan standard',
} as const;

/** ING-D1, fictitious: the design offices by discipline — role of the lead (no name), headcount and tools. */
export const FICTITIOUS_DISCIPLINES: Readonly<Record<DisciplineCode, { leadRole: string; engineers: number; designers: number; tools: readonly string[] }>> = {
  process: { leadRole: 'Responsable process', engineers: 4, designers: 2, tools: ['AutoCAD P&ID', 'Tableur'] },
  mechanical: { leadRole: 'Responsable mécanique', engineers: 6, designers: 5, tools: ['SolidWorks', 'SolidWorks PDM'] },
  electrical: { leadRole: 'Responsable électrique', engineers: 4, designers: 3, tools: ['EPLAN Electric P8'] },
  automation: { leadRole: 'Responsable automatisme', engineers: 5, designers: 0, tools: ['TIA Portal'] },
};

export interface ToolSeed { code: string; label: string; discipline: DisciplineCode; listKind: ListKind; format: ExportFormat; xmlElement: string | null; mappings: readonly [string, ListField][] }

/**
 * ING-D3, fictitious: the tools of the import assistant and the column mapping of their exports (the formats of ./exports.ts).
 * Seeded in every new database as a starting point; the administration changes a mapping when a real export differs.
 */
export const TOOL_SEEDS: readonly ToolSeed[] = [
  {
    code: 'autocad-pid', label: 'AutoCAD P&ID — liste des instruments (CSV)', discipline: 'process', listKind: 'instrument_list', format: 'csv', xmlElement: null,
    mappings: [['Tag', 'tag'], ['Description', 'description'], ['Type', 'type'], ['Line Number', 'line'], ['Loop Number', 'loop'], ['Area', 'area']],
  },
  {
    code: 'solidworks-bom', label: 'SolidWorks — nomenclature d’assemblage (CSV)', discipline: 'mechanical', listKind: 'bom', format: 'csv', xmlElement: null,
    mappings: [['ITEM NO.', 'item'], ['PART NUMBER', 'part'], ['DESCRIPTION', 'description'], ['QTY.', 'quantity'], ['MATERIAL', 'material'], ['REVISION', 'revision'], ['TAG', 'tag']],
  },
  {
    code: 'eplan-devices', label: 'EPLAN Electric P8 — liste des appareils (CSV)', discipline: 'electrical', listKind: 'device_list', format: 'csv', xmlElement: null,
    mappings: [['Repère d’appareil', 'tag'], ['Texte de fonction', 'description'], ['Référence article', 'part'], ['Puissance [kW]', 'power'], ['Adresse API', 'address'], ['Page', 'page']],
  },
  {
    code: 'tia-tags', label: 'TIA Portal — table des variables API (XML)', discipline: 'automation', listKind: 'plc_tags', format: 'xml', xmlElement: 'PlcTag',
    mappings: [['Name', 'name'], ['DataType', 'data_type'], ['LogicalAddress', 'address'], ['Comment', 'description']],
  },
];

/** Parts of the fictitious company's technical reference (ART-…), served by the simulated keystone.pub_articles. */
export const FICTITIOUS_PARTS: readonly { ref: string; name: string; revision: string; status: string; partType: string; makeBuy: string }[] = [
  { ref: 'ART-100214', name: 'Pompe centrifuge 40 m³/h · inox', revision: 'B', status: 'validated', partType: 'Mechanical', makeBuy: 'Purchased' },
  { ref: 'ART-100230', name: 'Châssis mécano-soudé de la pompe P-110', revision: 'C', status: 'validated', partType: 'Mechanical', makeBuy: 'Made' },
  { ref: 'ART-100231', name: 'Accouplement élastique 15 kW', revision: 'A', status: 'validated', partType: 'Mechanical', makeBuy: 'Purchased' },
  { ref: 'ART-100245', name: 'Tuyauterie d’aspiration DN100 · ensemble', revision: 'B', status: 'not_validated', partType: 'Mechanical', makeBuy: 'Made' },
  { ref: 'ART-100302', name: 'Treuil de levage 25 t · ensemble', revision: 'D', status: 'validated', partType: 'Mechanical', makeBuy: 'Made' },
  { ref: 'ART-100303', name: 'Tambour de câble Ø800', revision: 'B', status: 'validated', partType: 'Mechanical', makeBuy: 'Made' },
  { ref: 'ART-100304', name: 'Réducteur de levage i=63', revision: 'A', status: 'validated', partType: 'Mechanical', makeBuy: 'Purchased' },
  { ref: 'ART-100318', name: 'Garde-corps de la passerelle · module 2 m', revision: 'A', status: 'outdated', partType: 'Mechanical', makeBuy: 'Made' },
  { ref: 'ART-100320', name: 'Capot de protection du tambour', revision: 'A', status: 'not_validated', partType: 'Mechanical', makeBuy: 'Made' },
  { ref: 'ART-200110', name: 'Armoire de commande 2000 × 800 · équipée', revision: 'B', status: 'validated', partType: 'Electrical', makeBuy: 'Made' },
  { ref: 'ART-200140', name: 'Électrovanne 24 V DC · DN50', revision: 'A', status: 'validated', partType: 'Electrical', makeBuy: 'Purchased' },
  { ref: 'ART-300010', name: 'Visserie inox A4 · lot', revision: 'A', status: 'validated', partType: 'Mechanical', makeBuy: 'Purchased' },
];

/** ING-D4, fictitious: a pack template (machine type × family, weight, minimum count), for the delivery 4. */
export const FICTITIOUS_PACK_TEMPLATE_CSV = `type_machine;famille;poids_pct;minimum
UPR;pid;25;1
UPR;nomenclature;25;1
UPR;implantation;20;1
UPR;electrique;20;2
UPR;analyse_fonctionnelle;10;1
`;

/** ING-D5, fictitious: the part numbering file of the PDM vault (structure only; the system of record is the simulated PDM). */
export const FICTITIOUS_NUMBERING_XML = `<?xml version="1.0" encoding="utf-8"?>
<!-- Fichier de numérotation des articles — entreprise fictive Orvane Industries (bêta d’Ingenium) -->
<numerotation systeme="PDM simulé" prefixe="ART-" chiffres="6" prochain="100321">
  <plage famille="mecanique" debut="100000" fin="199999"/>
  <plage famille="electrique" debut="200000" fin="299999"/>
  <plage famille="quincaillerie" debut="300000" fin="399999"/>
  <article ref="ART-100214" famille="mecanique" libelle="Pompe centrifuge 40 m³/h · inox"/>
  <article ref="ART-100302" famille="mecanique" libelle="Treuil de levage 25 t · ensemble"/>
  <article ref="ART-200110" famille="electrique" libelle="Armoire de commande 2000 × 800 · équipée"/>
</numerotation>
`;
