// The deposits of Ingenium in Codex (POST /api/documents, request DI-X1): one row per attempt, append-only (trigger of the
// migration 0006) — what was asked, Codex's answer and the number it gave. The file is relayed and forgotten: Ingenium keeps the
// number only (Norma P-6). Never a value of a person beyond the name of who deposited.
import { sql } from 'drizzle-orm';
import { check, index, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { CODEX_TYPES, DEPOSIT_OUTCOMES } from '@/domain/codex';
import { REGISTER_FORMATS } from '@/domain/register';
import { DISCIPLINE_CODES, PG_FORMATS } from '@/domain/vocab';
import { ingenium } from './_schema';
import { id, inList, matches, notBlank } from './_common';

export const codexDeposits = ingenium.table('codex_deposits', {
  id: id(),
  projectCode: text('project_code').notNull(),
  discipline: text('discipline').notNull(),
  /** `ingenium:<project>/<discipline>/<sha>`: makes the deposit replayable in Codex. */
  sourceRef: text('source_ref').notNull(),
  typeCode: text('type_code').notNull(),
  title: text('title').notNull(),
  /** SHA-256 of the file relayed (hex). */
  sha256: text('sha256').notNull(),
  outcome: text('outcome').notNull(),
  /** The number Codex gave (or the simulation), null when refused. */
  codexNumber: text('codex_number'),
  /** EN source text of a refusal (Codex's reason quoted), null otherwise. */
  message: text('message'),
  occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull(),
  byName: text('by_name').notNull(),
  byUserId: uuid('by_user_id'),
}, (t) => [
  index('codex_deposits_project_idx').on(t.projectCode, t.occurredAt),
  check('codex_deposits_project_check', matches(t.projectCode, PG_FORMATS.projectCode)),
  check('codex_deposits_discipline_check', inList(t.discipline, DISCIPLINE_CODES)),
  check('codex_deposits_source_ref_check', sql`${t.sourceRef} ~ '^ingenium:[^[:cntrl:]]{1,190}$'`),
  check('codex_deposits_type_check', inList(t.typeCode, CODEX_TYPES)),
  check('codex_deposits_title_check', notBlank(t.title)),
  check('codex_deposits_sha_check', sql`${t.sha256} ~ '^[0-9a-f]{64}$'`),
  check('codex_deposits_outcome_check', inList(t.outcome, DEPOSIT_OUTCOMES)),
  check('codex_deposits_number_check', sql`(${t.outcome} = 'refused') = (${t.codexNumber} is null) and (${t.codexNumber} is null or ${matches(t.codexNumber, REGISTER_FORMATS.documentNumber)})`),
  check('codex_deposits_message_check', sql`(${t.outcome} = 'refused') = (${t.message} is not null) and (${t.message} is null or btrim(${t.message}) <> '')`),
  check('codex_deposits_by_check', notBlank(t.byName)),
]);
