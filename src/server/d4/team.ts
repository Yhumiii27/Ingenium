import 'server-only';
// The engineering team of a project as Keystone publishes it (team_mirror), with e-mails: owners of interfaces, chairs,
// participants and owners of findings are chosen in it (their tasks reach them by e-mail).
import { eq } from 'drizzle-orm';
import type { DisciplineCode } from '@/domain/vocab';
import { teamMirror } from '@/server/db/schema';
import type { DB, Tx } from '@/server/db/types';

export interface TeamPerson { email: string; name: string; discipline: DisciplineCode | null; activity: string | null }

export async function teamOf(q: DB | Tx, code: string): Promise<TeamPerson[]> {
  const rows = await q.select().from(teamMirror).where(eq(teamMirror.projectCode, code));
  const out = new Map<string, TeamPerson>();
  for (const r of rows) if (r.email && !out.has(r.email)) out.set(r.email, { email: r.email, name: r.personName, discipline: r.discipline as DisciplineCode | null, activity: r.activity });
  return [...out.values()].sort((a, b) => a.name.localeCompare(b.name));
}
