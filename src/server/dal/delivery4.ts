import 'server-only';
// Reads of delivery 4 (engineering pack, interfaces, CE files, design reviews). A project's objects are read only for a project of
// the viewer's scope (the pages pass a ProjectRow from projectInScope: outside the scope the page is a 404 before anything is
// read). Completeness, lateness and readiness are computed on read by the pure rules of src/domain/.
import { and, asc, eq, inArray } from 'drizzle-orm';
import { ceReadiness, type CeItem, type CeItemStatus, type CeKind, type CeReadiness } from '@/domain/ce';
import type { InterfaceSide, InterfaceStatus } from '@/domain/interfaces';
import {
  packCompleteness, packPieces, projectPackStandard, type PackCompleteness, type PackFamily, type PackPiece, type PackStandardRow,
} from '@/domain/pack';
import type { FindingSeverity, FindingStatus, ReviewKind, ReviewStatus } from '@/domain/reviews';
import type { DisciplineCode } from '@/domain/vocab';
import { registerRows } from '@/server/dal/register';
import {
  ceFileItems, ceFiles, ceRequirements, designReviews, interfacePoints, interfaces, packDocumentTypes, packEquipments, packTemplates, reviewFindings, reviewParticipants,
} from '@/server/db/schema';
import type { DB, Tx } from '@/server/db/types';
import { switchoverOf } from '@/server/integrations/keystone/register';

type Q = DB | Tx;

// ── Pack ──────────────────────────────────────────────────────────────────────────────────────────────────────────

export interface PackTemplate { machineType: string; rows: PackStandardRow[]; source: string }
export interface ProjectPack {
  equipments: { id: string; equipmentRef: string; machineType: string; position: number; known: boolean }[];
  standard: PackStandardRow[];
  pieces: PackPiece[];
  completeness: PackCompleteness;
}

export async function packTemplatesOf(q: Q): Promise<PackTemplate[]> {
  const rows = await q.select().from(packTemplates).orderBy(asc(packTemplates.machineType));
  const out = new Map<string, PackTemplate>();
  for (const r of rows) {
    const t = out.get(r.machineType) ?? { machineType: r.machineType, rows: [], source: r.source };
    t.rows.push({ family: r.family as PackFamily, weight: r.weight, minExpected: r.minExpected });
    out.set(r.machineType, t);
  }
  return [...out.values()];
}

export async function packMappingOf(q: Q): Promise<Record<string, PackFamily>> {
  return Object.fromEntries((await q.select().from(packDocumentTypes).orderBy(asc(packDocumentTypes.codexType))).map((r) => [r.codexType, r.family as PackFamily]));
}

/** The packs of some projects, by code (a project without equipment has an empty standard and nothing measured). */
export async function packsOf(q: Q, codes: readonly string[]): Promise<Map<string, ProjectPack>> {
  const out = new Map<string, ProjectPack>();
  if (!codes.length) return out;
  const [templates, mapping, equipments, reg] = await Promise.all([
    packTemplatesOf(q), packMappingOf(q),
    q.select().from(packEquipments).where(inArray(packEquipments.projectCode, [...codes])).orderBy(asc(packEquipments.position), asc(packEquipments.equipmentRef)),
    registerRows(q, codes),
  ]);
  const byType = new Map(templates.map((t) => [t.machineType, t.rows]));
  for (const code of codes) {
    const eqs = equipments.filter((e) => e.projectCode === code);
    const standard = projectPackStandard(eqs.map((e) => byType.get(e.machineType) ?? []));
    const pieces = packPieces(reg.deliverables.filter((d) => d.projectCode === code), mapping);
    out.set(code, {
      equipments: eqs.map((e) => ({ id: e.id, equipmentRef: e.equipmentRef, machineType: e.machineType, position: e.position, known: byType.has(e.machineType) })),
      standard, pieces, completeness: packCompleteness(standard, pieces),
    });
  }
  return out;
}

export async function projectPack(q: Q, code: string) {
  const [packs, sw, templates, mapping] = await Promise.all([packsOf(q, [code]), switchoverOf(q, 'pack'), packTemplatesOf(q), packMappingOf(q)]);
  return { ...packs.get(code)!, held: !!sw, switchedAt: sw?.switchedAt ?? null, templates, mapping };
}

// ── Interfaces ────────────────────────────────────────────────────────────────────────────────────────────────────

