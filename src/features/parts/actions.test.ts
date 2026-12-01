// The Server Functions of the technical reference and of the engineering BOM on the demonstration database (parts and BOMs held
// by Ingenium since the seed's transfers, Modulus and Vigie simulated): numbering, validation, revisions, ECO, structures and
// equivalents, change request to Vigie, BOM lines, start from the sold BOM, release (frozen by the database), new revision, tasks.
// And the switch-over of the parts and BOMs on a database where Keystone still holds them.
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { RoleKey } from '@/config/roles';
import { assemblyLinks, bomLines, bomRevisions, ecrRequests, partRevisions, parts, publishedTasks, transferRuns, users } from '@/server/db/schema';
import type { Viewer } from '@/server/viewer';
import { onKeystoneTeams } from '@/test/team';
import { testDatabase, type TestDatabase } from '@/test/db';

const state: { viewer: Viewer | null } = { viewer: null };
vi.mock('next/cache', () => ({ revalidatePath: () => undefined }));
vi.mock('@/server/session', () => ({ getViewer: async () => state.viewer! }));

const { addChildAction, addEquivalentAction, createPartAction, editPartAction, movePartAction, newPartRevisionAction, removeChildAction, requestChangeAction } = await import('./actions');
const { addBomLineAction, editBomLineAction, newBomRevisionAction, releaseBomAction, removeBomLineAction, seedFromSoldAction } = await import('@/features/bom/actions');

let t: TestDatabase;
const as = async (email: string, ...roles: RoleKey[]) => {
  const [u] = await t.db.select().from(users).where(eq(users.email, email));
  state.viewer = { userId: u.id, name: u.name, email, oid: null, initials: 'X', role: roles[0], roles, demo: true };
};
const form = (o: Record<string, string>) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(o)) fd.append(k, v);
  return fd;
};
const part = async (ref: string) => (await t.db.select().from(parts).where(eq(parts.ref, ref)))[0];
const data = { name: 'Bride de fixation du capteur', type: 'mechanical', makeBuy: 'purchased', unit: 'pc' };

beforeAll(async () => { t = await testDatabase(); await onKeystoneTeams(t.db); });
afterAll(() => t.close());

