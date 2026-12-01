// Design reviews (delivery 4; docs/spec/01 § 4, ING-15, default: added — preliminary, detailed, P&ID): a review of a project
// (and of one equipment when it is about one machine) is planned, held with its participants, records its findings, and is
// closed once every major finding is handled. A finding is an action in My tasks of its owner (ING-15 default; the alternative
// would be QSE actions of Vigie). New object of Ingenium: nothing is taken over from Keystone, which has none. Pure rules.
import { can } from './rights';
import type { RegisterActor } from './register';

export const REVIEW_KINDS = ['preliminary', 'detailed', 'pid'] as const;
export type ReviewKind = (typeof REVIEW_KINDS)[number];
export const REVIEW_KIND_LABEL: Record<ReviewKind, string> = { preliminary: 'Preliminary design review', detailed: 'Detailed design review', pid: 'P&ID review' };

export const REVIEW_STATUSES = ['planned', 'held', 'closed', 'cancelled'] as const;
export type ReviewStatus = (typeof REVIEW_STATUSES)[number];
export const REVIEW_STATUS_LABEL: Record<ReviewStatus, string> = { planned: 'Planned', held: 'Held', closed: 'Closed', cancelled: 'Cancelled' };

export const FINDING_SEVERITIES = ['major', 'minor', 'observation'] as const;
export type FindingSeverity = (typeof FINDING_SEVERITIES)[number];
export const FINDING_SEVERITY_LABEL: Record<FindingSeverity, string> = { major: 'Major', minor: 'Minor', observation: 'Observation' };

export const FINDING_STATUSES = ['open', 'done', 'cancelled'] as const;
export type FindingStatus = (typeof FINDING_STATUSES)[number];
export const FINDING_STATUS_LABEL: Record<FindingStatus, string> = { open: 'Open', done: 'Done', cancelled: 'Cancelled' };

export const REVIEW_FORMATS = { number: '^REV-[0-9]{2,3}$', finding: '^F-[0-9]{2,3}$' } as const;

export function nextReviewNumber(used: readonly string[], prefix: 'REV' | 'F'): string {
  const max = used.reduce((m, n) => { const x = new RegExp(`^${prefix}-([0-9]+)$`).exec(n); return x ? Math.max(m, Number(x[1])) : m; }, 0);
  return `${prefix}-${String(max + 1).padStart(2, '0')}`;
}

/** Why a review cannot be closed (EN source string), else null: it must be held, have a conclusion and no open major finding. */
export function reviewCloseRefusal(r: { status: ReviewStatus }, findings: readonly { severity: FindingSeverity; status: FindingStatus }[], conclusion: string | null): string | null {
  if (r.status !== 'held') return 'A review is closed once held';
  if (!conclusion?.trim()) return 'A conclusion is required';
  if (findings.some((f) => f.severity === 'major' && f.status === 'open')) return 'A major finding is still open';
  return null;
}

/** Late finding: open with a due date before the business day. */
export const findingLate = (f: { status: FindingStatus; dueOn: string | null }, today: string) => f.status === 'open' && !!f.dueOn && f.dueOn < today;

// ── Rights ────────────────────────────────────────────────────────────────────────────────────────────────────────

/** The engineering lead plans, records the holding, closes and cancels a review. */
export const leadsReviews = (a: RegisterActor) => can(a.roles, 'validate_parts');
/** Engineers of the project's team and the lead record findings. */
export const recordsFindings = (a: RegisterActor) => can(a.roles, 'validate_parts') || (can(a.roles, 'engineering') && a.disciplines.length > 0);
/** A finding is closed by its owner or the engineering lead. */
export const closesFinding = (a: RegisterActor & { email: string }, f: { ownerEmail: string | null }) =>
  can(a.roles, 'validate_parts') || (!!f.ownerEmail && f.ownerEmail.toLowerCase() === a.email.toLowerCase());

export const REVIEW_REFUSALS = {
  review: 'Review not found', finding: 'Finding not found', closed: 'This review is closed or cancelled',
  notHeld: 'Findings are recorded once the review is held', state: 'This step is not open in the review’s state',
} as const;
