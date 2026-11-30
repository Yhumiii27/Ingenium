import 'server-only';
// Roles granted by Clavis, read in its publication clavis.pub_acces on the shared server (Norma § 6; INGENIUM_ACCESS_FROM_CLAVIS=on).
// Read with Ingenium's own connection (role ingenium_app, SELECT granted by Matrix — request M-1) at sign-in and on every request,
// so a change made by IT in Clavis applies at the next page. Never writes. A failure (view or grant missing) throws: the caller
// refuses the access (fail closed).
import { sql } from 'drizzle-orm';
import { getDb } from '@/server/db/client';

export const CLAVIS_ACCESS_VIEW = 'clavis.pub_acces';

/** The person's Ingenium row of clavis.pub_acces (`personne_id` = the `oid` of the sign-in token), or null. */
export async function readClavisAccess(personId: string): Promise<Record<string, unknown> | null> {
  return (await readClavisAccesses(personId)).ingenium;
}

type Row = Record<string, unknown>;
const parse = (r: Row | string): Row => (typeof r === 'string' ? (JSON.parse(r) as Row) : r);

/**
 * The person's rows of clavis.pub_acces for Ingenium and for Keystone, in one query: Ingenium's gives the roles, Keystone's
 * whether the person is Keystone's portfolio director (`isKeystoneDirector`, CF-1 applied on 30 Nov 2026).
 */
export async function readClavisAccesses(personId: string): Promise<{ ingenium: Row | null; keystone: Row | null }> {
  const db = await getDb();
  const res = (await db.execute(sql`select v.application as a, to_jsonb(v) as r from ${sql.raw(CLAVIS_ACCESS_VIEW)} v
    where v.personne_id::text = ${personId} and v.application in ('ingenium', 'keystone')`)) as unknown as { rows: { a: string; r: Row | string }[] };
  const of = (app: string) => {
    const r = res.rows.find((x) => x.a === app)?.r;
    return r == null ? null : parse(r);
  };
  return { ingenium: of('ingenium'), keystone: of('keystone') };
}
