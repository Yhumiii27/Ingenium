import 'server-only';
// The frame of a write of delivery 4 (pack, interfaces, CE files, design reviews): the viewer, the project read in their scope
// (outside it: the same refusal as an unknown project), the object held by Ingenium (one source per object: while Keystone holds
// the pack, the interfaces or the CE files, every write refuses; the reviews are Ingenium's only), a transaction that also rewrites
// the projection of the tasks, the revalidation, and a refusal returned as a translated message.
import { revalidatePath } from 'next/cache';
import type { ActionResult } from '@/components/app/ActionForm';
import type { RegisterActor } from '@/domain/register';
import { HELD_IN_KEYSTONE, NOT_FOUND } from '@/domain/register';
import type { TransferObject } from '@/domain/transfer';
import { businessToday } from '@/server/clock';
import { projectInScope, type ProjectRow } from '@/server/dal/projects';
import { getDb } from '@/server/db/client';
import type { Tx } from '@/server/db/types';
import { switchoverOf } from '@/server/integrations/keystone/register';
import { rebuildPublishedTasks } from '@/server/tasks/projection';
import { getViewer, type Viewer } from '@/server/session';

export interface D4Context { viewer: Viewer; project: ProjectRow; actor: RegisterActor & { email: string } }

export class Refused extends Error {}
export const refuse = (m: string): never => { throw new Refused(m); };
export const INVALID = 'Some fields are missing or invalid';

export const fields = (fd: FormData) => Object.fromEntries([...fd.keys()].map((k) => [k, fd.getAll(k).length > 1 ? fd.getAll(k) : fd.get(k) ?? undefined]));
export const list = (v: unknown) => (Array.isArray(v) ? v : v == null || v === '' ? [] : [v]);

/** Runs a write: context, held object, transaction, projection of the tasks, revalidation. `object` null: an object of Ingenium only. */
export async function writeD4(code: unknown, object: TransferObject | null, run: (c: D4Context, tx: Tx, today: string, now: Date) => Promise<void>): Promise<ActionResult> {
  const viewer = await getViewer();
  const project = typeof code === 'string' ? await projectInScope(viewer, code) : null;
  if (!project) return { ok: false, error: NOT_FOUND };
  const db = await getDb();
  if (object && !(await switchoverOf(db, object))) return { ok: false, error: HELD_IN_KEYSTONE };
  const c: D4Context = { viewer, project, actor: { roles: viewer.roles, disciplines: project.myDisciplines, email: viewer.email } };
  const today = await businessToday();
  const now = new Date();
  try {
    await db.transaction(async (tx) => {
      await run(c, tx, today, now);
      await rebuildPublishedTasks(tx, now);
    });
  } catch (e) {
    if (e instanceof Refused) return { ok: false, error: e.message };
    throw e;
  }
  revalidatePath('/', 'layout');
  return { ok: true };
}

export const auditActor = (c: D4Context, area: string) => ({ actorName: c.viewer.name, actorUserId: c.viewer.userId, actorRole: c.viewer.role, area });
