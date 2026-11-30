import 'server-only';
// The PDM / 3DEXPERIENCE connector (lot 2c; ING-09). Once the drawings are switched over from Keystone, it is the only writer of
// the drawings mirror: a synchronisation reads the vault, creates the new drawings, updates the revised ones (their history gains
// the new revision), marks absent the ones that left the vault (never deleted) and journals the run (pdm_syncs, append-only).
// INGENIUM_PDM=simulation reads the simulated vault (./vault-demo.ts) — shown as simulated everywhere — until the IT department
// validates the real connector (SolidWorks PDM or 3DEXPERIENCE, R-035 of Keystone): no data leaves the internal server (Norma § 9).
import { desc, eq, inArray } from 'drizzle-orm';
import { DRAWING_REFUSALS, planVaultSync, type DrawingFileFormat, type DrawingState, type MirrorDrawing, type PdmMode, type VaultDrawing } from '@/domain/drawings';
import { writeAudit } from '@/server/db/helpers';
import { drawingRevisions, drawings, pdmSyncs } from '@/server/db/schema';
import type { DB, Tx } from '@/server/db/types';
import { switchoverOf } from '../keystone/register';
import { simulatedVault } from './vault-demo';

export interface VaultSyncResult { ok: boolean; error?: string; created?: number; updated?: number; absent?: number; inVault?: number }

/** Reads the vault (the simulation only, for now). */
export async function readVault(mode: Exclude<PdmMode, 'off'>, today: string): Promise<VaultDrawing[]> {
  if (mode === 'simulation') return simulatedVault(today);
  throw new Error('No real PDM connector yet');
}

/** One synchronisation of the drawings mirror with the vault, in the caller's transaction (the seed uses it too). */
export async function syncVaultTx(tx: Tx, opts: { vault: VaultDrawing[]; mode: Exclude<PdmMode, 'off'>; at: Date; requestedBy?: { userId: string | null; name: string; role: string | null } | null }): Promise<VaultSyncResult> {
  const source = opts.mode === 'simulation' ? 'pdm_simulation' : 'pdm';
  const rows = await tx.select().from(drawings).for('update');
  const mirror: MirrorDrawing[] = rows.map((d) => ({
    number: d.number, title: d.title, projectCode: d.projectCode, partRef: d.partRef, revision: d.revision, state: d.state as DrawingState, vaultPath: d.vaultPath,
    checkedInByName: d.checkedInByName, checkedInOn: d.checkedInOn, ecoNumber: d.ecoNumber, formats: d.formats as DrawingFileFormat[], pdmId: d.pdmId, inVault: d.inVault,
  }));
  const plan = planVaultSync(mirror, opts.vault);
  const { at } = opts;
  for (const v of plan.created) {
    const [row] = await tx.insert(drawings).values({ ...v, inVault: true, source, syncedAt: at, createdAt: at, updatedAt: at }).returning({ id: drawings.id });
    await tx.insert(drawingRevisions).values({ drawingId: row.id, revision: v.revision, state: v.state, checkedInOn: v.checkedInOn, ecoNumber: v.ecoNumber, recordedAt: at });
  }
  for (const u of plan.updated) {
    const cur = rows.find((r) => r.number === u.drawing.number)!;
    await tx.update(drawings).set({ ...u.drawing, inVault: true, source, syncedAt: at, updatedAt: at }).where(eq(drawings.id, cur.id));
    if (u.revised) await tx.insert(drawingRevisions).values({ drawingId: cur.id, revision: u.drawing.revision, state: u.drawing.state, checkedInOn: u.drawing.checkedInOn, ecoNumber: u.drawing.ecoNumber, recordedAt: at });
  }
  const back = plan.back.filter((n) => !plan.updated.some((u) => u.drawing.number === n));
  if (back.length) await tx.update(drawings).set({ inVault: true, source, syncedAt: at, updatedAt: at }).where(inArray(drawings.number, back));
  if (plan.absent.length) await tx.update(drawings).set({ inVault: false, source, syncedAt: at, updatedAt: at }).where(inArray(drawings.number, plan.absent));
  const counts = { created: plan.created.length, updated: plan.updated.length, absent: plan.absent.length };
  const [run] = await tx.insert(pdmSyncs).values({
    mode: opts.mode, outcome: 'ok', startedAt: at, finishedAt: new Date(Math.max(Date.now(), at.getTime())), drawingsInVault: opts.vault.length, ...counts,
    message: opts.mode === 'simulation' ? 'Simulated PDM vault (until the IT department validates the connector)' : null,
    requestedByName: opts.requestedBy?.name ?? null, requestedByUserId: opts.requestedBy?.userId ?? null,
  }).returning({ id: pdmSyncs.id });
  if (opts.requestedBy)
    await writeAudit(tx, {
      occurredAt: at, actorName: opts.requestedBy.name, actorUserId: opts.requestedBy.userId, actorRole: opts.requestedBy.role, objectRef: 'PDM vault', area: 'Connectors',
      change: `vault synchronised (${opts.mode}): ${counts.created} new, ${counts.updated} updated, ${counts.absent} absent`, entityType: 'pdm_sync', entityId: run.id, after: counts,
    });
  return { ok: true, ...counts, inVault: opts.vault.length };
}

/** « Synchronise the vault » and the hourly job: refused while Keystone holds the drawings or with INGENIUM_PDM=off. */
export async function syncVault(db: DB, opts: { mode: PdmMode; today: string; now?: Date; requestedBy?: { userId: string | null; name: string; role: string | null } | null }): Promise<VaultSyncResult> {
  if (opts.mode === 'off') return { ok: false, error: DRAWING_REFUSALS.off };
  if (!(await switchoverOf(db, 'drawings'))) return { ok: false, error: DRAWING_REFUSALS.held };
  const at = opts.now ?? new Date();
  let vault: VaultDrawing[];
  try {
    vault = await readVault(opts.mode, opts.today);
  } catch {
    await db.insert(pdmSyncs).values({ mode: opts.mode, outcome: 'unavailable', startedAt: at, finishedAt: at, drawingsInVault: 0, created: 0, updated: 0, absent: 0, message: 'PDM vault unavailable', requestedByName: opts.requestedBy?.name ?? null, requestedByUserId: opts.requestedBy?.userId ?? null });
    return { ok: false, error: 'PDM vault unavailable' };
  }
  return db.transaction((tx) => syncVaultTx(tx, { vault, mode: opts.mode as Exclude<PdmMode, 'off'>, at, requestedBy: opts.requestedBy }));
}

/** The last synchronisations (screen and activity). */
export async function lastVaultSyncs(q: DB | Tx, limit = 10) {
  return q.select().from(pdmSyncs).orderBy(desc(pdmSyncs.startedAt)).limit(limit);
}
