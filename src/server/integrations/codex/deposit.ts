// Deposit of a document in Codex (POST /api/documents, Codex docs/api.md; request DI-X1). Ingenium sends one file with its
// metadata (a project document of the family « Ingénierie & Conception ») and gets Codex's number back; the document is born a
// draft A.1 that its owner submits to the circuit of its type in Codex (ING-20: Codex's circuit is authoritative). Ingenium keeps
// no file (Norma P-6): the bytes are relayed and forgotten, only the number is kept. Replayable: the same `sourceRef` with the
// same file answers the document already created (200 `replayed`). Adapted from Arche's client (src/server/integrations/codex/
// deposit.ts of Arche): token and / or HMAC signature, credentials of the URL as Basic, transient failures retried a few times,
// every attempt signed again. Never throws: every failure is a result with a reason (EN source text, Codex's reason quoted).
import { createHash, createHmac, randomUUID } from 'node:crypto';
import { depositMetaOf, type DepositMeta } from '@/domain/codex';

export interface CodexDepositSettings {
  apiUrl: string | null;
  token: string | null;
  secret: string | null;
}

export interface DepositFile {
  name: string;
  type: string;
  bytes: Uint8Array;
}

export type DepositResult =
  | { ok: true; number: string; replayed: boolean }
  | { ok: false; reason: 'off' | 'misconfigured' | 'refused' | 'invalid' | 'conflict' | 'unavailable'; message: string; number?: string };

/** Attempts of one deposit: the first and two more on a transient failure (network, 429, 502–504). */
export const DEPOSIT_ATTEMPTS = 3;
/** Longest wait between two attempts, in seconds: a longer `Retry-After` is not waited for, the failure comes back. */
export const DEPOSIT_MAX_WAIT_S = 5;

export const sha256Hex = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');

/** v1=<hex HMAC-SHA256(secret, "<timestamp>." + body)> (Codex src/lib/server-auth.ts). */
export function codexSignature(secret: string, timestamp: number, body: Uint8Array): string {
  return `v1=${createHmac('sha256', secret).update(`${timestamp}.`).update(body).digest('hex')}`;
}

type CodexBody = {
  id?: string; replayed?: boolean; error?: string; reason?: string; requestId?: string; maxBytes?: number; ext?: string; threat?: string;
  retryAfter?: number; issues?: { field?: string; code?: string; message?: string }[];
} | null;

function refusalOf(body: CodexBody, status: number): string {
  const b = body ?? {};
  const issues = (b.issues ?? []).map((i) => (i.field ? `${i.field}: ${i.message ?? i.code ?? ''}` : (i.message ?? i.code ?? ''))).filter(Boolean);
  if (issues.length) return issues.join(' ; ');
  return [b.error, b.reason].filter(Boolean).join(' — ') || `HTTP ${status}`;
}

function retryAfterOf(res: Response, body: CodexBody): number | null {
  const h = Number(res.headers.get('retry-after'));
  if (res.headers.get('retry-after') !== null && Number.isFinite(h) && h >= 0) return h;
  return typeof body?.retryAfter === 'number' && body.retryAfter >= 0 ? body.retryAfter : null;
}

type Outcome = { result: DepositResult; retryAfterS?: number | null };

