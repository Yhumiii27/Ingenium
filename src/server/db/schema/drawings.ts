// Drawings of the PDM / 3DEXPERIENCE vault (delivery 2, lot 2c; docs/spec/04 § 2, ING-09): a read-only mirror written only by its
// connectors — Keystone's transfer view until the drawings' switch-over (source keystone | simulation, rewritten on each read),
// then Ingenium's PDM connector (source pdm | pdm_simulation). No Server Function writes a drawing: « Synchronise the vault »
// runs the connector. A drawing no longer in the vault is kept and marked absent (never deleted once held); its revision
// history and the journal of the synchronisations are append-only (triggers of the migration 0008). Files stay in the vault.
import { sql } from 'drizzle-orm';
import { boolean, check, date, index, integer, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { DRAWING_FILE_FORMATS, DRAWING_FORMATS, DRAWING_SOURCES, DRAWING_STATES, PDM_MODES, PDM_SYNC_OUTCOMES } from '@/domain/drawings';
import { PID_FORMATS } from '@/domain/pid';
import { REGISTER_FORMATS } from '@/domain/register';
import { PG_FORMATS } from '@/domain/vocab';
import { ingenium } from './_schema';
import { id, inList, matches, notBlank, timestamps } from './_common';

const arrayIn = (col: Parameters<typeof notBlank>[0], values: readonly string[]) => sql`${col} <@ array[${sql.raw(values.map((v) => `'${v}'`).join(', '))}]::text[]`;

export const drawings = ingenium.table('drawings', {
  id: id(),
  /** Drawing number (PLA-HLT-0110), the business identifier (never changes). */
  number: text('number').notNull().unique(),
  title: text('title').notNull(),
  /** Keystone project of the drawing; null for a standard drawing. */
  projectCode: text('project_code'),
  /** Part the drawing defines (ART-…), null when none. */
  partRef: text('part_ref'),
  revision: text('revision').notNull(),
  state: text('state').notNull(),
  vaultPath: text('vault_path').notNull(),
  /** Last check-in, as the vault names the person. */
  checkedInByName: text('checked_in_by_name').notNull(),
  checkedInOn: date('checked_in_on', { mode: 'string' }).notNull(),
  /** ECO of Vigie that drove the revision, as the vault gives it. */
  ecoNumber: text('eco_number'),
  formats: text('formats').array().notNull(),
  /** Identifier of the document in the vault (the deep link once the real connector exists). */
  pdmId: text('pdm_id'),
  /** False once the drawing left the vault (kept, never deleted). */
  inVault: boolean('in_vault').notNull().default(true),
  source: text('source').notNull(),
  keystoneId: text('keystone_id'),
  importedAt: timestamp('imported_at', { withTimezone: true }),
  syncedAt: timestamp('synced_at', { withTimezone: true }).notNull(),
  ...timestamps,
}, (t) => [
  index('drawings_project_idx').on(t.projectCode),
  check('drawings_number_check', matches(t.number, REGISTER_FORMATS.documentNumber)),
  check('drawings_title_check', notBlank(t.title)),
  check('drawings_project_check', sql`${t.projectCode} is null or ${matches(t.projectCode, PG_FORMATS.projectCode)}`),
  check('drawings_part_check', sql`${t.partRef} is null or ${matches(t.partRef, PID_FORMATS.partRef)}`),
  check('drawings_revision_check', matches(t.revision, REGISTER_FORMATS.revision)),
  check('drawings_state_check', inList(t.state, DRAWING_STATES)),
  check('drawings_path_check', notBlank(t.vaultPath)),
  check('drawings_by_check', notBlank(t.checkedInByName)),
  check('drawings_eco_check', sql`${t.ecoNumber} is null or ${matches(t.ecoNumber, DRAWING_FORMATS.eco)}`),
  check('drawings_formats_check', arrayIn(t.formats, DRAWING_FILE_FORMATS)),
  check('drawings_pdm_id_check', sql`${t.pdmId} is null or ${matches(t.pdmId, DRAWING_FORMATS.pdmId)}`),
  check('drawings_source_check', inList(t.source, DRAWING_SOURCES)),
]);

/** Every revision and state a drawing went through, as the vault (or Keystone) gave them: append-only once the drawing is held. */
export const drawingRevisions = ingenium.table('drawing_revisions', {
  id: id(),
  drawingId: uuid('drawing_id').notNull().references(() => drawings.id),
  revision: text('revision').notNull(),
  state: text('state').notNull(),
  checkedInOn: date('checked_in_on', { mode: 'string' }),
  ecoNumber: text('eco_number'),
  recordedAt: timestamp('recorded_at', { withTimezone: true }).notNull(),
}, (t) => [
  index('drawing_revisions_drawing_idx').on(t.drawingId, t.recordedAt),
  check('drawing_revisions_revision_check', matches(t.revision, REGISTER_FORMATS.revision)),
  check('drawing_revisions_state_check', inList(t.state, DRAWING_STATES)),
  check('drawing_revisions_eco_check', sql`${t.ecoNumber} is null or ${matches(t.ecoNumber, DRAWING_FORMATS.eco)}`),
]);

/** Every synchronisation with the vault (append-only): mode, outcome, counts, who asked. Never personal data beyond the name. */
export const pdmSyncs = ingenium.table('pdm_syncs', {
  id: id(),
  mode: text('mode').notNull(),
  outcome: text('outcome').notNull(),
  startedAt: timestamp('started_at', { withTimezone: true }).notNull(),
  finishedAt: timestamp('finished_at', { withTimezone: true }).notNull(),
  drawingsInVault: integer('drawings_in_vault').notNull(),
  created: integer('created').notNull(),
  updated: integer('updated').notNull(),
  absent: integer('absent').notNull(),
  /** EN source text of the outcome, never a value read. */
  message: text('message'),
  requestedByName: text('requested_by_name'),
  requestedByUserId: uuid('requested_by_user_id'),
}, (t) => [
  index('pdm_syncs_started_idx').on(t.startedAt),
  check('pdm_syncs_mode_check', inList(t.mode, PDM_MODES.filter((m) => m !== 'off'))),
  check('pdm_syncs_outcome_check', inList(t.outcome, PDM_SYNC_OUTCOMES)),
  check('pdm_syncs_counts_check', sql`${t.drawingsInVault} >= 0 and ${t.created} >= 0 and ${t.updated} >= 0 and ${t.absent} >= 0`),
  check('pdm_syncs_finished_check', sql`${t.finishedAt} >= ${t.startedAt}`),
  check('pdm_syncs_message_check', sql`${t.message} is null or btrim(${t.message}) <> ''`),
  check('pdm_syncs_by_check', sql`${t.requestedByName} is null or btrim(${t.requestedByName}) <> ''`),
]);
