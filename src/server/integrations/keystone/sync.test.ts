// The Keystone connector: the simulation fills the mirror, the views are read once granted, a view that cannot be read leaves
// the mirror as it was and records « unavailable »; the project scope of the data layer follows the team.
import { sql } from 'drizzle-orm';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { auditEntries, projectMirror, syncRuns, teamMirror } from '@/server/db/schema';
import { testDatabase, TEST_ADMIN_URL, type TestDatabase } from '@/test/db';
import { withDatabase } from '@/server/db/provision';
import { KEYSTONE_SNAPSHOT_PROJECTS, KEYSTONE_SNAPSHOT_TEAMS } from './demo-snapshot';
import { syncKeystone } from './sync';

let t: TestDatabase;
beforeAll(async () => {
  t = await testDatabase();
});
afterAll(() => t.close());

const admin = async (q: string) => {
  const c = new pg.Client({ connectionString: withDatabase(TEST_ADMIN_URL, t.name) });
  await c.connect();
  try {
    await c.query(q);
  } finally {
    await c.end();
  }
};

describe('Keystone connector', () => {
  it('the demonstration seed ran the simulation once', async () => {
    expect(await t.db.$count(projectMirror)).toBe(18);
    expect(await t.db.$count(teamMirror)).toBeGreaterThan(5);
    expect(await t.db.$count(syncRuns)).toBe(1);
  });

  it('views not granted: « unavailable », the mirror kept, the run journalled with who asked', async () => {
    const r = await syncKeystone(t.db, { mode: 'views', requestedBy: { userId: (await t.db.execute(sql`select id from ingenium.users limit 1`)).rows[0].id as string, name: 'Marie Lefebvre', role: 'admin' } });
    expect(r.outcome).toBe('unavailable');
    expect(await t.db.$count(projectMirror)).toBe(18);
    const [run] = await t.db.select().from(syncRuns).orderBy(sql`${syncRuns.startedAt} desc`).limit(1);
    expect(run).toMatchObject({ outcome: 'unavailable', rows: 0 });
    expect(await t.db.$count(auditEntries, sql`${auditEntries.area} = 'Connectors'`)).toBe(1);
  });

  it('views granted: the projects and teams of Keystone replace the mirror, with the e-mails of the directory', async () => {
    await admin(`create schema keystone; create schema clavis;
      create table keystone.pub_projets (code text, numero text, nom text, client text, phase text, imputable boolean);
      create table keystone.pub_affectations (source text, affectation_id text, matricule text, personne_nom text, projet_code text, activite text);
      create table clavis.pub_personnes (matricule text, email text);
      insert into keystone.pub_projets values ('ABC-001', '#101', 'Projet A', 'Client A', 'Études', true), ('bad', null, 'x', null, null, true);
      insert into keystone.pub_affectations values ('planning', '1', 'M1', 'Personne Un', 'ABC-001', 'Ingénierie électrique'), ('planning', '2', 'M2', 'Personne Deux', 'ZZZ-999', 'x');
      insert into clavis.pub_personnes values ('M1', 'personne.un@demo.example');
      grant usage on schema keystone, clavis to ingenium_app;
      grant select on all tables in schema keystone to ingenium_app; grant select on all tables in schema clavis to ingenium_app;`);
    const r = await syncKeystone(t.db, { mode: 'views' });
    expect(r).toMatchObject({ outcome: 'ok', projects: 1, members: 1 });
    expect(await t.db.select().from(projectMirror)).toMatchObject([{ code: 'ABC-001', designOfficeNumber: '#101', source: 'keystone' }]);
    expect(await t.db.select().from(teamMirror)).toMatchObject([{ email: 'personne.un@demo.example', discipline: 'electrical', assignment: 'planning:1', origin: 'assignment' }]);
  });

  it('once Keystone publishes them: the confidentiality level and the whole team, stakeholders included (ING-29, ING-30, DI-K5)', async () => {
    await admin(`alter table keystone.pub_projets add column confidentialite text;
      insert into keystone.pub_projets values ('FTU-052', '#072', 'Banc R&D', 'R&D', 'Études', true, 'confidentiel');
      update keystone.pub_projets set confidentialite = 'normal' where code = 'ABC-001';
      create table keystone.pub_equipes_projets (projet_code text, matricule text, personne_nom text, email text, origine text, activite text);
      insert into keystone.pub_equipes_projets values ('FTU-052', 'M1', 'Personne Un', null, 'affectation', 'Automatisme'),
        ('FTU-052', 'M3', 'Personne Trois', 'personne.trois@demo.example', 'partie_prenante', 'Chef de projet');
      grant select on all tables in schema keystone to ingenium_app;`);
    const r = await syncKeystone(t.db, { mode: 'views' });
    expect(r).toMatchObject({ outcome: 'ok', projects: 2, members: 2 });
    const projects = await t.db.select().from(projectMirror).orderBy(projectMirror.code);
    expect(projects.map((p) => [p.code, p.confidential])).toEqual([['ABC-001', false], ['FTU-052', true]]);
    const team = await t.db.select().from(teamMirror).orderBy(teamMirror.assignment);
    expect(team).toMatchObject([
      { projectCode: 'FTU-052', email: 'personne.un@demo.example', origin: 'assignment', assignment: 'assignment:M1|Automatisme' },
      { projectCode: 'FTU-052', email: 'personne.trois@demo.example', origin: 'stakeholder', assignment: 'stakeholder:M3|Chef de projet' },
    ]);
  });

  it('off: nothing read, nothing recorded', async () => {
    const before = await t.db.$count(syncRuns);
    expect((await syncKeystone(t.db, { mode: 'off' })).outcome).toBe('off');
    expect(await t.db.$count(syncRuns)).toBe(before);
  });

  it('the database refuses a mirror row of the wrong shape', async () => {
    await expect(t.db.insert(projectMirror).values({ code: 'abc', name: 'x', open: true, source: 'simulation', syncedAt: new Date() })).rejects.toThrow();
    await expect(t.db.insert(projectMirror).values({ code: 'ABC-002', name: 'x', open: true, source: 'other', syncedAt: new Date() })).rejects.toThrow();
  });
});

