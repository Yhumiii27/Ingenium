// Project scope in the data layer (ING-29, ING-30): every role sees every project in progress; a closed one its team and the
// roles with all_projects; a project confidential in Keystone only its team (assigned to a task or stakeholder) — never in a
// list, the page lookup (404) or the journal for anyone else. Demonstration data set = Keystone's (IN-S07): FTU-052 is confidential,
// its team is A. Naveau (manager, no e-mail), Antoine Girard (referent) and Marie Lefebvre; Keystone publishes 18 projects.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { RoleKey } from '@/config/roles';
import { filterProjects } from '@/domain/confidential';
import { parseJournalFilters } from '@/domain/journal';
import { writeAudit } from '@/server/db/helpers';
import type { Viewer } from '@/server/viewer';
import { testDatabase, type TestDatabase } from '@/test/db';
import { journalExport, journalPage } from './journal';
import { hiddenProjectCodes, projectInScope, projectsInScope } from './projects';

let t: TestDatabase;
beforeAll(async () => {
  t = await testDatabase();
  await writeAudit(t.db, { actorName: 'Système', actorUserId: null, objectRef: 'FTU-052', change: 'test entry', area: 'Administration' });
});
afterAll(() => t.close());

const viewer = (email: string, ...roles: RoleKey[]): Viewer => ({ userId: 'u', name: 'x', email, oid: null, initials: 'X', role: roles[0], roles, demo: true });
/** Keystone's portfolio director (Keystone role director in clavis.pub_acces), outside FTU-052's team. */
const director = (email: string, ...roles: RoleKey[]): Viewer => ({ ...viewer(email, ...roles), keystoneDirector: true });
const codes = (ps: { code: string }[]) => ps.map((p) => p.code).sort();

