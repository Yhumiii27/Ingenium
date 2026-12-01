// The import assistant on the demonstration database (register held by Ingenium; the fictitious company's lists): rights by
// discipline, a native export staged with its plan (differences, refusals, detections), applied once (« freeze this revision as
// input », inputs to confirm, checks opened once), discarded, the closed import immutable; the tools' mapping edited by the
// administration; the drawings synchronised with the simulated vault, and switched over on a production database.
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { RoleKey } from '@/config/roles';
import { columnMappings, drawingRevisions, drawings, engImports, pdmSyncs, registerChanges, registerChecks, registerDeliverables, registerInputs, transferRuns, users } from '@/server/db/schema';
import { EPLAN_DEVICE_LIST, INSTRUMENT_LIST_REV_D, SOLIDWORKS_BOM, TIA_PLC_TAGS } from '@/server/db/seed/fictitious/exports';
import type { Viewer } from '@/server/viewer';
import { onKeystoneTeams } from '@/test/team';
import { testDatabase, type TestDatabase } from '@/test/db';

const state: { viewer: Viewer | null } = { viewer: null };
vi.mock('next/cache', () => ({ revalidatePath: () => undefined }));
vi.mock('@/server/session', () => ({ getViewer: async () => state.viewer! }));

const { applyListImportAction, discardListImportAction, saveImportToolAction, stageListImportAction } = await import('./actions');
const { syncVaultAction } = await import('@/features/drawings/actions');
const { disciplineImports } = await import('@/server/dal/imports');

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
const staged = async (doc: string) => (await t.db.select().from(engImports).where(and(eq(engImports.documentNumber, doc), eq(engImports.status, 'staged'))))[0];
const deliverable = async (n: string) => (await t.db.select().from(registerDeliverables).where(eq(registerDeliverables.number, n)))[0];

beforeAll(async () => { t = await testDatabase(); await onKeystoneTeams(t.db); });
afterAll(() => t.close());

describe('the demonstration data set', () => {
  it('shows the plans of the staged lists: instrument list rev D against rev C, PLC table against the P&ID and the device list', async () => {
    const proc = await disciplineImports(t.db, 'HLT-026', 'process');
    const d = proc.find((i) => i.status === 'staged')!;
    expect(d).toMatchObject({ documentNumber: 'LST-INS-026', revision: 'D', previousRevision: 'C' });
    expect(d.delta.counts).toEqual({ new: 3, changed: 1, unchanged: 12, removed: 0 });
    expect(d.detected.map((x) => x.rule)).toEqual(['revision']);
    const auto = (await disciplineImports(t.db, 'HLT-026', 'automation')).find((i) => i.status === 'staged')!;
    expect(auto.detected.map((x) => [x.rule, x.severity])).toEqual([['process-automation', 'blocking'], ['electrical-automation', 'warning']]);
    const [proc$] = await t.handle.pool.query(`select lead_role, engineers, tools from ingenium.disciplines where code = 'process'`).then((r) => r.rows);
    expect(proc$).toEqual({ lead_role: 'Responsable process', engineers: 4, tools: ['AutoCAD P&ID', 'Tableur'] });
  });
});

