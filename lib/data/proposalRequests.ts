/**
 * "Request a proposal" on a deal-room-only link: the prospect picks the products, and if they like corrects or adds
 * communities (with floor plans), picks a pricing structure, names people to copy and adds a note. Nothing is
 * written to the deal: the request is kept as it was sent, the deal's owner gets an email and a notification, and the
 * deal page shows a banner until the proposal is shared (or someone marks it sent). People to copy are added to the
 * link right away (deal room access; they see the proposal once it's shared).
 */
import { createHmac } from 'node:crypto';
import type { Client } from '@libsql/client';
import { bedsByCare, placeOf } from '@/lib/quote/draft';
import { getVersion } from './quotes';
import type { PublicLink } from './shareLinks';

const httpError = (message: string, status = 400) => Object.assign(new Error(message), { status });
const line = (v: unknown, max: number) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const para = (v: unknown, max: number) => String(v ?? '').replace(/\r\n?/g, '\n').trim().slice(0, max);
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

import { CARE, PRICING, PRODUCTS, type Beds, type ProposalPayload, type ProposalRequestInfo, type RequestFile, type RequestCommunity, type ProductKey, type DealProposalRequest } from './proposalRequestModel';
export * from './proposalRequestModel';

/** The form's starting point: the communities the deal has so far, and the deal's latest request. */
export interface ProposalFormInfo {
  communities: Array<{ id: string; name: string; place: string; beds: Beds }>;
  latest: ProposalRequestInfo | null;
}

export async function proposalFormInfo(db: Client, l: PublicLink): Promise<ProposalFormInfo> {
  const v = await getVersion(db, l.versionId);
  const list = (v?.inputs.communities ?? []).filter((c) => (c.name ?? '').trim() || bedsByCare(c).al + bedsByCare(c).mc + bedsByCare(c).snf + bedsByCare(c).il > 0);
  return {
    communities: list.map((c, i) => {
      const b = bedsByCare(c);
      return { id: c.id, name: c.name || `Community ${i + 1}`, place: placeOf(c), beds: { al: b.al, mc: b.mc, snf: b.snf, il: b.il } };
    }),
    latest: (await requestsOf(db, l.dealId, 1))[0] ?? null,
  };
}

// ---------------------------------------------------------------- floor plans they attach

/** Uploaded floor plans carry a signature tied to the link, so a request can only attach files sent through it. */
export const fileSig = (linkId: number, fileId: number) => createHmac('sha256', process.env.JWT_SECRET ?? 'teton').update(`proposal-file|${linkId}|${fileId}`).digest('base64url').slice(0, 22);
export const FLOOR_PLAN_TYPES = /^(application\/pdf|image\/(png|jpe?g|gif|webp|heic|tiff))$/;

// ---------------------------------------------------------------- the request

export interface ProposalInput {
  products?: unknown;
  nurseCall?: unknown;
  communities?: unknown;
  pricing?: unknown;
  copies?: unknown;
  note?: unknown;
}

