// Transfer runs on rows shaped exactly like Keystone's reference queries (Keystone#97, DI-K2): the database accepts Keystone's
// drawing numbers (migration 0013), and the gaps of a run are kept with it (`transfer_runs.gaps`).
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { drawings, transferRuns } from '@/server/db/schema';
import { testDatabase, type TestDatabase } from '@/test/db';
import { runDrawingsTransferTx } from './drawings';
import { runPartsTransferTx } from './parts';

let t: TestDatabase;
beforeAll(async () => {
  t = await testDatabase({ seed: null });
});
afterAll(() => t.close());

const actor = { userId: null, name: 'Test', role: 'admin' };
const at = new Date('2026-12-01T10:00:00Z');
const article = (ref: string, usure_rechange: 'PU' | 'PR' | null) => ({
  nature: 'article', projet_code: null, keystone_id: ref, confidentialite: null,
  donnees: { ref, name: `Article ${ref}`, revision: 'A', status: 'not_validated', part_type: 'mechanical', make_buy: 'manufactured', unit: 'pc', usure_rechange, position: 0 },
});

describe('transfer runs on Keystone’s published rows', () => {
  it('a dry run of the parts keeps the spare lists as gaps of the run', async () => {
    const rows = [
      article('ART-100302', null), article('ART-100231', 'PU'),
      { nature: 'rechange', projet_code: null, keystone_id: '1', confidentialite: null, donnees: { systeme: 'ART-100302', article: 'ART-100231', type: 'PU', quantite_par_systeme: 2, note: null, position: 0 } },
    ];
    const r = await t.db.transaction((tx) => runPartsTransferTx(tx, { rows, source: 'keystone', apply: false, at, actor }));
    expect(r.ok).toBe(true);
    const [run] = await t.db.select().from(transferRuns).where(eq(transferRuns.id, r.runId!));
    expect(run.refused).toBe(0);
    expect(run.gaps).toEqual([expect.objectContaining({ nature: 'rechange', key: 'ART-100302 > ART-100231 · PU × 2' })]);
    expect(run.counts).toMatchObject({ article: 2, rechange: 1 });
  });

  it('the drawings switch over with Keystone’s numbers, without a project', async () => {
    const rows = [{
      nature: 'plan', projet_code: null, keystone_id: '7', confidentialite: null,
      donnees: { numero: 'DWG-MC-0031-2', titre: 'Châssis — feuille 2', article: null, revision: 'C', etat: 'Released', chemin: '/Coffre/MC/DWG-MC-0031-2', depose_par: 'Julien Wagner', depose_le: '2026-10-03', eco: null, formats: ['PDF'], pdm_id: null },
    }];
    const r = await t.db.transaction((tx) => runDrawingsTransferTx(tx, { rows, source: 'keystone', apply: true, at, actor }));
    expect(r.ok).toBe(true);
    expect(r.plan?.refusals).toEqual([]);
    const [d] = await t.db.select().from(drawings).where(eq(drawings.number, 'DWG-MC-0031-2'));
    expect(d).toMatchObject({ projectCode: null, revision: 'C' });
  });
});