describe('technical reference', () => {
  it('a designer creates a part with the next number of the numbering file; a reader cannot', async () => {
    await as('romain.aubert@atrium.example', 'reader');
    expect(await createPartAction(null, form({ ...data, family: 'mecanique', revision: 'A' }))).toEqual({ ok: false, error: 'You do not have the right to do this' });
    await as('julien.wagner@atrium.example', 'designer');
    // The seed created ART-100321 from the fictitious file; the next one follows it.
    expect(await createPartAction(null, form({ ...data, family: 'mecanique', revision: 'A' }))).toEqual({ ok: true });
    expect(await part('ART-100322')).toMatchObject({ status: 'not_validated', family: 'mecanique', source: 'ingenium', createdByEmail: 'julien.wagner@atrium.example' });
    expect(await createPartAction(null, form({ ...data, family: 'inconnue', revision: 'A' }))).toEqual({ ok: false, error: 'Unknown numbering family' });
    // The part has data missing: a task « part to complete » for its creator, no approval yet.
    const tasks = await t.db.select().from(publishedTasks).where(eq(publishedTasks.objectRef, 'ART-100322'));
    expect(tasks.map((x) => [x.type, x.recipientEmail])).toEqual([['part_to_complete', 'julien.wagner@atrium.example']]);
  });
  it('the engineering lead validates only a complete part; then it changes through a new revision', async () => {
    await as('antoine.girard@atrium.example', 'engineering_lead');
    const p = await part('ART-100322');
    expect(await movePartAction(null, form({ part: p.ref, version: String(p.rowVersion), move: 'validate' }))).toEqual({ ok: false, error: 'The part cannot be validated yet: complete its data first' });
    await as('julien.wagner@atrium.example', 'designer');
    expect(await movePartAction(null, form({ part: p.ref, version: String(p.rowVersion), move: 'validate' }))).toEqual({ ok: false, error: 'You do not have the right to do this' });
    expect(await editPartAction(null, form({ ...data, part: p.ref, version: String(p.rowVersion), hs: '7326.90', exportReviewed: 'on', manufacturer: 'Brides Morel (fictif)', manufacturerRef: 'BM-12', lead: '3' }))).toEqual({ ok: true });
    expect(await editPartAction(null, form({ ...data, part: p.ref, version: String(p.rowVersion), hs: '7326.90' }))).toEqual({ ok: false, error: 'Someone changed this record in the meantime: reload the page' });
    // Complete now: an approval of the engineering leads of the teams — Keystone's « référents » of its projects (Antoine Girard, and
    // Gabriel Comte, referent of HLT-026 in Keystone's demonstration: DI-K7 asks Keystone to tell an engineering referent apart).
    const appr = await t.db.select().from(publishedTasks).where(and(eq(publishedTasks.objectRef, 'ART-100322'), eq(publishedTasks.type, 'part_to_validate')));
    expect(appr.map((x) => x.recipientEmail).sort()).toEqual(['antoine.girard@atrium.example', 'gabriel.comte@atrium.example']);
    await as('antoine.girard@atrium.example', 'engineering_lead');
    expect(await movePartAction(null, form({ part: p.ref, version: '2', move: 'validate' }))).toEqual({ ok: true });
    expect(await part(p.ref)).toMatchObject({ status: 'validated', validatedByName: 'Antoine Girard' });
    expect(await t.db.select().from(publishedTasks).where(eq(publishedTasks.objectRef, 'ART-100322'))).toEqual([]);
    expect(await editPartAction(null, form({ ...data, part: p.ref, version: '3' }))).toEqual({ ok: false, error: 'A validated part changes through a new revision' });
    expect(await movePartAction(null, form({ part: p.ref, version: '3', move: 'obsolete' }))).toEqual({ ok: false, error: 'Give the number of the ECO released in Vigie (ECO-2026-014)' });
    expect(await newPartRevisionAction(null, form({ part: p.ref, version: '3', revision: 'A', reason: 'x' }))).toEqual({ ok: false, error: 'The new revision must follow the current one' });
    expect(await newPartRevisionAction(null, form({ part: p.ref, version: '3', revision: 'B', reason: 'Perçage Ø10 au lieu de Ø8' }))).toEqual({ ok: true });
    expect(await part(p.ref)).toMatchObject({ revision: 'B', status: 'not_validated', validatedAt: null });
    expect(await movePartAction(null, form({ part: p.ref, version: '4', move: 'validate' }))).toEqual({ ok: true });
    // The ECO is read in Vigie (simulated here): it must exist and be released.
    expect(await movePartAction(null, form({ part: p.ref, version: '5', move: 'outdate', eco: 'ECO-2026-999' }))).toEqual({ ok: false, error: 'This ECO is not in Vigie' });
    expect(await movePartAction(null, form({ part: p.ref, version: '5', move: 'outdate', eco: 'ECO-2026-031' }))).toEqual({ ok: false, error: 'This ECO is not released in Vigie yet' });
    expect(await movePartAction(null, form({ part: p.ref, version: '5', move: 'outdate', eco: 'ECO-2026-014' }))).toEqual({ ok: true });
    expect(await part(p.ref)).toMatchObject({ status: 'outdated', retiredByEco: 'ECO-2026-014' });
    const history = await t.db.select().from(partRevisions).where(eq(partRevisions.partRef, p.ref));
    expect(history.map((h) => h.change)).toEqual(['Part created', 'Validated', 'Perçage Ø10 au lieu de Ø8', 'Validated', 'Marked outdated']);
    await expect(t.handle.pool.query(`update ingenium.part_revisions set change = 'x'`)).rejects.toThrow(/append-only/);
    await expect(t.handle.pool.query(`delete from ingenium.parts where ref = '${p.ref}'`)).rejects.toThrow(/held by Ingenium/);
    await expect(t.handle.pool.query(`update ingenium.parts set ref = 'ART-100999' where ref = '${p.ref}'`)).rejects.toThrow(/never changes/);
  });
  it('structures never cycle; a validated assembly is frozen; equivalents', async () => {
    await as('julien.wagner@atrium.example', 'designer');
    expect(await addChildAction(null, form({ part: 'ART-100302', child: 'ART-100231', quantity: '1' }))).toEqual({ ok: false, error: 'A validated part changes through a new revision' });
    expect(await addChildAction(null, form({ part: 'ART-100321', child: 'ART-100231', quantity: '2' }))).toEqual({ ok: true });
    expect(await addChildAction(null, form({ part: 'ART-100321', child: 'ART-100321', quantity: '1' }))).toEqual({ ok: false, error: 'A part cannot be its own equivalent nor its own component' });
    expect(await addChildAction(null, form({ part: 'ART-100321', child: 'ART-999999', quantity: '1' }))).toEqual({ ok: false, error: 'Unknown part reference' });
    expect(await removeChildAction(null, form({ part: 'ART-100321', child: 'ART-100231' }))).toEqual({ ok: true });
    expect(await t.db.select().from(assemblyLinks).where(eq(assemblyLinks.parentRef, 'ART-100321'))).toEqual([]);
    expect(await addEquivalentAction(null, form({ part: 'ART-100231', equivalent: 'ART-100304', kind: 'equivalent' }))).toEqual({ ok: true });
    expect(await addEquivalentAction(null, form({ part: 'ART-100304', equivalent: 'ART-100231', kind: 'equivalent' }))).toEqual({ ok: false, error: 'This link already exists' });
  });
  it('a change request goes to Vigie (simulated: a number, nothing sent)', async () => {
    await as('julien.wagner@atrium.example', 'designer');
    expect(await requestChangeAction(null, form({ part: 'ART-100230', reason: 'Renfort du châssis sous le moteur' }))).toEqual({ ok: true });
    const [r] = await t.db.select().from(ecrRequests).where(eq(ecrRequests.partRef, 'ART-100230'));
    expect(r).toMatchObject({ state: 'simulated', requestedByName: 'Julien Wagner' });
    expect(r.ecrNumber).toMatch(/^ECR-[0-9]{4}-9[0-9]{2}$/);
    await expect(t.handle.pool.query(`update ingenium.ecr_requests set reason = 'x' where id = '${r.id}'`)).rejects.toThrow(/never changes/);
  });
});