export interface InterfaceRow {
  id: string; number: string; title: string; side: InterfaceSide; otherParty: string; dataExpected: string; neededBy: string; receivedOn: string | null;
  status: InterfaceStatus; ownerName: string; ownerEmail: string | null; equipmentRef: string | null; deliverables: string[]; reason: string | null; rowVersion: number;
  points: { id: string; text: string; raisedOn: string; raisedByName: string; answer: string | null; closedOn: string | null; closedByName: string | null }[];
  openPoints: number;
}

export async function interfacesOf(q: Q, codes: readonly string[]): Promise<Map<string, InterfaceRow[]>> {
  const out = new Map<string, InterfaceRow[]>(codes.map((c) => [c, []]));
  if (!codes.length) return out;
  const rows = await q.select().from(interfaces).where(inArray(interfaces.projectCode, [...codes])).orderBy(asc(interfaces.number));
  const points = rows.length ? await q.select().from(interfacePoints).where(inArray(interfacePoints.interfaceId, rows.map((r) => r.id))).orderBy(asc(interfacePoints.raisedOn), asc(interfacePoints.createdAt)) : [];
  for (const r of rows) {
    const mine = points.filter((p) => p.interfaceId === r.id);
    out.get(r.projectCode)!.push({
      id: r.id, number: r.number, title: r.title, side: r.side as InterfaceSide, otherParty: r.otherParty, dataExpected: r.dataExpected, neededBy: r.neededBy,
      receivedOn: r.receivedOn, status: r.status as InterfaceStatus, ownerName: r.ownerName, ownerEmail: r.ownerEmail, equipmentRef: r.equipmentRef, deliverables: r.deliverables,
      reason: r.reason, rowVersion: r.rowVersion,
      points: mine.map((p) => ({ id: p.id, text: p.text, raisedOn: p.raisedOn, raisedByName: p.raisedByName, answer: p.answer, closedOn: p.closedOn, closedByName: p.closedByName })),
      openPoints: mine.filter((p) => !p.closedOn).length,
    });
  }
  return out;
}

export async function projectInterfaces(q: Q, code: string) {
  const [rows, sw] = await Promise.all([interfacesOf(q, [code]), switchoverOf(q, 'interfaces')]);
  return { rows: rows.get(code)!, held: !!sw, switchedAt: sw?.switchedAt ?? null };
}

// ── CE files ──────────────────────────────────────────────────────────────────────────────────────────────────────

export interface CeRequirementRow { id: string; kind: CeKind; code: string; title: string; position: number; active: boolean; isDefault: boolean }
export interface CeFileRow {
  id: string; equipmentRef: string; regime: string | null; category: string | null; route: string | null; standards: string[]; riskAssessmentRef: string | null;
  instructionsRef: string | null; declarationRef: string | null; declarationSignatory: string | null; declarationOn: string | null; ceMarkingOn: string | null;
  placedOnMarketOn: string | null; rowVersion: number;
  items: (CeItem & { deliverable: string | null; keystoneDeliverable: string | null; note: string | null; updatedByName: string })[];
  readiness: CeReadiness;
}

export async function ceRequirementsOf(q: Q, activeOnly = true): Promise<CeRequirementRow[]> {
  const rows = await q.select().from(ceRequirements).where(activeOnly ? eq(ceRequirements.active, true) : undefined).orderBy(asc(ceRequirements.position));
  return rows.map((r) => ({ id: r.id, kind: r.kind as CeKind, code: r.code, title: r.title, position: r.position, active: r.active, isDefault: r.isDefault }));
}

export async function ceFilesOf(q: Q, codes: readonly string[]): Promise<Map<string, CeFileRow[]>> {
  const out = new Map<string, CeFileRow[]>(codes.map((c) => [c, []]));
  if (!codes.length) return out;
  const [files, reqs] = await Promise.all([
    q.select().from(ceFiles).where(inArray(ceFiles.projectCode, [...codes])).orderBy(asc(ceFiles.equipmentRef)), ceRequirementsOf(q),
  ]);
  const items = files.length ? await q.select().from(ceFileItems).where(inArray(ceFileItems.fileId, files.map((f) => f.id))) : [];
  for (const f of files) {
    const mine = items.filter((i) => i.fileId === f.id).map((i) => ({
      kind: i.kind as CeKind, code: i.code, status: i.status as CeItemStatus, codexRef: i.codexRef, deliverable: i.deliverable, keystoneDeliverable: i.keystoneDeliverable, note: i.note, updatedByName: i.updatedByName,
    }));
    const file = {
      id: f.id, equipmentRef: f.equipmentRef, regime: f.regime, category: f.category, route: f.route, standards: f.standards, riskAssessmentRef: f.riskAssessmentRef,
      instructionsRef: f.instructionsRef, declarationRef: f.declarationRef, declarationSignatory: f.declarationSignatory, declarationOn: f.declarationOn,
      ceMarkingOn: f.ceMarkingOn, placedOnMarketOn: f.placedOnMarketOn, rowVersion: f.rowVersion, items: mine,
    };
    out.get(f.projectCode)!.push({ ...file, readiness: ceReadiness(file as Parameters<typeof ceReadiness>[0], mine, reqs) });
  }
  return out;
}

