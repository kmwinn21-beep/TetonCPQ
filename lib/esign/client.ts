/**
 * Talking to SignuDoc (self-hosted e-signature, its own Vercel project): create a request (envelope) from the signing
 * package, read where it stands, get a short-lived signing frame for one signer, cancel, and fetch the signed PDF and
 * the audit certificate. Configured with SIGNUDOC_URL and SIGNUDOC_API_KEY (and SIGNUDOC_WEBHOOK_SECRET for its
 * updates). SIGNUDOC_URL=test uses a stand-in that signs inside Teton, to try the whole flow before SignuDoc is set up;
 * never use it for real agreements.
 *
 * SignuDoc's API (docs/api.md in its repository): POST /api/v1/envelopes (multipart: file + data JSON), GET
 * /api/v1/envelopes/{id}, POST …/signers/{signerId}/embed-link, POST …/void, GET …/files/signed and
 * …/files/certificate. Response shapes are read defensively; check them against the deployed version on the test
 * project first.
 */
import type { PackageField } from './package';

export type EsignMode = 'signudoc' | 'test' | 'off';
export const esignMode = (): EsignMode => {
  const u = (process.env.SIGNUDOC_URL ?? '').trim();
  if (!u) return 'off';
  if (u === 'test') return 'test';
  return process.env.SIGNUDOC_API_KEY ? 'signudoc' : 'off';
};

export type EnvelopeStatus = 'sent' | 'completed' | 'declined' | 'voided' | 'expired';
export type SignerStatus = 'waiting' | 'viewed' | 'signed' | 'declined';
export interface EnvelopeState {
  status: EnvelopeStatus;
  reason: string | null;
  signers: Array<{ id: string | null; email: string; status: SignerStatus; viewedAt: string | null; signedAt: string | null }>;
}
export interface CreateInput {
  title: string;
  fileName: string;
  pdf: Uint8Array;
  /** Signers with their step: everyone on step 1 signs in any order, then step 2. */
  signers: Array<{ ref: string; name: string; email: string; step: number }>;
  fields: PackageField[];
  expiresInDays: number;
  metadata: Record<string, string>;
}

const httpError = (message: string, status = 502) => Object.assign(new Error(message), { status });
const base = () => (process.env.SIGNUDOC_URL ?? '').replace(/\/+$/, '');

async function call(path: string, init: RequestInit = {}): Promise<Response> {
  const r = await fetch(`${base()}/api/v1${path}`, { ...init, headers: { authorization: `Bearer ${process.env.SIGNUDOC_API_KEY ?? ''}`, ...(init.headers ?? {}) }, cache: 'no-store' });
  if (!r.ok) {
    const j = (await r.json().catch(() => null)) as { error?: { message?: string } } | null;
    throw httpError(`Signing service: ${j?.error?.message ?? `error ${r.status}`}`, r.status >= 500 ? 502 : 400);
  }
  return r;
}

const str = (v: unknown) => (v == null ? null : String(v));
const pick = (o: Record<string, unknown> | null | undefined, ...keys: string[]) => {
  for (const k of keys) if (o && o[k] != null) return o[k];
  return undefined;
};

/** SignuDoc's statuses, in our words. */
export function envelopeStatus(v: unknown): EnvelopeStatus {
  const s = String(v ?? '').toLowerCase();
  if (s.startsWith('complet')) return 'completed';
  if (s.startsWith('declin')) return 'declined';
  if (s.startsWith('void') || s.startsWith('cancel')) return 'voided';
  if (s.startsWith('expir')) return 'expired';
  return 'sent';
}
export function signerState(x: Record<string, unknown>): EnvelopeState['signers'][number] {
  const s = String(pick(x, 'status', 'state') ?? '').toLowerCase();
  const signedAt = str(pick(x, 'signedAt', 'signed_at', 'completedAt'));
  const viewedAt = str(pick(x, 'viewedAt', 'viewed_at', 'openedAt'));
  const status: SignerStatus = signedAt || s.startsWith('sign') || s.startsWith('complet') ? 'signed' : s.startsWith('declin') ? 'declined' : viewedAt || s.startsWith('view') || s.startsWith('open') ? 'viewed' : 'waiting';
  return { id: str(pick(x, 'id', 'signerId')), email: String(pick(x, 'email') ?? '').toLowerCase(), status, viewedAt, signedAt };
}
export function readEnvelope(j: Record<string, unknown>): EnvelopeState {
  const e = ((j.envelope as Record<string, unknown>) ?? j) as Record<string, unknown>;
  const signers = (Array.isArray(e.signers) ? e.signers : Array.isArray(e.recipients) ? e.recipients : []) as Array<Record<string, unknown>>;
  return { status: envelopeStatus(e.status), reason: str(pick(e, 'declineReason', 'voidReason', 'reason')), signers: signers.map(signerState) };
}

