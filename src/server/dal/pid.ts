import 'server-only';
// Reads of the P&ID validation (lot 2b). A project's P&ID is read only for a project of the viewer's scope (the caller passes a
// project read by projectInScope: outside the scope the page is a 404 before anything is read). Statuses of the tags, coverage,
// steps and revision gap are computed on read by derivePid (src/domain/pid.ts); the revision a sheet should come from is Codex's
// revision in force when Codex is read, else the reference revision of the register for the same number.
import { asc, desc, eq, inArray } from 'drizzle-orm';
import { cache } from 'react';
import type { CodexSource } from '@/domain/codex';
import {
  derivePid, planTagImport, type DerivedPidSheet, type ImportPlan, type ParsedTag, type PidRole, type PidScope, type PidSheetStatus, type PidSource,
  type PidStepKind, type PidStepState, type PidTagKind, type PlcType, type RawPidSheet, type RawPidStep, type RawPidTag,
} from '@/domain/pid';
import { isReferenceStatus, type DeliverableStatus } from '@/domain/register';
import { getConfig } from '@/server/config';
import { getDb } from '@/server/db/client';
import { pidImports, pidSheets, pidTags, pidValidationSteps, registerDeliverables, deliverableRevisions } from '@/server/db/schema';
import type { DB, Tx } from '@/server/db/types';
import { codexDocuments } from '@/server/integrations/codex/documents';
import { partsByRef } from '@/server/integrations/keystone/pid';
import { switchoverOf } from '@/server/integrations/keystone/register';

type Q = DB | Tx;

/** The raw rows of the P&ID of some projects (one query per table). */
export async function pidRows(q: Q, codes: readonly string[]) {
  if (!codes.length) return { sheets: [], tags: [], steps: [] };
  const sheets = await q.select().from(pidSheets).where(inArray(pidSheets.projectCode, [...codes])).orderBy(asc(pidSheets.projectCode), asc(pidSheets.number));
  const ids = sheets.map((s) => s.id);
  const [tags, steps] = ids.length
    ? await Promise.all([
        q.select().from(pidTags).where(inArray(pidTags.sheetId, ids)).orderBy(asc(pidTags.folio), asc(pidTags.tag)),
        q.select().from(pidValidationSteps).where(inArray(pidValidationSteps.sheetId, ids)),
      ])
    : [[], []];
  return {
    sheets: sheets.map((s): RawPidSheet & { projectCode: string } => ({
      id: s.id, projectCode: s.projectCode, number: s.number, title: s.title, revision: s.revision, issuedOn: s.issuedOn, folios: s.folios, authorName: s.authorName,
      checkerName: s.checkerName, status: s.status as PidSheetStatus, rowVersion: s.rowVersion, source: s.source as PidSource,
    })),
    tags: tags.map((t): RawPidTag => ({
      id: t.id, sheetId: t.sheetId, tag: t.tag, description: t.description, kind: t.kind as PidTagKind, scope: t.scope as PidScope, partRef: t.partRef,
      activityCode: t.activityCode, plcType: t.plcType as PlcType | null, role: t.role as PidRole, folio: t.folio, note: t.note, stateFeedback: t.stateFeedback,
      equipmentRef: t.equipmentRef, mappedByName: t.mappedByName, mappedAt: t.mappedAt, rowVersion: t.rowVersion, source: t.source as PidSource,
    })),
    steps: steps.map((s): RawPidStep => ({
      sheetId: s.sheetId, kind: s.kind as PidStepKind, state: s.state as PidStepState, doneOn: s.doneOn, expectedBy: s.expectedBy, doneByName: s.doneByName, note: s.note,
    })),
  };
}

/** The reference revision of the register's deliverables of some projects, by `project number` (the revision a consumer uses). */
async function registerReferences(q: Q, codes: readonly string[]): Promise<Map<string, string | null>> {
  if (!codes.length) return new Map();
  const ds = await q.select().from(registerDeliverables).where(inArray(registerDeliverables.projectCode, [...codes]));
  const ids = ds.map((d) => d.id);
  const hist = ids.length ? await q.select().from(deliverableRevisions).where(inArray(deliverableRevisions.deliverableId, ids)).orderBy(desc(deliverableRevisions.occurredAt)) : [];
  return new Map(ds.map((d) => {
    const ref = isReferenceStatus(d.status as DeliverableStatus) ? d.revision : hist.find((h) => h.deliverableId === d.id && h.status !== 'draft')?.revision ?? null;
    return [`${d.projectCode} ${d.number}`, ref];
  }));
}

