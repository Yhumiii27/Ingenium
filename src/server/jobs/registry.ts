import 'server-only';
// Ingenium's scheduled jobs: the schema backup (when INGENIUM_BACKUP_DIR is set), the hourly read of Keystone's projects and
// engineering teams (INGENIUM_KEYSTONE not off), and the daily schema declaration to Matrix (when MATRIX_URL or
// MATRIX_DECLARATIONS_DIR is set). Business jobs (outboxes to Codex and Vigie, PDM synchronisation) come with
// their lots; the projection of the tasks (lot 2a) runs every 15 minutes.
import path from 'node:path';
import { backupSchema } from '@/server/backup';
import { getConfig } from '@/server/config';
import { declareIngeniumSchema } from '@/server/integrations/matrix';
import { matrixDeclarationEnabled } from '@/server/integrations/matrix/declare-schema';
import type { PostgresHandle } from '@/server/db/postgres';
import type { Job } from './runner';

export function ingeniumJobs(h: PostgresHandle): Job[] {
  const cfg = getConfig();
  return [
    {
      name: 'backup',
      everyMin: cfg.backup.everyMin,
      enabled: !!cfg.backup.dir && !!cfg.database,
      async run() {
        const r = await backupSchema({ databaseUrl: cfg.database!.url, dir: cfg.backup.dir!, retentionDays: cfg.backup.retentionDays });
        return `${path.basename(r.file)}${r.deleted.length ? `, ${r.deleted.length} expired removed` : ''}`;
      },
    },
    {
      // Keystone's projects and engineering teams (docs/spec/05 § 1): the mirror refreshed every hour.
      name: 'keystone-sync',
      everyMin: 60,
      enabled: !!cfg.database && cfg.connectors.keystone !== 'off',
      async run() {
        const { syncKeystone } = await import('@/server/integrations/keystone/sync');
        const r = await syncKeystone(h.db, { mode: cfg.connectors.keystone });
        if (r.outcome !== 'ok') throw new Error(r.message ?? 'Keystone not read');
        return `${r.projects} projects, ${r.members} team members`;
      },
    },
    {
      // Projection of Ingenium's own tasks (contract taches-v1 § 1): rewritten by every write, and every 15 minutes for the
      // closed tasks that leave it after 30 days and the recipients who signed in since.
      name: 'tasks-projection',
      everyMin: 15,
      enabled: !!cfg.database,
      async run() {
        const { rebuildPublishedTasks } = await import('@/server/tasks/projection');
        const n = await h.db.transaction((tx) => rebuildPublishedTasks(tx));
        return `${n} rows`;
      },
    },
    {
      // The PDM vault (lot 2c, ING-09): the drawings mirror synchronised every hour once Ingenium holds the drawings (simulated
      // vault until the IT department validates the connector).
      name: 'pdm-sync',
      everyMin: 60,
      enabled: !!cfg.database && cfg.connectors.pdm !== 'off',
      async run() {
        const { syncVault } = await import('@/server/integrations/pdm/vault');
        const { businessToday } = await import('@/server/clock');
        const r = await syncVault(h.db, { mode: cfg.connectors.pdm, today: await businessToday() });
        return r.ok ? `${r.created} new, ${r.updated} updated, ${r.absent} absent` : r.error ?? 'not synchronised';
      },
    },
    {
      // Change requests (ECR) queued for Vigie (delivery 3, ING-13): sent again every 15 minutes while Vigie refuses or is
      // unreachable (request DI-V1); simulated in the demonstration.
      name: 'vigie-outbox',
      everyMin: 15,
      enabled: !!cfg.database && cfg.connectors.vigie !== 'off',
      async run() {
        const { deliverEcrRequests } = await import('@/server/integrations/vigie/ecr');
        const r = await deliverEcrRequests(h.db, { mode: cfg.connectors.vigie });
        return `${r.sent} sent, ${r.failed} waiting`;
      },
    },
    {
      name: 'matrix-declare',
      everyMin: 1440,
      enabled: matrixDeclarationEnabled(process.env),
      async run() {
        await declareIngeniumSchema((q) => h.pool.query(q).then((r) => r.rows as Record<string, unknown>[]));
      },
    },
  ];
}
