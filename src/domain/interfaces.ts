// The register of technical interfaces of a project (delivery 4; docs/spec/01 § 1, ING-10, default: it leaves Keystone for
// Ingenium — the data expected are engineering inputs — and the project lead reads it and gets its due dates in My tasks).
// One row per interface `IF-nn` (the number never changes): the side of the group's engineering that expects it, the other
// party (client, supplier, another discipline or equipment), the data expected, the need date, the day it was received, its
// state, its owner, its equipment and the deliverables it feeds; open points are kept with their answer. Pure: vocabularies,
// formats, steps, computed lateness, the transfer from Keystone and the rights.
import { can } from './rights';
import { equipmentOf, type Gap, type ProjectEquipments, type Refusal } from './transfer';
import { isDocumentNumber, writesDiscipline, type RegisterActor } from './register';
import { isDiscipline, isProjectCode, type DisciplineCode } from './vocab';

/** The side of the interface on the group's engineering (Keystone's `keystone_side`). */
export const INTERFACE_SIDES = ['process', 'mechanical', 'electrical', 'automation', 'site'] as const;
export type InterfaceSide = (typeof INTERFACE_SIDES)[number];
export const INTERFACE_SIDE_LABEL: Record<InterfaceSide, string> = { process: 'Process', mechanical: 'Mechanical', electrical: 'Electrical', automation: 'Automation', site: 'Site' };
export const isInterfaceSide = (v: unknown): v is InterfaceSide => typeof v === 'string' && (INTERFACE_SIDES as readonly string[]).includes(v);

/** Open (data being defined) → Frozen (content agreed with the other party) → Received; Cancelled with a reason. */
export const INTERFACE_STATUSES = ['open', 'frozen', 'received', 'cancelled'] as const;
export type InterfaceStatus = (typeof INTERFACE_STATUSES)[number];
export const INTERFACE_STATUS_LABEL: Record<InterfaceStatus, string> = { open: 'Open', frozen: 'Frozen', received: 'Received', cancelled: 'Cancelled' };

export const INTERFACE_STEPS = ['freeze', 'receive', 'reopen', 'cancel'] as const;
export type InterfaceStep = (typeof INTERFACE_STEPS)[number];
export const isInterfaceStep = (v: unknown): v is InterfaceStep => typeof v === 'string' && (INTERFACE_STEPS as readonly string[]).includes(v);
export const INTERFACE_STEP: Record<InterfaceStep, { from: readonly InterfaceStatus[]; to: InterfaceStatus; who: 'writer' | 'lead'; reason: boolean; label: string }> = {
  freeze: { from: ['open'], to: 'frozen', who: 'writer', reason: false, label: 'Freeze the content' },
  receive: { from: ['open', 'frozen'], to: 'received', who: 'writer', reason: false, label: 'Mark received' },
  reopen: { from: ['frozen', 'received'], to: 'open', who: 'lead', reason: true, label: 'Reopen' },
  cancel: { from: ['open', 'frozen'], to: 'cancelled', who: 'lead', reason: true, label: 'Cancel' },
};
export const interfaceStepsFrom = (s: InterfaceStatus): InterfaceStep[] => INTERFACE_STEPS.filter((x) => INTERFACE_STEP[x].from.includes(s));

/** Days before the need date an interface not received becomes a task (ING-60). */
export const INTERFACE_NOTICE_DAYS = 14;

export const INTERFACE_FORMATS = { number: '^IF-[0-9]{2,3}$' } as const;
export const isInterfaceNumber = (v: unknown): v is string => typeof v === 'string' && new RegExp(INTERFACE_FORMATS.number).test(v);

/** The next number of a project's interfaces (IF-01…), from the numbers used (never reused). */
export function nextInterfaceNumber(used: readonly string[]): string {
  const max = used.reduce((m, n) => { const x = /^IF-([0-9]+)$/.exec(n); return x ? Math.max(m, Number(x[1])) : m; }, 0);
  return `IF-${String(max + 1).padStart(2, '0')}`;
}

