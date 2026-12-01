'use server';
// Server Functions of the administration. Each checks the right server-side (the viewer's roles read in Clavis) before acting.
import { revalidatePath } from 'next/cache';
import type { ActionResult } from '@/components/app/ActionForm';
import { can, FORBIDDEN } from '@/domain/rights';
import { getConfig } from '@/server/config';
import { getDb } from '@/server/db/client';
import { syncKeystone } from '@/server/integrations/keystone/sync';
import { transferRegister } from '@/server/integrations/keystone/register';
import { transferPid } from '@/server/integrations/keystone/pid';
import { transferDrawings } from '@/server/integrations/keystone/drawings';
import { transferDelivery4 } from '@/server/integrations/keystone/delivery4';
import { CE_REFUSALS, CE_SWITCH_FROM } from '@/domain/ce';
import { eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { isRuleCode } from '@/domain/register';
import { businessToday } from '@/server/clock';
import { writeAudit } from '@/server/db/helpers';
import { consistencyRules } from '@/server/db/schema';
import { rebuildPublishedTasks } from '@/server/tasks/projection';
import { getViewer } from '@/server/session';

/** « Read now » of the Keystone connector (administration): reads the views or the simulation, journals the run. */
export async function readKeystoneNowAction(): Promise<ActionResult> {
  const viewer = await getViewer();
  if (!can(viewer.roles, 'administration')) return { ok: false, error: FORBIDDEN };
  const mode = getConfig().connectors.keystone;
  if (mode === 'off') return { ok: false, error: 'The Keystone connector is off (INGENIUM_KEYSTONE=off)' };
  const r = await syncKeystone(await getDb(), { mode, requestedBy: { userId: viewer.userId, name: viewer.name, role: viewer.role } });
  revalidatePath('/', 'layout');
  return r.outcome === 'ok' ? { ok: true } : { ok: false, error: r.message ?? 'Keystone views not readable (grant of Matrix missing or view absent)' };
}

const RuleForm = z.object({
  code: z.string().trim().toLowerCase().refine(isRuleCode), label: z.string().trim().min(1).max(80), active: z.enum(['on', 'off']).optional(),
});

/** Adds or edits a consistency rule (administration; ING-D2 gives the real list). A rule is never deleted: it is deactivated. */
export async function saveRuleAction(_p: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const viewer = await getViewer();
  if (!can(viewer.roles, 'administration') && !can(viewer.roles, 'validate_parts')) return { ok: false, error: FORBIDDEN };
  const f = RuleForm.safeParse({ code: fd.get('code') ?? '', label: fd.get('label') ?? '', active: fd.get('active') ?? undefined });
  if (!f.success) return { ok: false, error: 'Some fields are missing or invalid' };
  const db = await getDb();
  await db.transaction(async (tx) => {
    const [cur] = await tx.select().from(consistencyRules).where(eq(consistencyRules.code, f.data.code)).for('update');
    const active = f.data.active !== 'off';
    if (cur) await tx.update(consistencyRules).set({ label: f.data.label, active, updatedAt: new Date() }).where(eq(consistencyRules.code, cur.code));
    else {
      const [{ n }] = await tx.select({ n: sql<number>`coalesce(max(${consistencyRules.position}), 0)::int` }).from(consistencyRules);
      await tx.insert(consistencyRules).values({ code: f.data.code, label: f.data.label, position: n + 1, active });
    }
    await writeAudit(tx, {
      actorName: viewer.name, actorUserId: viewer.userId, actorRole: viewer.role, objectRef: `Rule ${f.data.code}`, area: 'Administration',
      change: cur ? `consistency rule edited${cur.active !== active ? (active ? ', activated' : ', deactivated') : ''}` : 'consistency rule added',
      before: cur ? { label: cur.label, active: cur.active } : null, after: { label: f.data.label, active },
    });
  });
  revalidatePath('/', 'layout');
  return { ok: true };
}

/** Transfer of an object from Keystone (the register, lot 2a; the P&ID, lot 2b): a dry run (nothing changed), or applied once. */
async function transfer(apply: boolean, object: 'register' | 'pid' | 'drawings' = 'register'): Promise<ActionResult> {
  const viewer = await getViewer();
  if (!can(viewer.roles, 'administration')) return { ok: false, error: FORBIDDEN };
  if (object === 'drawings') {
    const r = await transferDrawings(await getDb(), {
      mode: getConfig().connectors.keystone, apply, today: await businessToday(), actor: { userId: viewer.userId, name: viewer.name, role: viewer.role },
    });
    revalidatePath('/', 'layout');
    return r.ok ? { ok: true } : { ok: false, error: r.error ?? 'Transfer refused' };
  }
  const run = object === 'pid' ? transferPid : transferRegister;
  const r = await run(await getDb(), {
    mode: getConfig().connectors.keystone, apply, today: await businessToday(),
    actor: { userId: viewer.userId, name: viewer.name, role: viewer.role }, afterApply: (tx) => rebuildPublishedTasks(tx).then(() => undefined),
  });
  revalidatePath('/', 'layout');
  return r.ok ? { ok: true } : { ok: false, error: r.error ?? 'Transfer refused' };
}

/** Transfer of the parts or of the BOMs (delivery 3): a dry run, or applied once (the BOMs once the parts are held). */
async function transferReference(apply: boolean, object: 'parts' | 'bom'): Promise<ActionResult> {
  const viewer = await getViewer();
  if (!can(viewer.roles, 'administration')) return { ok: false, error: FORBIDDEN };
  const { transferParts } = await import('@/server/integrations/keystone/parts');
  const { transferBom } = await import('@/server/integrations/keystone/bom');
  const db = await getDb();
  const opts = { mode: getConfig().connectors.keystone, apply, actor: { userId: viewer.userId, name: viewer.name, role: viewer.role } };
  const r = object === 'parts' ? await transferParts(db, opts) : await transferBom(db, opts);
  if (r.ok && apply) await db.transaction((tx) => rebuildPublishedTasks(tx));
  revalidatePath('/', 'layout');
  return r.ok ? { ok: true } : { ok: false, error: r.error ?? 'Transfer refused' };
}

export async function dryRunPartsTransferAction(): Promise<ActionResult> {
  return transferReference(false, 'parts');
}

export async function applyPartsTransferAction(): Promise<ActionResult> {
  return transferReference(true, 'parts');
}

export async function dryRunBomTransferAction(): Promise<ActionResult> {
  return transferReference(false, 'bom');
}

export async function applyBomTransferAction(): Promise<ActionResult> {
  return transferReference(true, 'bom');
}

export async function dryRunRegisterTransferAction(): Promise<ActionResult> {
  return transfer(false);
}

export async function applyRegisterTransferAction(): Promise<ActionResult> {
  return transfer(true);
}

export async function dryRunPidTransferAction(): Promise<ActionResult> {
  return transfer(false, 'pid');
}

export async function applyPidTransferAction(): Promise<ActionResult> {
  return transfer(true, 'pid');
}

export async function dryRunDrawingsTransferAction(): Promise<ActionResult> {
  return transfer(false, 'drawings');
}

export async function applyDrawingsTransferAction(): Promise<ActionResult> {
  return transfer(true, 'drawings');
}

/**
 * Delivery 4: transfer of the engineering pack, the interfaces or the CE files from Keystone — a dry run, or applied once. The CE
 * files are switched over only from 21 Jan 2027 (ING-11 default, ING-62: nothing delays the CE work before the Machinery
 * Regulation applies); a dry run is always possible.
 */
async function transferD4(object: 'pack' | 'interfaces' | 'ce', apply: boolean): Promise<ActionResult> {
  const viewer = await getViewer();
  if (!can(viewer.roles, 'administration')) return { ok: false, error: FORBIDDEN };
  const today = await businessToday();
  if (object === 'ce' && apply && today < CE_SWITCH_FROM) return { ok: false, error: CE_REFUSALS.early };
  const r = await transferDelivery4(await getDb(), object, {
    mode: getConfig().connectors.keystone, apply, today, actor: { userId: viewer.userId, name: viewer.name, role: viewer.role },
    afterApply: (tx) => rebuildPublishedTasks(tx).then(() => undefined),
  });
  revalidatePath('/', 'layout');
  return r.ok ? { ok: true } : { ok: false, error: r.error ?? 'Transfer refused' };
}

export async function dryRunPackTransferAction(): Promise<ActionResult> {
  return transferD4('pack', false);
}
export async function applyPackTransferAction(): Promise<ActionResult> {
  return transferD4('pack', true);
}
export async function dryRunInterfacesTransferAction(): Promise<ActionResult> {
  return transferD4('interfaces', false);
}
export async function applyInterfacesTransferAction(): Promise<ActionResult> {
  return transferD4('interfaces', true);
}
export async function dryRunCeTransferAction(): Promise<ActionResult> {
  return transferD4('ce', false);
}
export async function applyCeTransferAction(): Promise<ActionResult> {
  return transferD4('ce', true);
}
