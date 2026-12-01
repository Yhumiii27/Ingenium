import 'server-only';
// Reads of the drawings mirror (lot 2c). A drawing of a project confidential in Keystone is read only by its team and by Keystone's
// portfolio director (ING-29, ING-29 ter: `hiddenProjectCodes`): the
// confidential projects the viewer may not see are left out in SQL, like every read of a project (projectVisibility). A
// standard drawing (no project) is seen by every role.
import { and, asc, desc, inArray, isNull, notInArray, or } from 'drizzle-orm';
import type { DrawingFileFormat, DrawingSource, DrawingState } from '@/domain/drawings';
import { getDb } from '@/server/db/client';
import { drawingRevisions, drawings, parts as partsTable } from '@/server/db/schema';
import { hiddenProjectCodes } from '@/server/dal/projects';
import { switchoverOf } from '@/server/integrations/keystone/register';
import { lastVaultSyncs } from '@/server/integrations/pdm/vault';
import type { Viewer } from '@/server/viewer';

export interface DrawingRow {
  id: string; number: string; title: string; projectCode: string | null; partRef: string | null; partName: string | null; revision: string; state: DrawingState;
  vaultPath: string; checkedInByName: string; checkedInOn: string; ecoNumber: string | null; formats: DrawingFileFormat[]; pdmId: string | null; inVault: boolean;
  source: DrawingSource; syncedAt: Date; history: { revision: string; state: DrawingState; checkedInOn: string | null; ecoNumber: string | null }[];
}

export async function drawingsOf(viewer: Viewer) {
  const db = await getDb();
  const hidden = await hiddenProjectCodes(viewer);
  const visible = hidden.length ? or(isNull(drawings.projectCode), notInArray(drawings.projectCode, hidden)) : undefined;
  const [rows, sw, syncs, parts] = await Promise.all([
    db.select().from(drawings).where(visible).orderBy(asc(drawings.number)),
    switchoverOf(db, 'drawings'), lastVaultSyncs(db, 1), db.select({ ref: partsTable.ref, name: partsTable.name }).from(partsTable),
  ]);
  const ids = rows.map((r) => r.id);
  const revs = ids.length ? await db.select().from(drawingRevisions).where(and(inArray(drawingRevisions.drawingId, ids))).orderBy(desc(drawingRevisions.recordedAt), desc(drawingRevisions.revision)) : [];
  const partName = new Map(parts.map((p) => [p.ref, p.name]));
  return {
    held: !!sw, switchedAt: sw?.switchedAt ?? null, lastSync: syncs[0] ?? null,
    drawings: rows.map((d): DrawingRow => ({
      id: d.id, number: d.number, title: d.title, projectCode: d.projectCode, partRef: d.partRef, partName: d.partRef ? partName.get(d.partRef) ?? null : null,
      revision: d.revision, state: d.state as DrawingState, vaultPath: d.vaultPath, checkedInByName: d.checkedInByName, checkedInOn: d.checkedInOn, ecoNumber: d.ecoNumber,
      formats: d.formats as DrawingFileFormat[], pdmId: d.pdmId, inVault: d.inVault, source: d.source as DrawingSource, syncedAt: d.syncedAt,
      history: revs.filter((r) => r.drawingId === d.id && !(r.revision === d.revision && r.state === d.state))
        .map((r) => ({ revision: r.revision, state: r.state as DrawingState, checkedInOn: r.checkedInOn, ecoNumber: r.ecoNumber })),
    })),
  };
}
