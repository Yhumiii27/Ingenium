import 'server-only';
// The directory of the suite, read in Clavis's publication clavis.pub_personnes (shared server; link of DI-M1 for ingenium_app).
// Used where another tool needs the person's identifier common to the suite: the employee number (`matricule`, EMP-…) — e.g. the
// owner of a document deposited in Codex (POST /api/documents takes `ownerMatricule`). Looked up by the Clavis person id (`oid` of
// the sign-in token), else by the professional e-mail. Never writes; a view that cannot be read is a state, never an error.
import { sql } from 'drizzle-orm';
import type { DB } from '@/server/db/types';
import { log } from '@/server/log';

export const CLAVIS_PEOPLE_VIEW = 'clavis.pub_personnes';

export type DirectoryLookup = { source: 'clavis'; matricule: string | null } | { source: 'unavailable'; matricule: null };

/** The person's employee number in clavis.pub_personnes (by Clavis id, else by e-mail), or why it is unknown (never throws). */
export async function clavisMatriculeOf(db: DB, who: { oid: string | null; email: string }): Promise<DirectoryLookup> {
  const email = who.email.trim().toLowerCase();
  if (!who.oid && !email) return { source: 'clavis', matricule: null };
  try {
    const r = (await db.execute(sql`select v.matricule from ${sql.raw(CLAVIS_PEOPLE_VIEW)} v
      where (${who.oid}::text is not null and v.personne_id::text = ${who.oid}) or (${email} <> '' and lower(v.email) = ${email})
      order by (v.personne_id::text = ${who.oid ?? ''}) desc, v.actif desc nulls last limit 1`)) as unknown as { rows: { matricule: unknown }[] };
    const m = r.rows[0]?.matricule;
    return { source: 'clavis', matricule: typeof m === 'string' && m.trim() ? m.trim() : null };
  } catch (e) {
    log.info('clavis.pub_personnes not read (view absent or not granted)', { component: 'clavis', error: e instanceof Error ? e.message : String(e) });
    return { source: 'unavailable', matricule: null };
  }
}
