'use server';
// Server Functions of the design reviews (delivery 4, ING-15; an object of Ingenium only, nothing held in Keystone). Each validates
// its input, reads the project in the viewer's scope, checks the right (the engineering lead plans, records the holding, closes
// and cancels; the engineers of the project's team record findings; a finding is closed by its owner or the lead), re-reads the
// row in its transaction (optimistic lock), writes, journals and rewrites the projection of the tasks (an open finding is a task
// of its owner; a held review whose major findings are handled is an approval of the leads).
import { and, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { ActionResult } from '@/components/app/ActionForm';
import { isDocumentNumber, STALE } from '@/domain/register';
import { FORBIDDEN } from '@/domain/rights';
import {
  FINDING_SEVERITIES, REVIEW_KINDS, REVIEW_REFUSALS, closesFinding, leadsReviews, nextReviewNumber, recordsFindings, reviewCloseRefusal,
  type FindingSeverity, type FindingStatus, type ReviewStatus,
} from '@/domain/reviews';
import { DISCIPLINE_CODES } from '@/domain/vocab';
import { writeAudit } from '@/server/db/helpers';
import { designReviews, reviewFindings, reviewParticipants } from '@/server/db/schema';
import type { Tx } from '@/server/db/types';
import { teamOf } from '@/server/d4/team';
import { auditActor, fields, INVALID, list, refuse, writeD4, type D4Context } from '@/server/d4/write';

const AREA = 'Design reviews';
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((s) => !Number.isNaN(Date.parse(`${s}T00:00:00Z`)));
const optText = (max: number) => z.string().trim().max(max).optional().transform((v) => (v ? v : null));
const docs = z.array(z.string().trim().toUpperCase().refine(isDocumentNumber)).max(20);

const PlanForm = z.object({
  kind: z.enum(REVIEW_KINDS), title: z.string().trim().min(1).max(200), plannedOn: day, chair: z.string().trim().email(), equipment: optText(60), deliverables: docs,
  participants: z.array(z.string().trim().email()).max(40), others: z.string().max(2000).optional(),
});

/** Outside participants typed one per line: « Name — role ». */
function parseOthers(text: string | undefined): { name: string; role: string | null }[] {
  return (text ?? '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean).slice(0, 20).map((l) => {
    const [name, ...rest] = l.split(/\s+[—–-]\s+/);
    return { name: name.slice(0, 120), role: rest.join(' — ').slice(0, 80) || null };
  });
}

export async function planReviewAction(_p: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const raw = fields(fd);
  const f = PlanForm.safeParse({
    ...raw, participants: list(raw.participants), deliverables: list(raw.deliverables).flatMap((x) => String(x).split(/[\s,;]+/)).filter(Boolean),
  });
  if (!f.success) return { ok: false, error: INVALID };
  return writeD4(fd.get('project'), null, async (c, tx, _today, now) => {
    if (!leadsReviews(c.actor)) refuse(FORBIDDEN);
    const team = await teamOf(tx, c.project.code);
    const chair = team.find((p) => p.email === f.data.chair.toLowerCase()) ?? refuse('This person is not on the project’s team');
    const used = (await tx.select({ n: designReviews.number }).from(designReviews).where(eq(designReviews.projectCode, c.project.code))).map((r) => r.n);
    const number = nextReviewNumber(used, 'REV');
    const [row] = await tx.insert(designReviews).values({
      projectCode: c.project.code, number, kind: f.data.kind, title: f.data.title, plannedOn: f.data.plannedOn, status: 'planned', chairName: chair.name, chairEmail: chair.email,
      equipmentRef: f.data.equipment, deliverables: [...new Set(f.data.deliverables)], createdAt: now, updatedAt: now,
    }).returning({ id: designReviews.id });
    const seen = new Set<string>();
    for (const email of new Set([chair.email, ...f.data.participants.map((e) => e.toLowerCase())])) {
      const p = team.find((x) => x.email === email) ?? refuse('This person is not on the project’s team');
      if (seen.has(p.name)) continue;
      seen.add(p.name);
      await tx.insert(reviewParticipants).values({ reviewId: row.id, personName: p.name, email: p.email, discipline: p.discipline, roleLabel: p.activity, createdAt: now });
    }
    for (const o of parseOthers(f.data.others)) {
      if (seen.has(o.name)) continue;
      seen.add(o.name);
      await tx.insert(reviewParticipants).values({ reviewId: row.id, personName: o.name, roleLabel: o.role, createdAt: now });
    }
    await writeAudit(tx, { ...auditActor(c, AREA), objectRef: `${c.project.code} ${number}`, change: `${f.data.kind} review planned on ${f.data.plannedOn}`, entityType: 'design_review', entityId: row.id });
  });
}

