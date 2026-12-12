/**
 * A deal's details: the operator's legal entity, geography, HubSpot deal link (required), stakeholders (stored as
 * `signatories`, the name it had before people got types) and projected close date. One set per deal (not per
 * version), kept with the deal.
 */
import { dealMarket, syncMarketFromGeography } from './markets';
import { loadPriceBook } from './quotes';
import { normalizeDraft, repriceDraft, type QuoteDraft } from '@/lib/quote/draft';
import type { Client } from '@libsql/client';
import { getList } from './types';
import { addMissingPeople, asStakeholder, signorsOf, stakeholderVariables, type Stakeholder, type StakeholderVar } from '@/lib/stakeholders';

/** A geography's key (Settings → Types → Geographies). "Other" asks for the name. */
export type Geography = string;

/** A stakeholder (see lib/stakeholders). */
export type Signatory = Stakeholder;
export interface DealDetails {
  legalEntity: string;
  geography: Geography | '';
  /** The geography typed in when Other is chosen. */
  geographyOther: string;
  hubspotUrl: string;
  /** The stakeholders (every person, whatever their types). */
  signatories: Signatory[];
  /** YYYY-MM-DD. */
  closeDate: string;
  updatedAt?: string;
}

const httpError = (message: string, status = 400) => Object.assign(new Error(message), { status });
const text = (v: unknown, max: number) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
export const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const isHubspotUrl = (v: string) => /^https:\/\/\S+\.\S+/i.test(v.trim());

/** 45 days from `today`, as YYYY-MM-DD (the default close date). */
export function defaultCloseDate(today = new Date()): string {
  const d = new Date(Date.UTC(today.getFullYear(), today.getMonth(), today.getDate() + 45));
  return d.toISOString().slice(0, 10);
}

export const emptyDetails = (today = new Date()): DealDetails => ({ legalEntity: '', geography: '', geographyOther: '', hubspotUrl: '', signatories: [], closeDate: defaultCloseDate(today) });

/** Clean details; throws a 400 with a plain message when something required is missing or wrong. */
export function cleanDetails(v: unknown, opts: { /** Saved details started without one (people added from the Share dialog): a blank link may stay blank. */ linkOptional?: boolean } = {}): DealDetails {
  const r = (v && typeof v === 'object' ? v : {}) as Partial<DealDetails>;
  const geography = /^[A-Za-z][A-Za-z0-9-]{0,40}$/.test(String(r.geography ?? '')) ? String(r.geography) : '';
  const out: DealDetails = {
    legalEntity: text(r.legalEntity, 200),
    geography,
    geographyOther: geography === 'Other' ? text(r.geographyOther, 60) : '',
    hubspotUrl: String(r.hubspotUrl ?? '').trim().slice(0, 500),
    signatories: (Array.isArray(r.signatories) ? r.signatories : []).slice(0, 20).map((s) => {
      const x = asStakeholder(s);
      return { first: text(x.first, 80), last: text(x.last, 80), title: text(x.title, 120), email: text(x.email, 200).toLowerCase(), types: x.types };
    }).filter((s) => s.first || s.last || s.title || s.email),
    closeDate: /^\d{4}-\d{2}-\d{2}$/.test(String(r.closeDate ?? '')) ? String(r.closeDate) : '',
  };
  if (!out.hubspotUrl && !opts.linkOptional) throw httpError('The HubSpot deal link is required');
  if (out.hubspotUrl && !isHubspotUrl(out.hubspotUrl)) throw httpError('The HubSpot link should be a full web address starting with https://');
  const bad = out.signatories.find((s) => s.email && !EMAIL.test(s.email));
  if (bad) throw httpError(`“${bad.email}” isn’t a valid email address`);
  return out;
}

export async function getDealDetails(db: Client, dealId: number): Promise<DealDetails | null> {
  const r = await db.execute({ sql: 'SELECT details FROM deals WHERE id = ?', args: [dealId] });
  if (!r.rows.length || r.rows[0].details == null) return null;
  try {
    return normalized(JSON.parse(String(r.rows[0].details)) as DealDetails);
  } catch {
    return null;
  }
}

/** Details as stored, with every person carrying their types (older deals' signatories become signors). */
export function normalized(d: DealDetails): DealDetails {
  return { ...d, signatories: (Array.isArray(d.signatories) ? d.signatories : []).map(asStakeholder) };
}

