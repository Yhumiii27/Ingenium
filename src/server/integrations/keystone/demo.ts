// Keystone as simulated in the demonstration (INGENIUM_KEYSTONE=simulation): exactly the rows Keystone's own demonstration data
// set publishes in keystone.pub_projets and keystone.pub_equipes_projets (./demo-snapshot.ts, IN-S07) — its 18 projects, the
// confidential R&D project FTU-052 (ING-29) and its teams, e-mails included — so that switching to `views` on the shared server
// changes nothing essential. Entirely fictitious: never a real person, company or project. Never served on the shared server
// (the mode `views` reads the real views).
import { KEYSTONE_SNAPSHOT_PROJECTS, KEYSTONE_SNAPSHOT_TEAMS } from './demo-snapshot';

/** The confidential R&D project of Keystone's demonstration (its team: A. Naveau, Antoine Girard, Marie Lefebvre). */
export const DEMO_CONFIDENTIAL_PROJECT = 'FTU-052';

export const KEYSTONE_DEMO_PROJECTS: readonly Record<string, unknown>[] = KEYSTONE_SNAPSHOT_PROJECTS;

/** Rows of keystone.pub_equipes_projets (the e-mail is published by Keystone; no employee number in its demonstration). */
export const KEYSTONE_DEMO_ASSIGNMENTS: readonly Record<string, unknown>[] = KEYSTONE_SNAPSHOT_TEAMS;

/** What clavis.pub_personnes would add (employee number → e-mail): nothing, Keystone's demonstration publishes no employee number. */
export const KEYSTONE_DEMO_EMAILS: ReadonlyMap<string, string> = new Map();
