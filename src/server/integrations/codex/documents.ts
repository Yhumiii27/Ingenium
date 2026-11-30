import 'server-only';
// Codex connector, reading side (lot 2b; docs/spec/05 § 1, request DI-X1): the state of the documents whose numbers Ingenium holds
// (deliverables of the register, P&ID sheets) read in codex.pub_documents at display time (mode `views` of INGENIUM_CODEX, once
// Matrix grants the reading to ingenium_app — DI-M1), or the demonstration's simulation (./codex-demo.ts plus the documents
// simulated deposits created). The view does not publish « très confidentiel » documents; a document Codex does not publish
// reads « not found ». A source that cannot be read is a state (« Codex unavailable »), never a page error. Never writes to
// Codex here: the deposit is ./deposit.ts.
import { desc, eq, sql } from 'drizzle-orm';
import { codexStatusOf, type CodexDoc, type CodexSource } from '@/domain/codex';
import type { ConnectorMode } from '@/domain/vocab';
import { codexDeposits } from '@/server/db/schema';
import type { DB, Tx } from '@/server/db/types';
import { log } from '@/server/log';
import { simulatedCodexDocuments } from './codex-demo';

export const CODEX_DOCUMENTS_VIEW = 'codex.pub_documents';

export interface CodexRead {
  source: CodexSource;
  /** By the number Ingenium holds (an alias of Codex — a former number — finds the document too). */
  docs: Map<string, CodexDoc>;
}

/** The documents of `numbers` in Codex (never throws). */
export async function codexDocuments(q: DB | Tx, numbers: readonly string[], mode: ConnectorMode): Promise<CodexRead> {
  const docs = new Map<string, CodexDoc>();
  const wanted = [...new Set(numbers)];
  if (mode === 'off') return { source: 'off', docs };
  if (!wanted.length) return { source: mode === 'views' ? 'codex' : 'simulation', docs };
  if (mode === 'simulation') {
    const deposited = await q.select({ number: codexDeposits.codexNumber, title: codexDeposits.title, project: codexDeposits.projectCode })
      .from(codexDeposits).where(eq(codexDeposits.outcome, 'simulated'));
    for (const d of [...simulatedCodexDocuments(), ...deposited.map((x): CodexDoc => ({ id: x.number!, title: x.title, status: 'draft', revInForce: null, revWorking: 'A', projectCode: x.project }))])
      if (wanted.includes(d.id)) docs.set(d.id, d);
    return { source: 'simulation', docs };
  }
  try {
    const r = await q.execute(sql`select id, title, status, rev_in_force, rev_working, project_code, aliases from codex.pub_documents
      where id = any(${wanted}::text[]) or coalesce(aliases, '{}') && ${wanted}::text[]`);
    for (const row of r.rows as { id: string; title: string; status: string; rev_in_force: string | null; rev_working: string | null; project_code: string | null; aliases: string[] | null }[]) {
      const doc: CodexDoc = { id: row.id, title: row.title, status: codexStatusOf(row.status), revInForce: row.rev_in_force, revWorking: row.rev_working, projectCode: row.project_code };
      for (const n of [row.id, ...(row.aliases ?? [])]) if (wanted.includes(n)) docs.set(n, doc);
    }
    return { source: 'codex', docs };
  } catch (e) {
    log.info('codex.pub_documents not read (view absent or not granted)', { component: 'codex', error: e instanceof Error ? e.message : String(e) });
    return { source: 'unavailable', docs };
  }
}

/**
 * Deep link to a document in Codex: `/documents/{id}`, Codex's contract for the other tools (CX-08 of Codex docs/api.md; a
 * former number redirects to the current one). Null without NEXT_PUBLIC_CODEX_URL.
 */
export function codexDocumentUrl(id: string): string | null {
  const base = process.env.NEXT_PUBLIC_CODEX_URL?.trim();
  if (!base) return null;
  return `${base.replace(/\/+$/, '')}/documents/${encodeURIComponent(id.trim())}`;
}

/** The deposits of a project (newest first), for the register's pages. */
export async function depositsOf(q: DB | Tx, projectCode: string, limit = 10) {
  return q.select().from(codexDeposits).where(eq(codexDeposits.projectCode, projectCode)).orderBy(desc(codexDeposits.occurredAt)).limit(limit);
}