/** The people who sign (Signor type). */
export const signorsOfDetails = (d: DealDetails | null | undefined): Signatory[] => signorsOf(d?.signatories ?? []);

/**
 * People given the deal's link who aren't stakeholders yet are added (by email), with whatever the Share dialog had
 * for them; title and type can be blank. Works without saved details (the HubSpot link is still asked for later).
 */
export async function addStakeholdersFromShare(db: Client, dealId: number, incoming: Parameters<typeof addMissingPeople>[1]): Promise<{ details: DealDetails | null; added: Signatory[] }> {
  if (!incoming.length) return { details: await getDealDetails(db, dealId), added: [] };
  const cur = (await getDealDetails(db, dealId)) ?? emptyDetails();
  const { people, added } = addMissingPeople(cur.signatories, incoming);
  if (!added.length) return { details: await getDealDetails(db, dealId), added };
  const next: DealDetails = { ...cur, signatories: people, updatedAt: new Date().toISOString() };
  await db.execute({ sql: "UPDATE deals SET details = ?, updated_at = datetime('now') WHERE id = ?", args: [JSON.stringify(next), dealId] });
  return { details: next, added };
}

export async function saveDealDetails(db: Client, dealId: number, v: unknown): Promise<DealDetails> {
  const before = await getDealDetails(db, dealId);
  // Details that exist without a HubSpot link came from the Share dialog: editing a stakeholder there mustn't need it.
  const d = { ...cleanDetails(v, { linkOptional: !!before && !before.hubspotUrl }), updatedAt: new Date().toISOString() };
  if (d.geography) {
    // One of the active geographies, or the one the deal already has (even if retired since).
    const geos = await getList(db, 'geographies');
    const was = before?.geography;
    if (!geos.some((o) => o.key === d.geography && (o.active || o.key === was))) throw httpError('Pick a geography from the list');
  }
  // Stakeholder types: only ones on the list (retired ones a person already has stay).
  const kinds = new Set((await getList(db, 'stakeholderTypes')).map((o) => o.key));
  d.signatories = d.signatories.map((p) => ({ ...p, types: p.types.filter((t) => kinds.has(t)) }));
  await db.execute({ sql: "UPDATE deals SET details = ?, updated_at = datetime('now') WHERE id = ?", args: [JSON.stringify(d), dealId] });
  // A new geography can move the deal to that geography's market (only a live one, and only before a saved version).
  if (d.geography !== (before?.geography ?? '')) {
    const geo = d.geography ? (await getList(db, 'geographies')).find((o) => o.key === d.geography) : null;
    const was = await dealMarket(db, dealId);
    const now = await syncMarketFromGeography(db, dealId, typeof geo?.meta.market === 'string' ? geo.meta.market : null);
    if (now !== was) await repriceDrafts(db, dealId, now);
  }
  return d;
}

/**
 * The deal's stakeholder values for proposal text. `usedIn`: only the tokens that text uses (for prospects, who get
 * just what their proposal shows).
 */
export async function stakeholderVarsFor(db: Client, dealId: number, usedIn?: string): Promise<StakeholderVar[]> {
  const people = (await getDealDetails(db, dealId))?.signatories ?? [];
  const all = stakeholderVariables(people, await getList(db, 'stakeholderTypes'));
  return usedIn == null ? all : all.filter((v) => usedIn.includes(`{${v.key}}`));
}

/** The deal moved market: its drafts take every price again from the new market's price book. */
async function repriceDrafts(db: Client, dealId: number, market: string): Promise<void> {
  const { book } = await loadPriceBook(db, market);
  const rs = await db.execute({ sql: "SELECT v.id, v.inputs_json FROM quote_versions v JOIN quotes q ON q.id = v.quote_id WHERE q.deal_id = ? AND v.status = 'draft'", args: [dealId] });
  for (const r of rs.rows) {
    const d = repriceDraft(normalizeDraft(JSON.parse(String(r.inputs_json)) as QuoteDraft), book, market);
    await db.execute({ sql: 'UPDATE quote_versions SET inputs_json = ? WHERE id = ?', args: [JSON.stringify(d), Number(r.id)] });
  }
}
