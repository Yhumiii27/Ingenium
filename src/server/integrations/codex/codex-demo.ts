// codex.pub_documents as simulated in the demonstration (INGENIUM_CODEX=simulation): the documents of the demonstration's register
// of HLT-026 and of the P&ID of the confidential project FTU-052, with Codex's states (in force, under review, draft). Shows the
// cases the connector reads: in step, a document not yet in Codex (HMI-HLT-026), and the P&ID PID-HLT-026 in force at rev D while
// its tags were extracted from rev C (the revision gap, R-109). Entirely fictitious; never served on the shared server.
import type { CodexDoc } from '@/domain/codex';

const doc = (id: string, title: string, status: CodexDoc['status'], revInForce: string | null, revWorking: string | null): CodexDoc => ({
  id, title, status, revInForce, revWorking, projectCode: id.endsWith('FTU-052') ? 'FTU-052' : 'HLT-026',
});

export function simulatedCodexDocuments(): CodexDoc[] {
  return [
    doc('PFD-HLT-026', 'Schéma de procédé', 'in_force', 'B', null),
    doc('PID-HLT-026', 'P&ID', 'in_force', 'D', null),
    doc('LST-INS-026', 'Liste des instruments', 'in_force', 'D', null),
    doc('GA-HLT-026', 'Plan d’ensemble', 'in_force', 'C', null),
    doc('BOM-MEC-026', 'Nomenclature mécanique', 'in_review', 'C', 'D'),
    doc('LST-MOT-026', 'Liste des moteurs', 'in_force', 'B', null),
    doc('SCH-ELE-026', 'Schémas électriques', 'draft', 'A', 'B'),
    doc('BOM-ELE-026', 'Nomenclature électrique', 'draft', 'A', 'B'),
    doc('LST-IO-026', 'Liste des entrées / sorties', 'in_review', 'A', 'B'),
    doc('LST-CAB-026', 'Liste des câbles', 'draft', null, 'A'),
    doc('FDS-HLT-026', 'Analyse fonctionnelle', 'in_review', null, 'A'),
    doc('VAR-PLC-026', 'Table des variables de l’automate (export TIA)', 'draft', null, 'A'),
    doc('PID-FTU-052', 'P&ID — banc d’essai climatique des boîtiers télématiques', 'draft', null, 'A'),
  ];
}
