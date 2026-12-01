// Top-up of an existing demonstration database (IN-S09; like Arche's and Modulus's `db:demo-topup`): adds, in the caller's
// transaction, what the demonstration data set has gained since the database was seeded — the people of Keystone's demonstration
// the personas now are (IN-S07), the register, P&ID, drawings, parts, BOMs, pack, interfaces and CE files of NDC-031 and of the
// confidential FTU-052 (Ingenium#14 and IN-S07), the design reviews, the free tasks — built by the very code of the seed
// (./demo.ts and the simulations of src/server/integrations/keystone/). Never changes nor deletes a row: a record whose business
// key is already there is left as it is; a second run adds nothing. Refused on a database that is not a demonstration one.
// Only an object Ingenium already holds is topped up (while Keystone holds one, its mirror follows the connector). The Keystone
// mirror itself (projects, teams, equipments) is the connector's: the job keystone-sync rewrites it. The task projection
// (published_tasks) is recomputed at the end, as by every write.
import { equipmentFromKeystone, KEYSTONE_DEMO_EQUIPMENTS, type MirrorEquipment } from '@/server/integrations/keystone/equipments';
import { planCeTransfer } from '@/domain/ce';
import { planInterfacesTransfer } from '@/domain/interfaces';
import { planPackTransfer } from '@/domain/pack';
import { planBomTransfer } from '@/domain/bom';
import { planDrawingsTransfer } from '@/domain/drawings';
import { planPartsTransfer } from '@/domain/parts';
import { planPidTransfer, planRegisterTransfer, projectEquipmentsOf, type TransferObject } from '@/domain/transfer';
import { projectFromKeystone } from '@/domain/keystone';
import { writeAudit } from '@/server/db/helpers';
import {
  bomRevisions, consistencyRules, designReviews, drawings, freeTasks, objectSwitchovers, parts, pidSheets, registerChanges, registerChecks,
  registerDeliverables, registerInputs, registerOutputs, users,
} from '../schema';
import type { Tx } from '../types';
import { KEYSTONE_DEMO_PROJECTS } from '@/server/integrations/keystone/demo';
import { simulatedKeystoneRegister } from '@/server/integrations/keystone/register-demo';
import { writeRegisterMirror } from '@/server/integrations/keystone/register';
import { simulatedKeystonePid } from '@/server/integrations/keystone/pid-demo';
import { writePidMirror } from '@/server/integrations/keystone/pid';
import { simulatedKeystoneDrawings } from '@/server/integrations/keystone/drawings-demo';
import { writeDrawingsMirror } from '@/server/integrations/keystone/drawings';
import { simulatedKeystoneParts } from '@/server/integrations/keystone/parts-demo';
import { writePartsMirror } from '@/server/integrations/keystone/parts';
import { simulatedKeystoneBom } from '@/server/integrations/keystone/bom-demo';
import { writeBomMirror } from '@/server/integrations/keystone/bom';
import { simulatedKeystoneCe, simulatedKeystoneInterfaces, simulatedKeystonePack } from '@/server/integrations/keystone/delivery4-demo';
import { topUpDelivery4Tx } from '@/server/integrations/keystone/delivery4';
import { rebuildPublishedTasks } from '@/server/tasks/projection';
import { DEMO_COLLEAGUES, DEMO_PERSONAS } from './personas';
import { DEMO_FREE_TASKS } from './demo';
import { seedDesignReviews } from './fictitious/delivery4';
import { readSeedRecord } from './mode';

export interface TopUpResult {
  ok: boolean;
  /** EN source text of a refusal. */
  error?: string;
  /** What was added, by kind (nothing added = every count 0). */
  added: Record<string, number>;
}

const key = (...v: (string | null | undefined)[]) => v.map((x) => x ?? '').join('\u0001');

/** The demonstration's projects (Keystone's demonstration, IN-S07) and their equipments, as the seed plans with them. */
function demoProjects(): { projects: Set<string>; equipments: MirrorEquipment[] } {
  const projects = new Set(KEYSTONE_DEMO_PROJECTS.map(projectFromKeystone).filter((p) => !!p).map((p) => p!.code));
  const equipments = KEYSTONE_DEMO_EQUIPMENTS.map((r) => equipmentFromKeystone(r, projects)).filter((e): e is MirrorEquipment => !!e);
  return { projects, equipments };
}

