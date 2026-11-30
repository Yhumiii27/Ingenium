// P&ID validation (delivery 2, lot 2b; docs/spec/04 § 2): the sheets of a project's P&ID (Codex references, never a file), their
// tags and the mapping of each tag to a part reference, the validation steps up to the release for construction, and the imports
// of tag lists (plan before write). No foreign key to project_mirror (the mirror is Keystone's). Statuses of the tags, coverage
// and revision gap are computed on read (src/domain/pid.ts). One source per object (docs/spec/06): until the P&ID's switch-over
// the rows are Keystone's mirror (source keystone | simulation), written only by the connector; afterwards only Ingenium writes
// them (source ingenium | import). A row held by Ingenium is never deleted (trigger of the migration 0006).
import { sql } from 'drizzle-orm';
import { check, date, index, integer, jsonb, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core';
import {
  IMPORT_STATUSES, PID_FORMATS, PID_ROLES, PID_SCOPES, PID_SHEET_STATUSES, PID_SOURCES, PID_STEP_KINDS, PID_STEP_STATES, PID_TAG_KINDS, PLC_TYPES,
  type ParsedTag,
} from '@/domain/pid';
import { REGISTER_FORMATS } from '@/domain/register';
import { PG_FORMATS } from '@/domain/vocab';
import { ingenium } from './_schema';
import { id, inList, matches, notBlank, timestamps } from './_common';

const optText = (col: Parameters<typeof notBlank>[0]) => sql`${col} is null or btrim(${col}) <> ''`;

/** A sheet of a project's P&ID: the Codex document (its number) and the revision the tags were extracted from. */
export const pidSheets = ingenium.table('pid_sheets', {
  id: id(),
  projectCode: text('project_code').notNull(),
  /** Codex document number (PID-HLT-026), the business identifier (never changes). */
  number: text('number').notNull(),
  title: text('title').notNull(),
  /** Revision of the P&ID the tags come from. */
  revision: text('revision').notNull(),
  issuedOn: date('issued_on', { mode: 'string' }).notNull(),
  /** Number of folios of the drawing. */
  folios: integer('folios').notNull(),
  authorName: text('author_name').notNull(),
  checkerName: text('checker_name'),
  status: text('status').notNull(),
  source: text('source').notNull(),
  keystoneId: text('keystone_id'),
  importedAt: timestamp('imported_at', { withTimezone: true }),
  rowVersion: integer('row_version').notNull().default(1),
  ...timestamps,
}, (t) => [
  unique('pid_sheets_unique').on(t.projectCode, t.number),
  check('pid_sheets_project_check', matches(t.projectCode, PG_FORMATS.projectCode)),
  check('pid_sheets_number_check', matches(t.number, REGISTER_FORMATS.documentNumber)),
  check('pid_sheets_title_check', notBlank(t.title)),
  check('pid_sheets_revision_check', matches(t.revision, REGISTER_FORMATS.revision)),
  check('pid_sheets_folios_check', sql`${t.folios} between 1 and 999`),
  check('pid_sheets_author_check', notBlank(t.authorName)),
  check('pid_sheets_checker_check', optText(t.checkerName)),
  check('pid_sheets_status_check', inList(t.status, PID_SHEET_STATUSES)),
  check('pid_sheets_source_check', inList(t.source, PID_SOURCES)),
  check('pid_sheets_version_check', sql`${t.rowVersion} >= 1`),
]);

/** A tag of a sheet (instrument or equipment), its scope and the part it maps to (null: not mapped). */
export const pidTags = ingenium.table('pid_tags', {
  id: id(),
  sheetId: uuid('sheet_id').notNull().references(() => pidSheets.id),
  projectCode: text('project_code').notNull(),
  /** The tag (LT-101), the business identifier in the project (never changes). */
  tag: text('tag').notNull(),
  description: text('description').notNull(),
  kind: text('kind').notNull(),
  scope: text('scope').notNull(),
  /** Part reference (keystone.pub_articles until the technical reference comes to Ingenium, delivery 3); null = not mapped. */
  partRef: text('part_ref'),
  /** Activity of Keystone's planning the tag belongs to (A1410), as published. */
  activityCode: text('activity_code'),
  plcType: text('plc_type'),
  role: text('role').notNull(),
  /** Folio of the drawing the tag sits on. */
  folio: integer('folio'),
  /** Typed note (« Client scope — free issue »), shown as typed. */
  note: text('note'),
  /** State feedback wired to the PLC (« VFD-110 · Run status »), as typed. */
  stateFeedback: text('state_feedback'),
  /** Equipment of the project (keystone.pub_equipements_projet, DI-K3, R-185); typed as is until Keystone publishes them. */
  equipmentRef: text('equipment_ref'),
  mappedAt: timestamp('mapped_at', { withTimezone: true }),
  mappedByName: text('mapped_by_name'),
  source: text('source').notNull(),
  keystoneId: text('keystone_id'),
  importedAt: timestamp('imported_at', { withTimezone: true }),
  rowVersion: integer('row_version').notNull().default(1),
  ...timestamps,
}, (t) => [
  unique('pid_tags_unique').on(t.projectCode, t.tag),
  index('pid_tags_sheet_idx').on(t.sheetId),
  check('pid_tags_project_check', matches(t.projectCode, PG_FORMATS.projectCode)),
  check('pid_tags_tag_check', matches(t.tag, PID_FORMATS.tag)),
  check('pid_tags_description_check', notBlank(t.description)),
  check('pid_tags_kind_check', inList(t.kind, PID_TAG_KINDS)),
  check('pid_tags_scope_check', inList(t.scope, PID_SCOPES)),
  check('pid_tags_part_check', sql`${t.partRef} is null or ${matches(t.partRef, PID_FORMATS.partRef)}`),
  check('pid_tags_activity_check', sql`${t.activityCode} is null or ${matches(t.activityCode, PID_FORMATS.activity)}`),
  check('pid_tags_plc_check', sql`${t.plcType} is null or ${inList(t.plcType, PLC_TYPES)}`),
  check('pid_tags_role_check', inList(t.role, PID_ROLES)),
  check('pid_tags_folio_check', sql`${t.folio} is null or ${t.folio} between 1 and 999`),
  check('pid_tags_note_check', optText(t.note)),
  check('pid_tags_feedback_check', optText(t.stateFeedback)),
  check('pid_tags_equipment_check', optText(t.equipmentRef)),
  check('pid_tags_mapped_check', sql`(${t.mappedAt} is null) = (${t.mappedByName} is null) and (${t.mappedAt} is null or ${t.partRef} is not null)`),
  check('pid_tags_mapped_by_check', optText(t.mappedByName)),
  check('pid_tags_source_check', inList(t.source, PID_SOURCES)),
  check('pid_tags_version_check', sql`${t.rowVersion} >= 1`),
]);

/** The validation steps of a sheet (one row per step), up to the release for construction. */
export const pidValidationSteps = ingenium.table('pid_validation_steps', {
  id: id(),
  sheetId: uuid('sheet_id').notNull().references(() => pidSheets.id),
  kind: text('kind').notNull(),
  state: text('state').notNull(),
  doneOn: date('done_on', { mode: 'string' }),
  /** Who is expected to record it, as typed (« Quality · Engineering »), shown as typed. */
  expectedBy: text('expected_by'),
  doneByName: text('done_by_name'),
  /** Reason of a reopening, as typed. */
  note: text('note'),
  source: text('source').notNull(),
  importedAt: timestamp('imported_at', { withTimezone: true }),
  ...timestamps,
}, (t) => [
  unique('pid_validation_steps_unique').on(t.sheetId, t.kind),
  check('pid_validation_steps_kind_check', inList(t.kind, PID_STEP_KINDS)),
  check('pid_validation_steps_state_check', inList(t.state, PID_STEP_STATES)),
  check('pid_validation_steps_done_check', sql`(${t.state} = 'done') = (${t.doneOn} is not null)`),
  check('pid_validation_steps_expected_check', optText(t.expectedBy)),
  check('pid_validation_steps_by_check', optText(t.doneByName)),
  check('pid_validation_steps_note_check', optText(t.note)),
  check('pid_validation_steps_source_check', inList(t.source, PID_SOURCES)),
]);

/**
 * An import of a tag list into a sheet: staged with the parsed rows (the plan is computed on read against the current tags), then
 * applied once or discarded. The text of the list is never kept: only the rows it gave (data, not a file).
 */
export const pidImports = ingenium.table('pid_imports', {
  id: id(),
  sheetId: uuid('sheet_id').notNull().references(() => pidSheets.id),
  projectCode: text('project_code').notNull(),
  /** Revision of the P&ID the list was extracted from. */
  revision: text('revision').notNull(),
  /** Tool the list comes from, as typed (« AutoCAD P&ID », « Excel »): shown as typed. */
  origin: text('origin').notNull(),
  status: text('status').notNull(),
  rows: jsonb('rows').$type<ParsedTag[]>().notNull(),
  refusals: jsonb('refusals').$type<{ line: number; key: string; reason: string }[]>().notNull(),
  /** Counts of the plan when applied ({ new, changed, unchanged, missing }), null while staged. */
  counts: jsonb('counts').$type<Record<string, number>>(),
  stagedAt: timestamp('staged_at', { withTimezone: true }).notNull(),
  stagedByName: text('staged_by_name').notNull(),
  closedAt: timestamp('closed_at', { withTimezone: true }),
  closedByName: text('closed_by_name'),
}, (t) => [
  index('pid_imports_sheet_idx').on(t.sheetId, t.stagedAt),
  check('pid_imports_project_check', matches(t.projectCode, PG_FORMATS.projectCode)),
  check('pid_imports_revision_check', matches(t.revision, REGISTER_FORMATS.revision)),
  check('pid_imports_origin_check', notBlank(t.origin)),
  check('pid_imports_status_check', inList(t.status, IMPORT_STATUSES)),
  check('pid_imports_staged_by_check', notBlank(t.stagedByName)),
  check('pid_imports_closed_check', sql`(${t.status} = 'staged') = (${t.closedAt} is null) and (${t.closedAt} is null) = (${t.closedByName} is null)`),
  check('pid_imports_counts_check', sql`(${t.status} = 'applied') = (${t.counts} is not null)`),
]);
