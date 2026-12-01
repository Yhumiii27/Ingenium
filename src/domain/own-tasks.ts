// Ingenium's own tasks and approvals (ING-25; contract norma/contrats/taches-v1.md): computed from the engineering register
// once it is held by Ingenium (an object still held in Keystone gives no task here: Keystone is its only writer), plus the
// free tasks people create (ING-31, default: with the registers). Pure: the rows of the projection `published_tasks`, one per
// task and recipient. Titles are neutral (contract § 3) and in French, as the publication is; the tasks of a confidential
// project are `sensible` (another tool shows their type only).
import type { TaskAction, TaskState } from '@norma/charte/ds/task-rules';
import { isLeadActivity, type CheckSeverity, type CheckStatus, type DeliverableStatus, type InputState, type OutputState } from './register';
import { PID_STEP, PID_STEP_KINDS, pidStepRefusal, type DerivedPidSheet } from './pid';
import type { DisciplineCode } from './vocab';
import { interfaceDue, type InterfaceSide, type InterfaceStatus } from './interfaces';
import type { FindingSeverity, FindingStatus, ReviewStatus } from './reviews';

export const FREE_TASK_STATES = ['todo', 'in_progress', 'waiting', 'done', 'cancelled'] as const;
export type FreeTaskState = (typeof FREE_TASK_STATES)[number];
export const TASK_PRIORITIES = ['normal', 'high'] as const;
export type TaskPriorityCode = (typeof TASK_PRIORITIES)[number];
export const PUBLISHED_STATES: readonly TaskState[] = ['a_faire', 'en_cours', 'en_attente', 'faite', 'annulee'];

/** French code of the contract for a free task's state. */
export const FREE_STATE_CODE: Record<FreeTaskState, TaskState> = { todo: 'a_faire', in_progress: 'en_cours', waiting: 'en_attente', done: 'faite', cancelled: 'annulee' };

/** Transitions of a free task (the contract's actions): from which states, to which state. */
export const FREE_TASK_MOVES: Record<'demarrer' | 'suspendre' | 'reprendre' | 'terminer', { from: readonly FreeTaskState[]; to: FreeTaskState }> = {
  demarrer: { from: ['todo'], to: 'in_progress' },
  suspendre: { from: ['todo', 'in_progress'], to: 'waiting' },
  reprendre: { from: ['waiting'], to: 'in_progress' },
  terminer: { from: ['todo', 'in_progress', 'waiting'], to: 'done' },
};
export type FreeTaskMove = keyof typeof FREE_TASK_MOVES;
export const isFreeTaskMove = (v: unknown): v is FreeTaskMove => typeof v === 'string' && Object.hasOwn(FREE_TASK_MOVES, v);
export const freeMovesFrom = (s: FreeTaskState): FreeTaskMove[] => (Object.keys(FREE_TASK_MOVES) as FreeTaskMove[]).filter((m) => FREE_TASK_MOVES[m].from.includes(s));

/** A done or cancelled task stays published this many days (contract § 1), then leaves the projection. */
export const CLOSED_KEPT_DAYS = 30;

export interface TaskMember { email: string | null; personName: string; discipline: DisciplineCode | null; activity: string | null }

export interface TaskProject {
  code: string;
  label: string;
  confidential: boolean;
  team: readonly TaskMember[];
  inputs: readonly { consumer: DisciplineCode; documentNumber: string; reference: string; state: InputState }[];
  checks: readonly { number: string; owner: DisciplineCode; severity: CheckSeverity; status: CheckStatus; title: string }[];
  deliverables: readonly { number: string; discipline: DisciplineCode; revision: string; status: DeliverableStatus; title: string }[];
  outputs: readonly { number: string; discipline: DisciplineCode; name: string; state: OutputState }[];
  /** The P&ID sheets, once Ingenium holds the P&ID (lot 2b); empty otherwise. */
  pidSheets?: readonly DerivedPidSheet[];
  /** Delivery 4: the interfaces, once Ingenium holds them. */
  interfaces?: readonly { number: string; side: InterfaceSide; status: InterfaceStatus; neededBy: string; ownerEmail: string | null; title: string }[];
  /** Delivery 4: the design reviews (Ingenium's only). */
  reviews?: readonly {
    number: string; status: ReviewStatus; plannedOn: string; chairEmail: string | null;
    findings: readonly { number: string; severity: FindingSeverity; status: FindingStatus; ownerEmail: string | null; dueOn: string | null }[];
  }[];
  /** Delivery 4: the CE files, once Ingenium holds them, with their readiness and the day the machine is placed on the market. */
  ceFiles?: readonly { equipmentRef: string; ready: boolean; placedOnMarketOn: string | null }[];
}