describe('engineering BOM', () => {
  const working = async (eq$: string) => (await t.db.select().from(bomRevisions).where(and(eq(bomRevisions.projectCode, 'HLT-026'), eq(bomRevisions.equipmentRef, eq$), eq(bomRevisions.state, 'working'))))[0];
  it('the team edits the working revision; a reader or someone outside the team cannot; a confidential project does not exist', async () => {
    await as('romain.aubert@atrium.example', 'reader');
    expect(await addBomLineAction(null, form({ project: 'HLT-026', equipment: 'EQ-01', part: 'ART-100231', quantity: '1', scope: 'engineering' }))).toEqual({ ok: false, error: 'You do not have the right to do this' });
    await as('julien.wagner@atrium.example', 'designer');
    expect(await addBomLineAction(null, form({ project: 'FTU-052', equipment: 'EQ-01', part: 'ART-100231', quantity: '1', scope: 'engineering' }))).toEqual({ ok: false, error: 'Project not found' });
    expect(await addBomLineAction(null, form({ project: 'HLT-026', equipment: 'EQ-01', part: 'EL-HMI-10', quantity: '1', scope: 'engineering' }))).toEqual({ ok: false, error: 'An obsolete part is never added to a BOM' });
    expect(await addBomLineAction(null, form({ project: 'HLT-026', equipment: 'EQ-09', part: 'ART-100231', quantity: '1', scope: 'engineering' }))).toEqual({ ok: false, error: 'Unknown equipment of the project' });
    expect(await addBomLineAction(null, form({ project: 'HLT-026', equipment: 'EQ-01', part: 'ART-100231', quantity: '1', scope: 'engineering', parent: 'ART-999999' }))).toEqual({ ok: false, error: 'The parent assembly is not on this BOM' });
    expect(await addBomLineAction(null, form({ project: 'HLT-026', equipment: 'EQ-01', part: 'ART-300010', quantity: '2', scope: 'engineering', parent: 'ART-100200' }))).toEqual({ ok: true });
    expect(await addBomLineAction(null, form({ project: 'HLT-026', equipment: 'EQ-01', part: 'ART-300010', quantity: '1', scope: 'engineering', parent: 'ART-100200' }))).toEqual({ ok: false, error: 'This part is already on the BOM at this place: change its quantity' });
    const w = await working('EQ-01');
    const [l] = await t.db.select().from(bomLines).where(and(eq(bomLines.revisionId, w.id), eq(bomLines.partRef, 'ART-300010')));
    expect(l).toMatchObject({ parentRef: 'ART-100200', origin: 'engineering' });
    expect(await editBomLineAction(null, form({ project: 'HLT-026', id: l.id, version: '1', quantity: '3', scope: 'engineering' }))).toEqual({ ok: true });
    expect(await removeBomLineAction(null, form({ project: 'HLT-026', id: l.id }))).toEqual({ ok: true });
  });
  it('the engineering lead releases: the revision is frozen, also by the database; the next revision copies it', async () => {
    await as('julien.wagner@atrium.example', 'designer');
    const w = await working('EQ-01');
    expect(await releaseBomAction(null, form({ project: 'HLT-026', equipment: 'EQ-01', version: String(w.rowVersion) }))).toEqual({ ok: false, error: 'You do not have the right to do this' });
    await as('antoine.girard@atrium.example', 'engineering_lead');
    expect(await releaseBomAction(null, form({ project: 'HLT-026', equipment: 'EQ-01', version: String(w.rowVersion) }))).toEqual({ ok: true });
    const [rel] = await t.db.select().from(bomRevisions).where(eq(bomRevisions.id, w.id));
    expect(rel).toMatchObject({ state: 'released', releasedByName: 'Antoine Girard' });
    const [line] = await t.db.select().from(bomLines).where(eq(bomLines.revisionId, w.id)).limit(1);
    expect(await editBomLineAction(null, form({ project: 'HLT-026', id: line.id, version: String(line.rowVersion), quantity: '9', scope: 'engineering' }))).toEqual({ ok: false, error: 'A released revision is frozen' });
    await expect(t.handle.pool.query(`update ingenium.bom_lines set quantity = 9 where id = '${line.id}'`)).rejects.toThrow(/never change/);
    await expect(t.handle.pool.query(`update ingenium.bom_revisions set note = 'x' where id = '${w.id}'`)).rejects.toThrow(/frozen/);
    await expect(t.handle.pool.query(`delete from ingenium.bom_revisions where id = '${w.id}'`)).rejects.toThrow(/held by Ingenium/);
    expect(await addBomLineAction(null, form({ project: 'HLT-026', equipment: 'EQ-01', part: 'ART-100231', quantity: '1', scope: 'engineering' }))).toEqual({ ok: false, error: 'No working revision: start a new revision first' });
    expect(await newBomRevisionAction(null, form({ project: 'HLT-026', equipment: 'EQ-01', note: 'Pupitre et détecteurs remplacés' }))).toEqual({ ok: true });
    const b = await working('EQ-01');
    expect(b.revision).toBe('B');
    expect((await t.db.select().from(bomLines).where(eq(bomLines.revisionId, b.id))).length).toBe((await t.db.select().from(bomLines).where(eq(bomLines.revisionId, w.id))).length);
  });
  it('an equipment without BOM starts from the BOM sold in Modulus (ING-08)', async () => {
    await as('julien.wagner@atrium.example', 'designer');
    // A new equipment of HLT-026 published by Keystone, the same machine as the transfer unit (no sold line left for it).
    await t.handle.pool.query(`insert into ingenium.equipment_mirror (project_code, ref, machine_type_code, quantity, label, position, catalogue_code, source, synced_at) values ('HLT-026', 'EQ-03', 'UPR', 1, 'Seconde unité', 2, 'UPR-40', 'simulation', now())`);
    expect(await seedFromSoldAction(null, form({ project: 'HLT-026', equipment: 'EQ-03' }))).toEqual({ ok: false, error: 'No sold BOM for this equipment' });
    // The winches' BOM already has lines: the sold BOM starts an empty BOM only.
    expect(await seedFromSoldAction(null, form({ project: 'HLT-026', equipment: 'EQ-02' }))).toEqual({ ok: false, error: 'The working revision already has lines: the sold BOM starts an empty BOM only' });
    // Take the transfer unit's sold line away from EQ-01 (the equipments take the sold lines in their order).
    await t.handle.pool.query(`update ingenium.equipment_mirror set catalogue_code = null where project_code = 'HLT-026' and ref = 'EQ-01'`);
    expect(await seedFromSoldAction(null, form({ project: 'HLT-026', equipment: 'EQ-03' }))).toEqual({ ok: true });
    const w = await working('EQ-03');
    expect(w).toMatchObject({ revision: 'A', seededFrom: 'CFG-2026-014', seededVersion: 2 });
    const lines = await t.db.select().from(bomLines).where(eq(bomLines.revisionId, w.id));
    expect(lines.map((l) => [l.partRef, Number(l.quantity), l.origin]).sort()).toContainEqual(['EL-HMI-10', 1, 'sold']);
    expect(lines.length).toBe(8);
  });
});

