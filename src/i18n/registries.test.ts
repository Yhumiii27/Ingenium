// The EN source strings kept in registries and passed to t() through a variable (screen titles and contents, roles,
// disciplines, connectors, journal areas, messages of the connectors) have their French too: the literal scan of
// ./completeness.test.ts does not see them.
import { describe, expect, it } from 'vitest';
import { ROLE_LABEL } from '@/config/roles';
import { SCREEN_CONTENT } from '@/config/screen-content';
import { SCREENS, SECTION_LABEL } from '@/config/screens';
import { SIGN_IN_ERROR } from '@/domain/auth';
import { JOURNAL_AREAS } from '@/domain/journal';
import { FORBIDDEN } from '@/domain/rights';
import { DISCIPLINE_LABEL, TEAM_ORIGIN_LABEL } from '@/domain/vocab';
import { CONNECTORS } from '@/server/integrations/connectors';
import { NOT_FOUND_TEXT } from '@/features/pages/not-found-text';
import {
  CHANGE_KIND_LABEL, HELD_IN_KEYSTONE, NOT_FOUND, STALE, CHECK_SEVERITY_LABEL, CHECK_STATUS_LABEL, CHECK_STEP, DELIVERABLE_STATUS_LABEL, DELIVERABLE_STEP, INPUT_STATE_LABEL, OUTPUT_STATE_LABEL, PARTY_LABEL,
} from '@/domain/register';
import { PID_TRANSFER_REASONS, TRANSFER_GAPS, TRANSFER_OBJECT_LABEL, TRANSFER_REASONS } from '@/domain/transfer';
import {
  IMPORT_REASONS, IMPORT_STATUS_LABEL, PART_STATUS_LABEL, PID_REFUSALS, PID_ROLE_LABEL, PID_SCOPE_LABEL, PID_SHEET_STATUS_LABEL, PID_STEP, PID_STEP_ACTION_LABEL,
  PID_STEP_STATE_LABEL, PID_TAG_KIND_LABEL, PID_TAG_STATUS_LABEL, TAG_FIELD_LABEL,
} from '@/domain/pid';
import { CODEX_GAP_LABEL, CODEX_STATUS_LABEL, CODEX_TYPE_LABEL, DEPOSIT_OUTCOME_LABEL } from '@/domain/codex';
import { EXPORT_FORMAT_LABEL, LIST_FIELD_LABEL, LIST_IMPORT_REFUSALS, LIST_IMPORT_STATUS_LABEL, LIST_KIND_LABEL, LIST_REASONS } from '@/domain/list-import';
import { DRAWING_REFUSALS, DRAWING_STATE_LABEL, DRAWING_TRANSFER_REASONS } from '@/domain/drawings';
import {
  EQUIVALENT_KIND_LABEL, MAKE_BUY_LABEL, PART_HISTORY_CHANGES, PART_MOVE_LABEL, PART_REFUSALS, PART_TYPE_LABEL, PART_UNIT_LABEL, PARTS_TRANSFER_GAPS, PARTS_TRANSFER_REASONS, VALIDATION_GAP,
  WEAR_SPARE_LABEL,
} from '@/domain/parts';
import {
  BOM_LINE_ORIGIN_LABEL, BOM_REFUSALS, BOM_REVISION_STATE_LABEL, BOM_SCOPE_LABEL, BOM_TRANSFER_GAPS, BOM_TRANSFER_REASONS, DIFF_KIND_LABEL, GAP_KIND_LABEL,
} from '@/domain/bom';
import { PACK_FAMILY_LABEL, PACK_INVALID_ERROR, PACK_REFUSALS, PACK_WEIGHTS_ERROR } from '@/domain/pack';
import { INTERFACE_DUE_LABEL, INTERFACE_SIDE_LABEL, INTERFACE_STATUS_LABEL, INTERFACE_STEP, INTERFACE_TRANSFER_REASONS } from '@/domain/interfaces';
import { CE_CATEGORY_LABEL, CE_DEFAULTS, CE_ITEM_STATUS_LABEL, CE_KIND_LABEL, CE_REFUSALS, CE_REGIME_LABEL, CE_ROUTE_LABEL } from '@/domain/ce';
import { FINDING_SEVERITY_LABEL, FINDING_STATUS_LABEL, REVIEW_KIND_LABEL, REVIEW_REFUSALS, REVIEW_STATUS_LABEL } from '@/domain/reviews';
import { STUDY_STATUS_LABEL, STUDY_TYPE_LABEL } from '@/domain/safety-studies';
import { D4_ALREADY, D4_UNREADABLE } from '@/server/integrations/keystone/delivery4';
import SAME from './same-in-french.json';
import { makeT } from './translate';

const fr = makeT('fr');
const same = new Set<string>(SAME.strings);
const untranslated = (list: readonly string[]) => [...new Set(list)].filter((s) => fr(s) === s && !same.has(s));