/** Days before a machine is placed on the market its CE file, not ready, becomes an approval of the leads (ING-61). */
export const CE_NOTICE_DAYS = 90;

const STEP_FR: Record<(typeof PID_STEP_KINDS)[number], string> = {
  extracted: 'repères extraits', mapping: 'rattachement des repères', overlay: 'surcouche convenue avec le client', review: 'revue de validation du process',
  release: 'bon pour construction',
};

export interface TaskFree {
  id: string;
  title: string;
  projectCode: string | null;
  assigneeEmail: string;
  dueOn: string | null;
  priority: TaskPriorityCode;
  state: FreeTaskState;
  doneAt: Date | null;
  updatedAt: Date;
  rowVersion: number;
  projectConfidential: boolean;
}

/** The technical reference once held by Ingenium (delivery 3): the parts not validated, and who validates them. */
export interface TaskReference {
  parts: readonly { ref: string; revision: string | null; status: string; gaps: number; createdByEmail: string | null }[];
  /** E-mails of the engineering leads (the lead activity on a project's team published by Keystone). */
  leads: readonly string[];
}

export interface OwnTask {
  taskId: string;
  recipientEmail: string;
  nature: 'tache' | 'approbation';
  type: string;
  typeLabel: string;
  typeLabelEn: string;
  objectRef: string | null;
  title: string;
  state: TaskState;
  dueOn: string | null;
  priority: 'normale' | 'haute';
  actions: TaskAction[];
  sensitive: boolean;
  projectCode: string | null;
  /** Path in Ingenium (made absolute with the public address by the writer). */
  path: string;
  version: string;
}

const DISCIPLINE_FR: Record<DisciplineCode, string> = { process: 'process', mechanical: 'mécanique', electrical: 'électrique', automation: 'automatisme' };
const DISCIPLINE_PATH: Record<DisciplineCode, string> = { process: 'process', mechanical: 'mechanical', electrical: 'electrical', automation: 'automation' };

const emailsOf = (team: readonly TaskMember[], pick: (m: TaskMember) => boolean) =>
  [...new Set(team.filter((m) => m.email && pick(m)).map((m) => m.email!))];

/**
 * Every task of the register held by Ingenium and every free task, one row per recipient. Inputs to confirm and outdated go to
 * the engineers of the consuming discipline; open checks to those of the owning discipline (a blocking one is high priority);
 * lists to generate or stale to those of their discipline; a frozen deliverable is an approval of the project's engineering
 * leads (propose the release, ING-20); a free task to its assignee.
 */
