// The Server Functions of delivery 4 on the demonstration database (pack, interfaces and CE files switched over by the seed,
// design reviews): rights, optimistic lock, held rows never deleted, the projection of the tasks, the refusal of the CE
// switch-over before 21 Jan 2027 (ING-11), and the mirror of Keystone on a database where Keystone still holds the objects.
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { RoleKey } from '@/config/roles';
import {
  ceFileItems, ceFiles, designReviews, interfacePoints, interfaces, packEquipments, publishedTasks, reviewFindings, users,
} from '@/server/db/schema';
import type { Viewer } from '@/server/viewer';
import { onKeystoneTeams } from '@/test/team';
import { testDatabase, type TestDatabase } from '@/test/db';

const state: { viewer: Viewer | null } = { viewer: null };
vi.mock('next/cache', () => ({ revalidatePath: () => undefined }));
vi.mock('@/server/session', () => ({ getViewer: async () => state.viewer! }));

const { setEquipmentTypeAction, saveTemplateAction } = await import('./pack/actions');
const { addInterfaceAction, interfaceStepAction, addPointAction, closePointAction } = await import('./interfaces/actions');
const { openCeFileAction, assessCeItemAction, editCeFileAction } = await import('./ce/actions');
const { planReviewAction, addFindingAction, closeFindingAction, closeReviewAction, holdReviewAction } = await import('./reviews/actions');
const { applyCeTransferAction } = await import('./admin/actions');

let t: TestDatabase;
const as = async (email: string, ...roles: RoleKey[]) => {
  const [u] = await t.db.select().from(users).where(eq(users.email, email));
  state.viewer = { userId: u.id, name: u.name, email, oid: null, initials: 'X', role: roles[0], roles, demo: true };
};
const form = (o: Record<string, string | string[]>) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(o)) for (const x of Array.isArray(v) ? v : [v]) fd.append(k, x);
  return fd;
};
const iface = async (n: string) => (await t.db.select().from(interfaces).where(and(eq(interfaces.projectCode, 'HLT-026'), eq(interfaces.number, n))))[0];
const review = async (n: string) => (await t.db.select().from(designReviews).where(and(eq(designReviews.projectCode, 'HLT-026'), eq(designReviews.number, n))))[0];
const FORBIDDEN = { ok: false, error: 'You do not have the right to do this' };

beforeAll(async () => { t = await testDatabase(); await onKeystoneTeams(t.db); });
afterAll(() => t.close());

describe('engineering pack', () => {
  it('the lead sets the machine type of an equipment; an engineer may not; an unknown type is refused', async () => {
    await as('lea.marchand@atrium.example', 'engineer');
    expect(await setEquipmentTypeAction(null, form({ project: 'HLT-026', equipment: 'EQ-03', machineType: 'UPR', position: '2' }))).toEqual(FORBIDDEN);
    await as('antoine.girard@atrium.example', 'engineering_lead');
    expect(await setEquipmentTypeAction(null, form({ project: 'HLT-026', equipment: 'EQ-03', machineType: 'ZZZ', position: '2' }))).toMatchObject({ ok: false, error: expect.stringContaining('No standard list') });
    expect(await setEquipmentTypeAction(null, form({ project: 'HLT-026', equipment: 'EQ-03', machineType: 'UPR', position: '2' }))).toEqual({ ok: true });
    const rows = await t.db.select().from(packEquipments).where(eq(packEquipments.projectCode, 'HLT-026'));
    expect(rows.map((r) => r.equipmentRef).sort()).toEqual(['EQ-01', 'EQ-02', 'EQ-03']);
    // Held by Ingenium: never deleted.
    await expect(t.db.delete(packEquipments).where(eq(packEquipments.equipmentRef, 'EQ-03'))).rejects.toThrow();
  });
  it('a standard list totals 100 %', async () => {
    await as('marie.lefebvre@atrium.example', 'admin');
    const base = { machineType: 'NEW', weight_pid: '30', min_pid: '1', weight_bom: '30', min_bom: '1', weight_layout: '20', min_layout: '1', weight_electrique: '10', min_electrique: '1', weight_analyse_fonctionnelle: '0', min_analyse_fonctionnelle: '0' };
    expect(await saveTemplateAction(null, form(base))).toEqual({ ok: false, error: 'The weights of the engineering pack must total 100 %' });
    expect(await saveTemplateAction(null, form({ ...base, weight_analyse_fonctionnelle: '10' }))).toEqual({ ok: true });
  });
});

