'use server';
// « Synchronise the vault » (lot 2c): runs the PDM connector once the drawings are held by Ingenium. No Server Function writes a
// drawing: the vault is the source. The designers (right `parts`), the engineering lead and the administrator may ask for it.
import { revalidatePath } from 'next/cache';
import type { ActionResult } from '@/components/app/ActionForm';
import { can, FORBIDDEN } from '@/domain/rights';
import { businessToday } from '@/server/clock';
import { getConfig } from '@/server/config';
import { getDb } from '@/server/db/client';
import { syncVault } from '@/server/integrations/pdm/vault';
import { getViewer } from '@/server/session';

export async function syncVaultAction(): Promise<ActionResult> {
  const viewer = await getViewer();
  if (!can(viewer.roles, 'parts') && !can(viewer.roles, 'administration')) return { ok: false, error: FORBIDDEN };
  const r = await syncVault(await getDb(), {
    mode: getConfig().connectors.pdm, today: await businessToday(), requestedBy: { userId: viewer.userId, name: viewer.name, role: viewer.role },
  });
  revalidatePath('/', 'layout');
  return r.ok ? { ok: true } : { ok: false, error: r.error ?? 'PDM vault unavailable' };
}
