// Who sees a project (ING-29 and ING-30, owner's answers of 27 Nov 2026) — pure. The data layer applies the same rule in SQL
// (src/server/dal/projects.ts, `projectVisibility`) so that a project the viewer may not see is never read; this module is its
// statement, tested by value.
//
// ING-29: « Les utilisateurs peuvent sur la liste des projets voir par défaut les projets dont ils font partie, et s'ils
// enlèvent le filtre voir la totalité des projets en cours. […] il se peut pour des projets R&D qu'un projet soit confidentiel
// et donc l'accès n'est accordé que si la personne fait partie du projet et est ajoutée par le responsable du projet. Il
// n'apparaîtra donc jamais dans la liste des projets pour ceux qui n'en font pas partie. »
// ING-30: the team is the one Keystone publishes (assigned to a task, or stakeholder); the confidentiality level comes from
// Keystone too (« c'est Keystone qui donnera le niveau de confidentialité à Ingenium et aux autres softs »).
// Owner, 30 Nov 2026 (« oui applique la même règle dans Ingenium et Codex », Keystone's CF-1): Keystone's portfolio director
// (Keystone role `director`, read in clavis.pub_acces) sees every confidential project, on its team or not; seeing it does not
// make them a member (« My projects » unchanged) and what they may do there follows Ingenium's own rights.
import type { RoleKey } from '@/config/roles';
import { can } from './rights';

export interface ProjectFacts {
  /** Keystone's confidentiality level is « confidentiel ». */
  confidential: boolean;
  /** Neither closed nor cancelled in Keystone. */
  open: boolean;
  /** The viewer is on the project's team published by Keystone (assigned to a task or stakeholder). */
  onTeam: boolean;
}

/** Keystone's role key of the portfolio director in clavis.pub_acces (Clavis src/domain/app-roles.ts, Keystone `director`). */
export const KEYSTONE_DIRECTOR_ROLE = 'director';

/**
 * True when the person's Keystone row of clavis.pub_acces (`application` = 'keystone') makes them Keystone's portfolio
 * director: the access opens now (`ouvert`) and `director` is a role in force (`roles`, Clavis DM-1) or the main role (`role`).
 */
export function isKeystoneDirector(row: Record<string, unknown> | null | undefined): boolean {
  if (!row || row.ouvert !== true) return false;
  const all = Array.isArray(row.roles) ? row.roles : [];
  return row.role === KEYSTONE_DIRECTOR_ROLE || all.includes(KEYSTONE_DIRECTOR_ROLE);
}

/**
 * True when the viewer may see the project. A confidential project: its team, and Keystone's portfolio director
 * (`keystoneDirector`, CF-1 applied on 30 Nov 2026), whatever the Ingenium role (no administrator or engineering lead sees it
 * otherwise). Any other project: every project in progress for every role; a closed one for its team and the roles with
 * `all_projects`.
 */
export function projectVisible(roles: readonly RoleKey[], f: ProjectFacts, keystoneDirector = false): boolean {
  if (f.confidential) return f.onTeam || keystoneDirector;
  return f.open || f.onTeam || can(roles, 'all_projects');
}

/** Filter of the project list, in the URL (`?projets=tous`); the default is the viewer's projects (« Mes projets »). */
export const PROJECT_FILTERS = ['mine', 'all'] as const;
export type ProjectFilter = (typeof PROJECT_FILTERS)[number];
export const projectFilterOf = (v: string | string[] | undefined | null): ProjectFilter => ((Array.isArray(v) ? v[0] : v) === 'tous' ? 'all' : 'mine');
export const projectFilterHref = (f: ProjectFilter) => (f === 'all' ? '/my/projects?projets=tous' : '/my/projects');

/** The projects a filter keeps: the viewer's ones (closed ones too), or every project in progress. */
export function filterProjects<P extends { mine: boolean; open: boolean }>(projects: readonly P[], f: ProjectFilter): P[] {
  return projects.filter((p) => (f === 'mine' ? p.mine : p.open));
}