/** Due state of an interface, computed with the business day: received, late, due soon (ING-60 notice), later; none when closed. */
export const INTERFACE_DUE = ['received', 'late', 'due_soon', 'later', 'cancelled'] as const;
export type InterfaceDue = (typeof INTERFACE_DUE)[number];
export const INTERFACE_DUE_LABEL: Record<InterfaceDue, string> = { received: 'Received', late: 'Late', due_soon: 'Due soon', later: 'Later', cancelled: 'Cancelled' };

const dayDiff = (a: string, b: string) => Math.round((Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86_400_000);

export function interfaceDue(i: { status: InterfaceStatus; neededBy: string }, today: string): InterfaceDue {
  if (i.status === 'received') return 'received';
  if (i.status === 'cancelled') return 'cancelled';
  const d = dayDiff(i.neededBy, today);
  return d < 0 ? 'late' : d <= INTERFACE_NOTICE_DAYS ? 'due_soon' : 'later';
}

export interface InterfaceLike { status: InterfaceStatus; neededBy: string; openPoints: number }
export function interfaceCounts(rows: readonly InterfaceLike[], today: string) {
  const live = rows.filter((r) => r.status !== 'cancelled');
  const due = live.map((r) => interfaceDue(r, today));
  return {
    total: live.length, received: due.filter((d) => d === 'received').length, late: due.filter((d) => d === 'late').length,
    dueSoon: due.filter((d) => d === 'due_soon').length, openPoints: live.reduce((n, r) => n + r.openPoints, 0),
  };
}

// ── Rights ────────────────────────────────────────────────────────────────────────────────────────────────────────

/** The engineers of the side's discipline (on the project's team) and the engineering lead write an interface; a site side: the lead. */
export function writesInterface(a: RegisterActor, side: InterfaceSide): boolean {
  if (can(a.roles, 'validate_parts')) return can(a.roles, 'engineering');
  return isDiscipline(side) ? writesDiscipline(a, side as DisciplineCode) : false;
}
/** Adds an interface: any engineer of the project's team (in one of their sides) or the lead. */
export const addsInterface = (a: RegisterActor) => can(a.roles, 'validate_parts') || (can(a.roles, 'engineering') && a.disciplines.length > 0);
export const mayTakeInterfaceStep = (a: RegisterActor, step: InterfaceStep, side: InterfaceSide) =>
  INTERFACE_STEP[step].who === 'lead' ? can(a.roles, 'validate_parts') : writesInterface(a, side);

// ── Transfer from Keystone (keystone.pub_reprise_interfaces, request DI-K2) ───────────────────────────────────────

export const INTERFACE_NATURES = ['interface', 'point'] as const;
export interface InterfaceRec {
  projectCode: string; keystoneId: string | null; number: string; title: string; side: InterfaceSide; otherParty: string; dataExpected: string;
  neededBy: string; receivedOn: string | null; status: InterfaceStatus; ownerName: string; ownerEmail: string | null; equipmentRef: string | null; deliverables: string[];
}
export interface InterfacePointRec { projectCode: string; number: string; text: string; raisedOn: string; raisedByName: string; answer: string | null; closedOn: string | null }
export interface InterfacesPlan { records: { interfaces: InterfaceRec[]; points: InterfacePointRec[] }; counts: Record<string, number>; refusals: Refusal[]; gaps: Gap[] }

const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);
const day = (v: unknown): string | null => {
  const s = typeof v === 'string' ? v.slice(0, 10) : null;
  return s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) ? s : null;
};
/** Keystone's codes and labels (« elec », « Electrical », « reçue »…), else null. */
export function interfaceSideOf(v: unknown): InterfaceSide | null {
  const s = typeof v === 'string' ? v.trim().toLowerCase() : '';
  if (isInterfaceSide(s)) return s;
  return ({ meca: 'mechanical', elec: 'electrical', auto: 'automation', chantier: 'site' } as Record<string, InterfaceSide>)[s] ?? null;
}
export function interfaceStatusOf(v: unknown): InterfaceStatus | null {
  const s = typeof v === 'string' ? v.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '') : '';
  if ((INTERFACE_STATUSES as readonly string[]).includes(s)) return s as InterfaceStatus;
  return ({ ouverte: 'open', figee: 'frozen', recue: 'received', annulee: 'cancelled' } as Record<string, InterfaceStatus>)[s] ?? null;
}