async function lockedReview(tx: Tx, c: D4Context, id: unknown, version: unknown) {
  const i = z.string().uuid().safeParse(id);
  const v = z.coerce.number().int().min(1).safeParse(version);
  if (!i.success || !v.success) return refuse(INVALID);
  const [row] = await tx.select().from(designReviews).where(and(eq(designReviews.id, i.data), eq(designReviews.projectCode, c.project.code))).for('update');
  if (!row) return refuse(REVIEW_REFUSALS.review);
  if (row.rowVersion !== v.data) refuse(STALE);
  return row;
}

/** Records that the review was held (its day, who attended). */
export async function holdReviewAction(_p: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const heldOn = day.safeParse(fd.get('heldOn'));
  const attended = new Set(fd.getAll('attended').map(String));
  if (!heldOn.success) return { ok: false, error: INVALID };
  return writeD4(fd.get('project'), null, async (c, tx, today, now) => {
    const row = await lockedReview(tx, c, fd.get('id'), fd.get('version'));
    if (!leadsReviews(c.actor)) refuse(FORBIDDEN);
    if (row.status !== 'planned') refuse(REVIEW_REFUSALS.state);
    if (heldOn.data > today) refuse('A review is held on a past day or today');
    await tx.update(designReviews).set({ status: 'held', heldOn: heldOn.data, rowVersion: sql`${designReviews.rowVersion} + 1`, updatedAt: now }).where(eq(designReviews.id, row.id));
    for (const p of await tx.select().from(reviewParticipants).where(eq(reviewParticipants.reviewId, row.id)))
      await tx.update(reviewParticipants).set({ attended: attended.has(p.id) }).where(eq(reviewParticipants.id, p.id));
    await writeAudit(tx, { ...auditActor(c, AREA), objectRef: `${c.project.code} ${row.number}`, change: `review held on ${heldOn.data} (${attended.size} present)`, entityType: 'design_review', entityId: row.id });
  });
}

const FindingForm = z.object({
  text: z.string().trim().min(1).max(1000), severity: z.enum(FINDING_SEVERITIES), discipline: z.union([z.enum(DISCIPLINE_CODES), z.literal('')]).optional().transform((x) => x || null),
  owner: z.string().trim().email(), dueOn: z.union([day, z.literal('')]).optional().transform((x) => x || null),
  deliverable: z.string().trim().toUpperCase().optional().transform((x) => x || null).refine((x) => x === null || isDocumentNumber(x)),
});

/** Records a finding of a held review: an action of its owner (a person of the project's team). */
export async function addFindingAction(_p: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const f = FindingForm.safeParse(Object.fromEntries(['text', 'severity', 'discipline', 'owner', 'dueOn', 'deliverable'].map((k) => [k, fd.get(k) ?? undefined])));
  if (!f.success) return { ok: false, error: INVALID };
  return writeD4(fd.get('project'), null, async (c, tx, _today, now) => {
    const row = await lockedReview(tx, c, fd.get('id'), fd.get('version'));
    if (!recordsFindings(c.actor)) refuse(FORBIDDEN);
    if (row.status !== 'held') refuse(row.status === 'planned' ? REVIEW_REFUSALS.notHeld : REVIEW_REFUSALS.closed);
    const owner = (await teamOf(tx, c.project.code)).find((p) => p.email === f.data.owner.toLowerCase()) ?? refuse('This person is not on the project’s team');
    const used = (await tx.select({ n: reviewFindings.number }).from(reviewFindings).where(eq(reviewFindings.reviewId, row.id))).map((r) => r.n);
    const number = nextReviewNumber(used, 'F');
    const [fr] = await tx.insert(reviewFindings).values({
      reviewId: row.id, number, text: f.data.text, severity: f.data.severity, discipline: f.data.discipline ?? owner.discipline, ownerName: owner.name, ownerEmail: owner.email,
      dueOn: f.data.dueOn, deliverable: f.data.deliverable, status: 'open', createdAt: now, updatedAt: now,
    }).returning({ id: reviewFindings.id });
    await tx.update(designReviews).set({ rowVersion: sql`${designReviews.rowVersion} + 1`, updatedAt: now }).where(eq(designReviews.id, row.id));
    await writeAudit(tx, { ...auditActor(c, AREA), objectRef: `${c.project.code} ${row.number} ${number}`, change: `${f.data.severity} finding recorded for ${owner.name}`, entityType: 'review_finding', entityId: fr.id });
  });
}

