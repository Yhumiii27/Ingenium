// The Server Functions of the P&ID validation and of the deposit in Codex on the demonstration database (P&ID held by Ingenium
// since the seed's transfer, Codex simulated): rights, optimistic lock, import of a tag list (plan, then applied once, the sheet
// moving to the new revision), steps up to the release for construction, projection of the tasks, append-only journals. And the
// switch-over of the P&ID on a database where Keystone still holds it.
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { RoleKey } from '@/config/roles';
import { codexDeposits, pidImports, pidSheets, pidTags, publishedTasks, registerDeliverables, transferRuns, users } from '@/server/db/schema';
import type { Viewer } from '@/server/viewer';
import { onKeystoneTeams } from '@/test/team';
import { testDatabase, type TestDatabase } from '@/test/db';

const state: { viewer: Viewer | null } = { viewer: null };
vi.mock('next/cache', () => ({ revalidatePath: () => undefined }));
vi.mock('@/server/session', () => ({ getViewer: async () => state.viewer! }));

const { addTagAction, applyImportAction, discardImportAction, mapTagAction, pidStepAction, stageImportAction } = await import('./actions');
const { depositDeliverableAction } = await import('@/features/register/codex-actions');

let t: TestDatabase;
const as = async (email: string, ...roles: RoleKey[]) => {
  const [u] = await t.db.select().from(users).where(eq(users.email, email));
  state.viewer = { userId: u.id, name: u.name, email, oid: null, initials: 'X', role: roles[0], roles, demo: true };
};
const form = (o: Record<string, string | string[] | File>) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(o)) for (const x of Array.isArray(v) ? v : [v]) fd.append(k, x);
  return fd;
};
const tag = async (name: string) => (await t.db.select().from(pidTags).where(and(eq(pidTags.projectCode, 'HLT-026'), eq(pidTags.tag, name))))[0];
const sheet = async () => (await t.db.select().from(pidSheets).where(and(eq(pidSheets.projectCode, 'HLT-026'), eq(pidSheets.number, 'PID-HLT-026'))))[0];
const step = async (step: string, action: string, reason?: string) => {
  const s = await sheet();
  return pidStepAction(null, form({ project: 'HLT-026', sheet: s.id, version: String(s.rowVersion), step, action, ...(reason ? { reason } : {}) }));
};

beforeAll(async () => { t = await testDatabase(); await onKeystoneTeams(t.db); });
afterAll(() => t.close());

describe('tags', () => {
  it('an engineer of the team maps a tag; the lock refuses a stale form; a client tag maps to nothing', async () => {
    await as('pauline.nogues@atrium.example', 'engineer');
    const tt = await tag('TT-102');
    expect(tt.partRef).toBeNull();
    expect(await mapTagAction(null, form({ project: 'HLT-026', id: tt.id, version: String(tt.rowVersion), part: 'el-plc-s7', equipment: 'Cuve T-101' }))).toEqual({ ok: true });
    expect(await tag('TT-102')).toMatchObject({ partRef: 'EL-PLC-S7', mappedByName: 'Pauline Noguès', equipmentRef: 'Cuve T-101', rowVersion: 2 });
    expect(await mapTagAction(null, form({ project: 'HLT-026', id: tt.id, version: '1', part: '' }))).toEqual({ ok: false, error: 'Someone changed this record in the meantime: reload the page' });
    // « Unlink » keeps the equipment.
    expect(await mapTagAction(null, form({ project: 'HLT-026', id: tt.id, version: '2', part: '' }))).toEqual({ ok: true });
    expect(await tag('TT-102')).toMatchObject({ partRef: null, mappedByName: null, equipmentRef: 'Cuve T-101' });
    const t101 = await tag('T-101');
    expect(await mapTagAction(null, form({ project: 'HLT-026', id: t101.id, version: String(t101.rowVersion), part: 'EL-PLC-S7' }))).toMatchObject({ ok: false });
    expect(await mapTagAction(null, form({ project: 'HLT-026', id: t101.id, version: '1', part: 'not a ref!' }))).toEqual({ ok: false, error: 'Part reference outside its format' });
  });
  it('a reader writes nothing; a confidential project outside the team does not exist', async () => {
    await as('romain.aubert@atrium.example', 'reader');
    const tt = await tag('TT-102');
    expect(await mapTagAction(null, form({ project: 'HLT-026', id: tt.id, version: String(tt.rowVersion), part: 'EL-PLC-S7' }))).toEqual({ ok: false, error: 'You do not have the right to do this' });
    await as('julien.wagner@atrium.example', 'engineer');
    const [rd] = await t.db.select().from(pidTags).where(eq(pidTags.projectCode, 'FTU-052'));
    expect(await mapTagAction(null, form({ project: 'FTU-052', id: rd.id, version: '1', part: 'EL-PLC-S7' }))).toEqual({ ok: false, error: 'Project not found' });
    await as('lea.marchand@atrium.example', 'engineer');
    const s = await sheet();
    expect(await addTagAction(null, form({ project: 'HLT-026', sheet: s.id, tag: 'PI-120', description: 'Manomètre', kind: 'instrument', scope: 'engineering', role: 'sensor', plc: '', folio: '2' }))).toEqual({ ok: true });
    expect(await addTagAction(null, form({ project: 'HLT-026', sheet: s.id, tag: 'PI-120', description: 'x', kind: 'instrument', scope: 'engineering', role: 'sensor' }))).toEqual({ ok: false, error: 'A tag of the project already has this name' });
    await expect(t.handle.pool.query(`delete from ingenium.pid_tags where tag = 'PI-120'`)).rejects.toThrow(/held by Ingenium/);
    await expect(t.handle.pool.query(`update ingenium.pid_tags set tag = 'PI-121' where tag = 'PI-120'`)).rejects.toThrow(/never changes/);
  });
});