export function planInterfacesTransfer(rows: readonly Record<string, unknown>[], projects: ReadonlySet<string>, equipments: ProjectEquipments = new Map()): InterfacesPlan {
  const records: InterfacesPlan['records'] = { interfaces: [], points: [] };
  const refusals: Refusal[] = [];
  const gaps: Gap[] = [];
  const counts: Record<string, number> = { read: rows.length };
  const seen = new Set<string>();
  const refuse = (nature: string, key: string, reason: string) => refusals.push({ nature, key, reason });
  const ordered = [...rows].sort((a, b) => (a.nature === 'interface' ? 0 : 1) - (b.nature === 'interface' ? 0 : 1));
  for (const r of ordered) {
    const nature = typeof r.nature === 'string' ? r.nature : '';
    const d = (r.donnees && typeof r.donnees === 'object' ? r.donnees : {}) as Record<string, unknown>;
    const project = str(r.projet_code) ?? '';
    const number = (str(d.numero) ?? str(d.interface) ?? '').toUpperCase();
    const key = `${project} ${number}`;
    if (!(INTERFACE_NATURES as readonly string[]).includes(nature)) { refuse(nature || '—', key, 'Unknown nature'); continue; }
    if (!isProjectCode(project) || !projects.has(project)) { refuse(nature, key, 'Project not published by Keystone'); continue; }
    if (nature === 'interface') {
      const side = interfaceSideOf(d.cote);
      const status = interfaceStatusOf(d.etat);
      const title = str(d.titre), other = str(d.autre_partie), data = str(d.donnee_attendue), owner = str(d.responsable);
      const needed = day(d.date_besoin), received = d.recue_le == null || d.recue_le === '' ? null : day(d.recue_le);
      const docs = Array.isArray(d.livrables) ? d.livrables.map((x) => String(x).trim().toUpperCase()) : [];
      const equipment = str(d.equipement);
      if (!isInterfaceNumber(number) || !side || !status || !title || !other || !data || !owner || !needed || (d.recue_le && !received) || !docs.every(isDocumentNumber)) {
        refuse(nature, key, 'A value is outside its format'); continue;
      }
      if (seen.has(key)) { refuse(nature, key, 'Duplicate'); continue; }
      seen.add(key);
      records.interfaces.push({
        projectCode: project, keystoneId: str(r.keystone_id), number, title: title.slice(0, 200), side, otherParty: other.slice(0, 120), dataExpected: data.slice(0, 500),
        neededBy: needed, receivedOn: status === 'received' ? received ?? needed : null, status, ownerName: owner.slice(0, 120),
        ownerEmail: str(d.email_responsable)?.toLowerCase() ?? null, equipmentRef: equipmentOf(equipment ? equipment.slice(0, 60) : null, project, equipments, { nature, key, gaps, counts }), deliverables: [...new Set(docs)],
      });
    } else {
      const text = str(d.texte), raised = day(d.leve_le), by = str(d.leve_par);
      if (!seen.has(key)) { refuse(nature, key, 'Unknown interface'); continue; }
      if (!text || !raised || !by) { refuse(nature, key, 'A value is outside its format'); continue; }
      records.points.push({ projectCode: project, number, text: text.slice(0, 500), raisedOn: raised, raisedByName: by.slice(0, 120), answer: str(d.reponse), closedOn: day(d.clos_le) });
    }
    counts[nature] = (counts[nature] ?? 0) + 1;
  }
  counts.refused = refusals.length;
  return { records, counts, refusals, gaps };
}

export const INTERFACE_TRANSFER_REASONS = ['Unknown interface'] as const;
