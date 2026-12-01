// Delivery 4: the engineering pack (standard lists per machine type, the machine type of each equipment of a project, the
// mapping of Codex document types to the families), the interface register, the CE technical file and the design reviews.
// Every column has its constraint (Norma § 4). The rows of the pack, the interfaces and the CE files follow the rule « one source
// per object » (docs/spec/06): Keystone's mirror (source keystone | simulation, rewritten by the connector) until the object's
// switch-over, then held by Ingenium (source ingenium, or imported_at set); a held row is never deleted (triggers of the
// migration 0012). The reviews are Ingenium's only. Completeness, lateness and readiness are computed on read, never stored.
import { sql } from 'drizzle-orm';
import { boolean, check, date, index, integer, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core';
import { CE_CATEGORIES, CE_FORMATS, CE_KINDS, CE_REGIMES, CE_ROUTES, EHSR_STATUSES, KEYSTONE_DELIVERABLE_FORMAT, TECH_STATUSES } from '@/domain/ce';
import { INTERFACE_FORMATS, INTERFACE_SIDES, INTERFACE_STATUSES } from '@/domain/interfaces';
import { EQUIPMENT_REF, PACK_FAMILIES, PACK_FORMATS } from '@/domain/pack';
import { REGISTER_FORMATS, REGISTER_SOURCES } from '@/domain/register';
import { DISCIPLINE_CODES, PG_FORMATS } from '@/domain/vocab';
import { FINDING_SEVERITIES, FINDING_STATUSES, REVIEW_FORMATS, REVIEW_KINDS, REVIEW_STATUSES } from '@/domain/reviews';
import { ingenium } from './_schema';
import { id, inList, matches, notBlank, timestamps } from './_common';

const projectCode = () => text('project_code').notNull();
/** Every element of a text array matches a document number (or the array is empty). */
const docsOk = (col: Parameters<typeof notBlank>[0]) => {
  const re = REGISTER_FORMATS.documentNumber.replace(/^\^/, '').replace(/\$$/, '');
  return sql`array_to_string(${col}, ',') ~ ${sql.raw(`'^(${re}(,${re})*)?$'`)}`;
};
const optDoc = (col: Parameters<typeof notBlank>[0]) => sql`${col} is null or ${matches(col, REGISTER_FORMATS.documentNumber)}`;
const optBlank = (col: Parameters<typeof notBlank>[0]) => sql`${col} is null or btrim(${col}) <> ''`;

// ── Engineering pack ──────────────────────────────────────────────────────────────────────────────────────────────

/** The standard list of a machine type: one row per family (weight in whole %, minimum number of documents expected). */
export const packTemplates = ingenium.table('pack_templates', {
  id: id(),
  machineType: text('machine_type').notNull(),
  family: text('family').notNull(),
  weight: integer('weight').notNull(),
  minExpected: integer('min_expected').notNull(),
  source: text('source').notNull(),
  keystoneId: text('keystone_id'),
  importedAt: timestamp('imported_at', { withTimezone: true }),
  ...timestamps,
}, (t) => [
  unique('pack_templates_unique').on(t.machineType, t.family),
  check('pack_templates_type_check', matches(t.machineType, PACK_FORMATS.machineType)),
  check('pack_templates_family_check', inList(t.family, PACK_FAMILIES)),
  check('pack_templates_weight_check', sql`${t.weight} between 0 and 100`),
  check('pack_templates_min_check', sql`${t.minExpected} between 0 and 99`),
  check('pack_templates_source_check', inList(t.source, REGISTER_SOURCES)),
]);

/** The machine type of each equipment of a project (R-185), in equipment order (position 0 = the main machine). */
export const packEquipments = ingenium.table('pack_equipments', {
  id: id(),
  projectCode: projectCode(),
  equipmentRef: text('equipment_ref').notNull(),
  machineType: text('machine_type').notNull(),
  position: integer('position').notNull(),
  source: text('source').notNull(),
  keystoneId: text('keystone_id'),
  importedAt: timestamp('imported_at', { withTimezone: true }),
  ...timestamps,
}, (t) => [
  unique('pack_equipments_unique').on(t.projectCode, t.equipmentRef),
  check('pack_equipments_project_check', matches(t.projectCode, PG_FORMATS.projectCode)),
  check('pack_equipments_ref_check', matches(t.equipmentRef, EQUIPMENT_REF)),
  check('pack_equipments_type_check', matches(t.machineType, PACK_FORMATS.machineType)),
  check('pack_equipments_position_check', sql`${t.position} >= 0`),
  check('pack_equipments_source_check', inList(t.source, REGISTER_SOURCES)),
]);

/** Codex document type → family of the pack (Keystone's document_types.pack_family). */
export const packDocumentTypes = ingenium.table('pack_document_types', {
  codexType: text('codex_type').primaryKey(),
  family: text('family').notNull(),
  source: text('source').notNull(),
  ...timestamps,
}, (t) => [
  check('pack_document_types_type_check', matches(t.codexType, PACK_FORMATS.codexType)),
  check('pack_document_types_family_check', inList(t.family, PACK_FAMILIES)),
  check('pack_document_types_source_check', inList(t.source, REGISTER_SOURCES)),
]);

// ── Interfaces ────────────────────────────────────────────────────────────────────────────────────────────────────

export const interfaces = ingenium.table('interfaces', {
  id: id(),
  projectCode: projectCode(),
  /** IF-01, the business identifier in its project (never changes). */
  number: text('number').notNull(),
  title: text('title').notNull(),
  side: text('side').notNull(),
  otherParty: text('other_party').notNull(),
  dataExpected: text('data_expected').notNull(),
  neededBy: date('needed_by', { mode: 'string' }).notNull(),
  receivedOn: date('received_on', { mode: 'string' }),
  status: text('status').notNull(),
  ownerName: text('owner_name').notNull(),
  /** E-mail of the owner on the project's team (their tasks), lower case; null for someone outside it. */
  ownerEmail: text('owner_email'),
  equipmentRef: text('equipment_ref'),
  /** Deliverables of the register the interface feeds (Codex numbers). */
  deliverables: text('deliverables').array().notNull().default(sql`'{}'::text[]`),
  reason: text('reason'),
  source: text('source').notNull(),
  keystoneId: text('keystone_id'),
  importedAt: timestamp('imported_at', { withTimezone: true }),
  rowVersion: integer('row_version').notNull().default(1),
  ...timestamps,
}, (t) => [
  unique('interfaces_unique').on(t.projectCode, t.number),
  check('interfaces_project_check', matches(t.projectCode, PG_FORMATS.projectCode)),
  check('interfaces_number_check', matches(t.number, INTERFACE_FORMATS.number)),
  check('interfaces_title_check', notBlank(t.title)),
  check('interfaces_side_check', inList(t.side, INTERFACE_SIDES)),
  check('interfaces_party_check', notBlank(t.otherParty)),
  check('interfaces_data_check', notBlank(t.dataExpected)),
  check('interfaces_status_check', inList(t.status, INTERFACE_STATUSES)),
  check('interfaces_received_check', sql`(${t.status} = 'received') = (${t.receivedOn} is not null)`),
  check('interfaces_reason_check', sql`(${t.status} <> 'cancelled' or (${t.reason} is not null)) and ${optBlank(t.reason)}`),
  check('interfaces_owner_check', notBlank(t.ownerName)),
  check('interfaces_email_check', sql`${t.ownerEmail} is null or ${t.ownerEmail} ~ '^[^@\\s]+@[^@\\s]+$'`),
  check('interfaces_equipment_check', optBlank(t.equipmentRef)),
  check('interfaces_deliverables_check', docsOk(t.deliverables)),
  check('interfaces_source_check', inList(t.source, REGISTER_SOURCES)),
  check('interfaces_version_check', sql`${t.rowVersion} >= 1`),
]);

/** An open point of an interface and its answer; once closed it never changes (trigger). */
export const interfacePoints = ingenium.table('interface_points', {
  id: id(),
  interfaceId: uuid('interface_id').notNull().references(() => interfaces.id),
  text: text('text').notNull(),
  raisedOn: date('raised_on', { mode: 'string' }).notNull(),
  raisedByName: text('raised_by_name').notNull(),
  answer: text('answer'),
  closedOn: date('closed_on', { mode: 'string' }),
  closedByName: text('closed_by_name'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index('interface_points_interface_idx').on(t.interfaceId),
  check('interface_points_text_check', notBlank(t.text)),
  check('interface_points_by_check', notBlank(t.raisedByName)),
  check('interface_points_closed_check', sql`(${t.closedOn} is null) = (${t.answer} is null) and ${optBlank(t.answer)} and ${optBlank(t.closedByName)}`),
]);

// ── CE technical file ─────────────────────────────────────────────────────────────────────────────────────────────

/** The lists of the CE file (« CE lists »): Annex III headings and Annex IV headings, numbers and short titles only. */
export const ceRequirements = ingenium.table('ce_requirements', {
  id: id(),
  kind: text('kind').notNull(),
  code: text('code').notNull(),
  title: text('title').notNull(),
  position: integer('position').notNull(),
  active: boolean('active').notNull().default(true),
  /** A default heading of the Regulation (its title is an EN source string, translated); an added one is shown as typed. */
  isDefault: boolean('is_default').notNull().default(false),
  ...timestamps,
}, (t) => [
  unique('ce_requirements_unique').on(t.kind, t.code),
  check('ce_requirements_kind_check', inList(t.kind, CE_KINDS)),
  check('ce_requirements_code_check', sql`(${t.kind} = 'ehsr' and ${matches(t.code, CE_FORMATS.ehsrCode)}) or (${t.kind} = 'techfile' and ${matches(t.code, CE_FORMATS.techCode)})`),
  check('ce_requirements_title_check', notBlank(t.title)),
  check('ce_requirements_position_check', sql`${t.position} >= 0`),
]);

/** The CE file of one equipment of a project. */
export const ceFiles = ingenium.table('ce_files', {
  id: id(),
  projectCode: projectCode(),
  equipmentRef: text('equipment_ref').notNull(),
  regime: text('regime'),
  category: text('category'),
  route: text('route'),
  standards: text('standards').array().notNull().default(sql`'{}'::text[]`),
  riskAssessmentRef: text('risk_assessment_ref'),
  instructionsRef: text('instructions_ref'),
  declarationRef: text('declaration_ref'),
  declarationSignatory: text('declaration_signatory'),
  declarationOn: date('declaration_on', { mode: 'string' }),
  ceMarkingOn: date('ce_marking_on', { mode: 'string' }),
  /** Planned day the machine is placed on the market (the Regulation applies from 20 Jan 2027). */
  placedOnMarketOn: date('placed_on_market_on', { mode: 'string' }),
  source: text('source').notNull(),
  keystoneId: text('keystone_id'),
  importedAt: timestamp('imported_at', { withTimezone: true }),
  rowVersion: integer('row_version').notNull().default(1),
  ...timestamps,
}, (t) => [
  unique('ce_files_unique').on(t.projectCode, t.equipmentRef),
  check('ce_files_project_check', matches(t.projectCode, PG_FORMATS.projectCode)),
  check('ce_files_equipment_check', notBlank(t.equipmentRef)),
  check('ce_files_regime_check', sql`${t.regime} is null or ${inList(t.regime, CE_REGIMES)}`),
  check('ce_files_category_check', sql`${t.category} is null or ${inList(t.category, CE_CATEGORIES)}`),
  check('ce_files_route_check', sql`${t.route} is null or ${inList(t.route, CE_ROUTES)}`),
  check('ce_files_risk_check', optDoc(t.riskAssessmentRef)),
  check('ce_files_instructions_check', optDoc(t.instructionsRef)),
  check('ce_files_declaration_check', optDoc(t.declarationRef)),
  check('ce_files_signatory_check', optBlank(t.declarationSignatory)),
  check('ce_files_declared_check', sql`${t.declarationOn} is null or ${t.declarationRef} is not null`),
  check('ce_files_marking_check', sql`${t.ceMarkingOn} is null or ${t.declarationOn} is not null`),
  check('ce_files_source_check', inList(t.source, REGISTER_SOURCES)),
  check('ce_files_version_check', sql`${t.rowVersion} >= 1`),
]);

/** The assessment of one requirement or heading in a file (absent = not assessed). */
export const ceFileItems = ingenium.table('ce_file_items', {
  id: id(),
  fileId: uuid('file_id').notNull().references(() => ceFiles.id),
  kind: text('kind').notNull(),
  code: text('code').notNull(),
  status: text('status').notNull(),
  codexRef: text('codex_ref'),
  deliverable: text('deliverable'),
  note: text('note'),
  updatedByName: text('updated_by_name').notNull(),
  /** Keystone's contractual deliverable named by the heading (« D-021 »), kept as given at the transfer; never a Codex number. */
  keystoneDeliverable: text('keystone_deliverable'),
  ...timestamps,
}, (t) => [
  unique('ce_file_items_unique').on(t.fileId, t.kind, t.code),
  check('ce_file_items_kind_check', inList(t.kind, CE_KINDS)),
  check('ce_file_items_status_check', sql`(${t.kind} = 'ehsr' and ${inList(t.status, EHSR_STATUSES)}) or (${t.kind} = 'techfile' and ${inList(t.status, TECH_STATUSES)})`),
  check('ce_file_items_codex_check', optDoc(t.codexRef)),
  check('ce_file_items_deliverable_check', optDoc(t.deliverable)),
  check('ce_file_items_note_check', optBlank(t.note)),
  check('ce_file_items_by_check', notBlank(t.updatedByName)),
  check('ce_file_items_keystone_deliverable_check', sql`${t.keystoneDeliverable} is null or ${matches(t.keystoneDeliverable, KEYSTONE_DELIVERABLE_FORMAT)}`),
]);

// ── Design reviews (ING-15) ───────────────────────────────────────────────────────────────────────────────────────

export const designReviews = ingenium.table('design_reviews', {
  id: id(),
  projectCode: projectCode(),
  number: text('number').notNull(),
  kind: text('kind').notNull(),
  title: text('title').notNull(),
  plannedOn: date('planned_on', { mode: 'string' }).notNull(),
  heldOn: date('held_on', { mode: 'string' }),
  status: text('status').notNull(),
  chairName: text('chair_name').notNull(),
  chairEmail: text('chair_email'),
  equipmentRef: text('equipment_ref'),
  /** Deliverables reviewed (Codex numbers). */
  deliverables: text('deliverables').array().notNull().default(sql`'{}'::text[]`),
  conclusion: text('conclusion'),
  reason: text('reason'),
  closedByName: text('closed_by_name'),
  closedAt: timestamp('closed_at', { withTimezone: true }),
  rowVersion: integer('row_version').notNull().default(1),
  ...timestamps,
}, (t) => [
  unique('design_reviews_unique').on(t.projectCode, t.number),
  check('design_reviews_project_check', matches(t.projectCode, PG_FORMATS.projectCode)),
  check('design_reviews_number_check', matches(t.number, REVIEW_FORMATS.number)),
  check('design_reviews_kind_check', inList(t.kind, REVIEW_KINDS)),
  check('design_reviews_title_check', notBlank(t.title)),
  check('design_reviews_status_check', inList(t.status, REVIEW_STATUSES)),
  check('design_reviews_held_check', sql`${t.status} not in ('held', 'closed') or ${t.heldOn} is not null`),
  check('design_reviews_closed_check', sql`(${t.status} = 'closed') = (${t.closedAt} is not null) and (${t.closedAt} is null or (${t.conclusion} is not null and ${t.closedByName} is not null))`),
  check('design_reviews_reason_check', sql`(${t.status} <> 'cancelled' or ${t.reason} is not null) and ${optBlank(t.reason)}`),
  check('design_reviews_chair_check', notBlank(t.chairName)),
  check('design_reviews_email_check', sql`${t.chairEmail} is null or ${t.chairEmail} ~ '^[^@\\s]+@[^@\\s]+$'`),
  check('design_reviews_equipment_check', optBlank(t.equipmentRef)),
  check('design_reviews_deliverables_check', docsOk(t.deliverables)),
  check('design_reviews_conclusion_check', optBlank(t.conclusion)),
  check('design_reviews_version_check', sql`${t.rowVersion} >= 1`),
]);

export const reviewParticipants = ingenium.table('review_participants', {
  id: id(),
  reviewId: uuid('review_id').notNull().references(() => designReviews.id),
  personName: text('person_name').notNull(),
  email: text('email'),
  /** Discipline of the participant, null for someone outside the design offices (client, project lead, site). */
  discipline: text('discipline'),
  /** Role at the review, as typed (« Client », « Chef de projet »). */
  roleLabel: text('role_label'),
  attended: boolean('attended'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  unique('review_participants_unique').on(t.reviewId, t.personName),
  check('review_participants_name_check', notBlank(t.personName)),
  check('review_participants_email_check', sql`${t.email} is null or ${t.email} ~ '^[^@\\s]+@[^@\\s]+$'`),
  check('review_participants_discipline_check', sql`${t.discipline} is null or ${inList(t.discipline, DISCIPLINE_CODES)}`),
  check('review_participants_role_check', optBlank(t.roleLabel)),
]);

/** A finding of a review: an action of its owner (My tasks) until done or cancelled. */
export const reviewFindings = ingenium.table('review_findings', {
  id: id(),
  reviewId: uuid('review_id').notNull().references(() => designReviews.id),
  number: text('number').notNull(),
  text: text('text').notNull(),
  severity: text('severity').notNull(),
  discipline: text('discipline'),
  ownerName: text('owner_name').notNull(),
  ownerEmail: text('owner_email'),
  dueOn: date('due_on', { mode: 'string' }),
  deliverable: text('deliverable'),
  status: text('status').notNull(),
  closingNote: text('closing_note'),
  closedByName: text('closed_by_name'),
  closedAt: timestamp('closed_at', { withTimezone: true }),
  rowVersion: integer('row_version').notNull().default(1),
  ...timestamps,
}, (t) => [
  unique('review_findings_unique').on(t.reviewId, t.number),
  check('review_findings_number_check', matches(t.number, REVIEW_FORMATS.finding)),
  check('review_findings_text_check', notBlank(t.text)),
  check('review_findings_severity_check', inList(t.severity, FINDING_SEVERITIES)),
  check('review_findings_discipline_check', sql`${t.discipline} is null or ${inList(t.discipline, DISCIPLINE_CODES)}`),
  check('review_findings_owner_check', notBlank(t.ownerName)),
  check('review_findings_email_check', sql`${t.ownerEmail} is null or ${t.ownerEmail} ~ '^[^@\\s]+@[^@\\s]+$'`),
  check('review_findings_deliverable_check', optDoc(t.deliverable)),
  check('review_findings_status_check', inList(t.status, FINDING_STATUSES)),
  check('review_findings_closed_check', sql`(${t.status} = 'open') = (${t.closedAt} is null) and (${t.closedAt} is null or (${t.closingNote} is not null and btrim(${t.closingNote}) <> '' and ${t.closedByName} is not null))`),
  check('review_findings_version_check', sql`${t.rowVersion} >= 1`),
]);