describe('interfaces', () => {
  it('an engineer of the side adds an interface (next number), receives it; the lead alone cancels; the lock refuses a stale form', async () => {
    await as('pauline.nogues@atrium.example', 'engineer');
    expect(await addInterfaceAction(null, form({ project: 'HLT-026', side: 'mechanical', title: 'X', otherParty: 'Y', dataExpected: 'Z', neededBy: '2026-12-01', owner: 'pauline.nogues@atrium.example', deliverables: '' }))).toEqual(FORBIDDEN);
    expect(await addInterfaceAction(null, form({ project: 'HLT-026', side: 'electrical', title: 'Liaison avec la sous-station', otherParty: 'Fournisseur', dataExpected: 'Schéma unifilaire', neededBy: '2026-12-01', owner: 'pauline.nogues@atrium.example', deliverables: 'SCH-ELE-026, BOM-ELE-026' }))).toEqual({ ok: true });
    const i = await iface('IF-08');
    expect(i).toMatchObject({ status: 'open', ownerEmail: 'pauline.nogues@atrium.example', deliverables: ['SCH-ELE-026', 'BOM-ELE-026'], source: 'ingenium' });
    expect(await interfaceStepAction(null, form({ project: 'HLT-026', id: i.id, version: String(i.rowVersion), step: 'cancel', reason: 'x' }))).toEqual(FORBIDDEN);
    expect(await interfaceStepAction(null, form({ project: 'HLT-026', id: i.id, version: String(i.rowVersion), step: 'receive' }))).toEqual({ ok: true });
    expect(await iface('IF-08')).toMatchObject({ status: 'received', receivedOn: '2026-11-24', rowVersion: 2 });
    expect(await interfaceStepAction(null, form({ project: 'HLT-026', id: i.id, version: '1', step: 'receive' }))).toMatchObject({ ok: false, error: expect.stringContaining('changed this record') });
    await expect(t.db.delete(interfaces).where(eq(interfaces.id, i.id))).rejects.toThrow();
  });
  it('open points: raised, answered and closed once, never changed after', async () => {
    await as('julien.wagner@atrium.example', 'engineer', 'designer');
    const i = await iface('IF-05');
    expect(await addPointAction(null, form({ project: 'HLT-026', id: i.id, version: String(i.rowVersion), text: 'Coefficient dynamique ?' }))).toEqual({ ok: true });
    const [p] = await t.db.select().from(interfacePoints).where(and(eq(interfacePoints.interfaceId, i.id), eq(interfacePoints.text, 'Coefficient dynamique ?')));
    expect(await closePointAction(null, form({ project: 'HLT-026', point: p.id, answer: '1,25' }))).toEqual({ ok: true });
    expect(await closePointAction(null, form({ project: 'HLT-026', point: p.id, answer: '1,3' }))).toEqual({ ok: false, error: 'This point is already closed' });
    await expect(t.db.update(interfacePoints).set({ answer: 'autre' }).where(eq(interfacePoints.id, p.id))).rejects.toThrow();
  });
  it('a late interface is a task of its owner', async () => {
    const rows = await t.db.select().from(publishedTasks).where(eq(publishedTasks.taskId, 'interface:HLT-026:IF-02'));
    expect(rows).toEqual([expect.objectContaining({ recipientEmail: 'julien.wagner@atrium.example', priority: 'haute' })]);
  });
});

