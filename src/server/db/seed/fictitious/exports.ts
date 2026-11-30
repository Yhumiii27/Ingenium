// Fictitious native exports of the beta (ING-D3; owner, 30 Nov 2026: fictitious data only). They stand for what the tools of the
// fictitious company Halvane Industrie (./company.ts) export for the project HLT-026 of Keystone's demonstration data set, on its
// P&ID (src/server/integrations/keystone/pid-demo.ts). Their structure is documented in docs/DONNEES.md § « Données fictives » and
// copied into tests/fixtures/native-exports/ (npm run fixtures:exports; src/server/db/seed/fictitious/exports.test.ts checks the
// copies). Each one reveals what the import assistant shows: the instrument list rev D adds three tags not yet on the P&ID rev C
// and changes the range of LT-201; the device list misses XV-111 and gives SW-001 an address the PLC table does not have; the
// PLC table has no variable for ZS-310 nor FD-001; the BOM has no line tagged M-310. Never a real person, company or project.

import { FICTITIOUS_NUMBERING_XML, FICTITIOUS_PACK_TEMPLATE_CSV } from './company';

/** AutoCAD P&ID — instrument list of PID-HLT-026, rev C (comma-separated, quoted when a value holds a comma). */
export const INSTRUMENT_LIST_REV_C = `Tag,Type,Description,Line Number,Loop Number,Area
LT-101,Instrument,"Transmetteur de niveau — bac MP T-101, 0–8 m",L-100-DN100,L101,ZONE-10
LSH-101,Instrument,Détecteur de niveau haut — bac MP T-101,L-100-DN100,L101,ZONE-10
TT-102,Instrument,Transmetteur de température — bac MP T-101,L-100-DN100,L102,ZONE-10
FT-110,Instrument,Débitmètre — ligne de transfert,L-110-DN80,L110,ZONE-11
XV-111,Instrument,Vanne automatique — ligne de transfert,L-110-DN80,L111,ZONE-11
LT-201,Instrument,"Transmetteur de niveau — bac PF T-201, 0–5 m",L-200-DN80,L201,ZONE-20
PT-201,Instrument,Transmetteur de pression — ligne PF,L-200-DN80,L202,ZONE-20
ZS-310,Instrument,Fin de course haut — levage,,L310,ZONE-30
ESD-001,Instrument,Arrêts d’urgence ×6,,L900,ZONE-90
WS-001,Instrument,Anémomètre — alarme vent,,L901,ZONE-90
LIDAR-001,Instrument,Lidar anticollision ×4,,L902,ZONE-90
CAM-001,Instrument,Caméras OCR ×6,,L903,ZONE-90
FD-001,Instrument,Détecteurs de fumée ×2 — local électrique,,L904,ZONE-90
`;

/** The same list at rev D: LSL-201, TT-201 and XV-112 added, the range of LT-201 changed to 0–6 m. */
export const INSTRUMENT_LIST_REV_D = INSTRUMENT_LIST_REV_C
  .replace('"Transmetteur de niveau — bac PF T-201, 0–5 m"', '"Transmetteur de niveau — bac PF T-201, 0–6 m"')
  .replace('PT-201,Instrument', `LSL-201,Instrument,Détecteur de niveau bas — bac PF T-201,L-200-DN80,L201,ZONE-20
TT-201,Instrument,Transmetteur de température — bac PF T-201,L-200-DN80,L203,ZONE-20
XV-112,Instrument,Vanne automatique — ligne PF,L-200-DN80,L204,ZONE-20
PT-201,Instrument`);

/**
 * EPLAN Electric P8 — device tag list of SCH-ELE-026 rev B (report « Liste des appareils »: semicolon-separated, three heading
 * lines above the table; device tags with their function and location identifiers `=FONCTION+LIEU-REPÈRE`).
 */
export const EPLAN_DEVICE_LIST = `Halvane Industrie (fictive);Projet HLT-026;Schémas électriques SCH-ELE-026 rév. B
Rapport : Liste des appareils;Édité depuis EPLAN Electric P8 (export fictif)

Repère d’appareil;Texte de fonction;Référence article;Fabricant;Puissance [kW];Adresse API;Page
=TRANSFERT+LE01-M-110;Moteur pompe de transfert P-110;CR-MOT-15K;Fabricant fictif A;15;%Q0.0;12
=TRANSFERT+LE01-VFD-110;Variateur pompe P-110;EL-VFD-200;Fabricant fictif B;;%IW80;12
=LEVAGE+LE02-M-310;Moteur de levage;HST-MOT-160;Fabricant fictif A;132;%Q1.0;20
=LEVAGE+LE02-VFD-310;Variateur de levage;EL-VFD-200;Fabricant fictif B;;%IW96;20
=SECURITE+LE01-SIS-001;Automate de sécurité;EL-PLC-S7;Fabricant fictif C;;;30
=SUPERVISION+LE01-HMI-001;Pupitre opérateur 15″;EL-HMI-15;Fabricant fictif C;;;31
=ENERGIE+LE00-SW-001;Cellule HTA 11 kV;EL-SWG-11KV;Fabricant fictif D;;%I4.3;2
=ENERGIE+LE00-TR-001;Transformateur 2 MVA;EL-TRF-2MVA;Fabricant fictif D;;%I4.4;2
=COMMANDE+LE01-Q-200;Armoire de commande;ART-200110;Halvane Industrie (fictive);;;1
`;