export const signudoc = {
  async create(i: CreateInput): Promise<{ id: string; signers: Array<{ id: string | null; ref: string | null; email: string }> }> {
    const data = {
      title: i.title,
      delivery: 'embedded',
      signers: i.signers,
      fields: i.fields.map((f) => ({ signer: f.signer, type: f.type, page: f.page, x: f.x, y: f.y, width: f.width, height: f.height, required: true })),
      metadata: i.metadata,
      send: { expiresInDays: i.expiresInDays, permittedUseConfirmed: true, delivery: 'embedded' },
    };
    const form = new FormData();
    form.append('file', new Blob([i.pdf as BlobPart], { type: 'application/pdf' }), i.fileName);
    form.append('data', JSON.stringify(data));
    const r = await call('/envelopes', { method: 'POST', body: form, headers: { 'idempotency-key': `${i.metadata.requestKey ?? ''}` } });
    const j = (await r.json()) as Record<string, unknown>;
    const e = ((j.envelope as Record<string, unknown>) ?? j) as Record<string, unknown>;
    const id = str(e.id);
    if (!id) throw httpError('Signing service: no request id came back');
    const signers = (Array.isArray(e.signers) ? e.signers : []) as Array<Record<string, unknown>>;
    return { id, signers: signers.map((s) => ({ id: str(pick(s, 'id', 'signerId')), ref: str(pick(s, 'ref')), email: String(pick(s, 'email') ?? '').toLowerCase() })) };
  },
  async state(id: string): Promise<EnvelopeState> {
    return readEnvelope((await (await call(`/envelopes/${encodeURIComponent(id)}`)).json()) as Record<string, unknown>);
  },
  /** origin: the exact origin of the page that shows the frame (one of the sites allowed in SignuDoc's Embedded signing settings). */
  async embedLink(id: string, signerId: string, origin: string): Promise<string> {
    const j = (await (await call(`/envelopes/${encodeURIComponent(id)}/signers/${encodeURIComponent(signerId)}/embed-link`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ origin }) })).json()) as Record<string, unknown>;
    const url = str(pick(j, 'url', 'embedUrl', 'link'));
    if (!url) throw httpError('Signing service: no signing link came back');
    return url;
  },
  async void(id: string, reason: string): Promise<void> {
    await call(`/envelopes/${encodeURIComponent(id)}/void`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ reason }) });
  },
  async file(id: string, which: 'signed' | 'certificate'): Promise<Uint8Array> {
    return new Uint8Array(await (await call(`/envelopes/${encodeURIComponent(id)}/files/${which}`)).arrayBuffer());
  },
};

// ---------------------------------------------------------------- SignuDoc's updates (Standard Webhooks)

import { createHmac, timingSafeEqual } from 'node:crypto';

/** Checks a webhook's signature (webhook-id, webhook-timestamp, webhook-signature "v1,<base64>"; secret "whsec_…"). */
export function verifyWebhook(body: string, headers: Headers, secret = process.env.SIGNUDOC_WEBHOOK_SECRET ?? '', now = Date.now()): boolean {
  const id = headers.get('webhook-id');
  const ts = headers.get('webhook-timestamp');
  const sigs = headers.get('webhook-signature');
  if (!secret || !id || !ts || !sigs) return false;
  if (Math.abs(now / 1000 - Number(ts)) > 5 * 60) return false;
  const key = Buffer.from(secret.replace(/^whsec_/, ''), 'base64');
  const want = createHmac('sha256', key).update(`${id}.${ts}.${body}`).digest();
  return sigs.split(' ').some((s) => {
    const [v, b64] = s.split(',');
    if (v !== 'v1' || !b64) return false;
    const got = Buffer.from(b64, 'base64');
    return got.length === want.length && timingSafeEqual(got, want);
  });
}
/** The envelope a webhook is about. */
export function webhookEnvelopeId(payload: Record<string, unknown>): string | null {
  const d = (payload.data ?? payload) as Record<string, unknown>;
  const env = d.envelope as Record<string, unknown> | undefined;
  return str(pick(d, 'envelopeId', 'envelope_id') ?? env?.id ?? (String(payload.type ?? '').startsWith('envelope.') ? d.id : undefined));
}
