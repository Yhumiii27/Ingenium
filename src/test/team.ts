// Tests of the rights by discipline: Keystone's demonstration publishes an e-mail only for the people who sign in to Keystone, and
// its activities are trades (IN-S07), so a test that needs an engineer of each discipline states it: these rows stand for what
// keystone.pub_equipes_projets would publish (an assignment to an engineering activity of the project, with the person's e-mail).
import { teamMirror } from '@/server/db/schema';
import type { DB } from '@/server/db/types';
import { disciplineOfActivity } from '@/domain/keystone';

/** The engineers of the former demonstration teams: [project, e-mail, name, activity]. */
export const ENGINEERING_TEAM: readonly [string, string, string, string][] = [
  ['HLT-026', 'lea.marchand@atrium.example', 'Léa Marchand', 'Ingénierie process'],
  ['HLT-026', 'pauline.nogues@atrium.example', 'Pauline Noguès', 'Ingénierie électrique'],
  ['HLT-026', 'helene.sauvage@atrium.example', 'Hélène Sauvage', 'Automatisme'],
  ['NDC-031', 'pauline.nogues@atrium.example', 'Pauline Noguès', 'Ingénierie électrique'],
  ['NDC-031', 'helene.sauvage@atrium.example', 'Hélène Sauvage', 'Automatisme'],
  ['NDC-031', 'julien.wagner@atrium.example', 'Julien Wagner', 'Ingénierie mécanique'],
  ['EWA-051', 'julien.wagner@atrium.example', 'Julien Wagner', 'Ingénierie mécanique'],
];

/** Puts people on Keystone's teams in the mirror (as the connector would from an assignment). */
export async function onKeystoneTeams(db: DB, rows: readonly [string, string, string, string][] = ENGINEERING_TEAM): Promise<void> {
  const at = new Date();
  for (const [projectCode, email, personName, activity] of rows)
    await db.insert(teamMirror).values({
      projectCode, assignment: `test:${email}|${activity}`, employeeNumber: null, personName, email, discipline: disciplineOfActivity(activity), activity,
      origin: 'assignment', source: 'simulation', syncedAt: at,
    }).onConflictDoNothing();
}
