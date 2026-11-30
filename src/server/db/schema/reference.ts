// Reference data of Ingenium (docs/spec/04 § 2): the engineering disciplines. Kept by the administration from delivery 2; seeded
// with the four disciplines of the bureaux d'études (ING-D1 gives the real list, leads and headcount).
import { sql } from 'drizzle-orm';
import { boolean, check, integer, text, timestamp } from 'drizzle-orm/pg-core';
import { DISCIPLINE_CODES } from '@/domain/vocab';
import { ingenium } from './_schema';
import { inList, notBlank } from './_common';

export const disciplines = ingenium.table('disciplines', {
  /** Stable code (process, mechanical, electrical, automation): the key of the project screens and of the scope. */
  code: text('code').primaryKey(),
  /** Name in French as typed by the administration (shown as typed). */
  label: text('label').notNull(),
  position: integer('position').notNull(),
  active: boolean('active').notNull().default(true),
  /** ING-D1: role of the discipline's lead (never a name), headcount and tools, as typed by the administration; null until given. */
  leadRole: text('lead_role'),
  engineers: integer('engineers'),
  designers: integer('designers'),
  tools: text('tools').array(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  check('disciplines_code_check', inList(t.code, DISCIPLINE_CODES)),
  check('disciplines_label_check', notBlank(t.label)),
  check('disciplines_position_check', sql`${t.position} between 1 and 99`),
  check('disciplines_lead_check', sql`${t.leadRole} is null or btrim(${t.leadRole}) <> ''`),
  check('disciplines_headcount_check', sql`(${t.engineers} is null or ${t.engineers} between 0 and 999) and (${t.designers} is null or ${t.designers} between 0 and 999)`),
]);