export function computeOwnTasks(projects: readonly TaskProject[], free: readonly TaskFree[], now: Date, reference?: TaskReference, today: string = now.toISOString().slice(0, 10)): OwnTask[] {
  const out: OwnTask[] = [];
  for (const p of projects) {
    const base = { sensitive: p.confidential, projectCode: p.code };
    const eng = (d: DisciplineCode) => emailsOf(p.team, (m) => m.discipline === d);
    const leads = emailsOf(p.team, (m) => isLeadActivity(m.activity));
    for (const i of p.inputs) {
      if (i.state === 'up_to_date') continue;
      for (const email of eng(i.consumer))
        out.push({
          ...base, taskId: `entree:${p.code}:${i.consumer}:${i.documentNumber}`, recipientEmail: email, nature: 'tache', type: 'input_to_confirm',
          typeLabel: 'Entrée à confirmer', typeLabelEn: 'Input to confirm', objectRef: i.documentNumber,
          title: `${i.documentNumber} rév. ${i.reference} à confirmer (${DISCIPLINE_FR[i.consumer]}, ${p.label})`, state: 'a_faire', dueOn: null,
          priority: i.state === 'outdated' ? 'haute' : 'normale', actions: ['ouvrir'], path: `/projects/${p.code}/${DISCIPLINE_PATH[i.consumer]}`, version: `${i.reference}:${i.state}`,
        });
    }
    for (const c of p.checks) {
      if (c.status !== 'open' && c.status !== 'in_progress' && c.status !== 'sent_back') continue;
      for (const email of eng(c.owner))
        out.push({
          ...base, taskId: `controle:${p.code}:${c.number}`, recipientEmail: email, nature: 'tache', type: 'check_to_close',
          typeLabel: 'Contrôle de cohérence', typeLabelEn: 'Consistency check', objectRef: `${p.code} ${c.number}`,
          title: `Contrôle ${c.number} à traiter (${DISCIPLINE_FR[c.owner]}, ${p.label})`,
          state: c.status === 'in_progress' ? 'en_cours' : c.status === 'sent_back' ? 'en_attente' : 'a_faire', dueOn: null,
          priority: c.severity === 'blocking' ? 'haute' : 'normale', actions: ['ouvrir'], path: `/projects/${p.code}/${DISCIPLINE_PATH[c.owner]}`, version: c.status,
        });
    }
    for (const o of p.outputs) {
      if (o.state !== 'to_generate' && o.state !== 'stale') continue;
      for (const email of eng(o.discipline))
        out.push({
          ...base, taskId: `liste:${p.code}:${o.number}`, recipientEmail: email, nature: 'tache', type: 'list_to_generate',
          typeLabel: 'Liste à générer', typeLabelEn: 'List to generate', objectRef: `${p.code} ${o.number}`,
          title: `${o.number} ${o.state === 'stale' ? 'à régénérer' : 'à générer'} (${DISCIPLINE_FR[o.discipline]}, ${p.label})`, state: 'a_faire', dueOn: null,
          priority: 'normale', actions: ['ouvrir'], path: `/projects/${p.code}/${DISCIPLINE_PATH[o.discipline]}`, version: o.state,
        });
    }
    for (const d of p.deliverables) {
      if (d.status !== 'frozen') continue;
      for (const email of leads)
        out.push({
          ...base, taskId: `diffusion:${p.code}:${d.number}:${d.revision}`, recipientEmail: email, nature: 'approbation', type: 'release_proposal',
          typeLabel: 'Proposition de diffusion', typeLabelEn: 'Release proposal', objectRef: d.number,
          title: `Diffusion de ${d.number} rév. ${d.revision} à proposer (${p.label})`, state: 'a_faire', dueOn: null,
          priority: 'normale', actions: ['ouvrir'], path: `/projects/${p.code}/${DISCIPLINE_PATH[d.discipline]}`, version: `${d.revision}:${d.status}`,
        });
    }
  }
  // P&ID (lot 2b): tags to map, a list to import again after a revision gap (process engineers), the next step of the validation
  // (an approval of the engineering leads for the review and the release for construction).
  for (const p of projects) {
    const base = { sensitive: p.confidential, projectCode: p.code, path: `/projects/${p.code}/pid` };
    const process = emailsOf(p.team, (m) => m.discipline === 'process');
    const leads = emailsOf(p.team, (m) => isLeadActivity(m.activity));
    for (const sh of p.pidSheets ?? []) {
      if (sh.status === 'obsolete' || sh.status === 'released') continue;
      const toMap = sh.tags.filter((x) => x.status !== 'linked' && x.status !== 'client').length;
      if (toMap)
        for (const email of emailsOf(p.team, (m) => !!m.discipline))
          out.push({
            ...base, taskId: `pid-reperes:${p.code}:${sh.number}`, recipientEmail: email, nature: 'tache', type: 'pid_tags_to_map', typeLabel: 'Repères P&ID à rattacher',
            typeLabelEn: 'P&ID tags to map', objectRef: sh.number, title: `${toMap} repère${toMap > 1 ? 's' : ''} de ${sh.number} à rattacher à un article validé (${p.label})`,
            state: 'a_faire', dueOn: null, priority: 'normale', actions: ['ouvrir'], version: String(toMap),
          });
      if (sh.gap)
        for (const email of process)
          out.push({
            ...base, taskId: `pid-reimport:${p.code}:${sh.number}:${sh.latestRevision}`, recipientEmail: email, nature: 'tache', type: 'pid_reimport', typeLabel: 'Liste de repères à réimporter',
            typeLabelEn: 'Tag list to import again', objectRef: sh.number, title: `Liste des repères de ${sh.number} rév. ${sh.latestRevision} à importer (${p.label})`,
            state: 'a_faire', dueOn: null, priority: 'haute', actions: ['ouvrir'], version: `${sh.revision}:${sh.latestRevision}`,
          });
      const next = sh.steps.find((st) => st.state !== 'done');
      if (!next || pidStepRefusal(next.kind, 'complete', { steps: sh.steps, coverage: sh.coverage, gap: sh.gap, sheetStatus: sh.status })) continue;
      const lead = PID_STEP[next.kind].who === 'lead';
      for (const email of lead ? leads : process)
        out.push({
          ...base, taskId: `pid-etape:${p.code}:${sh.number}:${sh.revision}:${next.kind}`, recipientEmail: email, nature: lead ? 'approbation' : 'tache',
          type: 'pid_validation_step', typeLabel: 'Étape de validation P&ID', typeLabelEn: 'P&ID validation step', objectRef: sh.number,
          title: `${sh.number} rév. ${sh.revision} : ${STEP_FR[next.kind]} (${p.label})`, state: next.state === 'doing' ? 'en_cours' : 'a_faire', dueOn: null,
          priority: next.kind === 'release' ? 'haute' : 'normale', actions: ['ouvrir'], version: `${next.kind}:${next.state}`,
        });
    }
  }
  // Delivery 3, once Ingenium holds the parts: a part not validated with nothing missing is an approval of the engineering leads
  // (validate it); a part with data missing is a task of whoever created it in Ingenium (complete it).
  for (const part of reference?.parts ?? []) {
    if (part.status !== 'not_validated') continue;
    const base = { sensitive: false, projectCode: null, path: `/reference/parts/${encodeURIComponent(part.ref)}`, objectRef: part.ref, dueOn: null, priority: 'normale' as const, actions: ['ouvrir'] as TaskAction[] };
    if (!part.gaps)
      for (const email of reference!.leads)
        out.push({
          ...base, taskId: `article-validation:${part.ref}:${part.revision ?? '-'}`, recipientEmail: email, nature: 'approbation', type: 'part_to_validate',
          typeLabel: 'Article à valider', typeLabelEn: 'Part to validate', title: `${part.ref} rév. ${part.revision ?? '—'} à valider`, state: 'a_faire', version: part.revision ?? '-',
        });
    else if (part.createdByEmail)
      out.push({
        ...base, taskId: `article-completer:${part.ref}`, recipientEmail: part.createdByEmail, nature: 'tache', type: 'part_to_complete', typeLabel: 'Article à compléter',
        typeLabelEn: 'Part to complete', title: `${part.ref} : ${part.gaps} donnée${part.gaps > 1 ? 's' : ''} à compléter avant validation`, state: 'a_faire', version: String(part.gaps),
      });
  }
  // Delivery 4: an interface not received within INTERFACE_NOTICE_DAYS of its need date (its owner, else the engineers of its
  // side), an open finding of a design review (its owner), a held review whose major findings are handled (an approval of the
  // leads: close it), a review planned in the past and not held (its chair), a CE file not ready close to the market (the leads).
  for (const p of projects) {
    const base = { sensitive: p.confidential, projectCode: p.code };
    const leads = emailsOf(p.team, (m) => isLeadActivity(m.activity));
    for (const i of p.interfaces ?? []) {
      const due = interfaceDue(i, today);
      if (due !== 'late' && due !== 'due_soon') continue;
      const to = i.ownerEmail ? [i.ownerEmail] : i.side === 'site' ? leads : emailsOf(p.team, (m) => m.discipline === i.side);
      for (const email of to)
        out.push({
          ...base, taskId: `interface:${p.code}:${i.number}`, recipientEmail: email, nature: 'tache', type: 'interface_expected', typeLabel: 'Interface attendue',
          typeLabelEn: 'Interface expected', objectRef: `${p.code} ${i.number}`, title: `${i.number} à recevoir : ${i.title} (${p.label})`,
          state: i.status === 'frozen' ? 'en_cours' : 'a_faire', dueOn: i.neededBy, priority: due === 'late' ? 'haute' : 'normale', actions: ['ouvrir'],
          path: `/projects/${p.code}/interfaces`, version: `${i.status}:${due}`,
        });
    }
    for (const r of p.reviews ?? []) {
      const path = `/projects/${p.code}/reviews`;
      for (const f of r.findings) {
        if (f.status !== 'open' || !f.ownerEmail) continue;
        out.push({
          ...base, taskId: `constat:${p.code}:${r.number}:${f.number}`, recipientEmail: f.ownerEmail, nature: 'tache', type: 'review_finding', typeLabel: 'Constat de revue',
          typeLabelEn: 'Review finding', objectRef: `${p.code} ${r.number} ${f.number}`, title: `Constat ${f.number} de la revue ${r.number} à traiter (${p.label})`,
          state: 'a_faire', dueOn: f.dueOn, priority: f.severity === 'major' ? 'haute' : 'normale', actions: ['ouvrir'], path, version: f.status,
        });
      }
      if (r.status === 'held' && !r.findings.some((f) => f.severity === 'major' && f.status === 'open'))
        for (const email of leads)
          out.push({
            ...base, taskId: `revue:${p.code}:${r.number}`, recipientEmail: email, nature: 'approbation', type: 'review_to_close', typeLabel: 'Revue de conception à clore',
            typeLabelEn: 'Design review to close', objectRef: `${p.code} ${r.number}`, title: `Revue ${r.number} à clore (${p.label})`, state: 'a_faire', dueOn: null,
            priority: 'normale', actions: ['ouvrir'], path, version: `${r.status}:${r.findings.filter((f) => f.status === 'open').length}`,
          });
      if (r.status === 'planned' && r.plannedOn < today && r.chairEmail)
        out.push({
          ...base, taskId: `revue-tenue:${p.code}:${r.number}`, recipientEmail: r.chairEmail, nature: 'tache', type: 'review_to_hold', typeLabel: 'Revue de conception à tenir',
          typeLabelEn: 'Design review to hold', objectRef: `${p.code} ${r.number}`, title: `Revue ${r.number} prévue le ${r.plannedOn} : enregistrer sa tenue (${p.label})`,
          state: 'a_faire', dueOn: r.plannedOn, priority: 'normale', actions: ['ouvrir'], path, version: r.plannedOn,
        });
    }
    for (const f of p.ceFiles ?? []) {
      if (f.ready || !f.placedOnMarketOn) continue;
      const days = Math.round((Date.parse(`${f.placedOnMarketOn}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
      if (days > CE_NOTICE_DAYS) continue;
      for (const email of leads)
        out.push({
          ...base, taskId: `ce:${p.code}:${f.equipmentRef}`, recipientEmail: email, nature: 'approbation', type: 'ce_file_to_complete', typeLabel: 'Dossier technique CE à compléter',
          typeLabelEn: 'CE technical file to complete', objectRef: `${p.code} ${f.equipmentRef}`, title: `Dossier CE de ${f.equipmentRef} à compléter avant la mise sur le marché (${p.label})`,
          state: 'a_faire', dueOn: f.placedOnMarketOn, priority: days < 0 ? 'haute' : 'normale', actions: ['ouvrir'], path: `/projects/${p.code}/ce-file`, version: f.placedOnMarketOn,
        });
    }
  }
  const keepSince = now.getTime() - CLOSED_KEPT_DAYS * 86_400_000;
  for (const f of free) {
    const closedAt = f.state === 'done' ? f.doneAt : f.state === 'cancelled' ? f.updatedAt : null;
    if (closedAt && closedAt.getTime() < keepSince) continue;
    out.push({
      taskId: `libre:${f.id}`, recipientEmail: f.assigneeEmail, nature: 'tache', type: 'free_task', typeLabel: 'Tâche', typeLabelEn: 'Task',
      objectRef: f.projectCode, title: f.title, state: FREE_STATE_CODE[f.state], dueOn: f.dueOn, priority: f.priority === 'high' ? 'haute' : 'normale',
      actions: ['ouvrir', ...freeMovesFrom(f.state)], sensitive: f.projectConfidential, projectCode: f.projectCode, path: '/my/tasks?portee=outil', version: String(f.rowVersion),
    });
  }
  return out;
}
