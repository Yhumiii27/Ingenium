// "View as" personas of the demo mode: one person of Keystone's demonstration data set per Ingenium role (IN-S07) — the same name
// and the same e-mail (atrium.example) Keystone publishes in keystone.pub_equipes_projets, so that « My projects » and the rights
// by discipline are the same whether Keystone is simulated or read (INGENIUM_KEYSTONE=simulation | views). Their Ingenium role is
// Ingenium's own (granted in Clavis per application). Entirely fictitious; never a real person.
import type { RoleKey } from '@/config/roles';

// `keystoneDirector`: the persona is also Keystone's portfolio director (Keystone role `director` in clavis.pub_acces; Marie
// Lefebvre is Keystone's director persona): sees every confidential project (CF-1, owner 30 Nov 2026).
// Teams in Keystone's demonstration: Antoine Girard (Keystone's engineering lead) referent of HLT-026 and of the confidential
// FTU-052; Julien Wagner (structural engineer) on HLT-026 (steel erection, cranes → mechanical); Fabien Bertrand on HLT-026,
// NDC-031 and WSA-044 (fire detection, cabling, roof decking…); Gabriel Comte referent of HLT-026; Romain Aubert manager of HLT-026
// and PRS-038; Marie Lefebvre stakeholder of HLT-026 and on FTU-052's team.
export const DEMO_PERSONAS: readonly { role: RoleKey; name: string; email: string; keystoneDirector?: boolean }[] = [
  { role: 'engineering_lead', name: 'Antoine Girard', email: 'antoine.girard@atrium.example' },
  { role: 'engineer', name: 'Julien Wagner', email: 'julien.wagner@atrium.example' },
  { role: 'designer', name: 'Fabien Bertrand', email: 'fabien.bertrand@atrium.example' },
  { role: 'document_controller', name: 'Gabriel Comte', email: 'gabriel.comte@atrium.example' },
  { role: 'reader', name: 'Romain Aubert', email: 'romain.aubert@atrium.example' },
  { role: 'admin', name: 'Marie Lefebvre', email: 'marie.lefebvre@atrium.example', keystoneDirector: true },
];

/**
 * Other people of Keystone's demonstration teams who appear in Ingenium's data (no role of their own in "View as"). Léa Marchand
 * is on HLT-026 and NDC-031 (cooling of NDC-031 → process) with the e-mail Keystone publishes; Keystone publishes no e-mail for
 * the others (they never sign in to its demonstration): Ingenium's data give them the address of the same form.
 */
export const DEMO_COLLEAGUES: readonly { name: string; email: string }[] = [
  { name: 'Léa Marchand', email: 'lea.marchand@atrium.example' },
  { name: 'Pauline Noguès', email: 'pauline.nogues@atrium.example' },
  { name: 'Hélène Sauvage', email: 'helene.sauvage@atrium.example' },
];
