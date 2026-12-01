import 'server-only';
// Reads of the technical reference (delivery 3). The parts themselves belong to no project and are read by every role; what links
// them to a project — the BOM lines, the P&ID tags, the drawings of a project — is read only for the projects of the viewer's
// scope (a project confidential in Keystone, ING-29: its team and Keystone's portfolio director only, `hiddenProjectCodes`).
// Validation gaps, structures, where-used and tasks are computed on read (src/domain/parts.ts), never stored.
import { asc, desc, eq, inArray, or } from 'drizzle-orm';
import { cache } from 'react';
import {
  parentsOf, structureTree, validationGaps, type AssemblyLink, type EquivalentKind, type MakeBuy, type PartStatus, type PartType, type PartUnit,
  type ValidationGap, type WearSpare,
} from '@/domain/parts';
import type { DB, Tx } from '@/server/db/types';
import { getDb } from '@/server/db/client';
import { assemblyLinks, bomLines, bomRevisions, drawings, ecrRequests, partEquivalents, partRevisions, parts, pidTags } from '@/server/db/schema';
import { hiddenProjectCodes } from '@/server/dal/projects';
import { switchoverOf } from '@/server/integrations/keystone/register';
import type { Viewer } from '@/server/viewer';

type Q = DB | Tx;
type PartRow = typeof parts.$inferSelect;

export interface PartView {
  ref: string; name: string; revision: string | null; status: PartStatus; partType: PartType; makeBuy: MakeBuy; unit: PartUnit; family: string | null;
  hsCode: string | null; hsNotApplicable: boolean; exportRestriction: string | null; exportReviewed: boolean; manufacturerName: string | null; manufacturerRef: string | null;
  leadWeeks: number | null; wearSpare: WearSpare | null; material: string | null; massKg: number | null; technicalNote: string | null;
  validatedAt: Date | null; validatedByName: string | null; retiredByEco: string | null; createdByName: string | null; createdByEmail: string | null;
  source: string; held: boolean; rowVersion: number; updatedAt: Date; gaps: ValidationGap[];
}

export const partView = (p: PartRow, held: boolean): PartView => {
  const v = {
    ref: p.ref, name: p.name, revision: p.revision, status: p.status as PartStatus, partType: p.partType as PartType, makeBuy: p.makeBuy as MakeBuy, unit: p.unit as PartUnit,
    family: p.family, hsCode: p.hsCode, hsNotApplicable: p.hsNotApplicable, exportRestriction: p.exportRestriction, exportReviewed: p.exportReviewed,
    manufacturerName: p.manufacturerName, manufacturerRef: p.manufacturerRef, leadWeeks: p.leadWeeks, wearSpare: p.wearSpare as WearSpare | null, material: p.material,
    massKg: p.massKg, technicalNote: p.technicalNote, validatedAt: p.validatedAt, validatedByName: p.validatedByName, retiredByEco: p.retiredByEco,
    createdByName: p.createdByName, createdByEmail: p.createdByEmail, source: p.source, held, rowVersion: p.rowVersion, updatedAt: p.updatedAt,
  };
  return { ...v, gaps: validationGaps(v) };
};

/** Every part (by reference) and whether Ingenium holds the reference. */
export async function allParts(q: Q): Promise<{ held: boolean; parts: PartView[] }> {
  const [rows, sw] = await Promise.all([q.select().from(parts).orderBy(asc(parts.ref)), switchoverOf(q, 'parts')]);
  return { held: !!sw, parts: rows.map((p) => partView(p, !!sw)) };
}

/** Every structure link. */
export async function allLinks(q: Q): Promise<(AssemblyLink & { note: string | null; rowVersion: number })[]> {
  const rows = await q.select().from(assemblyLinks).orderBy(asc(assemblyLinks.parentRef), asc(assemblyLinks.position));
  return rows.map((l) => ({ parentRef: l.parentRef, childRef: l.childRef, quantity: Number(l.quantity), position: l.position, note: l.note, rowVersion: l.rowVersion }));
}

export const partsCatalogue = cache(async () => {
  const db = await getDb();
  const [{ held, parts: list }, links, sw] = await Promise.all([allParts(db), allLinks(db), switchoverOf(db, 'parts')]);
  return { held, switchedAt: sw?.switchedAt ?? null, parts: list, links };
});

