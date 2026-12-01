// Codex as Ingenium sees it (delivery 2, lot 2b; request DI-X1, Codex docs/api.md): the state of a document read in
// codex.pub_documents (status, revision in force, revision being written), compared with the register's deliverable or the P&ID
// sheet that carries its number; and the metadata of a deposit (POST /api/documents). Codex hosts every document: Ingenium keeps
// the number only (Norma P-6). Pure; labels are EN source strings translated through t().
import type { DeliverableStatus } from './register';

/** Document types of the family « Ingénierie & Conception » of Codex's registry (DI-X1). */
export const CODEX_TYPES = ['PID', 'PFD', 'SCH', 'GA', 'LST', 'BOM', 'FDS', 'EXG', 'HMI', 'VAR', 'LDC'] as const;
export type CodexType = (typeof CODEX_TYPES)[number];
export const CODEX_TYPE_LABEL: Record<CodexType, string> = {
  PID: 'P&ID', PFD: 'Process flow diagram', SCH: 'Electrical schematics', GA: 'General arrangement', LST: 'List', BOM: 'Bill of materials',
  FDS: 'Functional specification', EXG: 'Requirement', HMI: 'HMI specification', VAR: 'PLC variables table', LDC: 'Calculation note',
};
export const isCodexType = (v: unknown): v is CodexType => typeof v === 'string' && (CODEX_TYPES as readonly string[]).includes(v);

/** Codex's statuses (codex.pub_documents `status`, src/lib/i18n.ts STATUS_KEYS of Codex). */
export const CODEX_STATUSES = ['draft', 'in_review', 'approved', 'in_force', 'obsolete', 'archived'] as const;
export type CodexStatus = (typeof CODEX_STATUSES)[number];
export const CODEX_STATUS_LABEL: Record<CodexStatus, string> = {
  draft: 'Draft in Codex', in_review: 'Under review in Codex', approved: 'Approved in Codex', in_force: 'In force in Codex', obsolete: 'Obsolete in Codex',
  archived: 'Archived in Codex',
};
export const codexStatusOf = (v: unknown): CodexStatus | null => (typeof v === 'string' && (CODEX_STATUSES as readonly string[]).includes(v) ? (v as CodexStatus) : null);

/** A document as codex.pub_documents publishes it (the columns Ingenium reads). */
export interface CodexDoc {
  id: string;
  title: string;
  status: CodexStatus | null;
  /** Revision in force (letter), null before the first approval. */
  revInForce: string | null;
  /** Revision being written or reviewed, null when none. */
  revWorking: string | null;
  projectCode: string | null;
}

/** Where the state of Codex comes from on a page: the view, the demonstration's simulation, or nowhere (a state, never an error). */
export type CodexSource = 'codex' | 'simulation' | 'off' | 'unavailable';

/**
 * What Codex says of a deliverable of the register:
 * - `absent`: Codex has no document with this number (yet);
 * - `to_record`: the release proposed in Ingenium is in force in Codex — record it (ING-20: Codex's circuit is authoritative);
 * - `differs`: the register says released, Codex has another revision in force;
 * - `in_step`: the same revision on both sides, or nothing to compare.
 */
export const CODEX_GAPS = ['absent', 'to_record', 'differs', 'in_step'] as const;
export type CodexGap = (typeof CODEX_GAPS)[number];
export const CODEX_GAP_LABEL: Record<CodexGap, string> = {
  absent: 'Not found in Codex', to_record: 'In force in Codex: record the release', differs: 'Codex holds another revision in force', in_step: 'In step with Codex',
};

export function codexGapOf(deliverable: { revision: string; status: DeliverableStatus }, doc: CodexDoc | null | undefined): CodexGap {
  if (!doc) return 'absent';
  if (doc.revInForce && doc.revInForce === deliverable.revision && deliverable.status === 'release_proposed') return 'to_record';
  if (doc.revInForce && doc.revInForce !== deliverable.revision && deliverable.status === 'released') return 'differs';
  return 'in_step';
}

// ── Deposit (POST /api/documents) ─────────────────────────────────────────────────────────────────────────────────

/** Largest file Ingenium relays to Codex (Codex's own default limit, CODEX_MAX_FILE_MB = 50). */
export const DEPOSIT_MAX_BYTES = 50 * 1024 * 1024;

/**
 * `sourceRef` of a deposit: `ingenium:<project>/<discipline>/<first 16 hex of the file's SHA-256>` — the same file deposited again
 * for the same project and discipline answers the document already created (Codex: 200 `replayed`), never a second one.
 */
export function depositSourceRef(project: string, discipline: string, sha256: string): string {
  return `ingenium:${project}/${discipline}/${sha256.slice(0, 16)}`;
}

/** Metadata of a deposit (Codex docs/api.md « POST /api/documents », « Métadonnées »). */
export interface DepositMeta {
  sourceRef: string;
  title: string;
  typeCode: CodexType;
  department: string;
  /** Owner of the document in Codex: the employee number (EMP-…, common to the tools of the suite), else the professional e-mail. */
  owner: DepositOwner;
  projectCode: string;
  comment: string;
}

/**
 * Who owns a deposited document in Codex. Codex takes `ownerMatricule` (the employee number common to the suite, docs/api.md of
 * Codex); a person without a known employee number is sent by professional e-mail (`ownerEmail`, request DI-X2 to Codex, draft).
 */
export type DepositOwner = { matricule: string } | { email: string };

/**
 * The owner of a deposit, from the sources in their order of authority: the directory of the suite (clavis.pub_personnes), then
 * the project's team published by Keystone, then the person's professional e-mail. Null when nothing identifies the person.
 */
export function depositOwnerOf(s: { clavisMatricule: string | null; teamMatricule: string | null; email: string | null }): DepositOwner | null {
  const matricule = [s.clavisMatricule, s.teamMatricule].map((x) => x?.trim()).find((x) => !!x);
  if (matricule) return { matricule };
  const email = s.email?.trim().toLowerCase();
  return email && /^[^\s@]+@[^\s@]+$/.test(email) ? { email } : null;
}

/** The `meta` part sent to Codex (a project document of Ingenium; `sha256` added from the file). */
export function depositMetaOf(m: DepositMeta, sha256: string): Record<string, unknown> {
  return {
    sourceRef: m.sourceRef, title: m.title, typeCode: m.typeCode, department: m.department,
    ...('matricule' in m.owner ? { ownerMatricule: m.owner.matricule } : { ownerEmail: m.owner.email }),
    attachment: 'project', projectCode: m.projectCode, origin: 'interne', comment: m.comment, sha256,
  };
}

/** Number a simulated deposit gives (TYPE-PROJECT-SEQ, the shape of Codex's identifiers), from the numbers already used. */
export function simulatedCodexNumber(type: CodexType, project: string, used: readonly string[]): string {
  const prefix = `${type}-${project}-`;
  const max = used.reduce((m, n) => (n.startsWith(prefix) && /^[0-9]{3}$/.test(n.slice(prefix.length)) ? Math.max(m, Number(n.slice(prefix.length))) : m), 0);
  return `${prefix}${String(max + 1).padStart(3, '0')}`;
}

export const DEPOSIT_OUTCOMES = ['created', 'replayed', 'simulated', 'refused'] as const;
export type DepositOutcome = (typeof DEPOSIT_OUTCOMES)[number];
export const DEPOSIT_OUTCOME_LABEL: Record<DepositOutcome, string> = { created: 'Created in Codex', replayed: 'Already in Codex', simulated: 'Simulated', refused: 'Refused' };
