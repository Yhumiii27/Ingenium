// IN-S09: the top-up of an existing demonstration database adds what the data set gained since its seed (here: a database whose
// FTU-052 data, NDC-031 design review and one person are missing — removed by the test as an administrator, triggers off), never
// changes nor deletes a row, adds nothing the second time, and is refused on a production database.
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withDatabase } from '@/server/db/provision';
import { testDatabase, TEST_ADMIN_URL, type TestDatabase } from '@/test/db';
import { topUpDemo } from './demo-topup';

let t: TestDatabase;
beforeAll(async () => { t = await testDatabase(); });
afterAll(() => t.close());

const TABLES = [
  'users', 'register_deliverables', 'register_inputs', 'register_outputs', 'register_checks', 'pid_sheets', 'pid_tags', 'drawings', 'parts',
  'bom_revisions', 'bom_lines', 'interfaces', 'ce_files', 'pack_equipments', 'design_reviews', 'review_findings', 'free_tasks',
];
const counts = async () => Object.fromEntries(await Promise.all(TABLES.map(async (x) => [x, (await t.handle.pool.query(`select count(*)::int as n from ingenium.${x}`)).rows[0].n])));
const admin = async (q: string) => {
  const c = new pg.Client({ connectionString: withDatabase(TEST_ADMIN_URL, t.name) });
  await c.connect();
  try {
    await c.query(`set session_replication_role = replica; ${q}`);
  } finally {
    await c.end();
  }
};

describe('db:demo-topup (IN-S09)', () => {
  it('a database seeded with the current data set: nothing to add', async () => {
    const before = await counts();
    const r = await t.db.transaction((tx) => topUpDemo(tx));
    expect(r.ok).toBe(true);
    expect(Object.values(r.added).every((n) => n === 0)).toBe(true);
    expect(await counts()).toEqual(before);
  });

  it('an older demonstration database: the missing rows are added, the others kept as they are; a second run adds nothing', async () => {
    const full = await counts();
    await admin(`
      delete from ingenium.deliverable_revisions where deliverable_id in (select id from ingenium.register_deliverables where project_code = 'FTU-052');
      delete from ingenium.register_deliverables where project_code = 'FTU-052';
      delete from ingenium.register_inputs where project_code = 'FTU-052';
      delete from ingenium.register_checks where project_code = 'FTU-052';
      delete from ingenium.pid_validation_steps where sheet_id in (select id from ingenium.pid_sheets where project_code = 'FTU-052');
      delete from ingenium.pid_tags where project_code = 'FTU-052';
      delete from ingenium.pid_sheets where project_code = 'FTU-052';
      delete from ingenium.drawing_revisions where drawing_id in (select id from ingenium.drawings where project_code = 'FTU-052');
      delete from ingenium.drawings where project_code = 'FTU-052';
      delete from ingenium.bom_lines where revision_id in (select id from ingenium.bom_revisions where project_code = 'FTU-052');
      delete from ingenium.bom_revisions where project_code = 'FTU-052';
      delete from ingenium.interface_points where interface_id in (select id from ingenium.interfaces where project_code = 'FTU-052');
      delete from ingenium.interfaces where project_code = 'FTU-052';
      delete from ingenium.ce_file_items where file_id in (select id from ingenium.ce_files where project_code = 'FTU-052');
      delete from ingenium.ce_files where project_code = 'FTU-052';
      delete from ingenium.review_participants where review_id in (select id from ingenium.design_reviews where project_code in ('FTU-052', 'NDC-031'));
      delete from ingenium.review_findings where review_id in (select id from ingenium.design_reviews where project_code in ('FTU-052', 'NDC-031'));
      delete from ingenium.design_reviews where project_code in ('FTU-052', 'NDC-031');
      delete from ingenium.free_tasks where assignee_email = 'julien.wagner@atrium.example';
      delete from ingenium.users where email = 'pauline.nogues@atrium.example';`);
    // A row kept by the top-up is never touched.
    const keptBefore = (await t.handle.pool.query(`select id, updated_at, row_version from ingenium.register_deliverables where project_code = 'HLT-026' order by id`)).rows;
    const r = await t.db.transaction((tx) => topUpDemo(tx));
    expect(r).toMatchObject({ ok: true, added: { users: 1, reviews: 2, drawings: 1, bom: 1, tasks: 2 } });
    expect(r.added.register).toBeGreaterThan(0);
    expect(r.added.pid).toBeGreaterThan(0);
    expect(await counts()).toEqual(full);
    expect((await t.handle.pool.query(`select id, updated_at, row_version from ingenium.register_deliverables where project_code = 'HLT-026' order by id`)).rows).toEqual(keptBefore);
    const again = await t.db.transaction((tx) => topUpDemo(tx));
    expect(Object.values(again.added).every((n) => n === 0)).toBe(true);
    expect(await counts()).toEqual(full);
  });

  it('refused on a production database', async () => {
    const p = await testDatabase({ seed: 'production' });
    try {
      const r = await p.db.transaction((tx) => topUpDemo(tx));
      expect(r).toMatchObject({ ok: false });
      expect(r.error).toMatch(/Not a demonstration database/);
    } finally {
      await p.close();
    }
  });
});
