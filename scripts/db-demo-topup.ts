// npm run db:demo-topup — completes an existing demonstration database (INGENIUM_SEED=demo) with what the data set has gained since
// it was seeded (IN-S09: the people of Keystone's demonstration the personas now are, the register, P&ID, drawings, BOMs, pack,
// interfaces and CE files of NDC-031 and of the confidential FTU-052, the design reviews, the free tasks), in one transaction,
// without changing or removing any row (src/server/db/seed/demo-topup.ts). Refused on a database seeded with
// INGENIUM_SEED=production. A second run adds nothing. Run it in the container of the demonstration server (deploy/README.md).
//   npx tsx --conditions=react-server scripts/db-demo-topup.ts
import { loadEnvFiles } from '@/server/config/env-files';

async function main(): Promise<void> {
  loadEnvFiles(process.cwd());
  const { assertValidConfig } = await import('@/server/config');
  const { openPostgres } = await import('@/server/db/postgres');
  const { topUpDemo } = await import('@/server/db/seed/demo-topup');
  const { businessToday } = await import('@/server/clock');
  const { config } = assertValidConfig({ strict: true });
  if (!config.database) throw new Error('DATABASE_URL is not set');
  const h = await openPostgres({ url: config.database.url, poolMax: 1, applicationName: 'ingenium-demo-topup' });
  try {
    const r = await h.db.transaction(async (tx) => topUpDemo(tx, new Date(), await businessToday(tx)));
    if (!r.ok) throw new Error(r.error);
    const lines = Object.entries(r.added).map(([k, n]) => `  ${k}: +${n}`);
    console.log(['Demonstration data set completed (nothing changed nor removed):', ...lines].join('\n'));
  } finally {
    await h.close().catch(() => null);
  }
}

main().then(() => process.exit(0), (e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