/** Closes a finding (done or cancelled) with a note: its owner or the engineering lead. */
export async function closeFindingAction(_p: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const id = z.string().uuid().safeParse(fd.get('finding'));
  const version = z.coerce.number().int().min(1).safeParse(fd.get('version'));
  const outcome = z.enum(['done', 'cancelled']).safeParse(fd.get('outcome'));
  const note = z.string().trim().min(1).max(500).safeParse(fd.get('note'));
  if (!id.success || !version.success || !outcome.success) return { ok: false, error: INVALID };
  if (!note.success) return { ok: false, error: 'A note is required' };
  return writeD4(fd.get('project'), null, async (c, tx, _today, now) => {
    const [r] = await tx.select({ f: reviewFindings, rev: designReviews }).from(reviewFindings).innerJoin(designReviews, eq(designReviews.id, reviewFindings.reviewId))
      .where(and(eq(reviewFindings.id, id.data), eq(designReviews.projectCode, c.project.code))).for('update');
    if (!r) refuse(REVIEW_REFUSALS.finding);
    if (r.f.rowVersion !== version.data) refuse(STALE);
    if (r.f.status !== 'open') refuse('This finding is already closed');
    if (!closesFinding(c.actor, r.f)) refuse(FORBIDDEN);
    if (outcome.data === 'cancelled' && !leadsReviews(c.actor)) refuse(FORBIDDEN);
    await tx.update(reviewFindings).set({ status: outcome.data, closingNote: note.data, closedByName: c.viewer.name, closedAt: now, rowVersion: sql`${reviewFindings.rowVersion} + 1`, updatedAt: now })
      .where(eq(reviewFindings.id, r.f.id));
    await writeAudit(tx, { ...auditActor(c, AREA), objectRef: `${c.project.code} ${r.rev.number} ${r.f.number}`, change: `finding ${outcome.data}`, entityType: 'review_finding', entityId: r.f.id, reason: note.data });
  });
}

/** Closes a held review with its conclusion, once no major finding is open; or cancels a review not closed, with a reason. */
export async function closeReviewAction(_p: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const cancel = fd.get('step') === 'cancel';
  const text = String(fd.get(cancel ? 'reason' : 'conclusion') ?? '').trim().slice(0, 1000) || null;
  if (!text) return { ok: false, error: cancel ? 'A reason is required' : 'A conclusion is required' };
  return writeD4(fd.get('project'), null, async (c, tx, _today, now) => {
    const row = await lockedReview(tx, c, fd.get('id'), fd.get('version'));
    if (!leadsReviews(c.actor)) refuse(FORBIDDEN);
    if (cancel) {
      if (row.status === 'closed' || row.status === 'cancelled') refuse(REVIEW_REFUSALS.closed);
      await tx.update(designReviews).set({ status: 'cancelled', reason: text, rowVersion: sql`${designReviews.rowVersion} + 1`, updatedAt: now }).where(eq(designReviews.id, row.id));
    } else {
      const findings = await tx.select({ severity: reviewFindings.severity, status: reviewFindings.status }).from(reviewFindings).where(eq(reviewFindings.reviewId, row.id));
      const refusal = reviewCloseRefusal({ status: row.status as ReviewStatus }, findings as { severity: FindingSeverity; status: FindingStatus }[], text);
      if (refusal) refuse(refusal);
      await tx.update(designReviews).set({ status: 'closed', conclusion: text, closedAt: now, closedByName: c.viewer.name, rowVersion: sql`${designReviews.rowVersion} + 1`, updatedAt: now })
        .where(eq(designReviews.id, row.id));
    }
    await writeAudit(tx, {
      ...auditActor(c, AREA), objectRef: `${c.project.code} ${row.number}`, change: cancel ? 'review cancelled' : 'review closed', entityType: 'design_review', entityId: row.id, reason: cancel ? text : null,
    });
  });
}
