'use server';
// Server Functions of the engineering pack (delivery 4). Each validates its input, refuses while Keystone holds the pack (one
// source per object), checks the right server-side (the engineering lead sets the machine type of an equipment; the administrator
// or the engineering lead keeps the standard lists and the mapping of Codex types), writes and journals. Completeness is never
// stored: it is computed on read.
import { and, eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import type { ActionResult } from '@/components/app/ActionForm';
import { HELD_IN_KEYSTONE } from '@/domain/register';
import {
  EQUIPMENT_REF, PACK_FAMILIES, PACK_FORMATS, PACK_REFUSALS, packStandardError,
} from '@/domain/pack';
import { can, FORBIDDEN } from '@/domain/rights';
import { getDb } from '@/server/db/client';
import { writeAudit } from '@/server/db/helpers';
import { packDocumentTypes, packEquipments, packTemplates } from '@/server/db/schema';
import { auditActor, INVALID, refuse, writeD4 } from '@/server/d4/write';
import { switchoverOf } from '@/server/integrations/keystone/register';
import { getViewer } from '@/server/session';

const AREA = 'Engineering pack';
const machineType = z.string().trim().toUpperCase().regex(new RegExp(PACK_FORMATS.machineType));

const EquipmentForm = z.object({
  equipment: z.string().trim().regex(new RegExp(EQUIPMENT_REF)), machineType, position: z.coerce.number().int().min(0).max(99),
});

/** The engineering lead sets the machine type of an equipment of the project (until Keystone publishes them, DI-K3). */
export async function setEquipmentTypeAction(_p: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const f = EquipmentForm.safeParse({ equipment: fd.get('equipment') ?? '', machineType: fd.get('machineType') ?? '', position: fd.get('position') ?? 0 });
  if (!f.success) return { ok: false, error: INVALID };
  return writeD4(fd.get('project'), 'pack', async (c, tx, _today, now) => {
    if (!can(c.actor.roles, 'validate_parts')) refuse(FORBIDDEN);
    const [type] = await tx.select({ id: packTemplates.id }).from(packTemplates).where(eq(packTemplates.machineType, f.data.machineType)).limit(1);
    if (!type) refuse(PACK_REFUSALS.unknownType);
    const [cur] = await tx.select().from(packEquipments).where(and(eq(packEquipments.projectCode, c.project.code), eq(packEquipments.equipmentRef, f.data.equipment))).for('update');
    if (cur) await tx.update(packEquipments).set({ machineType: f.data.machineType, position: f.data.position, updatedAt: now }).where(eq(packEquipments.id, cur.id));
    else await tx.insert(packEquipments).values({ projectCode: c.project.code, equipmentRef: f.data.equipment, machineType: f.data.machineType, position: f.data.position, source: 'ingenium', createdAt: now, updatedAt: now });
    await writeAudit(tx, {
      ...auditActor(c, AREA), objectRef: `${c.project.code} ${f.data.equipment}`,
      change: cur ? `machine type of the equipment: ${cur.machineType} → ${f.data.machineType}` : `equipment added to the pack: type ${f.data.machineType}`,
      entityType: 'pack_equipment', before: cur ? { machineType: cur.machineType, position: cur.position } : null, after: { machineType: f.data.machineType, position: f.data.position },
    });
  });
}

async function adminWrite(run: (viewer: Awaited<ReturnType<typeof getViewer>>) => Promise<ActionResult>): Promise<ActionResult> {
  const viewer = await getViewer();
  if (!can(viewer.roles, 'administration') && !can(viewer.roles, 'validate_parts')) return { ok: false, error: FORBIDDEN };
  if (!(await switchoverOf(await getDb(), 'pack'))) return { ok: false, error: HELD_IN_KEYSTONE };
  const r = await run(viewer);
  if (r.ok) revalidatePath('/', 'layout');
  return r;
}

/** Saves the standard list of a machine type (ING-D4): the five families, whole weights totalling 100 %, minimums. */
export async function saveTemplateAction(_p: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const type = machineType.safeParse(fd.get('machineType') ?? '');
  if (!type.success) return { ok: false, error: INVALID };
  const rows = PACK_FAMILIES.map((family) => ({ family, weight: Number(fd.get(`weight_${family}`) ?? NaN), minExpected: Number(fd.get(`min_${family}`) ?? NaN) }));
  const err = packStandardError(rows);
  if (err) return { ok: false, error: err };
  return adminWrite(async (viewer) => {
    const now = new Date();
    await (await getDb()).transaction(async (tx) => {
      const before = await tx.select().from(packTemplates).where(eq(packTemplates.machineType, type.data)).for('update');
      for (const r of rows) {
        const cur = before.find((b) => b.family === r.family);
        if (cur) await tx.update(packTemplates).set({ weight: r.weight, minExpected: r.minExpected, updatedAt: now }).where(eq(packTemplates.id, cur.id));
        else await tx.insert(packTemplates).values({ machineType: type.data, family: r.family, weight: r.weight, minExpected: r.minExpected, source: 'ingenium', createdAt: now, updatedAt: now });
      }
      await writeAudit(tx, {
        actorName: viewer.name, actorUserId: viewer.userId, actorRole: viewer.role, area: AREA, objectRef: `Pack ${type.data}`,
        change: before.length ? 'standard list edited' : 'standard list added', entityType: 'pack_template',
        before: before.length ? Object.fromEntries(before.map((b) => [b.family, `${b.weight}% / ${b.minExpected}`])) : null,
        after: Object.fromEntries(rows.map((r) => [r.family, `${r.weight}% / ${r.minExpected}`])),
      });
    });
    return { ok: true };
  });
}

/** Maps a Codex document type to a family of the pack (Keystone's document_types.pack_family). */
export async function saveDocumentTypeAction(_p: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const f = z.object({ codexType: z.string().trim().toUpperCase().regex(new RegExp(PACK_FORMATS.codexType)), family: z.enum(PACK_FAMILIES) })
    .safeParse({ codexType: fd.get('codexType') ?? '', family: fd.get('family') ?? '' });
  if (!f.success) return { ok: false, error: INVALID };
  return adminWrite(async (viewer) => {
    const now = new Date();
    await (await getDb()).transaction(async (tx) => {
      const [cur] = await tx.select().from(packDocumentTypes).where(eq(packDocumentTypes.codexType, f.data.codexType)).for('update');
      if (cur) await tx.update(packDocumentTypes).set({ family: f.data.family, source: 'ingenium', updatedAt: now }).where(eq(packDocumentTypes.codexType, cur.codexType));
      else await tx.insert(packDocumentTypes).values({ codexType: f.data.codexType, family: f.data.family, source: 'ingenium', createdAt: now, updatedAt: now });
      await writeAudit(tx, {
        actorName: viewer.name, actorUserId: viewer.userId, actorRole: viewer.role, area: AREA, objectRef: `Codex type ${f.data.codexType}`,
        change: cur ? `family ${cur.family} → ${f.data.family}` : `counted in the family ${f.data.family}`, entityType: 'pack_document_type',
      });
    });
    return { ok: true };
  });
}