/** TIA Portal — PLC tag table of VAR-PLC-026 rev A (XML, one PlcTag element per variable; simplified fictitious export). */
export const TIA_PLC_TAGS = `<?xml version="1.0" encoding="utf-8"?>
<!-- Export fictif de TIA Portal — table des variables API du projet HLT-026 (Halvane Industrie, entreprise fictive) -->
<PlcTagTable Name="HLT026_IO" Version="A">
  <PlcTag Name="LT_101_PV" DataType="Real" LogicalAddress="%IW64" Comment="LT-101 niveau bac MP"/>
  <PlcTag Name="LSH_101" DataType="Bool" LogicalAddress="%I2.0" Comment="LSH-101 niveau haut bac MP"/>
  <PlcTag Name="TT_102_PV" DataType="Real" LogicalAddress="%IW66" Comment="TT-102 température bac MP"/>
  <PlcTag Name="P_110_RUN" DataType="Bool" LogicalAddress="%I2.1" Comment="P-110 pompe en marche"/>
  <PlcTag Name="M_110_CMD" DataType="Bool" LogicalAddress="%Q0.0" Comment="M-110 commande moteur"/>
  <PlcTag Name="VFD_110_SPD" DataType="Int" LogicalAddress="%IW80" Comment="VFD-110 vitesse"/>
  <PlcTag Name="FT_110_PV" DataType="Real" LogicalAddress="%IW68" Comment="FT-110 débit de transfert"/>
  <PlcTag Name="XV_111_CMD" DataType="Bool" LogicalAddress="%Q0.1" Comment="XV-111 ouverture vanne"/>
  <PlcTag Name="LT_201_PV" DataType="Real" LogicalAddress="%IW70" Comment="LT-201 niveau bac PF"/>
  <PlcTag Name="PT_201_PV" DataType="Real" LogicalAddress="%IW72" Comment="PT-201 pression ligne PF"/>
  <PlcTag Name="M_310_CMD" DataType="Bool" LogicalAddress="%Q1.0" Comment="M-310 commande levage"/>
  <PlcTag Name="VFD_310_SPD" DataType="Int" LogicalAddress="%IW96" Comment="VFD-310 vitesse levage"/>
  <PlcTag Name="SIS_001_OK" DataType="Bool" LogicalAddress="%I3.0" Comment="SIS-001 boucle de sécurité saine"/>
  <PlcTag Name="ESD_001" DataType="Bool" LogicalAddress="%I3.1" Comment="ESD-001 arrêt d’urgence"/>
  <PlcTag Name="WS_001_PV" DataType="Real" LogicalAddress="%IW74" Comment="WS-001 vitesse du vent"/>
  <PlcTag Name="LIDAR_001_ALM" DataType="Bool" LogicalAddress="%I3.2" Comment="LIDAR-001 alarme anticollision"/>
  <PlcTag Name="CAM_001_READ" DataType="String" LogicalAddress="%DB10.DBX0.0" Comment="CAM-001 lecture OCR"/>
  <PlcTag Name="HMI_001_LIFE" DataType="Bool" LogicalAddress="%M10.0" Comment="HMI-001 signe de vie"/>
  <PlcTag Name="SW_001_POS" DataType="Bool" LogicalAddress="%I4.2" Comment="SW-001 position cellule HTA"/>
  <PlcTag Name="TR_001_ALM" DataType="Bool" LogicalAddress="%I4.4" Comment="TR-001 alarme température &amp; Buchholz"/>
</PlcTagTable>
`;

/** SolidWorks — assembly BOM of BOM-MEC-026 rev D (comma-separated, the custom property « TAG » carries the P&ID tag). */
export const SOLIDWORKS_BOM = `ITEM NO.,PART NUMBER,DESCRIPTION,QTY.,MATERIAL,REVISION,TAG
1,ART-100214,Pompe centrifuge 40 m³/h · inox,1,Inox 316L,B,P-110
2,CR-MOT-15K,Moteur 15 kW · motoréducteur,1,,B,M-110
3,ART-100230,Châssis mécano-soudé de la pompe P-110,1,S235,C,
4,ART-100231,Accouplement élastique 15 kW,1,,A,
5,ART-100245,Tuyauterie d’aspiration DN100 · ensemble,1,Inox 316L,B,
6,ART-100302,Treuil de levage 25 t · ensemble,1,,D,
6.1,ART-100303,Tambour de câble Ø800,1,S355,B,
6.2,ART-100304,Réducteur de levage i=63,1,,A,
6.3,HST-MOT-160,Moteur de levage 160 kW,1,,B,
7,ART-100318,Garde-corps de la passerelle · module 2 m,6,S235 galvanisé,A,
8,ART-300010,Visserie inox A4 · lot,"2,5",Inox A4,A,
`;

/** Every fictitious file of the beta, by its name in tests/fixtures/native-exports/. */
export const FICTITIOUS_FILES: Readonly<Record<string, string>> = {
  'autocad-pid_liste-instruments_LST-INS-026_rev-C.csv': INSTRUMENT_LIST_REV_C,
  'autocad-pid_liste-instruments_LST-INS-026_rev-D.csv': INSTRUMENT_LIST_REV_D,
  'eplan_liste-appareils_SCH-ELE-026_rev-B.csv': EPLAN_DEVICE_LIST,
  'tia-portal_variables-api_VAR-PLC-026_rev-A.xml': TIA_PLC_TAGS,
  'solidworks_nomenclature_BOM-MEC-026_rev-D.csv': SOLIDWORKS_BOM,
  'pack_liste-type_UPR.csv': FICTITIOUS_PACK_TEMPLATE_CSV,
  'pdm_numerotation-articles.xml': FICTITIOUS_NUMBERING_XML,
};