describe('French of the registries', () => {
  it('screens, sections, roles, disciplines, journal areas', () => {
    expect(untranslated([
      ...SCREENS.map((s) => s.title), ...Object.values(SECTION_LABEL), ...Object.values(SCREEN_CONTENT).flat(), ...Object.values(ROLE_LABEL),
      ...Object.values(DISCIPLINE_LABEL), ...Object.values(TEAM_ORIGIN_LABEL), ...JOURNAL_AREAS, FORBIDDEN, ...Object.values(NOT_FOUND_TEXT), ...Object.values(SIGN_IN_ERROR),
    ])).toEqual([]);
  });
  it('the engineering register: states, steps, parties, transfer and the refusals of its Server Functions', () => {
    expect(untranslated([
      ...Object.values(PARTY_LABEL), ...Object.values(DELIVERABLE_STATUS_LABEL), ...Object.values(CHECK_SEVERITY_LABEL), ...Object.values(CHECK_STATUS_LABEL),
      ...Object.values(INPUT_STATE_LABEL), ...Object.values(OUTPUT_STATE_LABEL), ...Object.values(CHANGE_KIND_LABEL), ...Object.values(DELIVERABLE_STEP).map((x) => x.label),
      ...Object.values(CHECK_STEP).map((x) => x.label), ...Object.values(TRANSFER_OBJECT_LABEL), ...TRANSFER_REASONS, NOT_FOUND, HELD_IN_KEYSTONE, STALE,
      'Some fields are missing or invalid', 'This input is already up to date', 'An outside document needs its title',
      'No deliverable of the project has this number: choose an outside provider', 'This discipline already consumes this document',
      'A deliverable of the project already has this number', 'A reason is required', 'This step is not open in the deliverable’s state',
      'Give the new revision (letter or number)', 'No deliverable of the project has this number', 'Blocked by an open blocking check of the discipline',
      'Unknown consistency rule', 'A note is required', 'This step is not open in the check’s state', 'Task not found',
      'A task for someone else belongs to a project of their team', 'This person is not on the project’s team', 'This step is not open in the task’s state',
      'The engineering register is already held by Ingenium', 'Transfer view of Keystone not readable (keystone.pub_reprise_registre_ingenierie: requests DI-K2, DI-M2)',
      'Transfer refused', 'Step recorded', 'Input confirmed', 'Generation recorded', 'Deliverable added', 'Input added', 'List declared', 'Check raised', 'Change recorded',
      'Rule saved', 'Task created', 'Dry run recorded', 'Register held by Ingenium',
    ])).toEqual([]);
  });
  it('the P&ID validation and the Codex connector: labels, steps and the refusals of their Server Functions', () => {
    expect(untranslated([
      ...Object.values(PID_SCOPE_LABEL), ...Object.values(PID_TAG_KIND_LABEL), ...Object.values(PID_ROLE_LABEL), ...Object.values(PID_SHEET_STATUS_LABEL),
      ...Object.values(PART_STATUS_LABEL), ...Object.values(PID_TAG_STATUS_LABEL), ...Object.values(PID_STEP).map((x) => x.label), ...Object.values(PID_STEP_STATE_LABEL),
      ...Object.values(PID_STEP_ACTION_LABEL), ...Object.values(PID_REFUSALS), ...Object.values(TAG_FIELD_LABEL), ...Object.values(IMPORT_REASONS),
      ...Object.values(IMPORT_STATUS_LABEL), ...PID_TRANSFER_REASONS, ...Object.values(CODEX_TYPE_LABEL), ...Object.values(CODEX_STATUS_LABEL),
      ...Object.values(CODEX_GAP_LABEL), ...Object.values(DEPOSIT_OUTCOME_LABEL),
      'P&ID sheet not found', 'Tag not found', 'A P&ID sheet of the project already has this number', 'A tag of the client’s scope maps to no part of ours',
      'Nothing changed', 'A tag of the project already has this name', 'An import of this sheet is already waiting: apply or discard it first', 'Import not found',
      'This import is already closed', 'The P&ID validation is already held by Ingenium', 'Transfer view of Keystone not readable (keystone.pub_reprise_pid: requests DI-K2, DI-M2)',
      'Choose the file to deposit', 'The file is too large for Codex (50 MB at most)', 'The Codex connector is off (INGENIUM_CODEX=off): deposit the file in Codex by hand',
      'Your employee number is not on the project’s team published by Keystone: Codex needs the document’s owner', 'Codex gave no number',
      'This file was already deposited: the deliverable is in the register', 'The deposit in Codex is not configured: deposit the file in Codex by hand',
      'The Codex URL is invalid', 'Codex could not be reached', 'The deposit is not open in Codex', 'The file is too large for Codex',
      'P&ID sheet registered', 'Import prepared: check its plan, then apply it', 'Tag added', 'Mapping recorded', 'Import applied', 'Import discarded',
      'Deliverable deposited in Codex and registered', 'P&ID held by Ingenium', 'Register a P&ID sheet', 'Import a tag list', 'Add a tag', 'Map to a part',
      'Change the part', 'Unlink', 'Apply the import', 'Discard', 'Deposit a deliverable in Codex', 'Deposit', 'Prepare the import', 'Dry run of the P&ID',
      'Switch the P&ID over', 'Read in Codex', 'Codex connector off', 'Codex unavailable: compared with the register', 'Codex unavailable',
    ])).toEqual([]);
  });
  it('the import assistant and the drawings: labels, reasons and the refusals of their Server Functions', () => {
    expect(untranslated([
      ...Object.values(LIST_KIND_LABEL), ...Object.values(LIST_FIELD_LABEL), ...Object.values(LIST_REASONS), ...Object.values(LIST_IMPORT_REFUSALS),
      ...Object.values(LIST_IMPORT_STATUS_LABEL), ...Object.values(EXPORT_FORMAT_LABEL), ...Object.values(DRAWING_STATE_LABEL), ...Object.values(DRAWING_REFUSALS),
      ...DRAWING_TRANSFER_REASONS, 'The drawings are already held by Ingenium', 'Transfer view of Keystone not readable (keystone.pub_reprise_plans: requests DI-K2, DI-M2)',
      'PDM vault unavailable', 'Simulated PDM vault (until the IT department validates the connector)', 'Synchronise the vault', 'Vault synchronised',
      'Dry run of the drawings', 'Switch the drawings over', 'Drawings held by Ingenium', 'Tool recorded', 'Import a list', 'Apply the import', 'Edit', 'Record',
    ])).toEqual([]);
  });
  it('the technical reference and the engineering BOM (delivery 3): labels, refusals, forms and messages', () => {
    expect(untranslated([
      ...Object.values(PART_TYPE_LABEL), ...Object.values(MAKE_BUY_LABEL), ...Object.values(PART_UNIT_LABEL), ...Object.values(WEAR_SPARE_LABEL),
      ...Object.values(EQUIVALENT_KIND_LABEL), ...Object.values(VALIDATION_GAP), ...Object.values(PART_MOVE_LABEL), ...Object.values(PART_REFUSALS),
      ...PARTS_TRANSFER_REASONS, ...PART_HISTORY_CHANGES, ...Object.values(BOM_REVISION_STATE_LABEL), ...Object.values(BOM_LINE_ORIGIN_LABEL), ...Object.values(BOM_SCOPE_LABEL),
      ...Object.values(GAP_KIND_LABEL), ...Object.values(DIFF_KIND_LABEL), ...Object.values(BOM_REFUSALS), ...BOM_TRANSFER_REASONS,
      'Waiting to be sent to Vigie', 'Received by Vigie', 'Simulated (demonstration)', 'Read in Modulus', 'Simulated Modulus (demonstration data set)', 'Modulus connector off',
      'Modulus unavailable', 'Read in Keystone (keystone.pub_affectations)', 'New part', 'Create', 'Part created', 'Edit the technical data', 'Technical data recorded', 'New revision', 'Start the revision',
      'New revision started', 'Part validated', 'Status recorded', 'Add an equivalent', 'Equivalent added', 'Remove', 'Equivalent removed', 'Add a component',
      'Component added', 'Component removed', 'Request a change', 'Send to Vigie', 'Change request sent to Vigie', 'Add a line', 'Line added', 'Line recorded',
      'Line removed', 'Start from the sold BOM', 'BOM started from the sold BOM', 'Release', 'Revision released', 'Release the revision', 'Edit',
      'Remove the lines under this assembly first', 'Vigie refused or could not be reached (request DI-V1 pending)', 'The parts are already held by Ingenium',
      'The bills of materials are already held by Ingenium', 'Switch the parts over first: the BOM refers to them',
      'Transfer view of Keystone not readable (keystone.pub_reprise_articles: requests DI-K2, DI-M2)',
      'Transfer view of Keystone not readable (keystone.pub_reprise_nomenclatures: requests DI-K2, DI-M2)', 'Dry run of the parts', 'Switch the parts over',
      'Parts held by Ingenium', 'Dry run of the BOMs', 'Switch the BOMs over', 'BOMs held by Ingenium', 'Technical reference', 'Engineering BOM',
      'The Vigie connector is off (INGENIUM_VIGIE=off): open the request in Vigie', 'Nothing changed', 'Some fields are missing or invalid', 'A reason is required',
    ])).toEqual([]);
  });
  it('delivery 4: pack, interfaces, CE file, design reviews, Vigie studies and the refusals of their Server Functions', () => {
    expect(untranslated([
      ...Object.values(PACK_FAMILY_LABEL), ...Object.values(PACK_REFUSALS), PACK_WEIGHTS_ERROR, PACK_INVALID_ERROR, ...Object.values(INTERFACE_SIDE_LABEL),
      ...Object.values(INTERFACE_STATUS_LABEL), ...Object.values(INTERFACE_STEP).map((x) => x.label), ...Object.values(INTERFACE_DUE_LABEL), ...INTERFACE_TRANSFER_REASONS,
      ...Object.values(CE_REGIME_LABEL), ...Object.values(CE_CATEGORY_LABEL), ...Object.values(CE_ROUTE_LABEL), ...Object.values(CE_KIND_LABEL),
      ...Object.values(CE_ITEM_STATUS_LABEL), ...Object.values(CE_DEFAULTS).flat().map((x) => x.title), ...Object.values(CE_REFUSALS), ...Object.values(REVIEW_KIND_LABEL),
      ...Object.values(REVIEW_STATUS_LABEL), ...Object.values(FINDING_SEVERITY_LABEL), ...Object.values(FINDING_STATUS_LABEL), ...Object.values(REVIEW_REFUSALS),
      ...Object.values(STUDY_TYPE_LABEL), ...Object.values(STUDY_STATUS_LABEL), ...Object.values(D4_ALREADY), ...Object.values(D4_UNREADABLE),
      'A heading done gives the Codex reference of its document', 'A note is required', 'A number reads "1.1.9"', 'A key reads "lowercase_letters"', 'A reason is required', 'A review is held on a past day or today', 'Add', 'Add a machine type', 'Add an entry', 'Add an equipment to the pack', 'Add an interface', 'Answer', 'Assess', 'Assessment recorded', 'CE file opened', 'CE file recorded', 'CE files held by Ingenium', 'Cancel', 'Cancel the review', 'Change the machine type', 'Close', 'Close the finding', 'Close the point', 'Close the review', 'Drawings held by Ingenium', 'Dry run of the CE files', 'Dry run of the P&ID', 'Dry run of the drawings', 'Dry run of the interfaces', 'Dry run of the pack', 'Dry run of the register', 'Dry run recorded', 'Edit', 'Edit the CE file', 'Edit the entry', 'Edit the interface', 'Edit the standard list', 'Engineering pack held by Ingenium', 'Entry recorded', 'Finding closed', 'Finding recorded', 'ING-11: the CE file leaves Keystone once Ingenium’s is ready, without delaying anything before 20 Jan 2027.', 'Interface added', 'Interface recorded', 'Interfaces held by Ingenium', 'Keystone read', 'Machine type recorded', 'Map a Codex type', 'Mapping recorded', 'Open', 'Open a CE file', 'P&ID held by Ingenium', 'Plan', 'Plan a review', 'Point closed', 'Point raised', 'Raise', 'Raise a point', 'Read Keystone now', 'Record', 'Record a finding', 'Record the holding', 'Register held by Ingenium', 'Review cancelled', 'Review closed', 'Review held', 'Review planned', 'Standard list recorded', 'Step recorded', 'Switch the CE files over', 'Switch the P&ID over', 'Switch the drawings over', 'Switch the interfaces over', 'Switch the pack over', 'Switch the register over', 'The CE marking comes after the EU declaration', 'The administrator switches it over from « Activity and integrations » (dry run first).', 'The declaration’s date needs its Codex reference', 'This finding is already closed', 'This interface is cancelled', 'This interface is closed', 'This person is not on the project’s team', 'This point is already closed', 'This step is not open in the interface’s state', 'Title is required (160 characters at most)', 'Unknown list',
    ])).toEqual([]);
  });
  it('the gaps of the transfer runs (Keystone\'s takeover views as published, DI-K2)', () => {
    expect(untranslated([
      ...Object.values(TRANSFER_GAPS), ...Object.values(PARTS_TRANSFER_GAPS), ...Object.values(BOM_TRANSFER_GAPS), 'Gaps', 'Gaps noted', 'All gaps', 'Keystone deliverable',
    ])).toEqual([]);
  });
  it('connectors and their messages', () => {
    expect(untranslated([
      ...CONNECTORS.map((c) => c.how), ...CONNECTORS.map((c) => c.object).filter((o) => !/[./]/.test(o)), 'Off', 'Simulation', 'Views of the shared server', 'Read Keystone now', 'Keystone read',
      'Simulated Keystone (demonstration data set)', 'Keystone views not readable (grant of Matrix missing or view absent)',
      'The Keystone connector is off (INGENIUM_KEYSTONE=off)',
      'Blocking expected inputs', 'Deliverables to release this week', 'Open consistency checks', 'P&ID tags not tied to a part', 'Parts to validate', 'ECO keys expected',
    ])).toEqual([]);
  });
});