/** The sheet of one part: data, history, equivalents, structure, where-used (scope of the viewer), drawings, P&ID tags, ECR. */
export async function partSheet(viewer: Viewer, ref: string) {
  const db = await getDb();
  const [part] = await db.select().from(parts).where(eq(parts.ref, ref));
  if (!part) return null;
  const hidden = new Set(await hiddenProjectCodes(viewer));
  const [sw, history, equivalents, links, lines, dwgs, tags, ecrs, names] = await Promise.all([
    switchoverOf(db, 'parts'),
    db.select().from(partRevisions).where(eq(partRevisions.partRef, ref)).orderBy(desc(partRevisions.occurredAt)),
    db.select().from(partEquivalents).where(or(eq(partEquivalents.partRef, ref), eq(partEquivalents.equivalentRef, ref))),
    allLinks(db),
    db.select({ projectCode: bomRevisions.projectCode, equipmentRef: bomRevisions.equipmentRef, revision: bomRevisions.revision, state: bomRevisions.state, quantity: bomLines.quantity })
      .from(bomLines).innerJoin(bomRevisions, eq(bomRevisions.id, bomLines.revisionId)).where(eq(bomLines.partRef, ref)),
    db.select().from(drawings).where(eq(drawings.partRef, ref)).orderBy(asc(drawings.number)),
    db.select({ projectCode: pidTags.projectCode, tag: pidTags.tag }).from(pidTags).where(eq(pidTags.partRef, ref)),
    db.select().from(ecrRequests).where(eq(ecrRequests.partRef, ref)).orderBy(desc(ecrRequests.createdAt)),
    db.select({ ref: parts.ref, name: parts.name, status: parts.status }).from(parts),
  ]);
  const nameOf = new Map(names.map((n) => [n.ref, { name: n.name, status: n.status as PartStatus }]));
  const visible = (code: string | null) => !code || !hidden.has(code);
  return {
    held: !!sw,
    part: partView(part, !!sw),
    history: history.map((h) => ({ revision: h.revision, status: h.status as PartStatus, change: h.change, byName: h.byName, occurredAt: h.occurredAt })),
    equivalents: equivalents.map((e) => {
      const other = e.partRef === ref ? e.equivalentRef : e.partRef;
      return { ref: other, name: nameOf.get(other)?.name ?? null, status: nameOf.get(other)?.status ?? null, kind: e.kind as EquivalentKind, outgoing: e.partRef === ref, note: e.note };
    }),
    tree: structureTree(links, ref).map((n) => ({ ...n, name: nameOf.get(n.ref)?.name ?? null, status: nameOf.get(n.ref)?.status ?? null })),
    children: links.filter((l) => l.parentRef === ref),
    parents: parentsOf(links, ref).map((l) => ({ ...l, name: nameOf.get(l.parentRef)?.name ?? null })),
    whereUsed: lines.filter((l) => visible(l.projectCode)).map((l) => ({ ...l, quantity: Number(l.quantity) })),
    drawings: dwgs.filter((d) => visible(d.projectCode)).map((d) => ({ number: d.number, title: d.title, revision: d.revision, state: d.state, projectCode: d.projectCode })),
    tags: tags.filter((x) => visible(x.projectCode)),
    ecrs: ecrs.filter((e) => visible(e.projectCode)),
  };
}

/** The change requests sent to Vigie (newest first), outside the confidential projects the viewer may not see. */
export async function ecrRequestsOf(viewer: Viewer) {
  const db = await getDb();
  const hidden = new Set(await hiddenProjectCodes(viewer));
  const rows = await db.select().from(ecrRequests).orderBy(desc(ecrRequests.createdAt)).limit(200);
  const refs = [...new Set(rows.map((r) => r.partRef))];
  const names = refs.length ? await db.select({ ref: parts.ref, name: parts.name }).from(parts).where(inArray(parts.ref, refs)) : [];
  const nameOf = new Map(names.map((n) => [n.ref, n.name]));
  return rows.filter((r) => !r.projectCode || !hidden.has(r.projectCode)).map((r) => ({ ...r, partName: nameOf.get(r.partRef) ?? null }));
}
