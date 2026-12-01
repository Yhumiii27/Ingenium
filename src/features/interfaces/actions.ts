'use server';
// Server Functions of the interface register (delivery 4, ING-10). Each validates its input, reads the project in the viewer's
// scope, refuses while Keystone holds the interfaces, checks the right (the engineers of the side's discipline and the engineering
// lead write an interface; the lead reopens and cancels with a reason), re-reads the row in its transaction (optimistic lock),
// writes, journals and rewrites the projection of the tasks (an interface due within 14 days is a task of its owner).
import { and, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { ActionResult } from '@/components/app/ActionForm';
import {
  INTERFACE_SIDES, INTERFACE_STEP, addsInterface, isInterfaceStep, mayTakeInterfaceStep, nextInterfaceNumber, writesInterface, type InterfaceSide, type InterfaceStatus,
} from '@/domain/interfaces';
import { isDocumentNumber, NOT_FOUND, STALE } from '@/domain/register';
import { FORBIDDEN } from '@/domain/rights';
import { writeAudit } from '@/server/db/helpers';
import { interfacePoints, interfaces } from '@/server/db/schema';
import type { Tx } from '@/server/db/types';
import { teamOf } from '@/server/d4/team';
import { auditActor, fields, INVALID, list, refuse, writeD4, type D4Context } from '@/server/d4/write';

const AREA = 'Interfaces';
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((s) => !Number.isNaN(Date.parse(`${s}T00:00:00Z`)));
const optText = (max: number) => z.string().trim().max(max).optional().transform((v) => (v ? v : null));
const docs = z.array(z.string().trim().toUpperCase().refine(isDocumentNumber)).max(20);

const Form = z.object({
  side: z.enum(INTERFACE_SIDES), title: z.string().trim().min(1).max(200), otherParty: z.string().trim().min(1).max(120), dataExpected: z.string().trim().min(1).max(500),
  neededBy: day, owner: z.string().trim().min(1).max(160), equipment: optText(60), deliverables: docs,
});

const parse = (fd: FormData) => {
  const raw = fields(fd);
  const deliverables = list(raw.deliverables).flatMap((x) => String(x).split(/[\s,;]+/)).filter(Boolean);
  return Form.safeParse({ ...raw, deliverables });
};

/** The owner: a person of the project's team (by e-mail: their tasks), or a name typed for someone outside it. */
async function ownerOf(tx: Tx, c: D4Context, owner: string): Promise<{ name: string; email: string | null }> {
  if (!owner.includes('@')) return { name: owner, email: null };
  const p = (await teamOf(tx, c.project.code)).find((x) => x.email === owner.toLowerCase());
  return p ? { name: p.name, email: p.email } : refuse('This person is not on the project’s team');
}

export async function addInterfaceAction(_p: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const f = parse(fd);
  if (!f.success) return { ok: false, error: INVALID };
  return writeD4(fd.get('project'), 'interfaces', async (c, tx, _today, now) => {
    if (!addsInterface(c.actor) || !writesInterface(c.actor, f.data.side)) refuse(FORBIDDEN);
    const used = (await tx.select({ n: interfaces.number }).from(interfaces).where(eq(interfaces.projectCode, c.project.code))).map((r) => r.n);
    const number = nextInterfaceNumber(used);
    const owner = await ownerOf(tx, c, f.data.owner);
    const [row] = await tx.insert(interfaces).values({
      projectCode: c.project.code, number, title: f.data.title, side: f.data.side, otherParty: f.data.otherParty, dataExpected: f.data.dataExpected, neededBy: f.data.neededBy,
      status: 'open', ownerName: owner.name, ownerEmail: owner.email, equipmentRef: f.data.equipment, deliverables: [...new Set(f.data.deliverables)], source: 'ingenium', createdAt: now, updatedAt: now,
    }).returning({ id: interfaces.id });
    await writeAudit(tx, { ...auditActor(c, AREA), objectRef: `${c.project.code} ${number}`, change: `interface added: ${f.data.side}, needed by ${f.data.neededBy}`, entityType: 'interface', entityId: row.id });
  });
}

async function lockedInterface(tx: Tx, c: D4Context, id: unknown, version: unknown) {
  const i = z.string().uuid().safeParse(id);
  const v = z.coerce.number().int().min(1).safeParse(version);
  if (!i.success || !v.success) refuse(INVALID);
  const [row] = await tx.select().from(interfaces).where(and(eq(interfaces.id, i.data!), eq(interfaces.projectCode, c.project.code))).for('update');
  if (!row) refuse(NOT_FOUND);
  if (row.rowVersion !== v.data) refuse(STALE);
  return row;
}

export async function editInterfaceAction(_p: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const f = parse(fd);
  if (!f.success) return { ok: false, error: INVALID };
  return writeD4(fd.get('project'), 'interfaces', async (c, tx, _today, now) => {
    const row = await lockedInterface(tx, c, fd.get('id'), fd.get('version'));
    if (!writesInterface(c.actor, row.side as InterfaceSide) || !writesInterface(c.actor, f.data.side)) refuse(FORBIDDEN);
    if (row.status === 'cancelled') refuse('This interface is cancelled');
    const owner = await ownerOf(tx, c, f.data.owner);
    const after = {
      title: f.data.title, side: f.data.side, otherParty: f.data.otherParty, dataExpected: f.data.dataExpected, neededBy: f.data.neededBy, ownerName: owner.name, ownerEmail: owner.email,
      equipmentRef: f.data.equipment, deliverables: [...new Set(f.data.deliverables)],
    };
    await tx.update(interfaces).set({ ...after, rowVersion: sql`${interfaces.rowVersion} + 1`, updatedAt: now }).where(eq(interfaces.id, row.id));
    await writeAudit(tx, {
      ...auditActor(c, AREA), objectRef: `${c.project.code} ${row.number}`, change: 'interface edited', entityType: 'interface', entityId: row.id,
      before: { title: row.title, side: row.side, neededBy: row.neededBy, ownerName: row.ownerName, deliverables: row.deliverables }, after,
    });
  });
}

/** A step of an interface: freeze its content, mark it received (stamped with the business day), reopen or cancel (lead, reason). */
export async function interfaceStepAction(_p: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const step = fd.get('step');
  if (!isInterfaceStep(step)) return { ok: false, error: INVALID };
  const def = INTERFACE_STEP[step];
  const reason = String(fd.get('reason') ?? '').trim().slice(0, 500) || null;
  if (def.reason && !reason) return { ok: false, error: 'A reason is required' };
  return writeD4(fd.get('project'), 'interfaces', async (c, tx, today, now) => {
    const row = await lockedInterface(tx, c, fd.get('id'), fd.get('version'));
    if (!def.from.includes(row.status as InterfaceStatus)) refuse('This step is not open in the interface’s state');
    if (!mayTakeInterfaceStep(c.actor, step, row.side as InterfaceSide)) refuse(FORBIDDEN);
    await tx.update(interfaces).set({
      status: def.to, receivedOn: def.to === 'received' ? today : null, reason: def.to === 'cancelled' ? reason : null,
      rowVersion: sql`${interfaces.rowVersion} + 1`, updatedAt: now,
    }).where(eq(interfaces.id, row.id));
    await writeAudit(tx, {
      ...auditActor(c, AREA), objectRef: `${c.project.code} ${row.number}`, change: `${step}: ${row.status} → ${def.to}`, entityType: 'interface', entityId: row.id, reason,
    });
  });
}

/** Raises an open point on an interface (anyone who writes it, or the project's team in its side). */
export async function addPointAction(_p: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const text = z.string().trim().min(1).max(500).safeParse(fd.get('text'));
  if (!text.success) return { ok: false, error: INVALID };
  return writeD4(fd.get('project'), 'interfaces', async (c, tx, today, now) => {
    const row = await lockedInterface(tx, c, fd.get('id'), fd.get('version'));
    if (!writesInterface(c.actor, row.side as InterfaceSide)) refuse(FORBIDDEN);
    if (row.status === 'cancelled' || row.status === 'received') refuse('This interface is closed');
    await tx.insert(interfacePoints).values({ interfaceId: row.id, text: text.data, raisedOn: today, raisedByName: c.viewer.name, createdAt: now });
    await writeAudit(tx, { ...auditActor(c, AREA), objectRef: `${c.project.code} ${row.number}`, change: 'open point raised', entityType: 'interface', entityId: row.id });
  });
}

/** Records the answer of an open point and closes it (it never changes again). */
export async function closePointAction(_p: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const id = z.string().uuid().safeParse(fd.get('point'));
  const answer = z.string().trim().min(1).max(500).safeParse(fd.get('answer'));
  if (!id.success || !answer.success) return { ok: false, error: INVALID };
  return writeD4(fd.get('project'), 'interfaces', async (c, tx, today) => {
    const [p] = await tx.select({ point: interfacePoints, iface: interfaces }).from(interfacePoints).innerJoin(interfaces, eq(interfaces.id, interfacePoints.interfaceId))
      .where(and(eq(interfacePoints.id, id.data), eq(interfaces.projectCode, c.project.code))).for('update');
    if (!p) refuse(NOT_FOUND);
    if (!writesInterface(c.actor, p.iface.side as InterfaceSide)) refuse(FORBIDDEN);
    if (p.point.closedOn) refuse('This point is already closed');
    await tx.update(interfacePoints).set({ answer: answer.data, closedOn: today, closedByName: c.viewer.name }).where(eq(interfacePoints.id, p.point.id));
    await writeAudit(tx, { ...auditActor(c, AREA), objectRef: `${c.project.code} ${p.iface.number}`, change: 'open point answered and closed', entityType: 'interface', entityId: p.iface.id });
  });
}