/** Checks and tidies what the form sent. Floor plans must be ones uploaded through this link. */
export async function shapeProposalRequest(db: Client, l: PublicLink, input: ProposalInput): Promise<ProposalPayload> {
  const products = [...new Set((Array.isArray(input.products) ? input.products : []).filter((p): p is ProductKey => p === 'rm' || p === 'ecall'))];
  if (!products.length) throw httpError('Pick at least one product');
  const deal = (await proposalFormInfo(db, l)).communities;
  const rawComs = (Array.isArray(input.communities) ? input.communities : []).slice(0, 40) as Array<Record<string, unknown>>;
  const communities: RequestCommunity[] = [];
  for (const c of rawComs) {
    const name = line(c.name, 120);
    const beds = Object.fromEntries(CARE.map((k) => [k, Math.max(0, Math.min(5000, Math.round(Number((c.beds as Record<string, unknown> | undefined)?.[k]) || 0)))])) as Beds;
    const files: RequestFile[] = [];
    for (const f of (Array.isArray(c.files) ? c.files : []).slice(0, 20) as Array<Record<string, unknown>>) {
      const id = Number(f.id);
      if (!(id > 0) || f.sig !== fileSig(l.id, id)) throw httpError('A floor plan didn’t upload properly. Remove it and add it again.');
      const r = await db.execute({ sql: 'SELECT name, size FROM stored_files WHERE id = ? AND deal_id = ? AND complete = 1', args: [id, l.dealId] });
      if (!r.rows.length) throw httpError('A floor plan is still uploading. Wait a moment and try again.');
      files.push({ id, name: String(r.rows[0].name), size: Number(r.rows[0].size) });
    }
    if (!name && !files.length) continue;
    const from = typeof c.id === 'string' ? deal.find((d) => d.id === c.id) : undefined;
    const place = line(c.place, 120);
    communities.push({
      id: from?.id ?? null,
      name: name || from?.name || 'Unnamed community',
      place,
      beds,
      changed: !!from && (from.name !== name || from.place !== place || CARE.some((k) => from.beds[k] !== beds[k])),
      files,
    });
  }
  const copies: ProposalPayload['copies'] = [];
  for (const p of (Array.isArray(input.copies) ? input.copies : []).slice(0, 10) as Array<Record<string, unknown>>) {
    const email = line(p.email, 200).toLowerCase();
    const name = line(p.name, 80);
    const title = line(p.title, 80);
    if (!email && !name && !title) continue;
    if (!EMAIL.test(email)) throw httpError(`Add a valid email for ${name || 'each person to copy'}`);
    if (!copies.some((x) => x.email === email)) copies.push({ name, title, email });
  }
  const pricing = input.pricing === 'monthly' || input.pricing === 'purchase' || input.pricing === 'both' ? input.pricing : null;
  return { products, nurseCall: products.includes('ecall') ? para(input.nurseCall, 300) || null : null, communities, pricing, copies, note: para(input.note, 3000) || null };
}

/**
 * Saves a request from someone on the link: the request, the people to copy (added to the link and to the deal's
 * prospect people with deal room access), and a notification for the deal's owner. Never touches the deal itself.
 */
export async function requestProposal(db: Client, l: PublicLink, who: { email: string; name?: string | null }, input: ProposalInput): Promise<{ id: number; payload: ProposalPayload }> {
  if (l.ownerId == null) throw httpError('This deal has no owner to send the proposal');
  if (l.content !== 'room') throw httpError('The proposal is already shared on this link');
  const email = who.email.trim().toLowerCase();
  const payload = await shapeProposalRequest(db, l, input);
  const r = await db.execute({
    sql: 'INSERT INTO proposal_requests (deal_id, link_id, email, name, payload) VALUES (?, ?, ?, ?, ?) RETURNING id',
    args: [l.dealId, l.id, email, who.name ? line(who.name, 80) : null, JSON.stringify(payload)],
  });
  const id = Number(r.rows[0].id);
  for (const p of payload.copies) {
    await db.execute({ sql: 'INSERT OR IGNORE INTO share_link_emails (link_id, email, name) VALUES (?, ?, ?)', args: [l.id, p.email, p.name || null] });
    await db.execute({ sql: 'UPDATE share_link_emails SET name = COALESCE(name, ?) WHERE link_id = ? AND email = ?', args: [p.name || null, l.id, p.email] });
    await db.execute({
      sql: `INSERT INTO agreement_people (deal_id, email, name, title, level, show_proposal, show_resources, invited_by_email) VALUES (?, ?, ?, ?, 'none', 1, 1, ?)
            ON CONFLICT (deal_id, email) DO UPDATE SET name = COALESCE(agreement_people.name, excluded.name), title = COALESCE(agreement_people.title, excluded.title)`,
      args: [l.dealId, p.email, p.name || null, p.title || null, email],
    });
  }
  await db.execute({ sql: "INSERT OR IGNORE INTO user_notifications (user_id, deal_id, kind, task_id) VALUES (?, ?, 'prospect_proposal', ?)", args: [l.ownerId, l.dealId, id] });
  return { id, payload };
}