describe('stage, apply, discard', () => {
  it('only the discipline imports its lists; the revision must be the deliverable’s current one; one staged import per list', async () => {
    await as('pauline.nogues@atrium.example', 'engineer');
    const bom = new File([SOLIDWORKS_BOM], 'bom.csv', { type: 'text/csv' });
    expect(await stageListImportAction(null, form({ project: 'HLT-026', discipline: 'mechanical', tool: 'solidworks-bom', docrev: 'BOM-MEC-026|D', file: bom })))
      .toEqual({ ok: false, error: 'You do not have the right to do this' });
    await as('julien.wagner@atrium.example', 'engineer');
    expect(await stageListImportAction(null, form({ project: 'HLT-026', discipline: 'mechanical', tool: 'tia-tags', docrev: 'BOM-MEC-026|D', file: bom })))
      .toEqual({ ok: false, error: 'Unknown import tool, or not a tool of this discipline' });
    expect(await stageListImportAction(null, form({ project: 'HLT-026', discipline: 'mechanical', tool: 'solidworks-bom', docrev: 'BOM-MEC-026|C', file: bom })))
      .toMatchObject({ ok: false, error: 'The list’s revision is not the deliverable’s current revision: start the new revision first' });
    expect(await stageListImportAction(null, form({ project: 'HLT-026', discipline: 'mechanical', tool: 'solidworks-bom', docrev: 'BOM-MEC-026|D' })))
      .toEqual({ ok: false, error: 'Give a file, or paste its content' });
    expect(await stageListImportAction(null, form({ project: 'HLT-026', discipline: 'mechanical', tool: 'solidworks-bom', docrev: 'BOM-MEC-026|D', file: bom }))).toEqual({ ok: true });
    expect(await stageListImportAction(null, form({ project: 'HLT-026', discipline: 'mechanical', tool: 'solidworks-bom', docrev: 'BOM-MEC-026|D', content: SOLIDWORKS_BOM })))
      .toEqual({ ok: false, error: 'An import of this list is already waiting: apply or discard it first' });
    const imp = await staged('BOM-MEC-026');
    expect(imp).toMatchObject({ fileName: 'bom.csv', revision: 'D', listKind: 'bom' });
    expect(imp.rows).toHaveLength(11);
    // A confidential project outside the team does not exist.
    expect(await stageListImportAction(null, form({ project: 'FTU-052', discipline: 'mechanical', tool: 'solidworks-bom', docrev: 'PID-FTU-052|A', content: SOLIDWORKS_BOM })))
      .toEqual({ ok: false, error: 'Project not found' });
  });
  it('applies the BOM once: the frozen deliverable stays, the check is opened once, the change recorded, the import immutable', async () => {
    const imp = await staged('BOM-MEC-026');
    await as('pauline.nogues@atrium.example', 'engineer');
    expect(await applyListImportAction(null, form({ project: 'HLT-026', id: imp.id }))).toEqual({ ok: false, error: 'You do not have the right to do this' });
    await as('julien.wagner@atrium.example', 'engineer');
    expect(await applyListImportAction(null, form({ project: 'HLT-026', id: imp.id, consumers: ['electrical'] }))).toEqual({ ok: true });
    const [done] = await t.db.select().from(engImports).where(eq(engImports.id, imp.id));
    expect(done).toMatchObject({ status: 'applied', frozen: false, consumers: ['electrical'], closedByName: 'Julien Wagner' });
    expect(done.counts).toMatchObject({ new: 11, checks: 1 });
    const [k] = await t.db.select().from(registerChecks).where(and(eq(registerChecks.projectCode, 'HLT-026'), eq(registerChecks.number, done.openedChecks![0])));
    expect(k).toMatchObject({ ruleCode: 'process-mechanical', owner: 'mechanical', status: 'open', title: 'Équipements du P&ID absents de la nomenclature rév. D : M-310' });
    const [input] = await t.db.select().from(registerInputs).where(and(eq(registerInputs.consumer, 'electrical'), eq(registerInputs.documentNumber, 'BOM-MEC-026')));
    expect(input).toMatchObject({ revisionInUse: 'D', acknowledgedAt: null });
    expect((await t.db.select().from(registerChanges).where(and(eq(registerChanges.kind, 'list_imported'), eq(registerChanges.objectRef, 'BOM-MEC-026')))).length).toBe(1);
    expect(await applyListImportAction(null, form({ project: 'HLT-026', id: imp.id }))).toEqual({ ok: false, error: 'This import is already closed' });
    await expect(t.handle.pool.query(`update ingenium.eng_imports set file_name = 'x' where id = $1`, [imp.id])).rejects.toThrow(/never changes again/);
    await expect(t.handle.pool.query(`delete from ingenium.eng_imports where id = $1`, [imp.id])).rejects.toThrow(/never deleted/);
    // The same list again: no difference, the open check is not opened twice.
    expect(await stageListImportAction(null, form({ project: 'HLT-026', discipline: 'mechanical', tool: 'solidworks-bom', docrev: 'BOM-MEC-026|D', content: SOLIDWORKS_BOM, name: 'bom.csv' }))).toEqual({ ok: true });
    const again = await staged('BOM-MEC-026');
    expect(await applyListImportAction(null, form({ project: 'HLT-026', id: again.id }))).toEqual({ ok: true });
    expect((await t.db.select().from(engImports).where(eq(engImports.id, again.id)))[0].counts).toMatchObject({ new: 0, unchanged: 11, checks: 0 });
  });
  it('« freeze this revision as input »: the draft PLC table is frozen and given to the electrical discipline; the blocking check opened', async () => {
    await as('helene.sauvage@atrium.example', 'engineer');
    const imp = await staged('VAR-PLC-026');
    expect((await deliverable('VAR-PLC-026')).status).toBe('draft');
    expect(await applyListImportAction(null, form({ project: 'HLT-026', id: imp.id, consumers: ['electrical'] }))).toEqual({ ok: false, error: 'Freeze this revision to give it as an input to other disciplines' });
    expect(await applyListImportAction(null, form({ project: 'HLT-026', id: imp.id, freeze: 'on', consumers: ['electrical'] }))).toEqual({ ok: true });
    expect(await deliverable('VAR-PLC-026')).toMatchObject({ status: 'frozen', revision: 'A' });
    const checks = await t.db.select().from(registerChecks).where(and(eq(registerChecks.projectCode, 'HLT-026'), eq(registerChecks.owner, 'automation'), eq(registerChecks.raisedByName, 'Hélène Sauvage')));
    expect(checks.map((c) => [c.ruleCode, c.severity])).toEqual([['process-automation', 'blocking'], ['electrical-automation', 'warning']]);
    void TIA_PLC_TAGS;
  });
  it('discards a staged list; nothing is written to the register', async () => {
    await as('lea.marchand@atrium.example', 'engineer');
    const imp = await staged('LST-INS-026');
    const before = (await t.db.select().from(registerChecks)).length;
    expect(await discardListImportAction(null, form({ project: 'HLT-026', id: imp.id }))).toEqual({ ok: true });
    expect((await t.db.select().from(engImports).where(eq(engImports.id, imp.id)))[0].status).toBe('discarded');
    expect((await t.db.select().from(registerChecks)).length).toBe(before);
    // A pasted list with refusals is staged with them.
    expect(await stageListImportAction(null, form({ project: 'HLT-026', discipline: 'process', tool: 'autocad-pid', docrev: 'LST-INS-026|D', content: `${INSTRUMENT_LIST_REV_D}??,x\n` }))).toEqual({ ok: true });
    expect((await staged('LST-INS-026')).refusals).toEqual([{ line: 18, key: '??', reason: 'Key outside its format' }]);
    void EPLAN_DEVICE_LIST;
  });
});

