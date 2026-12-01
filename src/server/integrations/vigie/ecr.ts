import 'server-only';
// Change requests (ECR) asked of Vigie from a part (delivery 3; ING-13, request DI-V1): ECR and ECO stay in Vigie (CV-06); Ingenium
// only opens a request, through Vigie's function vigie.pub_creer_demande_modification (mode `views`, once Vigie admits ingenium_app
// as a caller and Matrix grants the execution), and shows the number Vigie gives with a deep link. The request is queued in
// ecr_requests in the transaction of the write, then sent after it (never inside: a call to another tool never blocks a write);
// the job `vigie-outbox` sends again what is still queued. In `simulation` (demonstration) the request gets a simulated number
// and nothing is sent. Never an INSERT in Vigie's schema.
import { and, asc, eq, sql } from 'drizzle-orm';
import type { ConnectorMode } from '@/domain/vocab';
import { writeAudit } from '@/server/db/helpers';
import { ecrRequests } from '@/server/db/schema';
import type { DB, Tx } from '@/server/db/types';
import { log } from '@/server/log';

export const ECR_FUNCTION = 'vigie.pub_creer_demande_modification';
export const ECR_STATE_LABEL: Record<'queued' | 'sent' | 'simulated', string> = { queued: 'Waiting to be sent to Vigie', sent: 'Received by Vigie', simulated: 'Simulated (demonstration)' };

/** The deep link to a request in Vigie (NEXT_PUBLIC_VIGIE_URL), null when Vigie's address is not set. */
export function vigieChangeUrl(ecr: string | null): string | null {
  const base = process.env.NEXT_PUBLIC_VIGIE_URL?.trim();
  if (!base) return null;
  return `${base.replace(/\/+$/, '')}/modifications-techniques${ecr ? `?onglet=demandes&sel=${encodeURIComponent(ecr)}` : ''}`;
}

/** A simulated ECR number (demonstration): ECR-<year>-9NN, never one of Vigie's. */
async function simulatedNumber(q: DB | Tx, at: Date): Promise<string> {
  const year = at.getUTCFullYear();
  const [r] = await q.select({ n: sql<number>`count(*)::int` }).from(ecrRequests).where(eq(ecrRequests.state, 'simulated'));
  return `ECR-${year}-${900 + r.n + 1}`;
}

/**
 * Sends the queued requests (all of them, or only `id`). In `simulation` each gets a simulated number; in `views` each is sent to
 * Vigie's function — a refusal (caller not admitted yet, DI-V1) leaves it queued with the reason, sent again later. Never throws.
 */
export async function deliverEcrRequests(db: DB, opts: { mode: ConnectorMode; id?: string; now?: Date }): Promise<{ sent: number; failed: number }> {
  if (opts.mode === 'off') return { sent: 0, failed: 0 };
  const queued = await db.select().from(ecrRequests).where(and(eq(ecrRequests.state, 'queued'), opts.id ? eq(ecrRequests.id, opts.id) : undefined)).orderBy(asc(ecrRequests.createdAt)).limit(50);
  let sent = 0;
  let failed = 0;
  for (const r of queued) {
    const at = opts.now ?? new Date();
    try {
      let number: string;
      if (opts.mode === 'simulation') number = await simulatedNumber(db, at);
      else {
        const res = await db.execute(sql`select ${sql.raw(ECR_FUNCTION)}(${r.externalId}, 'modification', ${r.partRef}, ${r.reason}, ${r.description}, ${r.requestedByUserId}, ${r.requestedByName}, null, null, ${at.toISOString()}::timestamptz) as ecr`);
        number = String((res.rows[0] as { ecr: unknown }).ecr ?? '');
        if (!/^ECR-[0-9]{4}-[0-9]{3,5}$/.test(number)) throw new Error('Vigie gave no ECR number');
      }
      await db.transaction(async (tx) => {
        await tx.update(ecrRequests).set({ state: opts.mode === 'simulation' ? 'simulated' : 'sent', ecrNumber: number, sentAt: at, attempts: r.attempts + 1, lastError: null, updatedAt: at })
          .where(and(eq(ecrRequests.id, r.id), eq(ecrRequests.state, 'queued')));
        await writeAudit(tx, {
          occurredAt: at, actorName: 'Vigie', actorUserId: null, objectRef: r.partRef, area: 'Connectors', entityType: 'ecr_request', entityId: r.id,
          change: opts.mode === 'simulation' ? `change request ${number} simulated` : `change request received by Vigie: ${number}`,
        });
      });
      sent++;
    } catch (e) {
      failed++;
      log.warn('Change request not sent to Vigie', { component: 'vigie', error: e instanceof Error ? e.message : String(e) });
      await db.update(ecrRequests).set({ attempts: r.attempts + 1, lastError: 'Vigie refused or could not be reached (request DI-V1 pending)', updatedAt: at }).where(eq(ecrRequests.id, r.id));
    }
  }
  return { sent, failed };
}
