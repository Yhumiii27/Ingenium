import 'server-only';
// Reads of the import assistant (lot 2b-bis): the tools and their mapping, and the imports of a project's discipline with their
// plan computed on read — differences with the previous applied revision of the same list, consistency checks detected against
// the project's P&ID and the latest lists of the other disciplines (src/domain/list-import.ts). A project's imports are read only
// for a project of the viewer's scope (the caller passes a code from projectInScope).
import { and, asc, desc, eq, inArray, lt } from 'drizzle-orm';
import {
  detectChecks, diffList, type DetectedCheck, type DetectionContext, type ImportTool, type ListDelta, type ListField, type ListImportStatus, type ListKind,
  type ListRefusal, type ListRow,
} from '@/domain/list-import';
import type { PidRole, PidScope, PidTagKind, PlcType } from '@/domain/pid';
import type { DisciplineCode } from '@/domain/vocab';
import { columnMappings, consistencyRules, engImports, importTools, pidSheets, pidTags } from '@/server/db/schema';
import type { DB, Tx } from '@/server/db/types';

type Q = DB | Tx;

export interface ToolRow extends ImportTool { position: number; active: boolean }

/** Every tool of the assistant and its mapping (active only unless `all`), in the administration's order. */
export async function importToolsOf(q: Q, opts: { all?: boolean; discipline?: DisciplineCode } = {}): Promise<ToolRow[]> {
  const [tools, maps] = await Promise.all([
    q.select().from(importTools).orderBy(asc(importTools.position)),
    q.select().from(columnMappings).orderBy(asc(columnMappings.sourceColumn)),
  ]);
  return tools
    .filter((t) => (opts.all || t.active) && (!opts.discipline || t.discipline === opts.discipline))
    .map((t) => ({
      code: t.code, label: t.label, discipline: t.discipline as DisciplineCode, listKind: t.listKind as ListKind, format: t.format as ImportTool['format'],
      xmlElement: t.xmlElement, position: t.position, active: t.active,
      mappings: maps.filter((m) => m.toolCode === t.code).map((m) => ({ column: m.sourceColumn, field: m.targetField as ListField })),
    }));
}

export interface ImportView {
  id: string;
  discipline: DisciplineCode;
  toolCode: string;
  toolLabel: string;
  listKind: ListKind;
  documentNumber: string;
  revision: string;
  fileName: string;
  status: ListImportStatus;
  rows: ListRow[];
  refusals: ListRefusal[];
  mapping: { field: ListField; column: string }[];
  unmapped: string[];
  counts: Record<string, number> | null;
  frozen: boolean | null;
  consumers: DisciplineCode[] | null;
  openedChecks: string[] | null;
  stagedAt: Date;
  stagedByName: string;
  closedAt: Date | null;
  closedByName: string | null;
  /** The previous applied revision of the same list (null: a first import). */
  previousRevision: string | null;
  delta: ListDelta;
  /** The checks the list reveals (computed for a staged import; an applied one shows the checks it opened). */
  detected: DetectedCheck[];
}

/** The detection context of a project: its P&ID tags and the latest applied list of each kind (before `before`, when given). */
export async function detectionContext(q: Q, code: string, before?: Date): Promise<DetectionContext> {
  const [tags, applied, rules] = await Promise.all([
    q.select({ tag: pidTags.tag, kind: pidTags.kind, scope: pidTags.scope, role: pidTags.role, plcType: pidTags.plcType, sheetRevision: pidSheets.revision })
      .from(pidTags).innerJoin(pidSheets, eq(pidSheets.id, pidTags.sheetId)).where(and(eq(pidTags.projectCode, code), inArray(pidSheets.status, ['wip', 'under_review', 'released']))),
    q.select().from(engImports).where(and(eq(engImports.projectCode, code), eq(engImports.status, 'applied'), ...(before ? [lt(engImports.closedAt, before)] : []))).orderBy(desc(engImports.closedAt)),
    q.select({ code: consistencyRules.code }).from(consistencyRules).where(eq(consistencyRules.active, true)),
  ]);
  const latest: DetectionContext['latest'] = {};
  for (const a of applied) latest[a.listKind as ListKind] ??= { revision: a.revision, rows: a.rows };
  return {
    pidTags: tags.map((t) => ({ tag: t.tag, kind: t.kind as PidTagKind, scope: t.scope as PidScope, role: t.role as PidRole, plcType: t.plcType as PlcType | null, sheetRevision: t.sheetRevision })),
    latest, activeRules: new Set(rules.map((r) => r.code)),
  };
}

/** The previous applied import of the same list (project and document), before `at`. */
export async function previousImport(q: Q, code: string, documentNumber: string, at: Date) {
  const [p] = await q.select().from(engImports)
    .where(and(eq(engImports.projectCode, code), eq(engImports.documentNumber, documentNumber), eq(engImports.status, 'applied'), lt(engImports.closedAt, at)))
    .orderBy(desc(engImports.closedAt)).limit(1);
  return p ?? null;
}

/** The imports of a project's discipline (staged ones, then the last applied or discarded), each with its plan. */
export async function disciplineImports(q: Q, code: string, discipline: DisciplineCode, limit = 8): Promise<ImportView[]> {
  const [rows, tools] = await Promise.all([
    q.select().from(engImports).where(and(eq(engImports.projectCode, code), eq(engImports.discipline, discipline))).orderBy(desc(engImports.stagedAt)),
    q.select({ code: importTools.code, label: importTools.label }).from(importTools),
  ]);
  const shown = [...rows.filter((r) => r.status === 'staged'), ...rows.filter((r) => r.status !== 'staged').slice(0, limit)];
  const now = new Date();
  const out: ImportView[] = [];
  for (const r of shown) {
    const at = r.closedAt ?? now;
    const prev = await previousImport(q, code, r.documentNumber, r.status === 'applied' ? at : new Date(now.getTime() + 1));
    const ctx = r.status === 'staged' ? await detectionContext(q, code) : null;
    const others = ctx ? { ...ctx, latest: Object.fromEntries(Object.entries(ctx.latest).filter(([k]) => k !== r.listKind)) } : null;
    out.push({
      id: r.id, discipline: r.discipline as DisciplineCode, toolCode: r.toolCode, toolLabel: tools.find((t) => t.code === r.toolCode)?.label ?? r.toolCode,
      listKind: r.listKind as ListKind, documentNumber: r.documentNumber, revision: r.revision, fileName: r.fileName, status: r.status as ListImportStatus,
      rows: r.rows, refusals: r.refusals, mapping: r.mapping, unmapped: r.unmapped, counts: r.counts, frozen: r.frozen, consumers: r.consumers as DisciplineCode[] | null,
      openedChecks: r.openedChecks, stagedAt: r.stagedAt, stagedByName: r.stagedByName, closedAt: r.closedAt, closedByName: r.closedByName,
      previousRevision: prev?.revision ?? null, delta: diffList(prev?.rows ?? null, r.rows),
      detected: others ? detectChecks(r.listKind as ListKind, r.revision, r.rows, others) : [],
    });
  }
  return out;
}
