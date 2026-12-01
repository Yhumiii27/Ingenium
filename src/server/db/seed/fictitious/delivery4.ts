// Delivery 4 in the demonstration (fictitious company Orvane Industries): the pack, the interfaces and the CE files of Keystone's
// simulation switched over to Ingenium (applied transfers, as ING-32 / ING-41 / ING-46 for the earlier objects; ING-63), and the
// design reviews of HLT-026, NDC-031 and of the confidential FTU-052 (an object of Ingenium only). A production database starts with the
// pack, the interfaces and the CE files held in Keystone. Entirely fictitious; dates counted from the business day.
import { addDays } from '@norma/charte/ds/task-rules';
import { designReviews, reviewFindings, reviewParticipants } from '../../schema';
import type { Tx } from '../../types';
import { runDelivery4TransferTx } from '@/server/integrations/keystone/delivery4';
import { simulatedKeystoneCe, simulatedKeystoneInterfaces, simulatedKeystonePack } from '@/server/integrations/keystone/delivery4-demo';

const ACTOR = { userId: null, name: 'Jeu de démonstration', role: null };
const P = {
  lead: ['Antoine Girard', 'antoine.girard@atrium.example', null], process: ['Léa Marchand', 'lea.marchand@atrium.example', 'process'],
  mechanical: ['Julien Wagner', 'julien.wagner@atrium.example', 'mechanical'], electrical: ['Pauline Noguès', 'pauline.nogues@atrium.example', 'electrical'],
  automation: ['Hélène Sauvage', 'helene.sauvage@atrium.example', 'automation'],
} as const;

export async function seedDelivery4(tx: Tx, now: Date, today: string): Promise<void> {
  await runDelivery4TransferTx(tx, 'pack', { rows: simulatedKeystonePack(), source: 'simulation', apply: true, at: now, actor: ACTOR });
  await runDelivery4TransferTx(tx, 'interfaces', { rows: simulatedKeystoneInterfaces(today), source: 'simulation', apply: true, at: now, actor: ACTOR });
  await runDelivery4TransferTx(tx, 'ce', { rows: simulatedKeystoneCe(today), source: 'simulation', apply: true, at: now, actor: ACTOR });
  await seedDesignReviews(tx, now, today);
}

/**
 * The design reviews of the demonstration (an object of Ingenium only). `exists` (the top-up, IN-S09): a review already there
 * (project and number) is left as it is, with its participants and findings; only the missing ones are added. Returns the count added.
 */
export async function seedDesignReviews(tx: Tx, now: Date, today: string, exists: (project: string, number: string) => boolean = () => false): Promise<number> {
  let added = 0;
  const d = (n: number) => addDays(today, n);
  const review = async (project: string, number: string, kind: string, title: string, plannedOn: string, v: Partial<typeof designReviews.$inferInsert>, people: readonly (keyof typeof P)[], others: [string, string][] = []): Promise<string | null> => {
    if (exists(project, number)) return null;
    added++;
    const [r] = await tx.insert(designReviews).values({
      projectCode: project, number, kind, title, plannedOn, status: 'planned', chairName: P.lead[0], chairEmail: P.lead[1], createdAt: now, updatedAt: now, ...v,
    }).returning({ id: designReviews.id });
    for (const k of people) await tx.insert(reviewParticipants).values({ reviewId: r.id, personName: P[k][0], email: P[k][1], discipline: P[k][2], attended: v.heldOn ? true : null, createdAt: now });
    for (const [name, role] of others) await tx.insert(reviewParticipants).values({ reviewId: r.id, personName: name, roleLabel: role, attended: v.heldOn ? true : null, createdAt: now });
    return r.id;
  };
  const finding = async (reviewId: string | null, number: string, text: string, severity: string, owner: keyof typeof P, dueOn: string | null, v: Partial<typeof reviewFindings.$inferInsert> = {}) => {
    if (!reviewId) return;
    await tx.insert(reviewFindings).values({
      reviewId, number, text, severity, discipline: P[owner][2], ownerName: P[owner][0], ownerEmail: P[owner][1], dueOn, status: 'open', createdAt: now, updatedAt: now, ...v,
    });
  };
  const r1 = await review('HLT-026', 'REV-01', 'preliminary', 'Revue de conception préliminaire de l’unité de transfert', d(-60),
    { status: 'closed', heldOn: d(-60), conclusion: 'Concept validé ; passage en études détaillées.', closedAt: now, closedByName: P.lead[0], deliverables: ['PFD-HLT-026', 'GA-HLT-026'], equipmentRef: 'EQ-01' },
    ['lead', 'process', 'mechanical', 'electrical'], [['Romain Aubert', 'Chef de projet']]);
  await finding(r1, 'F-01', 'Prévoir l’accès de maintenance à la pompe P-110 côté quai.', 'minor', 'mechanical', d(-40), { status: 'done', closingNote: 'Accès ajouté au plan d’ensemble rév. C.', closedAt: now, closedByName: P.mechanical[0] });
  const r2 = await review('HLT-026', 'REV-02', 'pid', 'Revue du P&ID rév. C avec le client', d(-6),
    { status: 'held', heldOn: d(-6), deliverables: ['PID-HLT-026', 'LST-INS-026'], equipmentRef: 'EQ-01' },
    ['lead', 'process', 'automation'], [['Exploitant du terminal', 'Client']]);
  await finding(r2, 'F-01', 'La boucle de régulation de niveau LT-201 n’a pas de sécurité haute indépendante.', 'major', 'process', d(5), { deliverable: 'PID-HLT-026' });
  await finding(r2, 'F-02', 'Repérer les vannes manuelles de vidange sur le folio 2.', 'minor', 'process', d(10), { deliverable: 'PID-HLT-026' });
  await finding(r2, 'F-03', 'Confirmer le protocole d’échange avec la supervision du terminal (IF-03).', 'observation', 'automation', d(9));
  await review('HLT-026', 'REV-03', 'detailed', 'Revue de conception détaillée du treuil 25 t', d(14), { equipmentRef: 'EQ-02', deliverables: ['GA-HLT-026', 'BOM-MEC-026'] }, ['lead', 'mechanical', 'electrical']);
  const r4 = await review('NDC-031', 'REV-01', 'detailed', 'Revue de conception détaillée du local TGBT et de la boucle d’eau glacée', d(-3),
    { status: 'held', heldOn: d(-3), deliverables: ['GA-NDC-031', 'SCH-ELE-031', 'PID-NDC-031'], equipmentRef: 'EQ-01' },
    ['lead', 'process', 'mechanical', 'electrical', 'automation'], [['Services généraux du client', 'Client']]);
  await finding(r4, 'F-01', 'Aligner la longueur du TGBT entre le plan d’implantation et les schémas (dégagement de la porte).', 'major', 'mechanical', d(4), { deliverable: 'GA-NDC-031' });
  await finding(r4, 'F-02', 'Prévoir la permutation automatique des pompes P-401 / P-402 dans l’analyse fonctionnelle.', 'minor', 'automation', d(8));
  await review('FTU-052', 'REV-01', 'pid', 'Revue du P&ID du banc d’essai climatique', d(-2), { deliverables: ['PID-FTU-052'], equipmentRef: 'EQ-01' }, ['lead'], [['A. Naveau', 'Chef de projet'], ['Marie Lefebvre', 'Directrice de portefeuille']]);
  return added;
}
