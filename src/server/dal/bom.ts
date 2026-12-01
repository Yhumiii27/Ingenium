import 'server-only';
// Reads of the engineering BOM (delivery 3). A project's BOM is read only for a project of the viewer's scope (the caller passes a
// project read by projectInScope: outside the scope the page is a 404 before anything is read). The gap with the BOM sold in
// Modulus, the comparison of revisions and the tree are computed on read (src/domain/bom.ts), never stored.
import { asc, eq, inArray } from 'drizzle-orm';
import { cache } from 'react';
import {
  bomGap, bomTree, compareBom, soldBomByEquipment, type BomLineOrigin, type BomRevisionState, type BomScope, type BomSource, type GapLine,
} from '@/domain/bom';
import type { PartStatus } from '@/domain/parts';
import { getConfig } from '@/server/config';
import { getDb } from '@/server/db/client';
import { bomLines, bomRevisions, equipmentMirror, parts } from '@/server/db/schema';
import type { DB, Tx } from '@/server/db/types';
import { switchoverOf } from '@/server/integrations/keystone/register';
import { soldBomOf, type SoldBomSource } from '@/server/integrations/modulus/sold-bom';

type Q = DB | Tx;

export interface BomLineView {
  id: string; partRef: string; partName: string | null; partStatus: PartStatus | null; parentRef: string | null; quantity: number; scope: BomScope;
  activityCode: string | null; note: string | null; position: number; origin: BomLineOrigin; rowVersion: number;
}
export interface BomRevisionView {
  id: string; revision: string; state: BomRevisionState; seededFrom: string | null; seededVersion: number | null; releasedAt: Date | null; releasedByName: string | null;
  note: string | null; source: BomSource; rowVersion: number; createdAt: Date; lines: BomLineView[];
}
export interface EquipmentBom {
  /** Equipment of the project (EQ-01), null = common to the project. */
  ref: string | null; label: string | null; machineTypeCode: string | null; quantity: number; catalogueCode: string | null;
  revisions: BomRevisionView[];
  /** The working revision, else the last released one. */
  current: BomRevisionView | null;
  sold: { configurationRef: string; version: number; line: number; machineCode: string; lines: { article: string; designation: string | null; quantity: number }[] } | null;
  gap: GapLine[];
  /** Comparison of the current revision with the one before it. */
  diff: ReturnType<typeof compareBom>;
  tree: { line: BomLineView; depth: number }[];
}

/** The raw revisions and lines of some projects (one query per table). */
export async function bomRows(q: Q, codes: readonly string[]) {
  if (!codes.length) return { revisions: [] as (typeof bomRevisions.$inferSelect)[], lines: [] as (typeof bomLines.$inferSelect)[] };
  const revisions = await q.select().from(bomRevisions).where(inArray(bomRevisions.projectCode, [...codes])).orderBy(asc(bomRevisions.projectCode), asc(bomRevisions.createdAt));
  const ids = revisions.map((r) => r.id);
  const lines = ids.length ? await q.select().from(bomLines).where(inArray(bomLines.revisionId, ids)).orderBy(asc(bomLines.position)) : [];
  return { revisions, lines };
}

const ORDER: Record<BomRevisionState, number> = { working: 0, released: 1, superseded: 2 };

export const projectBom = cache(async (code: string) => {
  const db = await getDb();
  const [held, partsHeld, equipments, { revisions, lines }, catalogue, sold] = await Promise.all([
    switchoverOf(db, 'bom'), switchoverOf(db, 'parts'),
    db.select().from(equipmentMirror).where(eq(equipmentMirror.projectCode, code)).orderBy(asc(equipmentMirror.position), asc(equipmentMirror.ref)),
    bomRows(db, [code]), db.select({ ref: parts.ref, name: parts.name, status: parts.status }).from(parts), soldBomOf(db, code, getConfig().connectors.modulus),
  ]);
  const partOf = new Map(catalogue.map((p) => [p.ref, p]));
  const soldBy = soldBomByEquipment(equipments.map((e) => ({ ref: e.ref, catalogueCode: e.catalogueCode, position: e.position, quantity: e.quantity })), sold.rows);
  const revs = revisions.map((r): BomRevisionView => ({
    id: r.id, revision: r.revision, state: r.state as BomRevisionState, seededFrom: r.seededFrom, seededVersion: r.seededVersion, releasedAt: r.releasedAt,
    releasedByName: r.releasedByName, note: r.note, source: r.source as BomSource, rowVersion: r.rowVersion, createdAt: r.createdAt,
    lines: lines.filter((l) => l.revisionId === r.id).map((l) => ({
      id: l.id, partRef: l.partRef, partName: partOf.get(l.partRef)?.name ?? null, partStatus: (partOf.get(l.partRef)?.status as PartStatus | undefined) ?? null,
      parentRef: l.parentRef, quantity: Number(l.quantity), scope: l.scope as BomScope, activityCode: l.activityCode, note: l.note, position: l.position,
      origin: l.origin as BomLineOrigin, rowVersion: l.rowVersion,
    })),
  }));
  const groups: { ref: string | null; label: string | null; machineTypeCode: string | null; quantity: number; catalogueCode: string | null }[] = [
    ...equipments.map((e) => ({ ref: e.ref, label: e.label, machineTypeCode: e.machineTypeCode, quantity: e.quantity, catalogueCode: e.catalogueCode })),
  ];
  // Lines common to the project (no equipment), and a revision of an equipment Keystone no longer publishes, keep their group.
  for (const r of revisions)
    if (!groups.some((g) => g.ref === r.equipmentRef)) groups.push({ ref: r.equipmentRef, label: null, machineTypeCode: null, quantity: 1, catalogueCode: null });
  const sortKey = (g: { ref: string | null }) => (g.ref === null ? 'zzz' : g.ref);
  const eq$ = groups.sort((a, b) => (equipments.findIndex((e) => e.ref === a.ref) + 1 || 999) - (equipments.findIndex((e) => e.ref === b.ref) + 1 || 999) || sortKey(a).localeCompare(sortKey(b)))
    .map((g): EquipmentBom => {
      const own = revs.filter((r) => revisions.find((x) => x.id === r.id)!.equipmentRef === g.ref).sort((a, b) => ORDER[a.state] - ORDER[b.state] || b.createdAt.getTime() - a.createdAt.getTime());
      const current = own.find((r) => r.state === 'working') ?? own.find((r) => r.state === 'released') ?? null;
      const previous = current ? own.filter((r) => r.state !== 'working' && r.id !== current.id).sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0] ?? null : null;
      const s = g.ref ? soldBy.get(g.ref) ?? null : null;
      return {
        ...g, revisions: own, current, sold: s,
        gap: s && current ? bomGap(s.lines, current.lines) : [],
        diff: current && previous ? compareBom(previous.lines, current.lines) : [],
        tree: current ? bomTree(current.lines) : [],
      };
    });
  return { held: !!held, partsHeld: !!partsHeld, equipments: eq$, soldSource: sold.source as SoldBomSource, soldConfigurations: [...new Set(sold.rows.filter((r) => r.inForce).map((r) => `${r.configurationRef} v${r.version}`))] };
});

export type ProjectBom = Awaited<ReturnType<typeof projectBom>>;