describe('CE technical file', () => {
  it('the lead opens a file; an engineer assesses; a heading done needs its Codex reference; the declaration date needs its reference', async () => {
    await as('julien.wagner@atrium.example', 'engineer');
    expect(await openCeFileAction(null, form({ project: 'HLT-026', equipment: 'EQ-03' }))).toEqual(FORBIDDEN);
    await as('antoine.girard@atrium.example', 'engineering_lead');
    expect(await openCeFileAction(null, form({ project: 'HLT-026', equipment: 'EQ-01' }))).toEqual({ ok: false, error: 'This equipment already has a CE file' });
    expect(await openCeFileAction(null, form({ project: 'HLT-026', equipment: 'EQ-03', regime: 'machinery', placedOn: '2027-03-01' }))).toEqual({ ok: true });
    const [f] = await t.db.select().from(ceFiles).where(and(eq(ceFiles.projectCode, 'HLT-026'), eq(ceFiles.equipmentRef, 'EQ-03')));
    await as('julien.wagner@atrium.example', 'engineer');
    expect(await assessCeItemAction(null, form({ project: 'HLT-026', id: f.id, kind: 'techfile', code: 'tests', status: 'done' }))).toMatchObject({ ok: false });
    expect(await assessCeItemAction(null, form({ project: 'HLT-026', id: f.id, kind: 'techfile', code: 'tests', status: 'done', codexRef: 'rpt-hlt-060' }))).toEqual({ ok: true });
    expect(await assessCeItemAction(null, form({ project: 'HLT-026', id: f.id, kind: 'ehsr', code: '9.9', status: 'met' }))).toEqual({ ok: false, error: 'Unknown requirement of the CE lists' });
    const items = await t.db.select().from(ceFileItems).where(eq(ceFileItems.fileId, f.id));
    expect(items).toEqual([expect.objectContaining({ code: 'tests', status: 'done', codexRef: 'RPT-HLT-060', updatedByName: 'Julien Wagner' })]);
    await expect(t.db.delete(ceFileItems).where(eq(ceFileItems.fileId, f.id))).rejects.toThrow();
    await as('antoine.girard@atrium.example', 'engineering_lead');
    expect(await editCeFileAction(null, form({ project: 'HLT-026', id: f.id, version: String(f.rowVersion), declarationOn: '2027-03-01' }))).toMatchObject({ ok: false });
  });
  it('the CE files switch over only from 21 Jan 2027 (ING-11): refused on the demo day before', async () => {
    await as('marie.lefebvre@atrium.example', 'admin');
    expect(await applyCeTransferAction()).toEqual({ ok: false, error: expect.stringContaining('stays in Keystone until the Machinery Regulation applies') });
  });
});

describe('design reviews', () => {
  it('the lead plans a review with participants of the team; findings once held; the owner closes theirs; closed once no major finding is open', async () => {
    await as('lea.marchand@atrium.example', 'engineer');
    expect(await planReviewAction(null, form({ project: 'HLT-026', kind: 'detailed', title: 'X', plannedOn: '2026-11-20', chair: 'antoine.girard@atrium.example' }))).toEqual(FORBIDDEN);
    await as('antoine.girard@atrium.example', 'engineering_lead');
    expect(await planReviewAction(null, form({
      project: 'HLT-026', kind: 'detailed', title: 'Revue détaillée de l’armoire', plannedOn: '2026-11-20', chair: 'antoine.girard@atrium.example', participants: ['pauline.nogues@atrium.example'],
      others: 'Exploitant — Client', deliverables: 'SCH-ELE-026',
    }))).toEqual({ ok: true });
    let r = await review('REV-04');
    expect(r).toMatchObject({ status: 'planned', chairName: 'Antoine Girard', deliverables: ['SCH-ELE-026'] });
    expect(await addFindingAction(null, form({ project: 'HLT-026', id: r.id, version: String(r.rowVersion), text: 'x', severity: 'minor', owner: 'pauline.nogues@atrium.example' }))).toEqual({ ok: false, error: 'Findings are recorded once the review is held' });
    expect(await holdReviewAction(null, form({ project: 'HLT-026', id: r.id, version: String(r.rowVersion), heldOn: '2026-11-20' }))).toEqual({ ok: true });
    r = await review('REV-04');
    expect(await addFindingAction(null, form({ project: 'HLT-026', id: r.id, version: String(r.rowVersion), text: 'Sectionneur général non cadenassable', severity: 'major', owner: 'pauline.nogues@atrium.example', dueOn: '2026-12-01' }))).toEqual({ ok: true });
    r = await review('REV-04');
    expect(await closeReviewAction(null, form({ project: 'HLT-026', id: r.id, version: String(r.rowVersion), step: 'close', conclusion: 'OK' }))).toEqual({ ok: false, error: 'A major finding is still open' });
    const [f] = await t.db.select().from(reviewFindings).where(eq(reviewFindings.reviewId, r.id));
    const task = await t.db.select().from(publishedTasks).where(eq(publishedTasks.taskId, `constat:HLT-026:REV-04:${f.number}`));
    expect(task).toEqual([expect.objectContaining({ recipientEmail: 'pauline.nogues@atrium.example', priority: 'haute' })]);
    await as('lea.marchand@atrium.example', 'engineer');
    expect(await closeFindingAction(null, form({ project: 'HLT-026', finding: f.id, version: String(f.rowVersion), outcome: 'done', note: 'x' }))).toEqual(FORBIDDEN);
    await as('pauline.nogues@atrium.example', 'engineer');
    expect(await closeFindingAction(null, form({ project: 'HLT-026', finding: f.id, version: String(f.rowVersion), outcome: 'done', note: 'Sectionneur cadenassable ajouté' }))).toEqual({ ok: true });
    await expect(t.db.update(reviewFindings).set({ closingNote: 'autre' }).where(eq(reviewFindings.id, f.id))).rejects.toThrow();
    await as('antoine.girard@atrium.example', 'engineering_lead');
    r = await review('REV-04');
    expect(await closeReviewAction(null, form({ project: 'HLT-026', id: r.id, version: String(r.rowVersion), step: 'close', conclusion: 'Armoire validée.' }))).toEqual({ ok: true });
    expect(await review('REV-04')).toMatchObject({ status: 'closed', conclusion: 'Armoire validée.', closedByName: 'Antoine Girard' });
    await expect(t.db.delete(designReviews).where(eq(designReviews.id, r.id))).rejects.toThrow();
  });
  it('a project outside the scope is refused as unknown', async () => {
    await as('julien.wagner@atrium.example', 'designer');
    expect(await planReviewAction(null, form({ project: 'FTU-052', kind: 'pid', title: 'X', plannedOn: '2026-11-20', chair: 'lea.marchand@atrium.example' }))).toEqual({ ok: false, error: 'Project not found' });
  });
});