/** The deal's requests, newest first. */
export async function requestsOf(db: Client, dealId: number, limit = 50): Promise<ProposalRequestInfo[]> {
  const r = await db.execute({
    sql: 'SELECT p.*, u.name AS sent_by_name FROM proposal_requests p LEFT JOIN users u ON u.id = p.sent_by WHERE p.deal_id = ? ORDER BY p.id DESC LIMIT ?',
    args: [dealId, limit],
  });
  return r.rows.flatMap((x) => {
    let payload: ProposalPayload;
    try {
      payload = JSON.parse(String(x.payload)) as ProposalPayload;
    } catch {
      return [];
    }
    return [{
      id: Number(x.id),
      email: String(x.email),
      who: x.name ? String(x.name) : String(x.email),
      createdAt: String(x.created_at),
      payload,
      sentAt: x.sent_at == null ? null : String(x.sent_at),
      sentByName: x.sent_by_name == null ? null : String(x.sent_by_name),
      snoozedUntil: x.snoozed_until == null ? null : String(x.snoozed_until),
    }];
  });
}

/** One line for notifications and the banner: "Teton Resident Monitoring · 3 communities (281 beds) with 3 floor plans · compare both". */
export function summarizeRequest(p: ProposalPayload): string {
  const beds = p.communities.reduce((s, c) => s + CARE.reduce((t, k) => t + (c.beds[k] || 0), 0), 0);
  const plans = p.communities.reduce((s, c) => s + c.files.length, 0);
  return [
    p.products.map((k) => PRODUCTS[k]).join(' + '),
    p.communities.length ? `${p.communities.length} ${p.communities.length === 1 ? 'community' : 'communities'}${beds ? ` (${beds.toLocaleString('en-US')} beds)` : ''}${plans ? ` with ${plans} floor plan${plans === 1 ? '' : 's'}` : ''}` : null,
    p.pricing === 'both' ? 'wants to compare both pricing structures' : p.pricing ? PRICING[p.pricing].toLowerCase() : null,
  ].filter(Boolean).join(' · ');
}

const daysSince = (at: string, now = new Date()) => Math.floor((now.getTime() - Date.parse(`${at.replace(' ', 'T')}Z`)) / 86_400_000);
export const LATE_DAYS = 2;

export async function dealProposalRequest(db: Client, dealId: number, now = new Date()): Promise<DealProposalRequest> {
  const all = await requestsOf(db, dealId);
  const waiting = all.filter((x) => !x.sentAt);
  const open = waiting[0] ?? null;
  const oldest = waiting[waiting.length - 1];
  const waitingDays = oldest ? daysSince(oldest.createdAt, now) : 0;
  return {
    open,
    others: [...new Set(waiting.slice(1).map((x) => x.who))].filter((w) => w !== open?.who),
    waitingDays,
    late: !!open && waitingDays >= LATE_DAYS,
    snoozedUntil: open?.snoozedUntil ?? null,
    lastSent: all.find((x) => x.sentAt) ?? null,
  };
}

/** The rep's actions: mark the waiting requests sent, undo the last "sent", or snooze the banner for a day. */
export async function proposalRequestAction(db: Client, dealId: number, userId: number, action: 'sent' | 'undo' | 'snooze', now = new Date()): Promise<void> {
  if (action === 'sent') await markProposalRequestsSent(db, dealId, userId);
  else if (action === 'undo') {
    await db.execute({ sql: 'UPDATE proposal_requests SET sent_at = NULL, sent_by = NULL WHERE deal_id = ? AND sent_at = (SELECT MAX(sent_at) FROM proposal_requests WHERE deal_id = ?)', args: [dealId, dealId] });
  } else if (action === 'snooze') {
    const until = new Date(now.getTime() + 86_400_000).toISOString().replace('T', ' ').slice(0, 19);
    await db.execute({ sql: 'UPDATE proposal_requests SET snoozed_until = ? WHERE deal_id = ? AND sent_at IS NULL', args: [until, dealId] });
  } else throw httpError('Unknown action');
}

/** Done: the proposal was shared (the link now carries it) or someone marked it sent. */
export async function markProposalRequestsSent(db: Client, dealId: number, userId: number | null): Promise<void> {
  await db.execute({ sql: "UPDATE proposal_requests SET sent_at = datetime('now'), sent_by = ? WHERE deal_id = ? AND sent_at IS NULL", args: [userId, dealId] });
}
