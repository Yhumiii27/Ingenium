// Keystone's drawings mirror as simulated in the demonstration (INGENIUM_KEYSTONE=simulation): rows shaped like the transfer view
// keystone.pub_reprise_plans asked in DI-K2 (`nature` plan | revision, `projet_code`, `keystone_id`, `donnees`). The drawings are
// those of the fictitious company Orvane Industries (src/server/db/seed/fictitious/company.ts) for Keystone's demonstration
// projects, linked to its parts (ART-…) and to Keystone's demonstration parts. Entirely fictitious; dates counted back from the
// business day. Never served on the shared server.
import { addDays } from '@norma/charte/ds/task-rules';

type Row = { nature: string; projet_code: string | null; keystone_id: string; donnees: Record<string, unknown> };

/** [number, title, project, part, revision, state, path, by, days ago, eco, formats] */
export const DEMO_DRAWINGS: readonly [string, string, string | null, string | null, string, string, string, string, number, string | null, string][] = [
  ['PLA-HLT-0100', 'Unité de transfert — plan d’ensemble', 'HLT-026', null, 'C', 'released', 'Projets/HLT-026/Transfert/', 'Julien Wagner', 64, null, 'SLDDRW · PDF'],
  ['PLA-HLT-0110', 'Pompe de transfert P-110 — implantation', 'HLT-026', 'ART-100214', 'C', 'released', 'Projets/HLT-026/Transfert/', 'Julien Wagner', 58, null, 'SLDDRW · PDF · DXF'],
  ['PLA-HLT-0111', 'Châssis de la pompe P-110 — fabrication', 'HLT-026', 'ART-100230', 'C', 'released', 'Projets/HLT-026/Transfert/', 'Julien Wagner', 58, null, 'SLDDRW · SLDPRT · PDF · DXF'],
  ['PLA-HLT-0120', 'Tuyauterie d’aspiration DN100', 'HLT-026', 'ART-100245', 'B', 'under_review', 'Projets/HLT-026/Tuyauterie/', 'Julien Wagner', 12, null, 'SLDDRW · SLDASM · PDF'],
  ['PLA-HLT-0130', 'Treuil de levage 25 t — ensemble', 'HLT-026', 'ART-100302', 'D', 'released', 'Projets/HLT-026/Levage/', 'Julien Wagner', 40, 'ECO-2026-014', 'SLDDRW · SLDASM · PDF · STEP'],
  ['PLA-HLT-0131', 'Tambour de câble Ø800', 'HLT-026', 'ART-100303', 'B', 'released', 'Projets/HLT-026/Levage/', 'Julien Wagner', 45, null, 'SLDDRW · SLDPRT · PDF'],
  ['PLA-HLT-0132', 'Capot de protection du tambour', 'HLT-026', 'ART-100320', 'A', 'wip', 'Projets/HLT-026/Levage/', 'Julien Wagner', 6, null, 'SLDDRW · SLDPRT'],
  ['PLA-HLT-0140', 'Passerelle et garde-corps', 'HLT-026', 'ART-100318', 'A', 'obsolete', 'Projets/HLT-026/Structure/', 'Julien Wagner', 90, 'ECO-2026-009', 'SLDDRW · PDF'],
  ['PLA-HLT-0141', 'Passerelle et garde-corps — modules 2 m', 'HLT-026', null, 'A', 'released', 'Projets/HLT-026/Structure/', 'Julien Wagner', 30, 'ECO-2026-009', 'SLDDRW · PDF · DXF'],
  ['PLA-HLT-0200', 'Armoire de commande — implantation', 'HLT-026', 'ART-200110', 'B', 'released', 'Projets/HLT-026/Electrique/', 'Pauline Noguès', 50, null, 'DWG · PDF'],
  ['PLA-NDC-0010', 'Local électrique TGBT — implantation', 'NDC-031', null, 'A', 'wip', 'Projets/NDC-031/', 'Julien Wagner', 8, null, 'DWG · PDF'],
  ['PLA-FTU-0001', 'Banc d’essai climatique des boîtiers télématiques — ensemble', 'FTU-052', null, 'A', 'wip', 'Projets/FTU-052/', 'Antoine Girard', 15, null, 'SLDDRW · SLDASM'],
  ['PLA-STD-0001', 'Réducteur de levage i=63 — plan standard', null, 'ART-100304', 'B', 'released', 'Standards/Levage/', 'Julien Wagner', 300, null, 'SLDDRW · PDF · STEP'],
  ['PLA-STD-0002', 'Accouplement élastique 15 kW — plan standard', null, 'ART-100231', 'A', 'released', 'Standards/Transmission/', 'Julien Wagner', 410, null, 'SLDDRW · PDF'],
];

/** The drawings as keystone.pub_reprise_plans would serve them, and the past revisions of a few. */
export function simulatedKeystoneDrawings(today: string): Row[] {
  let k = 0;
  const out: Row[] = DEMO_DRAWINGS.map(([numero, titre, projet, article, revision, etat, chemin, depose_par, ago, eco, formats]) => ({
    nature: 'plan', projet_code: projet, keystone_id: `ks-dwg-${++k}`,
    donnees: { numero, titre, article, revision, etat, chemin, depose_par, depose_le: addDays(today, -ago), eco, formats, pdm_id: `VAULT-${numero}` },
  }));
  for (const [plan, revision, ago, eco] of [['PLA-HLT-0110', 'A', 120, null], ['PLA-HLT-0110', 'B', 90, null], ['PLA-HLT-0130', 'C', 75, null], ['PLA-HLT-0130', 'B', 110, null]] as const)
    out.push({ nature: 'revision', projet_code: null, keystone_id: `ks-dwg-${++k}`, donnees: { plan, revision, etat: 'obsolete', depose_le: addDays(today, -ago), eco } });
  return out;
}