describe('validation and import', () => {
  it('the review waits for the list of the revision in force in Codex; the import is planned, then applied once', async () => {
    await as('lea.marchand@atrium.example', 'engineer');
    // The tags come from rev C, Codex (simulated) has rev D in force: a task to import the list again.
    const tasks = await t.db.select().from(publishedTasks).where(eq(publishedTasks.recipientEmail, 'lea.marchand@atrium.example'));
    expect(tasks.some((x) => x.type === 'pid_reimport')).toBe(true);
    const s = await sheet();
    const list = ['Repère;Description;Type;Périmètre;Article;Rôle', 'LT-101;Level transmitter — RM tank T-101 (radar);Instrument;Surcouche;;capteur', 'PT-202;Pressure transmitter — FP pump;Instrument;Surcouche;EL-PLC-S7;capteur', 'bad;x;;;;'].join('\n');
    expect(await stageImportAction(null, form({ project: 'HLT-026', sheet: s.id, revision: 'D', origin: 'AutoCAD P&ID', list }))).toEqual({ ok: true });
    expect(await stageImportAction(null, form({ project: 'HLT-026', sheet: s.id, revision: 'D', origin: 'AutoCAD P&ID', list }))).toMatchObject({ ok: false });
    const [imp] = await t.db.select().from(pidImports).where(eq(pidImports.status, 'staged'));
    expect(imp.rows.length).toBe(2);
    expect(imp.refusals.length).toBe(1);
    expect(await applyImportAction(null, form({ project: 'HLT-026', id: imp.id }))).toEqual({ ok: true });
    expect(await applyImportAction(null, form({ project: 'HLT-026', id: imp.id }))).toEqual({ ok: false, error: 'This import is already closed' });
    expect(await discardImportAction(null, form({ project: 'HLT-026', id: imp.id }))).toEqual({ ok: false, error: 'This import is already closed' });
    expect(await sheet()).toMatchObject({ revision: 'D', status: 'under_review' });
    expect(await tag('LT-101')).toMatchObject({ description: 'Level transmitter — RM tank T-101 (radar)', partRef: 'EL-PLC-S7' });
    expect(await tag('PT-202')).toMatchObject({ source: 'import', partRef: 'EL-PLC-S7' });
    const [applied] = await t.db.select().from(pidImports).where(eq(pidImports.id, imp.id));
    expect(applied.counts).toMatchObject({ new: 1, changed: 1 });
    await expect(t.handle.pool.query(`update ingenium.pid_imports set origin = 'x' where id = $1`, [imp.id])).rejects.toThrow(/never changes/);
  });
  it('steps in order, the coverage before the mapping, the lead for the review and the release', async () => {
    await as('lea.marchand@atrium.example', 'engineer');
    expect(await step('mapping', 'complete')).toEqual({ ok: false, error: 'Every tag of our scope must first be mapped to a validated part' });
    expect(await step('overlay', 'complete')).toEqual({ ok: false, error: 'The previous steps are not done yet' });
    // Map every tag of our scope still not tied to a validated part.
    for (const x of await t.db.select().from(pidTags).where(eq(pidTags.projectCode, 'HLT-026'))) {
      if (x.scope === 'client' || x.partRef === 'EL-PLC-S7' || ['CR-MOT-15K', 'EL-VFD-200', 'HST-MOT-160', 'CTL-ANT-COL', 'CTL-CAM-OCR', 'EL-HMI-15', 'EL-SWG-11KV', 'EL-TRF-2MVA'].includes(x.partRef ?? '')) continue;
      expect(await mapTagAction(null, form({ project: 'HLT-026', id: x.id, version: String(x.rowVersion), part: 'EL-UPS-500' })), x.tag).toEqual({ ok: true });
    }
    expect(await step('mapping', 'complete')).toEqual({ ok: true });
    expect(await step('overlay', 'complete')).toEqual({ ok: true });
    expect(await step('review', 'complete')).toEqual({ ok: false, error: 'You do not have the right to do this' });
    await as('antoine.girard@atrium.example', 'engineering_lead');
    const approvals = await t.db.select().from(publishedTasks).where(and(eq(publishedTasks.recipientEmail, 'antoine.girard@atrium.example'), eq(publishedTasks.type, 'pid_validation_step')));
    expect(approvals.map((a) => a.nature)).toEqual(['approbation']);
    const s = await sheet();
    expect(await pidStepAction(null, form({ project: 'HLT-026', sheet: s.id, version: String(s.rowVersion - 1), step: 'review', action: 'complete' }))).toMatchObject({ ok: false });
    expect(await step('review', 'complete')).toEqual({ ok: true });
    expect(await step('release', 'complete')).toEqual({ ok: true });
    expect(await sheet()).toMatchObject({ status: 'released' });
    expect(await step('review', 'reopen')).toEqual({ ok: false, error: 'A reason is required' });
    expect(await step('review', 'reopen', 'Remarque du client sur la surcouche')).toEqual({ ok: true });
    expect(await sheet()).toMatchObject({ status: 'under_review' });
  });
});