/** Adds to a demonstration database what its data set gained since its seed; never changes nor deletes a row. */
export async function topUpDemo(tx: Tx, now = new Date(), today = now.toISOString().slice(0, 10)): Promise<TopUpResult> {
  const added: Record<string, number> = {};
  const seed = await readSeedRecord(tx);
  if (!seed) return { ok: false, error: 'The database has not been seeded yet: start Ingenium once (the demonstration seed runs on an empty database)', added };
  if (seed.mode !== 'demo') return { ok: false, error: 'Not a demonstration database (INGENIUM_SEED=production): nothing is added', added };
  const held = new Set((await tx.select({ object: objectSwitchovers.object }).from(objectSwitchovers)).map((r) => r.object as TransferObject | string));
  const { projects, equipments } = demoProjects();
  const eqOf = projectEquipmentsOf(equipments);
  const at = now;

  // The people of the demonstration (IN-S07: the personas are people of Keystone's demonstration).
  const emails = new Set((await tx.select({ email: users.email }).from(users)).map((u) => u.email.toLowerCase()));
  added.users = 0;
  for (const p of [...DEMO_PERSONAS, ...DEMO_COLLEAGUES])
    if (!emails.has(p.email)) {
      await tx.insert(users).values({ name: p.name, email: p.email });
      added.users++;
    }

  // Engineering register: deliverables, inputs, lists and checks by their business key; notes by project and text (their dates follow the
  // business day of the run, never a key).
  if (held.has('register')) {
    const rules = new Set((await tx.select({ code: consistencyRules.code }).from(consistencyRules)).map((r) => r.code));
    const { records } = planRegisterTransfer(simulatedKeystoneRegister(today), projects, rules, eqOf);
    const has = {
      deliverables: new Set((await tx.select().from(registerDeliverables)).map((r) => key(r.projectCode, r.number))),
      inputs: new Set((await tx.select().from(registerInputs)).map((r) => key(r.projectCode, r.consumer, r.documentNumber))),
      outputs: new Set((await tx.select().from(registerOutputs)).map((r) => key(r.projectCode, r.number))),
      checks: new Set((await tx.select().from(registerChecks)).map((r) => key(r.projectCode, r.number))),
      changes: new Set((await tx.select().from(registerChanges)).map((r) => key(r.projectCode, r.text))),
    };
    const missing = {
      rules: records.rules.filter((r) => !rules.has(r.code)),
      deliverables: records.deliverables.filter((r) => !has.deliverables.has(key(r.projectCode, r.number))),
      inputs: records.inputs.filter((r) => !has.inputs.has(key(r.projectCode, r.consumer, r.documentNumber))),
      outputs: records.outputs.filter((r) => !has.outputs.has(key(r.projectCode, r.number))),
      checks: records.checks.filter((r) => !has.checks.has(key(r.projectCode, r.number))),
      changes: records.changes.filter((r) => !has.changes.has(key(r.projectCode, r.text))),
    };
    await writeRegisterMirror(tx, missing, 'simulation', at, at, { replace: false });
    added.register = missing.deliverables.length + missing.inputs.length + missing.outputs.length + missing.checks.length + missing.changes.length;
  }

  // P&ID: a sheet missing (project, number) with its tags and steps.
  if (held.has('pid')) {
    const { records } = planPidTransfer(simulatedKeystonePid(today), projects, eqOf);
    const has = new Set((await tx.select({ p: pidSheets.projectCode, n: pidSheets.number }).from(pidSheets)).map((r) => key(r.p, r.n)));
    const isNew = (p: string, n: string) => !has.has(key(p, n));
    const missing = {
      sheets: records.sheets.filter((s) => isNew(s.projectCode, s.number)),
      tags: records.tags.filter((t) => isNew(t.projectCode, t.sheet)),
      steps: records.steps.filter((s) => isNew(s.projectCode, s.sheet)),
    };
    await writePidMirror(tx, missing, 'simulation', at, at, { replace: false });
    added.pid = missing.sheets.length + missing.tags.length;
  }

  // Technical reference: a part missing (reference), with its equivalents and structure.
  if (held.has('parts')) {
    const { records } = planPartsTransfer(simulatedKeystoneParts());
    const has = new Set((await tx.select({ ref: parts.ref }).from(parts)).map((r) => r.ref));
    const missing = {
      parts: records.parts.filter((p) => !has.has(p.ref)),
      equivalents: records.equivalents.filter((e) => !has.has(e.partRef)),
      structures: records.structures.filter((s) => !has.has(s.parentRef)),
    };
    await writePartsMirror(tx, missing, 'simulation', at, at, { replace: false });
    added.parts = missing.parts.length;
  }

  // Drawings: a drawing missing (number) with its revisions.
  if (held.has('drawings')) {
    const { records } = planDrawingsTransfer(simulatedKeystoneDrawings(today), projects);
    const has = new Set((await tx.select({ n: drawings.number }).from(drawings)).map((r) => r.n));
    const missing = { drawings: records.drawings.filter((d) => !has.has(d.number)), revisions: records.revisions.filter((r) => !has.has(r.number)) };
    await writeDrawingsMirror(tx, missing, 'simulation', at, at, { replace: false });
    added.drawings = missing.drawings.length;
  }

  // BOMs: the BOM of an equipment (project, equipment) that has none.
  if (held.has('bom')) {
    const known = new Set((await tx.select({ ref: parts.ref }).from(parts)).map((r) => r.ref));
    const { lines } = planBomTransfer(simulatedKeystoneBom(), projects, known, new Map(equipments.map((e) => [`${e.projectCode} ${e.ref}`, e.quantity])));
    const has = new Set((await tx.select({ p: bomRevisions.projectCode, e: bomRevisions.equipmentRef }).from(bomRevisions)).map((r) => key(r.p, r.e)));
    const missing = lines.filter((l) => !has.has(key(l.projectCode, l.equipmentRef)));
    await writeBomMirror(tx, missing, 'simulation', at, at, { replace: false });
    added.bom = new Set(missing.map((l) => key(l.projectCode, l.equipmentRef))).size;
  }

  // Pack, interfaces, CE files: each insert does nothing on a key already there.
  if (held.has('pack')) await topUpDelivery4Tx(tx, 'pack', planPackTransfer(simulatedKeystonePack(), projects), at);
  if (held.has('interfaces')) await topUpDelivery4Tx(tx, 'interfaces', planInterfacesTransfer(simulatedKeystoneInterfaces(today), projects, eqOf), at);
  if (held.has('ce')) await topUpDelivery4Tx(tx, 'ce', planCeTransfer(simulatedKeystoneCe(today), projects), at);

  // Design reviews (Ingenium's only): a review missing (project, number), with its participants and findings.
  const reviews = new Set((await tx.select({ p: designReviews.projectCode, n: designReviews.number }).from(designReviews)).map((r) => key(r.p, r.n)));
  added.reviews = await seedDesignReviews(tx, now, today, (p, n) => reviews.has(key(p, n)));

  // Free tasks of the personas: a task missing (title, assignee).
  const tasks = new Set((await tx.select({ t: freeTasks.title, e: freeTasks.assigneeEmail }).from(freeTasks)).map((r) => key(r.t, r.e)));
  const ids = new Map((await tx.select({ id: users.id, email: users.email }).from(users)).map((u) => [u.email, u.id]));
  added.tasks = 0;
  for (const t of DEMO_FREE_TASKS(today)) {
    if (tasks.has(key(t.title, t.who.email))) continue;
    const creator = DEMO_PERSONAS.find((p) => p.role === 'engineering_lead')!;
    await tx.insert(freeTasks).values({
      title: t.title, projectCode: t.projectCode, assigneeEmail: t.who.email, assigneeName: t.who.name, createdByUserId: ids.get(creator.email)!,
      createdByName: creator.name, dueOn: t.due, priority: t.priority, createdAt: now, updatedAt: now,
    });
    added.tasks++;
  }

  const total = Object.values(added).reduce((a, b) => a + b, 0);
  if (total) {
    await rebuildPublishedTasks(tx, now);
    await writeAudit(tx, {
      occurredAt: now, actorName: 'Jeu de démonstration', actorUserId: null, objectRef: 'Demonstration data set', area: 'Administration',
      change: `demo top-up: ${Object.entries(added).filter(([, n]) => n).map(([k, n]) => `${k} +${n}`).join(', ')}`,
    });
  }
  return { ok: true, added };
}