/** Reads one answer of Codex (docs/api.md « POST /api/documents », « Réponses »); `retryAfterS` set when it may be retried. */
function outcomeOf(res: Response, body: CodexBody, requestId: string): Outcome {
  const s = res.status;
  if ((s === 200 || s === 201) && body?.id) return { result: { ok: true, number: body.id, replayed: body.replayed === true } };
  const fail = (reason: Exclude<DepositResult, { ok: true }>['reason'], message: string, retryAfterS?: number | null): Outcome => ({ result: { ok: false, reason, message }, retryAfterS });
  const req = `request ${body?.requestId ?? requestId}`;
  if (s === 409) return { result: { ok: false, reason: 'conflict', message: `Another file was already deposited in Codex under this reference (${body?.id ?? '?'})`, ...(body?.id ? { number: body.id } : {}) } };
  if (s === 401 || s === 403) return fail('refused', `Codex refused Ingenium’s credentials (${refusalOf(body, s)})`);
  if (s === 503 && body?.error === 'disabled') return fail('off', 'The deposit is not open in Codex');
  if (s === 413) return fail('invalid', typeof body?.maxBytes === 'number' ? `The file is too large for Codex (${Math.floor(body.maxBytes / (1024 * 1024))} MB at most)` : 'The file is too large for Codex');
  if (s === 415) return fail('invalid', `Codex does not accept this file (${[body?.reason ?? body?.error ?? 'format', body?.ext ? `.${body.ext}` : null].filter(Boolean).join(', ')})`);
  if (s === 422 && body?.error === 'file_infected') return fail('invalid', `Codex’s antivirus found a threat in the file (${body.threat ?? '?'})`);
  if (s === 500) return fail('unavailable', `Codex is unavailable (internal error; ${req})`);
  if (s === 429 || s === 502 || s === 503 || s === 504) return fail('unavailable', `Codex is unavailable (${refusalOf(body, s)}; ${req})`, retryAfterOf(res, body) ?? 1);
  if (s >= 500) return fail('unavailable', `Codex is unavailable (${refusalOf(body, s)}; ${req})`);
  return fail('invalid', `Codex refused the deposit: ${refusalOf(body, s)}`);
}

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Deposits one document in Codex (see the header). */
export async function depositToCodex({ meta, file, settings, fetchImpl = fetch, now = () => Date.now(), sleep = pause }: {
  meta: DepositMeta; file: DepositFile; settings: CodexDepositSettings; fetchImpl?: typeof fetch; now?: () => number; sleep?: (ms: number) => Promise<void>;
}): Promise<DepositResult> {
  const { apiUrl, token, secret } = settings;
  if (!apiUrl || (!token && !secret)) return { ok: false, reason: 'off', message: 'The deposit in Codex is not configured: deposit the file in Codex by hand' };
  let url: URL;
  const auth: Record<string, string> = {};
  try {
    url = new URL('/api/documents', apiUrl);
  } catch {
    return { ok: false, reason: 'misconfigured', message: 'The Codex URL is invalid' };
  }
  if (url.username) {
    if (token) return { ok: false, reason: 'misconfigured', message: 'CODEX_DOCUMENTS_TOKEN cannot go with credentials in the Codex URL: use CODEX_DOCUMENTS_SECRET' };
    auth.authorization = `Basic ${Buffer.from(`${decodeURIComponent(url.username)}:${decodeURIComponent(url.password)}`).toString('base64')}`;
    url.username = '';
    url.password = '';
  } else if (token) auth.authorization = `Bearer ${token}`;
  const sha256 = sha256Hex(file.bytes);
  const form = new FormData();
  form.set('meta', JSON.stringify(depositMetaOf(meta, sha256)));
  form.set('file', new Blob([file.bytes as BlobPart], { type: file.type || 'application/octet-stream' }), file.name);
  // The signature covers the exact bytes sent: the multipart body is built once, signed, then sent as is (every attempt).
  const encoded = new Response(form);
  const body = new Uint8Array(await encoded.arrayBuffer());
  const contentType = encoded.headers.get('content-type')!;
  const deposit = `ingenium-${randomUUID()}`;
  let lastTs = 0;
  let last: DepositResult = { ok: false, reason: 'unavailable', message: 'Codex could not be reached' };
  for (let attempt = 1; attempt <= DEPOSIT_ATTEMPTS; attempt++) {
    const requestId = `${deposit}.${attempt}`;
    const headers: Record<string, string> = { ...auth, 'content-type': contentType, 'x-request-id': requestId };
    if (secret) {
      // Never the timestamp of a previous attempt: the same timestamp and body would be a replay for Codex.
      const ts = Math.max(Math.floor(now() / 1000), lastTs + 1);
      lastTs = ts;
      headers['x-codex-timestamp'] = String(ts);
      headers['x-codex-signature'] = codexSignature(secret, ts, body);
    }
    let wait: number | null | undefined;
    try {
      const res = await fetchImpl(url, { method: 'POST', headers, body, signal: AbortSignal.timeout(60_000) });
      const json = (await res.json().catch(() => null)) as CodexBody;
      const o = outcomeOf(res, json, requestId);
      last = o.result;
      wait = o.retryAfterS;
    } catch (e) {
      last = { ok: false, reason: 'unavailable', message: `Codex could not be reached (${e instanceof Error ? e.message : String(e)}; request ${requestId})` };
      wait = attempt;
    }
    if (last.ok || wait == null || wait > DEPOSIT_MAX_WAIT_S || attempt === DEPOSIT_ATTEMPTS) return last;
    await sleep(Math.max(wait, 1) * 1000);
  }
  return last;
}
