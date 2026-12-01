// Vigie's change orders and Clavis's directory as Ingenium reads them: a view not granted is « unavailable » (never an error), a
// granted one gives the ECO's state and the person's employee number; the simulation serves the demonstration's orders.
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withDatabase } from '@/server/db/provision';
import { testDatabase, TEST_ADMIN_URL, type TestDatabase } from '@/test/db';
import { clavisMatriculeOf } from '../clavis/people';
import { vigieEcoCheck } from './ecos';

let t: TestDatabase;
beforeAll(async () => {
  t = await testDatabase({ seed: null });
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

describe('Vigie change orders and Clavis directory', () => {
  it('off reads nothing; the simulation serves the demonstration’s orders', async () => {
    expect(await vigieEcoCheck(t.db, 'ECO-2026-014', 'off')).toEqual({ source: 'off', eco: null });
    expect(await vigieEcoCheck(t.db, 'ECO-2026-014', 'simulation')).toEqual({ source: 'simulation', eco: { number: 'ECO-2026-014', status: 'released' } });
    expect(await vigieEcoCheck(t.db, 'ECO-2026-999', 'simulation')).toEqual({ source: 'simulation', eco: null });
  });
  it('views not granted: « unavailable », nothing thrown', async () => {
    expect(await vigieEcoCheck(t.db, 'ECO-2026-014', 'views')).toEqual({ source: 'unavailable', eco: null });
    expect(await clavisMatriculeOf(t.db, { oid: null, email: 'a@demo.example' })).toEqual({ source: 'unavailable', matricule: null });
  });
  it('views granted: the ECO’s state, the employee number by Clavis id then by e-mail', async () => {
    await admin(`create schema vigie; create schema clavis;
      create table vigie.pub_ordres_modification (number text, title text, status text, released_at timestamptz);
      insert into vigie.pub_ordres_modification values ('ECO-2026-014', 'Vérin', 'released', now()), ('ECO-2026-031', 'Pompe', 'in_approval', null);
      create table clavis.pub_personnes (personne_id uuid, matricule text, email text, actif boolean);
      insert into clavis.pub_personnes values ('00000000-0000-4000-8000-000000000001', 'EMP-0042', 'a@demo.example', true),
        ('00000000-0000-4000-8000-000000000002', null, 'b@demo.example', true);
      grant usage on schema vigie, clavis to ingenium_app;
      grant select on all tables in schema vigie to ingenium_app; grant select on all tables in schema clavis to ingenium_app;`);
    expect(await vigieEcoCheck(t.db, 'ECO-2026-014', 'views')).toEqual({ source: 'vigie', eco: { number: 'ECO-2026-014', status: 'released' } });
    expect(await vigieEcoCheck(t.db, 'ECO-2026-031', 'views')).toEqual({ source: 'vigie', eco: { number: 'ECO-2026-031', status: 'in_approval' } });
    expect(await vigieEcoCheck(t.db, 'ECO-2026-001', 'views')).toEqual({ source: 'vigie', eco: null });
    expect(await clavisMatriculeOf(t.db, { oid: '00000000-0000-4000-8000-000000000001', email: 'other@demo.example' })).toEqual({ source: 'clavis', matricule: 'EMP-0042' });
    expect(await clavisMatriculeOf(t.db, { oid: null, email: 'A@Demo.Example' })).toEqual({ source: 'clavis', matricule: 'EMP-0042' });
    expect(await clavisMatriculeOf(t.db, { oid: null, email: 'b@demo.example' })).toEqual({ source: 'clavis', matricule: null });
    expect(await clavisMatriculeOf(t.db, { oid: null, email: 'nobody@demo.example' })).toEqual({ source: 'clavis', matricule: null });
  });
});