describe('switch-over of the parts and BOMs (production database, Keystone simulated)', () => {
  it('held in Keystone: mirrors read only; the BOMs wait for the parts; each switched over once', async () => {
    const p = await testDatabase({ seed: 'production' });
    const { syncKeystone } = await import('@/server/integrations/keystone/sync');
    const { transferParts } = await import('@/server/integrations/keystone/parts');
    const { transferBom } = await import('@/server/integrations/keystone/bom');
    await syncKeystone(p.db, { mode: 'simulation' });
    const mirrored = await p.db.select().from(parts);
    expect(mirrored.length).toBe(28);
    expect(mirrored.every((x) => x.source === 'simulation' && x.importedAt === null)).toBe(true);
    expect((await p.db.select().from(bomLines)).length).toBe(21);
    state.viewer = { userId: '00000000-0000-4000-8000-000000000000', name: 'Lead', email: 'lead@demo.example', oid: null, initials: 'L', role: 'engineering_lead', roles: ['engineering_lead'], demo: true };
    expect(await movePartAction(null, form({ part: 'ART-100245', version: '1', move: 'validate' }))).toEqual({ ok: false, error: 'Held in Keystone until the parts’ switch-over: read only here' });
    const actor = { userId: null, name: 'Admin', role: 'admin' };
    expect(await transferBom(p.db, { mode: 'simulation', apply: true, actor })).toEqual({ ok: false, error: 'Switch the parts over first: the BOM refers to them' });
    expect(await transferParts(p.db, { mode: 'simulation', apply: false, actor })).toMatchObject({ ok: true, plan: { counts: { refused: 0, article: 28, structure: 11, equivalent: 2 } } });
    expect((await transferParts(p.db, { mode: 'simulation', apply: true, actor })).ok).toBe(true);
    expect((await transferBom(p.db, { mode: 'simulation', apply: true, actor })).ok).toBe(true);
    expect(await transferParts(p.db, { mode: 'simulation', apply: true, actor })).toMatchObject({ ok: false });
    expect((await p.db.select().from(transferRuns).where(eq(transferRuns.object, 'parts'))).map((r) => r.mode).sort()).toEqual(['applied', 'dry_run']);
    await syncKeystone(p.db, { mode: 'simulation' });
    expect((await p.db.select().from(parts)).every((x) => x.importedAt !== null)).toBe(true);
    expect((await p.db.select().from(bomRevisions)).every((x) => x.importedAt !== null)).toBe(true);
    await p.close();
  });
});