// IN-S07: the simulation serves exactly what Keystone's demonstration publishes, so switching to `views` changes nothing.
describe('simulation ≡ views of Keystone’s demonstration (IN-S07)', () => {
  it('the same projects and the same team, whichever the mode', async () => {
    const d = await testDatabase();
    try {
      const lit = (v: unknown) => (v === null || v === undefined ? 'null' : typeof v === 'boolean' ? String(v) : `'${String(v).replace(/'/g, "''")}'`);
      const values = (rows: readonly Record<string, unknown>[], cols: string[]) => rows.map((r) => `(${cols.map((c) => lit(r[c])).join(', ')})`).join(',\n');
      const pc = ['code', 'numero', 'nom', 'client', 'phase_code', 'phase', 'imputable', 'categorie', 'confidentialite'];
      const tc = ['projet_code', 'matricule', 'personne_nom', 'email', 'origine', 'activite', 'role'];
      const c = new pg.Client({ connectionString: withDatabase(TEST_ADMIN_URL, d.name) });
      await c.connect();
      try {
        await c.query(`create schema keystone;
          create table keystone.pub_projets (code text, numero text, nom text, client text, phase_code text, phase text, imputable boolean, categorie text, confidentialite text);
          create table keystone.pub_equipes_projets (projet_code text, matricule text, personne_nom text, email text, origine text, activite text, role text);
          insert into keystone.pub_projets values ${values(KEYSTONE_SNAPSHOT_PROJECTS, pc)};
          insert into keystone.pub_equipes_projets values ${values(KEYSTONE_SNAPSHOT_TEAMS, tc)};
          grant usage on schema keystone to ingenium_app; grant select on all tables in schema keystone to ingenium_app;`);
      } finally {
        await c.end();
      }
      const shape = async () => ({
        projects: (await d.db.select().from(projectMirror).orderBy(projectMirror.code)).map((p) => ({ ...p, source: null, syncedAt: null })),
        team: (await d.db.select().from(teamMirror).orderBy(teamMirror.projectCode, teamMirror.assignment)).map((m) => ({ ...m, source: null, syncedAt: null })),
      });
      expect((await syncKeystone(d.db, { mode: 'simulation' })).outcome).toBe('ok');
      const simulated = await shape();
      expect((await syncKeystone(d.db, { mode: 'views' })).outcome).toBe('ok');
      expect(await shape()).toEqual(simulated);
      expect(simulated.projects.filter((p) => p.confidential).map((p) => p.code)).toEqual(['FTU-052']);
      const emails = new Set(simulated.team.map((m) => m.email));
      for (const e of ['antoine.girard@atrium.example', 'julien.wagner@atrium.example', 'fabien.bertrand@atrium.example', 'gabriel.comte@atrium.example', 'romain.aubert@atrium.example', 'marie.lefebvre@atrium.example'])
        expect(emails.has(e), e).toBe(true);
    } finally {
      await d.close();
    }
  });
});