describe('switch-over of the pack, the interfaces and the CE files (production database, Keystone simulated)', () => {
  it('held in Keystone: mirror rewritten by each read, writes refused; dry run changes nothing; applied once, then never mirrored again', async () => {
    const p = await testDatabase({ seed: 'production' });
    const { syncKeystone } = await import('@/server/integrations/keystone/sync');
    const { transferDelivery4 } = await import('@/server/integrations/keystone/delivery4');
    await syncKeystone(p.db, { mode: 'simulation' });
    await syncKeystone(p.db, { mode: 'simulation' });
    const mirrored = await p.db.select().from(interfaces);
    expect(mirrored.length).toBe(10);
    expect(mirrored.every((i) => i.source === 'simulation' && i.importedAt === null)).toBe(true);
    expect((await p.db.select().from(ceFiles)).length).toBe(3);
    expect((await p.db.select().from(packEquipments)).length).toBe(4);
    state.viewer = { userId: '00000000-0000-4000-8000-000000000000', name: 'Lead', email: 'antoine.girard@atrium.example', oid: null, initials: 'L', role: 'engineering_lead', roles: ['engineering_lead'], demo: true };
    expect(await openCeFileAction(null, form({ project: 'HLT-026', equipment: 'X-1' }))).toEqual({ ok: false, error: 'Held in Keystone until its switch-over to Ingenium: open it in Keystone' });
    const actor = { userId: null, name: 'Admin', role: 'admin' };
    for (const object of ['pack', 'interfaces', 'ce'] as const) {
      expect(await transferDelivery4(p.db, object, { mode: 'simulation', apply: false, today: '2026-11-24', actor })).toMatchObject({ ok: true, plan: { counts: { refused: 0 } } });
      expect(await transferDelivery4(p.db, object, { mode: 'simulation', apply: true, today: '2026-11-24', actor })).toMatchObject({ ok: true });
      expect(await transferDelivery4(p.db, object, { mode: 'simulation', apply: true, today: '2026-11-24', actor })).toMatchObject({ ok: false });
    }
    expect((await p.db.select().from(interfaces)).every((i) => i.importedAt !== null)).toBe(true);
    await syncKeystone(p.db, { mode: 'simulation' });
    expect((await p.db.select().from(interfaces)).every((i) => i.importedAt !== null)).toBe(true);
    expect((await p.db.select().from(ceFileItems)).length).toBeGreaterThan(10);
    await p.close();
  });
});