describe('projects in scope (ING-29)', () => {
  it('« My projects » by default: the projects of the viewer’s team, with their disciplines', async () => {
    const ps = await projectsInScope(viewer('julien.wagner@atrium.example', 'engineer'));
    expect(codes(filterProjects(ps, 'mine'))).toEqual(['HLT-026', 'MSR-012', 'RCF-019']);
    expect(ps.find((p) => p.code === 'HLT-026')!.myDisciplines).toEqual(['mechanical']);
    const fabien = await projectsInScope(viewer('fabien.bertrand@atrium.example', 'designer'));
    expect(codes(filterProjects(fabien, 'mine'))).toEqual(['HLT-026', 'MSR-012', 'NDC-031', 'RCF-019', 'WSA-044']);
    expect(fabien.find((p) => p.code === 'NDC-031')!.myDisciplines.sort()).toEqual(['automation', 'electrical']);
  });
  it('the team as shown: one line per person and discipline, people without e-mail included', async () => {
    const p = (await projectInScope(viewer('nobody@demo.example', 'reader'), 'HLT-026'))!;
    expect(p.team.filter((m) => m.personName === 'Julien Wagner')).toEqual([expect.objectContaining({ discipline: 'mechanical' })]);
    expect(p.team.some((m) => m.personName === 'Pauline Noguès' && m.discipline === 'electrical')).toBe(true);
    expect(p.team.find((m) => m.personName === 'Marie Lefebvre')!.origin).toBe('stakeholder');
  });
  it('without the filter: every project in progress, for every role', async () => {
    for (const r of ['designer', 'engineer', 'document_controller', 'reader'] as const) {
      const ps = await projectsInScope(viewer('nobody@demo.example', r));
      expect(codes(filterProjects(ps, 'all'))).toEqual(['ALP-021', 'APM-008', 'CER-047', 'ERP-202', 'EWA-051', 'HLT-026', 'MSR-012', 'NDC-031', 'PRS-038', 'RBR-048', 'RCF-019', 'WSA-044']);
    }
  });
  it('a closed project: its team and the roles with all_projects', async () => {
    expect(await projectInScope(viewer('nobody@demo.example', 'designer'), 'QFR-015')).toBeNull();
    expect(await projectInScope(viewer('romain.aubert@atrium.example', 'reader'), 'QFR-015')).not.toBeNull();
    expect(await projectInScope(viewer('nobody@demo.example', 'engineering_lead'), 'QFR-015')).not.toBeNull();
  });
  it('a confidential project never appears outside its team, whatever the role (list, direct URL)', async () => {
    const outsider = viewer('julien.wagner@atrium.example', 'engineering_lead', 'admin', 'reader', 'engineer');
    expect(codes(await projectsInScope(outsider))).not.toContain('FTU-052');
    expect(await projectInScope(outsider, 'FTU-052')).toBeNull();
    // On another project's team is not enough.
    expect(await projectInScope(viewer('fabien.bertrand@atrium.example', 'designer'), 'FTU-052')).toBeNull();
  });
  it('its team sees it, in « My projects » and in the projects in progress', async () => {
    for (const email of ['antoine.girard@atrium.example', 'marie.lefebvre@atrium.example']) {
      const ps = await projectsInScope(viewer(email, 'reader'));
      const p = ps.find((x) => x.code === 'FTU-052');
      expect(p, email).toMatchObject({ confidential: true, mine: true });
      expect(codes(filterProjects(ps, 'all'))).toContain('FTU-052');
    }
    const p = await projectInScope(viewer('antoine.girard@atrium.example', 'engineering_lead'), 'FTU-052');
    expect(p!.team.map((m) => m.personName).sort()).toEqual(['A. Naveau', 'Antoine Girard', 'Marie Lefebvre']);
  });
  it('the journal leaves out the entries of a confidential project for those outside its team', async () => {
    const f = parseJournalFilters({});
    const lead = viewer('julien.wagner@atrium.example', 'engineering_lead');
    expect(await hiddenProjectCodes(lead)).toEqual(['FTU-052']);
    expect((await journalPage(lead, f)).rows.some((r) => r.objectRef === 'FTU-052')).toBe(false);
    expect((await journalExport(lead, f)).rows.some((r) => r.objectRef === 'FTU-052')).toBe(false);
    const member = viewer('antoine.girard@atrium.example', 'engineering_lead');
    expect(await hiddenProjectCodes(member)).toEqual([]);
    expect((await journalPage(member, f)).rows.some((r) => r.objectRef === 'FTU-052')).toBe(true);
  });
  it('Keystone’s portfolio director sees every confidential project outside its team: list, page, journal (CF-1, 30 Nov 2026)', async () => {
    const f = parseJournalFilters({});
    // Gabriel Comte, outside FTU-052's team, given Keystone's director role.
    for (const r of ['reader', 'designer', 'admin'] as const) {
      const d = director('gabriel.comte@atrium.example', r);
      const ps = await projectsInScope(d);
      const p = ps.find((x) => x.code === 'FTU-052');
      // Seen, but not a member: « My projects » unchanged, no discipline.
      expect(p, r).toMatchObject({ confidential: true, mine: false, myDisciplines: [] });
      expect(codes(filterProjects(ps, 'all'))).toContain('FTU-052');
      expect(codes(filterProjects(ps, 'mine'))).not.toContain('FTU-052');
      expect(await projectInScope(d, 'FTU-052')).not.toBeNull();
      expect(await hiddenProjectCodes(d)).toEqual([]);
      expect((await journalPage(d, f)).rows.some((x) => x.objectRef === 'FTU-052')).toBe(true);
      expect((await journalExport(d, f)).rows.some((x) => x.objectRef === 'FTU-052')).toBe(true);
    }
    // The same person without the Keystone role still does not see it.
    expect(await projectInScope(viewer('gabriel.comte@atrium.example', 'admin'), 'FTU-052')).toBeNull();
    expect(await hiddenProjectCodes(viewer('gabriel.comte@atrium.example', 'admin'))).toEqual(['FTU-052']);
  });
});