export async function projectCe(q: Q, code: string) {
  const [files, sw, requirements] = await Promise.all([ceFilesOf(q, [code]), switchoverOf(q, 'ce'), ceRequirementsOf(q)]);
  return { files: files.get(code)!, held: !!sw, switchedAt: sw?.switchedAt ?? null, requirements };
}

// ── Design reviews ────────────────────────────────────────────────────────────────────────────────────────────────

export interface ReviewRow {
  id: string; number: string; kind: ReviewKind; title: string; plannedOn: string; heldOn: string | null; status: ReviewStatus; chairName: string; chairEmail: string | null;
  equipmentRef: string | null; deliverables: string[]; conclusion: string | null; reason: string | null; closedByName: string | null; rowVersion: number;
  participants: { id: string; personName: string; email: string | null; discipline: DisciplineCode | null; roleLabel: string | null; attended: boolean | null }[];
  findings: {
    id: string; number: string; text: string; severity: FindingSeverity; discipline: DisciplineCode | null; ownerName: string; ownerEmail: string | null; dueOn: string | null;
    deliverable: string | null; status: FindingStatus; closingNote: string | null; closedByName: string | null; rowVersion: number;
  }[];
}

export async function reviewsOf(q: Q, codes: readonly string[]): Promise<Map<string, ReviewRow[]>> {
  const out = new Map<string, ReviewRow[]>(codes.map((c) => [c, []]));
  if (!codes.length) return out;
  const reviews = await q.select().from(designReviews).where(inArray(designReviews.projectCode, [...codes])).orderBy(asc(designReviews.plannedOn), asc(designReviews.number));
  const ids = reviews.map((r) => r.id);
  const [people, findings] = ids.length
    ? await Promise.all([
        q.select().from(reviewParticipants).where(inArray(reviewParticipants.reviewId, ids)).orderBy(asc(reviewParticipants.createdAt)),
        q.select().from(reviewFindings).where(inArray(reviewFindings.reviewId, ids)).orderBy(asc(reviewFindings.number)),
      ])
    : [[], []];
  for (const r of reviews)
    out.get(r.projectCode)!.push({
      id: r.id, number: r.number, kind: r.kind as ReviewKind, title: r.title, plannedOn: r.plannedOn, heldOn: r.heldOn, status: r.status as ReviewStatus, chairName: r.chairName,
      chairEmail: r.chairEmail, equipmentRef: r.equipmentRef, deliverables: r.deliverables, conclusion: r.conclusion, reason: r.reason, closedByName: r.closedByName, rowVersion: r.rowVersion,
      participants: people.filter((p) => p.reviewId === r.id).map((p) => ({ id: p.id, personName: p.personName, email: p.email, discipline: p.discipline as DisciplineCode | null, roleLabel: p.roleLabel, attended: p.attended })),
      findings: findings.filter((f) => f.reviewId === r.id).map((f) => ({
        id: f.id, number: f.number, text: f.text, severity: f.severity as FindingSeverity, discipline: f.discipline as DisciplineCode | null, ownerName: f.ownerName, ownerEmail: f.ownerEmail,
        dueOn: f.dueOn, deliverable: f.deliverable, status: f.status as FindingStatus, closingNote: f.closingNote, closedByName: f.closedByName, rowVersion: f.rowVersion,
      })),
    });
  return out;
}

export async function interfaceById(q: Q, code: string, id: string) {
  const [r] = await q.select().from(interfaces).where(and(eq(interfaces.id, id), eq(interfaces.projectCode, code)));
  return r ?? null;
}
