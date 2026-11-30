// The import assistant of the discipline lists (delivery 2, lot 2b-bis; docs/spec/04 § 2): the tools and their column mapping
// (reference data of the administration), and the imports of a list — staged with the rows the export gave and their refusals
// (the file itself is never kept: only the rows it gave, data not a file), then applied once (« freeze this revision as input »,
// detected consistency checks opened) or discarded. The differences with the previous revision and the detections are computed
// on read (src/domain/list-import.ts). No foreign key to project_mirror (the mirror is Keystone's). An import is never deleted and
// never changes once closed (trigger of the migration 0008).
import { sql } from 'drizzle-orm';
import { boolean, check, index, integer, jsonb, text, timestamp, unique } from 'drizzle-orm/pg-core';
import { EXPORT_FORMATS, IMPORT_FORMATS, LIST_FIELDS, LIST_IMPORT_STATUSES, LIST_KINDS, type ListRefusal, type ListRow, type ListField } from '@/domain/list-import';
import { REGISTER_FORMATS } from '@/domain/register';
import { DISCIPLINE_CODES, PG_FORMATS } from '@/domain/vocab';
import { ingenium } from './_schema';
import { id, inList, matches, notBlank } from './_common';

/** A tool whose exports the assistant reads (EPLAN, TIA Portal, SolidWorks, AutoCAD P&ID…), one kind of list each. */
export const importTools = ingenium.table('import_tools', {
  code: text('code').primaryKey(),
  /** Name as typed by the administration (shown as typed). */
  label: text('label').notNull(),
  discipline: text('discipline').notNull(),
  listKind: text('list_kind').notNull(),
  format: text('format').notNull(),
  /** XML element of one row (PlcTag); null for delimited text. */
  xmlElement: text('xml_element'),
  position: integer('position').notNull(),
  active: boolean('active').notNull().default(true),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  check('import_tools_code_check', matches(t.code, IMPORT_FORMATS.toolCode)),
  check('import_tools_label_check', notBlank(t.label)),
  check('import_tools_discipline_check', inList(t.discipline, DISCIPLINE_CODES)),
  check('import_tools_kind_check', inList(t.listKind, LIST_KINDS)),
  check('import_tools_format_check', inList(t.format, EXPORT_FORMATS)),
  check('import_tools_xml_check', sql`(${t.format} = 'xml') = (${t.xmlElement} is not null) and (${t.xmlElement} is null or ${matches(t.xmlElement, IMPORT_FORMATS.xmlElement)})`),
  check('import_tools_position_check', sql`${t.position} between 1 and 999`),
]);

/** The column mapping of a tool: a column of its export (as it is headed) → a field of Ingenium; one column per field. */
export const columnMappings = ingenium.table('column_mappings', {
  id: id(),
  toolCode: text('tool_code').notNull().references(() => importTools.code),
  sourceColumn: text('source_column').notNull(),
  targetField: text('target_field').notNull(),
}, (t) => [
  unique('column_mappings_field_unique').on(t.toolCode, t.targetField),
  check('column_mappings_column_check', sql`btrim(${t.sourceColumn}) <> '' and length(${t.sourceColumn}) <= 120`),
  check('column_mappings_field_check', inList(t.targetField, LIST_FIELDS)),
]);

/** An import of a discipline list into the register: one revision of a deliverable of the discipline (its Codex number). */
export const engImports = ingenium.table('eng_imports', {
  id: id(),
  projectCode: text('project_code').notNull(),
  discipline: text('discipline').notNull(),
  toolCode: text('tool_code').notNull().references(() => importTools.code),
  listKind: text('list_kind').notNull(),
  /** The deliverable of the register the list is (its Codex number) and the revision imported. */
  documentNumber: text('document_number').notNull(),
  revision: text('revision').notNull(),
  /** Name of the file the rows came from, as given (the file itself is never kept). */
  fileName: text('file_name').notNull(),
  status: text('status').notNull(),
  rows: jsonb('rows').$type<ListRow[]>().notNull(),
  refusals: jsonb('refusals').$type<ListRefusal[]>().notNull(),
  /** The columns of the file used for each field, and those no field maps. */
  mapping: jsonb('mapping').$type<{ field: ListField; column: string }[]>().notNull(),
  unmapped: text('unmapped').array().notNull(),
  /** When applied: counts of the plan ({ new, changed, unchanged, removed, refused, checks }). */
  counts: jsonb('counts').$type<Record<string, number>>(),
  /** When applied: the revision was frozen as input, for these consuming disciplines; the checks opened (C-nn). */
  frozen: boolean('frozen'),
  consumers: text('consumers').array(),
  openedChecks: text('opened_checks').array(),
  stagedAt: timestamp('staged_at', { withTimezone: true }).notNull(),
  stagedByName: text('staged_by_name').notNull(),
  closedAt: timestamp('closed_at', { withTimezone: true }),
  closedByName: text('closed_by_name'),
}, (t) => [
  index('eng_imports_project_idx').on(t.projectCode, t.documentNumber, t.stagedAt),
  check('eng_imports_project_check', matches(t.projectCode, PG_FORMATS.projectCode)),
  check('eng_imports_discipline_check', inList(t.discipline, DISCIPLINE_CODES)),
  check('eng_imports_kind_check', inList(t.listKind, LIST_KINDS)),
  check('eng_imports_number_check', matches(t.documentNumber, REGISTER_FORMATS.documentNumber)),
  check('eng_imports_revision_check', matches(t.revision, REGISTER_FORMATS.revision)),
  check('eng_imports_file_check', sql`btrim(${t.fileName}) <> '' and length(${t.fileName}) <= 200`),
  check('eng_imports_status_check', inList(t.status, LIST_IMPORT_STATUSES)),
  check('eng_imports_staged_by_check', notBlank(t.stagedByName)),
  check('eng_imports_closed_check', sql`(${t.status} = 'staged') = (${t.closedAt} is null) and (${t.closedAt} is null) = (${t.closedByName} is null)`),
  check('eng_imports_applied_check', sql`(${t.status} = 'applied') = (${t.counts} is not null) and (${t.status} = 'applied') = (${t.frozen} is not null)
    and (${t.status} = 'applied') = (${t.consumers} is not null) and (${t.status} = 'applied') = (${t.openedChecks} is not null)`),
  check('eng_imports_consumers_check', sql`${t.consumers} is null or ${t.consumers} <@ array[${sql.raw(DISCIPLINE_CODES.map((d) => `'${d}'`).join(', '))}]::text[]`),
]);
