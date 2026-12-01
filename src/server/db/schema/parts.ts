// Technical reference of the parts (delivery 3; docs/spec/04 § 2, ING-06). Until the parts' switch-over the rows are Keystone's
// mirror (source keystone | simulation, rewritten by the connector from keystone.pub_reprise_articles); the switch-over is a
// transfer run applied once, after which Ingenium is the only writer (source ingenium for the parts created here). A part held by
// Ingenium is never deleted and its reference never changes; its revision history is append-only (triggers of the migration 0010).
// No price, no stock: they stay in Keystone, rattached by the reference ART-….
import { sql } from 'drizzle-orm';
import { boolean, check, index, integer, numeric, primaryKey, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { EQUIVALENT_KINDS, MAKE_BUY, PART_FORMATS, PART_SOURCES, PART_STATUSES, PART_TYPES, PART_UNITS, WEAR_SPARE } from '@/domain/parts';
import { BOM_FORMATS } from '@/domain/bom';
import { ingenium } from './_schema';
import { projectMirror } from './mirror';
import { id, inList, matches, notBlank, timestamps } from './_common';

const optText = (col: Parameters<typeof notBlank>[0]) => sql`${col} is null or btrim(${col}) <> ''`;

export const parts = ingenium.table('parts', {
  /** Part reference (ART-100214), the business identifier between tools: never changes. */
  ref: text('ref').primaryKey(),
  name: text('name').notNull(),
  /** Current revision; null = none given (Keystone's « — »). */
  revision: text('revision'),
  status: text('status').notNull(),
  partType: text('part_type').notNull(),
  makeBuy: text('make_buy').notNull(),
  unit: text('unit').notNull().default('pc'),
  /** Numbering family of the numbering file (ING-D5), null for a part numbered elsewhere. */
  family: text('family'),
  hsCode: text('hs_code'),
  /** An explicit « no customs code » (a null hs_code alone means « not filled in »). */
  hsNotApplicable: boolean('hs_not_applicable').notNull().default(false),
  /** Export restriction text as typed (null = none). */
  exportRestriction: text('export_restriction'),
  /** The export restriction was reviewed (« none » included). */
  exportReviewed: boolean('export_reviewed').notNull().default(false),
  manufacturerName: text('manufacturer_name'),
  manufacturerRef: text('manufacturer_ref'),
  leadWeeks: integer('lead_weeks'),
  wearSpare: text('wear_spare'),
  material: text('material'),
  massKg: numeric('mass_kg', { precision: 12, scale: 3, mode: 'number' }),
  technicalNote: text('technical_note'),
  /** Who validated the part and when (null while not validated, and for a part validated in Keystone before the transfer). */
  validatedAt: timestamp('validated_at', { withTimezone: true }),
  validatedByName: text('validated_by_name'),
  /** ECO of Vigie that made the part outdated or obsolete. */
  retiredByEco: text('retired_by_eco'),
  createdByName: text('created_by_name'),
  /** E-mail of who created the part in Ingenium (task « part to complete »), lower case. */
  createdByEmail: text('created_by_email'),
  source: text('source').notNull(),
  keystoneId: text('keystone_id'),
  /** Set by the applied transfer (the part is held by Ingenium from then on). */
  importedAt: timestamp('imported_at', { withTimezone: true }),
  syncedAt: timestamp('synced_at', { withTimezone: true }),
  rowVersion: integer('row_version').notNull().default(1),
  ...timestamps,
}, (t) => [
  index('parts_status_idx').on(t.status),
  check('parts_ref_check', matches(t.ref, PART_FORMATS.partRef)),
  check('parts_name_check', notBlank(t.name)),
  check('parts_revision_check', sql`${t.revision} is null or ${matches(t.revision, PART_FORMATS.revision)}`),
  check('parts_status_check', inList(t.status, PART_STATUSES)),
  check('parts_type_check', inList(t.partType, PART_TYPES)),
  check('parts_make_buy_check', inList(t.makeBuy, MAKE_BUY)),
  check('parts_unit_check', inList(t.unit, PART_UNITS)),
  check('parts_family_check', sql`${t.family} is null or ${matches(t.family, PART_FORMATS.family)}`),
  check('parts_hs_check', sql`${t.hsCode} is null or ${matches(t.hsCode, PART_FORMATS.hsCode)}`),
  check('parts_hs_na_check', sql`not (${t.hsNotApplicable} and ${t.hsCode} is not null)`),
  check('parts_export_check', optText(t.exportRestriction)),
  check('parts_manufacturer_check', sql`(${optText(t.manufacturerName)}) and (${optText(t.manufacturerRef)})`),
  check('parts_lead_check', sql`${t.leadWeeks} is null or ${t.leadWeeks} between 0 and 520`),
  check('parts_wear_spare_check', sql`${t.wearSpare} is null or ${inList(t.wearSpare, WEAR_SPARE)}`),
  check('parts_material_check', optText(t.material)),
  check('parts_mass_check', sql`${t.massKg} is null or ${t.massKg} >= 0`),
  check('parts_note_check', optText(t.technicalNote)),
  check('parts_validated_check', sql`(${t.validatedAt} is null) = (${t.validatedByName} is null) and (${t.validatedAt} is null or ${t.status} <> 'not_validated')`),
  check('parts_eco_check', sql`${t.retiredByEco} is null or (${matches(t.retiredByEco, PART_FORMATS.eco)} and ${t.status} in ('outdated', 'obsolete'))`),
  check('parts_by_check', optText(t.createdByName)),
  check('parts_by_email_check', sql`${t.createdByEmail} is null or (${t.createdByEmail} ~ '^[^[:space:]@]+@[^[:space:]@]+\\.[^[:space:]@]+$' and ${t.createdByEmail} = lower(${t.createdByEmail}))`),
  check('parts_source_check', inList(t.source, PART_SOURCES)),
  check('parts_version_check', sql`${t.rowVersion} >= 1`),
]);

/** Every revision a part went through (append-only once the part is held): revision, status, who and why. */
export const partRevisions = ingenium.table('part_revisions', {
  id: id(),
  partRef: text('part_ref').notNull().references(() => parts.ref),
  revision: text('revision'),
  status: text('status').notNull(),
  /** EN source text of the change (« new revision », « validated », « marked obsolete by ECO-2026-014 »), or a reason as typed. */
  change: text('change').notNull(),
  byName: text('by_name').notNull(),
  occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull(),
}, (t) => [
  index('part_revisions_part_idx').on(t.partRef, t.occurredAt),
  check('part_revisions_revision_check', sql`${t.revision} is null or ${matches(t.revision, PART_FORMATS.revision)}`),
  check('part_revisions_status_check', inList(t.status, PART_STATUSES)),
  check('part_revisions_change_check', notBlank(t.change)),
  check('part_revisions_by_check', notBlank(t.byName)),
]);

/** Equivalent parts (interchangeable) or a replacement (the part is replaced by another, one way). */
export const partEquivalents = ingenium.table('part_equivalents', {
  partRef: text('part_ref').notNull().references(() => parts.ref),
  equivalentRef: text('equivalent_ref').notNull().references(() => parts.ref),
  kind: text('kind').notNull(),
  note: text('note'),
  byName: text('by_name').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  primaryKey({ columns: [t.partRef, t.equivalentRef] }),
  check('part_equivalents_kind_check', inList(t.kind, EQUIVALENT_KINDS)),
  check('part_equivalents_self_check', sql`${t.partRef} <> ${t.equivalentRef}`),
  check('part_equivalents_note_check', optText(t.note)),
  check('part_equivalents_by_check', notBlank(t.byName)),
]);

/** Structures: a part (assembly) made of other parts, with the quantity and the position of each component. */
export const assemblyLinks = ingenium.table('assembly_links', {
  parentRef: text('parent_ref').notNull().references(() => parts.ref),
  childRef: text('child_ref').notNull().references(() => parts.ref),
  quantity: numeric('quantity', { precision: 12, scale: 3, mode: 'number' }).notNull(),
  position: integer('position').notNull(),
  note: text('note'),
  byName: text('by_name').notNull(),
  rowVersion: integer('row_version').notNull().default(1),
  ...timestamps,
}, (t) => [
  primaryKey({ columns: [t.parentRef, t.childRef] }),
  index('assembly_links_child_idx').on(t.childRef),
  check('assembly_links_self_check', sql`${t.parentRef} <> ${t.childRef}`),
  check('assembly_links_quantity_check', sql`${t.quantity} > 0`),
  check('assembly_links_position_check', sql`${t.position} between 1 and 9999`),
  check('assembly_links_note_check', optText(t.note)),
  check('assembly_links_by_check', notBlank(t.byName)),
  check('assembly_links_version_check', sql`${t.rowVersion} >= 1`),
]);

/**
 * Change requests (ECR) asked of Vigie from a part (ING-13; request DI-V1): the outbox of `vigie.pub_creer_demande_modification`
 * (mode INGENIUM_VIGIE). A request is never deleted; it is queued, then sent (Vigie's ECR number) or simulated (demonstration).
 */
export const ecrRequests = ingenium.table('ecr_requests', {
  id: id(),
  /** Idempotency key sent to Vigie (`p_id_externe`). */
  externalId: text('external_id').notNull().unique(),
  partRef: text('part_ref').notNull().references(() => parts.ref),
  /** Project the request comes from (a BOM), null from the reference. */
  projectCode: text('project_code'),
  reason: text('reason').notNull(),
  description: text('description'),
  requestedByName: text('requested_by_name').notNull(),
  requestedByUserId: uuid('requested_by_user_id'),
  state: text('state').notNull(),
  /** ECR number given by Vigie (ECR-2026-031). */
  ecrNumber: text('ecr_number'),
  attempts: integer('attempts').notNull().default(0),
  /** EN source text of the last refusal or failure, never a value of a person. */
  lastError: text('last_error'),
  sentAt: timestamp('sent_at', { withTimezone: true }),
  ...timestamps,
}, (t) => [
  index('ecr_requests_part_idx').on(t.partRef),
  check('ecr_requests_external_check', sql`${t.externalId} ~ '^[A-Za-z0-9._-]{1,100}$'`),
  check('ecr_requests_project_check', sql`${t.projectCode} is null or ${t.projectCode} ~ '^[A-Z]{3}-[0-9]{3}$'`),
  check('ecr_requests_reason_check', sql`btrim(${t.reason}) <> '' and length(${t.reason}) <= 2000`),
  check('ecr_requests_description_check', sql`${t.description} is null or (btrim(${t.description}) <> '' and length(${t.description}) <= 4000)`),
  check('ecr_requests_by_check', notBlank(t.requestedByName)),
  check('ecr_requests_state_check', inList(t.state, ['queued', 'sent', 'simulated'])),
  check('ecr_requests_number_check', sql`(${t.ecrNumber} is null) = (${t.state} = 'queued') and (${t.ecrNumber} is null or ${t.ecrNumber} ~ '^ECR-[0-9]{4}-[0-9]{3,5}$')`),
  check('ecr_requests_attempts_check', sql`${t.attempts} >= 0`),
  check('ecr_requests_error_check', optText(t.lastError)),
  check('ecr_requests_sent_check', sql`(${t.sentAt} is null) = (${t.state} = 'queued')`),
]);

/** The equipments of a Keystone project (R-185; keystone.pub_equipements_projet, request DI-K3): written only by the Keystone connector. */
export const equipmentMirror = ingenium.table('equipment_mirror', {
  projectCode: text('project_code').notNull().references(() => projectMirror.code, { onDelete: 'cascade' }),
  /** Equipment of the project (EQ-01), never reused by Keystone. */
  ref: text('ref').notNull(),
  machineTypeCode: text('machine_type_code'),
  quantity: integer('quantity').notNull(),
  /** Label typed by the project manager in Keystone (shown as typed). */
  label: text('label'),
  position: integer('position').notNull(),
  /** Machine code of Modulus's catalogue chosen for the line (matches the sold BOM, ING-08). */
  catalogueCode: text('catalogue_code'),
  source: text('source').notNull(),
  syncedAt: timestamp('synced_at', { withTimezone: true }).notNull(),
}, (t) => [
  primaryKey({ columns: [t.projectCode, t.ref] }),
  check('equipment_mirror_project_check', sql`${t.projectCode} ~ '^[A-Z]{3}-[0-9]{3}$'`),
  check('equipment_mirror_ref_check', matches(t.ref, BOM_FORMATS.equipment)),
  check('equipment_mirror_type_check', optText(t.machineTypeCode)),
  check('equipment_mirror_quantity_check', sql`${t.quantity} between 1 and 999`),
  check('equipment_mirror_label_check', optText(t.label)),
  check('equipment_mirror_position_check', sql`${t.position} between 0 and 999`),
  check('equipment_mirror_catalogue_check', sql`${t.catalogueCode} is null or ${matches(t.catalogueCode, BOM_FORMATS.machine)}`),
  check('equipment_mirror_source_check', inList(t.source, ['keystone', 'simulation'])),
]);
