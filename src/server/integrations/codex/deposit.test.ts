// Deposit in Codex (lot 2b, DI-X1): what Ingenium sends to POST /api/documents and how it reads Codex's answers.
import { createHash, createHmac } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import type { DepositMeta } from '@/domain/codex';
import { DEPOSIT_ATTEMPTS, depositToCodex } from './deposit';

const meta: DepositMeta = { sourceRef: 'ingenium:HLT-026/electrical/0123456789abcdef', title: 'Schémas électriques', typeCode: 'SCH', department: 'ING', owner: { matricule: 'EMP-9003' }, projectCode: 'HLT-026', comment: 'Déposé par Ingenium' };
const bytes = new TextEncoder().encode('%PDF-1.7 test');
const file = { name: 'sch.pdf', type: 'application/pdf', bytes };
const sha = createHash('sha256').update(bytes).digest('hex');
const codex = (status: number, body: unknown) => vi.fn<(url: URL, init: RequestInit) => Promise<Response>>(async () => Response.json(body, { status }));
const call = (f: ReturnType<typeof codex>) => f.mock.calls[0] as [URL, RequestInit & { headers: Record<string, string>; body: Uint8Array }];

async function received(init: RequestInit & { headers: Record<string, string>; body: Uint8Array }) {
  const fd = await new Request('http://codex/api/documents', { method: 'POST', headers: { 'content-type': init.headers['content-type'] }, body: init.body as BlobPart }).formData();
  const f = fd.get('file') as File;
  return { meta: JSON.parse(String(fd.get('meta'))), file: { name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) } };
}

describe('deposit in Codex', () => {
  it('is off without a URL or a proof', async () => {
    const f = codex(201, {});
    expect(await depositToCodex({ meta, file, settings: { apiUrl: 'https://codex.example', token: null, secret: null }, fetchImpl: f as unknown as typeof fetch })).toMatchObject({ ok: false, reason: 'off' });
    expect(f).not.toHaveBeenCalled();
  });
  it('posts the metadata of a project document, the file and its SHA-256 with the bearer token', async () => {
    const f = codex(201, { id: 'SCH-HLT-026-0001', revision: 'A', version: 'A.1', status: 'draft' });
    expect(await depositToCodex({ meta, file, settings: { apiUrl: 'https://codex.example/', token: 'tok', secret: null }, fetchImpl: f as unknown as typeof fetch }))
      .toEqual({ ok: true, number: 'SCH-HLT-026-0001', replayed: false });
    const [url, init] = call(f);
    expect(String(url)).toBe('https://codex.example/api/documents');
    expect(init.headers.authorization).toBe('Bearer tok');
    const got = await received(init);
    expect(got.meta).toEqual({
      sourceRef: meta.sourceRef, title: meta.title, typeCode: meta.typeCode, department: meta.department, ownerMatricule: 'EMP-9003', attachment: 'project',
      projectCode: meta.projectCode, origin: 'interne', comment: meta.comment, sha256: sha,
    });
    expect(got.file).toEqual({ name: 'sch.pdf', bytes });
  });
  it('signs the exact body with the secret and sends URL credentials as Basic', async () => {
    const f = codex(200, { id: 'SCH-HLT-026-0001', replayed: true });
    const r = await depositToCodex({ meta, file, settings: { apiUrl: 'https://bot:p%40ss@codex.example', token: null, secret: 's'.repeat(32) }, fetchImpl: f as unknown as typeof fetch, now: () => 1_790_000_000_500 });
    expect(r).toEqual({ ok: true, number: 'SCH-HLT-026-0001', replayed: true });
    const [, init] = call(f);
    expect(init.headers.authorization).toBe(`Basic ${Buffer.from('bot:p@ss').toString('base64')}`);
    expect(init.headers['x-codex-signature']).toBe(`v1=${createHmac('sha256', 's'.repeat(32)).update('1790000000.').update(init.body).digest('hex')}`);
  });
  it('reads the refusals of Codex and tries a transient failure again', async () => {
    const run = (status: number, body: unknown) => depositToCodex({ meta, file, settings: { apiUrl: 'https://codex.example', token: 'tok', secret: null }, fetchImpl: codex(status, body) as unknown as typeof fetch, sleep: async () => {} });
    expect(await run(400, { error: 'validation', issues: [{ field: 'department', message: 'Département inconnu' }] })).toEqual({ ok: false, reason: 'invalid', message: 'Codex refused the deposit: department: Département inconnu' });
    expect(await run(409, { error: 'source_ref_reused', id: 'SCH-HLT-026-0001' })).toMatchObject({ ok: false, reason: 'conflict', number: 'SCH-HLT-026-0001' });
    expect(await run(401, { error: 'unauthorized' })).toMatchObject({ reason: 'refused' });
    const f = vi.fn(async () => { throw new TypeError('fetch failed'); });
    const r = await depositToCodex({ meta, file, settings: { apiUrl: 'http://localhost:1', token: 'tok', secret: null }, fetchImpl: f as unknown as typeof fetch, sleep: async () => {} });
    expect(r).toMatchObject({ ok: false, reason: 'unavailable' });
    expect(f).toHaveBeenCalledTimes(DEPOSIT_ATTEMPTS);
  });
});
