// Engineering bill of materials (delivery 3; docs/spec/04 § 2, ING-07, ING-08): one BOM per equipment of a project (R-185; the
// equipment null = common to the project), in revisions — at most one working revision, a released revision frozen (triggers of
// the migration 0010: its lines never change again, the revision only passes from released to superseded). Until the BOM's
// switch-over the rows are Keystone's mirror (source keystone | simulation, from keystone.pub_reprise_nomenclatures); afterwards
// Ingenium is the only writer. No price: Keystone keeps valuation, shortages and purchasing.
import { sql } from 'drizzle-orm';
import { check, index, integer, numeric, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { BOM_FORMATS, BOM_LINE_ORIGINS, BOM_REVISION_STATES, BOM_SCOPES, BOM_SOURCES } from '@/domain/bom';
import { PID_FORMATS } from '@/domain/pid';
import { PG_FORMATS } from '@/domain/vocab';
import { ingenium } from './_schema';
import { id, inList, matches, notBlank, timestamps } from './_common';

const optText = (col: Parameters<typeof notBlank>[0]) => sql`${col} is null or btrim(${col}) <> ''`;

export const bomRevisions = ingenium.table('bom_revisions', {
  id: id(),
  projectCode: text('project_code').notNull(),
  /** Equipment of the project (EQ-01); null = common to the project. */
  equipmentRef: text('equipment_ref'),
  revision: text('revision').notNull(),
  state: text('state').notNull(),
  /** The sold configuration the revision was started from (ING-08), as Modulus names it, and its version. */
  seededFrom: text('seeded_from'),
  seededVersion: integer('seeded_version'),
  releasedAt: timestamp('released_at', { withTimezone: true }),
  releasedByName: text('released_by_name'),
  /** Why the revision was started or released, as typed. */
  note: text('note'),
  source: text('source').notNull(),
  keystoneId: text('keystone_id'),
  importedAt: timestamp('imported_at', { withTimezone: true }),
  rowVersion: integer('row_version').notNull().default(1),
  ...timestamps,
}, (t) => [
  index('bom_revisions_project_idx').on(t.projectCode, t.equipmentRef),
  uniqueIndex('bom_revisions_key').on(t.projectCode, sql`coalesce(${t.equipmentRef}, '')`, t.revision),
  uniqueIndex('bom_revisions_one_working').on(t.projectCode, sql`coalesce(${t.equipmentRef}, '')`).where(sql`${t.state} = 'working'`),
  check('bom_revisions_project_check', matches(t.projectCode, PG_FORMATS.projectCode)),
  check('bom_revisions_equipment_check', sql`${t.equipmentRef} is null or ${matches(t.equipmentRef, BOM_FORMATS.equipment)}`),
  check('bom_revisions_revision_check', matches(t.revision, BOM_FORMATS.revision)),
  check('bom_revisions_state_check', inList(t.state, BOM_REVISION_STATES)),
  check('bom_revisions_seeded_check', sql`(${t.seededFrom} is null) = (${t.seededVersion} is null) and (${t.seededFrom} is null or (btrim(${t.seededFrom}) <> '' and ${t.seededVersion} >= 1))`),
  check('bom_revisions_released_check', sql`(${t.releasedAt} is null) = (${t.releasedByName} is null) and ((${t.releasedAt} is null) = (${t.state} = 'working'))`),
  check('bom_revisions_note_check', optText(t.note)),
  check('bom_revisions_source_check', inList(t.source, BOM_SOURCES)),
  check('bom_revisions_version_check', sql`${t.rowVersion} >= 1`),
]);

export const bomLines = ingenium.table('bom_lines', {
  id: id(),
  revisionId: uuid('revision_id').notNull().references(() => bomRevisions.id),
  partRef: text('part_ref').notNull(),
  /** Assembly of the BOM the line is under (a part of the same revision), null at the root. */
  parentRef: text('parent_ref'),
  /** Quantity per unit of the equipment (the publication multiplies it by the equipment's quantity). */
  quantity: numeric('quantity', { precision: 12, scale: 3, mode: 'number' }).notNull(),
  scope: text('scope').notNull(),
  /** Activity of Keystone's planning that installs the part (A1410), as Keystone names it. */
  activityCode: text('activity_code'),
  note: text('note'),
  position: integer('position').notNull(),
  origin: text('origin').notNull(),
  keystoneId: text('keystone_id'),
  rowVersion: integer('row_version').notNull().default(1),
  ...timestamps,
}, (t) => [
  index('bom_lines_revision_idx').on(t.revisionId),
  index('bom_lines_part_idx').on(t.partRef),
  uniqueIndex('bom_lines_key').on(t.revisionId, t.partRef, sql`coalesce(${t.parentRef}, '')`),
  check('bom_lines_part_check', matches(t.partRef, PID_FORMATS.partRef)),
  check('bom_lines_parent_check', sql`${t.parentRef} is null or (${matches(t.parentRef, PID_FORMATS.partRef)} and ${t.parentRef} <> ${t.partRef})`),
  check('bom_lines_quantity_check', sql`${t.quantity} > 0 and ${t.quantity} <= 1000000`),
  check('bom_lines_scope_check', inList(t.scope, BOM_SCOPES)),
  check('bom_lines_activity_check', sql`${t.activityCode} is null or ${matches(t.activityCode, PID_FORMATS.activity)}`),
  check('bom_lines_note_check', optText(t.note)),
  check('bom_lines_position_check', sql`${t.position} between 1 and 99999`),
  check('bom_lines_origin_check', inList(t.origin, BOM_LINE_ORIGINS)),
  check('bom_lines_version_check', sql`${t.rowVersion} >= 1`),
]);