describe('deposit in Codex (simulated)', () => {
  it('an engineer of the discipline deposits a file: Codex gives the number, the deliverable is registered; the journal is append-only', async () => {
    await as('pauline.nogues@atrium.example', 'engineer');
    const file = new File([new TextEncoder().encode('%PDF-1.7 schémas')], 'sch.pdf', { type: 'application/pdf' });
    expect(await depositDeliverableAction(null, form({ project: 'HLT-026', discipline: 'process', type: 'SCH', title: 'x', file }))).toEqual({ ok: false, error: 'You do not have the right to do this' });
    expect(await depositDeliverableAction(null, form({ project: 'HLT-026', discipline: 'electrical', type: 'SCH', title: 'Schémas de la cabine', file: new File([], 'empty.pdf') }))).toEqual({ ok: false, error: 'Choose the file to deposit' });
    expect(await depositDeliverableAction(null, form({ project: 'HLT-026', discipline: 'electrical', type: 'SCH', title: 'Schémas de la cabine', recipients: ['automation'], file }))).toEqual({ ok: true });
    const [d] = await t.db.select().from(registerDeliverables).where(eq(registerDeliverables.number, 'SCH-HLT-026-001'));
    expect(d).toMatchObject({ discipline: 'electrical', revision: 'A', status: 'draft', recipients: ['automation'] });
    const [j] = await t.db.select().from(codexDeposits);
    expect(j).toMatchObject({ outcome: 'simulated', codexNumber: 'SCH-HLT-026-001', typeCode: 'SCH' });
    await expect(t.handle.pool.query(`delete from ingenium.codex_deposits`)).rejects.toThrow(/append-only/);
  });
});

describe('switch-over of the P&ID (production database, Keystone simulated)', () => {
  it('held in Keystone: mirror read only; dry run changes nothing; applied once; the parts are read', async () => {
    const p = await testDatabase({ seed: 'production' });
    const { syncKeystone } = await import('@/server/integrations/keystone/sync');
    const { transferPid } = await import('@/server/integrations/keystone/pid');
    const { switchoverOf } = await import('@/server/integrations/keystone/register');
    await syncKeystone(p.db, { mode: 'simulation' });
    const mirrored = await p.db.select().from(pidTags);
    expect(mirrored.length).toBe(36);
    expect(mirrored.every((x) => x.source === 'simulation' && x.importedAt === null)).toBe(true);
    expect((await p.handle.pool.query(`select count(*)::int as n from ingenium.part_mirror`)).rows[0].n).toBe(27);
    state.viewer = { userId: '00000000-0000-4000-8000-000000000000', name: 'Lead', email: 'lead@demo.example', oid: null, initials: 'L', role: 'engineering_lead', roles: ['engineering_lead'], demo: true };
    const s = (await p.db.select().from(pidSheets).where(eq(pidSheets.projectCode, 'HLT-026')))[0];
    expect(await pidStepAction(null, form({ project: 'HLT-026', sheet: s.id, version: '1', step: 'mapping', action: 'complete' }))).toEqual({ ok: false, error: 'Held in Keystone until its switch-over to Ingenium: open it in Keystone' });
    const actor = { userId: null, name: 'Admin', role: 'admin' };
    expect(await transferPid(p.db, { mode: 'simulation', apply: false, today: '2026-11-30', actor })).toMatchObject({ ok: true, plan: { counts: { refused: 0, sheets: 3, tags: 36, steps: 11 } } });
    expect(await switchoverOf(p.db, 'pid')).toBeNull();
    expect((await transferPid(p.db, { mode: 'simulation', apply: true, today: '2026-11-30', actor })).ok).toBe(true);
    expect((await p.db.select().from(pidTags)).every((x) => x.importedAt !== null)).toBe(true);
    expect(await transferPid(p.db, { mode: 'simulation', apply: true, today: '2026-11-30', actor })).toMatchObject({ ok: false });
    expect((await p.db.select().from(transferRuns).where(eq(transferRuns.object, 'pid'))).map((r) => r.mode).sort()).toEqual(['applied', 'dry_run']);
    await syncKeystone(p.db, { mode: 'simulation' });
    expect((await p.db.select().from(pidTags)).every((x) => x.importedAt !== null)).toBe(true);
    await p.close();
  });
});