/**
 * The derived P&ID of some projects, by code. `codex` (the state of Codex for the sheets' numbers) is read for a project page; the
 * Home page and the projection of the tasks compare with the register only (no call per project).
 */
export async function derivedPids(q: Q, codes: readonly string[], codexLatest?: ReadonlyMap<string, string | null>): Promise<Map<string, DerivedPidSheet[]>> {
  const [rows, parts, refs] = await Promise.all([pidRows(q, codes), partsByRef(q), registerReferences(q, codes)]);
  const out = new Map<string, DerivedPidSheet[]>();
  for (const code of codes) {
    const sheets = rows.sheets.filter((s) => s.projectCode === code);
    const latest = new Map(sheets.map((s) => [s.number, codexLatest?.get(s.number) ?? refs.get(`${code} ${s.number}`) ?? null]));
    out.set(code, derivePid({ sheets, tags: rows.tags.filter((t) => sheets.some((s) => s.id === t.sheetId)), steps: rows.steps, parts, latest }));
  }
  return out;
}

export interface StagedImport { id: string; sheetId: string; revision: string; origin: string; stagedAt: Date; stagedByName: string; rows: ParsedTag[]; refusals: { line: number; key: string; reason: string }[]; plan: ImportPlan }

export interface ProjectPid {
  /** Ingenium holds the P&ID (switched over); false = Keystone's mirror, read only. */
  held: boolean;
  switchedAt: Date | null;
  sheets: DerivedPidSheet[];
  /** Where the revisions of Codex come from on this page. */
  codexSource: CodexSource;
  /** Codex's state of each sheet's number (revision in force, being written). */
  codex: Map<string, { revInForce: string | null; revWorking: string | null; status: string | null }>;
  /** Parts the tags may map to (keystone.pub_articles until delivery 3). */
  parts: { ref: string; name: string; status: string }[];
  /** Imports staged, with their plan against the current tags. */
  staged: StagedImport[];
  /** Last imports applied or discarded (journal). */
  history: { id: string; sheetId: string; revision: string; origin: string; status: string; counts: Record<string, number> | null; closedAt: Date | null; closedByName: string | null }[];
}

/** The P&ID of one project of the viewer's scope (memoised per request). */
export const projectPid = cache(async (code: string): Promise<ProjectPid> => {
  const db = await getDb();
  const raw = await db.select({ number: pidSheets.number }).from(pidSheets).where(eq(pidSheets.projectCode, code));
  const codexRead = await codexDocuments(db, raw.map((r) => r.number), getConfig().connectors.codex);
  const codexLatest = new Map([...codexRead.docs].map(([n, d]) => [n, d.revInForce]));
  const [derived, sw, parts, imports] = await Promise.all([
    derivedPids(db, [code], codexLatest),
    switchoverOf(db, 'pid'),
    partsByRef(db),
    db.select().from(pidImports).where(eq(pidImports.projectCode, code)).orderBy(desc(pidImports.stagedAt)).limit(20),
  ]);
  const sheets = derived.get(code)!;
  return {
    held: !!sw, switchedAt: sw?.switchedAt ?? null, sheets, codexSource: codexRead.source,
    codex: new Map([...codexRead.docs].map(([n, d]) => [n, { revInForce: d.revInForce, revWorking: d.revWorking, status: d.status }])),
    parts: [...parts.values()].sort((a, b) => a.ref.localeCompare(b.ref)),
    staged: imports.filter((i) => i.status === 'staged').map((i) => ({
      id: i.id, sheetId: i.sheetId, revision: i.revision, origin: i.origin, stagedAt: i.stagedAt, stagedByName: i.stagedByName, rows: i.rows, refusals: i.refusals,
      plan: planTagImport(i.rows, sheets.find((s) => s.id === i.sheetId)?.tags ?? []),
    })),
    history: imports.filter((i) => i.status !== 'staged').map((i) => ({ id: i.id, sheetId: i.sheetId, revision: i.revision, origin: i.origin, status: i.status, counts: i.counts, closedAt: i.closedAt, closedByName: i.closedByName })),
  };
});