describe('administration of the tools', () => {
  it('the administrator edits a mapping; the key field is required; a designer may not', async () => {
    await as('julien.wagner@atrium.example', 'designer');
    expect(await saveImportToolAction(null, form({ code: 'eplan-devices', label: 'EPLAN', col_tag: 'BMK' }))).toEqual({ ok: false, error: 'You do not have the right to do this' });
    await as('marie.lefebvre@atrium.example', 'admin');
    expect(await saveImportToolAction(null, form({ code: 'eplan-devices', label: 'EPLAN', col_description: 'Texte' }))).toEqual({ ok: false, error: 'Each field maps one column at most, and the key field is required' });
    expect(await saveImportToolAction(null, form({ code: 'eplan-devices', label: 'EPLAN Electric P8 — appareils', col_tag: 'BMK', col_address: 'Adresse' }))).toEqual({ ok: true });
    const maps = await t.db.select().from(columnMappings).where(eq(columnMappings.toolCode, 'eplan-devices'));
    expect(maps.map((m) => [m.targetField, m.sourceColumn]).sort()).toEqual([['address', 'Adresse'], ['tag', 'BMK']]);
  });
});

describe('drawings', () => {
  it('the demonstration: switched over, the simulated vault read once (one new drawing, two revised, one absent)', async () => {
    const rows = await t.db.select().from(drawings);
    expect(rows.length).toBe(15);
    expect(rows.find((d) => d.number === 'PLA-HLT-0110')).toMatchObject({ revision: 'D', state: 'under_review', source: 'pdm_simulation', inVault: true });
    expect(rows.find((d) => d.number === 'PLA-HLT-0140')).toMatchObject({ inVault: false });
    const [sync] = await t.db.select().from(pdmSyncs);
    expect(sync).toMatchObject({ mode: 'simulation', outcome: 'ok', created: 1, updated: 2, absent: 1, drawingsInVault: 14 });
    const hist = await t.db.select().from(drawingRevisions).where(eq(drawingRevisions.drawingId, rows.find((d) => d.number === 'PLA-HLT-0110')!.id));
    expect(hist.map((h) => h.revision).sort()).toEqual(['A', 'B', 'C', 'D']);
    await expect(t.handle.pool.query(`delete from ingenium.drawings where number = 'PLA-HLT-0140'`)).rejects.toThrow();
    await expect(t.handle.pool.query(`update ingenium.drawing_revisions set revision = 'Z'`)).rejects.toThrow(/never changes/);
  });
  it('« Synchronise the vault »: a designer may, a reader may not; nothing changes twice; the journal is append-only', async () => {
    await as('romain.aubert@atrium.example', 'reader');
    expect(await syncVaultAction()).toEqual({ ok: false, error: 'You do not have the right to do this' });
    await as('julien.wagner@atrium.example', 'designer');
    expect(await syncVaultAction()).toEqual({ ok: true });
    const syncs = await t.db.select().from(pdmSyncs);
    expect(syncs.length).toBe(2);
    expect(syncs.find((s) => s.requestedByName === 'Julien Wagner')).toMatchObject({ created: 0, updated: 0, absent: 0 });
    await expect(t.handle.pool.query(`delete from ingenium.pdm_syncs`)).rejects.toThrow(/append-only/);
  });
  it('on a production database Keystone holds the drawings: no synchronisation; dry run, then applied once', async () => {
    const p = await testDatabase({ seed: 'production' });
    const { syncKeystone } = await import('@/server/integrations/keystone/sync');
    const { transferDrawings } = await import('@/server/integrations/keystone/drawings');
    const { syncVault } = await import('@/server/integrations/pdm/vault');
    await syncKeystone(p.db, { mode: 'simulation' });
    const mirrored = await p.db.select().from(drawings);
    expect(mirrored.length).toBe(14);
    expect(mirrored.every((d) => d.source === 'simulation' && d.importedAt === null)).toBe(true);
    expect(await syncVault(p.db, { mode: 'simulation', today: '2026-11-24' })).toMatchObject({ ok: false, error: 'Held in Keystone until the drawings’ switch-over: Keystone’s PDM mirror is the source' });
    const actor = { userId: null, name: 'Admin', role: 'admin' };
    expect(await transferDrawings(p.db, { mode: 'simulation', apply: false, today: '2026-11-24', actor })).toMatchObject({ ok: true, plan: { counts: { refused: 0, plan: 14, revision: 4 } } });
    expect((await transferDrawings(p.db, { mode: 'simulation', apply: true, today: '2026-11-24', actor })).ok).toBe(true);
    expect((await p.db.select().from(transferRuns).where(eq(transferRuns.object, 'drawings'))).map((r) => r.mode).sort()).toEqual(['applied', 'dry_run']);
    await syncKeystone(p.db, { mode: 'simulation' });
    expect((await p.db.select().from(drawings)).every((d) => d.importedAt !== null)).toBe(true);
    expect(await syncVault(p.db, { mode: 'simulation', today: '2026-11-24' })).toMatchObject({ ok: true, created: 1, updated: 2, absent: 1 });
    await p.close();
  });
});
