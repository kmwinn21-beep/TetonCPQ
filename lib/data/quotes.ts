/**
 * Data access for deals, quotes and versions. Every function takes the client
 * so it can be tested against a throwaway database; route handlers pass getDb().
 *
 * Versioning rules:
 *   - each quote has exactly one draft (the highest version number) that the form edits;
 *   - "Save version" freezes the draft — inputs, engine outputs and guardrail
 *     findings are computed on the server and stored — and opens a new draft
 *     copied from it;
 *   - frozen versions can't be edited or deleted (database triggers enforce it).
 */
import { DEFAULT_MARKET, seesMarket, type MarketPerson } from '@/lib/markets/access';
import { hasMarkets, marketRoi, newDealMarket, quoteMarket, quoteMoney } from './markets';
import { applyRoiDefaults } from '@/lib/markets/roi';
import { dealEntitySnapshot } from './entities';
import { getList } from './types';
import { pinDefaults } from './proposalDefaults';
import { addDefaultRoles } from '@/lib/quote/resources';
import { createHash } from 'node:crypto';
import type { Client, Row } from '@libsql/client';
import { runModel, ENGINE_VERSION, type ModelResult } from '@/lib/model';
import { priceBook, SKU, type PriceBook, type Product, type PricingModel } from '@/lib/pricing/catalog';
import { evaluateGuardrails, type GuardrailResult } from '@/lib/pricing/guardrails';
import { buildPriceLines, type PriceLine } from '@/lib/pricing/lines';
import { bedsOf, hasEcall, defaultDraft, normalizeDraft, onlyWhatsSold, priceItemsInMarket, type QuoteDraft } from '@/lib/quote/draft';
import { toModelInputs } from '@/lib/quote/toModelInputs';
import { changeLines, diffDrafts } from '@/lib/quote/diff';
import { fitCommunity } from '@/lib/quote/products';
import { newCommentsByDeal } from './dealGlance';

export interface DealSummary {
  dealId: number;
  quoteId: number;
  customerName: string;
  /** The market it's priced in (lib/markets/access.ts). */
  market: string;
  status: string;
  updatedAt: string;
  savedVersions: number;
  communities: number;
  beds: number;
  ownerName: string | null;
  ownerId: number | null;
  /** Open tasks on the deal, and how many of them are past due. */
  openTasks: number;
  overdueTasks: number;
  /** For the user asking: their collaborator permissions on it (null when they aren't one). */
  myPerms: { inputs: boolean; scope: boolean; deliverables: boolean } | null;
  /** A prospect asked for the agreement and nobody has marked it sent yet. */
  agreementRequested: boolean;
  /** Comments by others since this person last opened the deal (prospects' included), and who wrote them. */
  newComments: { count: number; authors: string[] };
  /** Archived: when, by whom, why (null when active). */
  archived: { at: string; by: string | null; reason: string; note: string | null } | null;
}

export interface VersionSummary {
  id: number;
  versionNo: number;
  status: string;
  savedAt: string | null;
  sentAt: string | null;
  changeNote: string | null;
  engineVersion: string | null;
  totalInvestment12: number | null;
  netBenefit12: number | null;
  rung: number | null;
  requiredApprover: string | null;
  savedByName: string | null;
  sentByName: string | null;
  /** What changed from the version it was based on, one line each. */
  changes: string[];
  /** Made automatically: updates that save themselves, after the version before was in front of a prospect. */
  auto: boolean;
  /** Updates that saved themselves into this version since it was saved (names, wording, timeline, ROI), newest first. */
  edits: VersionEdit[];
}

export interface VersionEdit {
  at: string;
  by: string | null;
  changes: string[];
}

export interface QuoteEditorData {
  /** The version the draft is based on, and its inputs (the baseline for unsaved changes). */
  activeVersionId: number | null;
  activeInputs: QuoteDraft | null;
  dealId: number;
  quoteId: number;
  quoteName: string;
  draftVersionId: number;
  draftVersionNo: number;
  draft: QuoteDraft;
  draftUpdatedAt: string;
  versions: VersionSummary[];
  products: Product[];
  /** The price book's current core products line-up (the deal keeps its own copy; see the update banner). */
  lineup: Lineup;
  /** A deal made by duplicating another: where it came from (the original may since have been deleted). */
  duplicatedFrom?: { name: string; versionNo: number | null; quoteId: number | null } | null;
}

/** What a frozen version stores as outputs: everything except traces, which are rebuilt from inputs on demand. */
export { computeOutputs, type StoredOutputs } from '@/lib/quote/outputs';
import { computeOutputs, type StoredOutputs } from '@/lib/quote/outputs';
import { DETAIL_COLS, DETAIL_COLS_BASIC, getPriceBookSettings, productDetails } from './priceBook';
import { assertKnownLineup, getLineup } from './lineup';
import { namesFromBook } from '@/lib/proposal/names';
import type { Lineup } from '@/lib/pricing/lineup';
import { pilotBySku } from './pilot';
import { pilotOf } from '@/lib/pricing/pilot';
import { moneyOf } from '@/lib/money';

const json = (v: unknown) => JSON.stringify(v);

/**
 * The active price book. With a market other than the US, each item's list price is that market's own price (its
 * column in the price book; not sold or unpriced: 0, marked notSold) and its pilot price the market's pilot price, or
 * the item's pilot rule at the market's price. Nothing is converted.
 */
export async function loadPriceBook(db: Client, market: string = DEFAULT_MARKET): Promise<{ products: Product[]; book: PriceBook }> {
  // A database not migrated yet (a cold start racing the migration) has no covers column: read without it.
  const rs = await db
    .execute(`SELECT sku, name, pricing_model, list_price, description, item_code, ${DETAIL_COLS} FROM products WHERE active = 1 ORDER BY rowid`)
    .catch(() => db.execute(`SELECT sku, name, pricing_model, list_price, description, item_code, ${DETAIL_COLS_BASIC} FROM products WHERE active = 1 ORDER BY rowid`));
  const products = rs.rows.map((r) => ({
    sku: String(r.sku),
    name: String(r.name),
    pricingModel: String(r.pricing_model) as PricingModel,
    list: Number(r.list_price),
    description: String(r.description ?? ''),
    itemCode: r.item_code == null ? null : String(r.item_code),
    ...productDetails(r as Record<string, unknown>),
  }));
  // Pilot pricing set in the price book (a database not migrated that far has none).
  const pilots = await pilotBySku(db);
  for (const p of products) if (pilots[p.sku]) (p as Product).pilot = pilots[p.sku];
  if (market !== DEFAULT_MARKET) await inMarket(db, products, market);
  return { products, book: priceBook(products) };
}

/** Re-price products in a market's column (see loadPriceBook). */
async function inMarket(db: Client, products: Product[], market: string): Promise<void> {
  const rs = await db.execute({ sql: 'SELECT * FROM product_market_prices WHERE market = ?', args: [market] }).catch(() => ({ rows: [] as Array<Record<string, unknown>> }));
  const by = new Map(rs.rows.map((r) => [String(r.sku), r as Record<string, unknown>]));
  for (const p of products) {
    const m = by.get(p.sku);
    const notSold = Number(m?.not_sold ?? 0) === 1;
    const usList = p.list;
    const list = notSold || m?.price == null ? 0 : Number(m.price);
    // A multiplier (full facility) is a ratio, not money: the market's own, else the US one.
    if (p.pricingModel === 'multiplier') {
      if (m?.price != null) p.list = Number(m.price);
      continue;
    }
    p.list = list;
    if (notSold || m?.price == null) p.notSold = true;
    const info = pilotOf(p);
    const own = m?.pilot_price == null ? null : Number(m.pilot_price);
    if (own != null) p.pilot = { ...(p.pilot ?? {}), price: Math.min(own, list) };
    else if (info.price != null) {
      // No pilot price in this market: the item's pilot rule at the market's price (free stays free; a discount
      // off list stays the same share of list).
      const share = usList > 0 ? info.price / usList : 0;
      const v = list * share;
      p.pilot = { ...(p.pilot ?? {}), price: list >= 100 ? Math.round(v) : Math.round(v * 100) / 100 };
    }
  }
}

/**
 * Every deal, newest first. With `viewer`: only deals in markets they can see, plus their own and ones they
 * collaborate on (lib/markets/access.ts).
 */
export async function listDeals(db: Client, userId: number | null = null, viewer?: MarketPerson): Promise<DealSummary[]> {
  const rs = await db.execute({
    sql: `
    SELECT d.id AS deal_id, q.id AS quote_id, d.customer_name, d.status, d.market, d.updated_at, d.owner_id,
           c.can_inputs, c.can_scope, c.can_deliverables, c.user_id AS collab,
           (SELECT COUNT(*) FROM quote_versions v WHERE v.quote_id = q.id AND v.status <> 'draft') AS saved_versions,
           (SELECT inputs_json FROM quote_versions v WHERE v.quote_id = q.id AND v.status = 'draft') AS draft_json,
           (SELECT name FROM users u WHERE u.id = d.owner_id) AS owner_name,
           (SELECT COUNT(*) FROM deal_tasks t WHERE t.deal_id = d.id AND t.completed_at IS NULL) AS open_tasks,
           (SELECT COUNT(*) FROM deal_tasks t WHERE t.deal_id = d.id AND t.completed_at IS NULL AND t.due_date IS NOT NULL AND t.due_date < date('now')) AS overdue_tasks,
           EXISTS (SELECT 1 FROM agreement_requests a WHERE a.deal_id = d.id AND a.sent_at IS NULL) AS agreement_open,
           d.archived_at, d.archive_reason, d.archive_note, (SELECT name FROM users u WHERE u.id = d.archived_by) AS archived_by_name
    FROM deals d JOIN quotes q ON q.deal_id = d.id
    LEFT JOIN deal_collaborators c ON c.deal_id = d.id AND c.user_id = ?
    WHERE q.id = (SELECT MIN(id) FROM quotes WHERE deal_id = d.id)
    ORDER BY d.updated_at DESC, d.id DESC`,
    args: [userId ?? 0],
  });
  const fresh = userId ? await newCommentsByDeal(db, userId) : new Map<number, { count: number; authors: string[] }>();
  const rows = viewer ? rs.rows.filter((r) => r.collab != null || (userId != null && Number(r.owner_id) === userId) || seesMarket(viewer, r.market == null ? null : String(r.market))) : rs.rows;
  return rows.map((r) => {
    const draft = r.draft_json ? (JSON.parse(String(r.draft_json)) as QuoteDraft) : null;
    return {
      dealId: Number(r.deal_id),
      quoteId: Number(r.quote_id),
      customerName: String(r.customer_name),
      market: r.market == null ? DEFAULT_MARKET : String(r.market),
      status: String(r.status),
      updatedAt: String(r.updated_at),
      savedVersions: Number(r.saved_versions),
      communities: draft?.communities.length ?? 0,
      beds: draft?.communities.reduce((s, c) => s + bedsOf(c), 0) ?? 0,
      ownerName: r.owner_name ? String(r.owner_name) : null,
      ownerId: r.owner_id == null ? null : Number(r.owner_id),
      openTasks: Number(r.open_tasks ?? 0),
      overdueTasks: Number(r.overdue_tasks ?? 0),
      myPerms: r.collab == null ? null : { inputs: Number(r.can_inputs) === 1, scope: Number(r.can_scope) === 1, deliverables: Number(r.can_deliverables) === 1 },
      agreementRequested: Number(r.agreement_open ?? 0) === 1,
      newComments: fresh.get(Number(r.deal_id)) ?? { count: 0, authors: [] },
      archived: r.archived_at ? { at: String(r.archived_at), by: r.archived_by_name == null ? null : String(r.archived_by_name), reason: String(r.archive_reason ?? 'other'), note: r.archive_note == null ? null : String(r.archive_note) } : null,
    };
  });
}

/** A new deal: no products yet (the rep adds them from the price book; implementation comes with the first). */
export function newDealDraft(name: string, book: PriceBook, now: Date, softwareBilling: 'monthly' | 'upfront', lineup?: Lineup): QuoteDraft {
  const d = defaultDraft(name, book, now, { softwareBilling });
  d.products = [];
  // The price book's line-up, once an admin has saved one (until then: the default, so nothing to keep).
  if (lineup && lineup.version > 0) d.lineup = structuredClone(lineup);
  d.commercial.ecall = 'none';
  d.communities = d.communities.map((c) => fitCommunity(d, c));
  return d;
}

export async function createDeal(db: Client, customerName: string, opts: { userId?: number | null; now?: Date; /** Default: the creator's home market when it's live (lib/data/markets). */ market?: string } = {}): Promise<{ dealId: number; quoteId: number }> {
  const userId = opts.userId ?? null;
  const now = opts.now ?? new Date();
  const name = customerName.trim();
  if (!name) throw new Error('Customer name is required');
  // (A database from before markets, as in migration tests, has no market column.)
  const market = (await hasMarkets(db)) ? opts.market ?? (await newDealMarket(db, userId)) : null;
  const { book } = await loadPriceBook(db, market ?? DEFAULT_MARKET);
  const { softwareBilling } = await getPriceBookSettings(db);
  const { lineup } = await getLineup(db);
  const draft = newDealDraft(name, book, now, softwareBilling, lineup);
  if (market && market !== DEFAULT_MARKET) {
    onlyWhatsSold(priceItemsInMarket(draft, book), book);
    // The business case starts from the market's own ROI figures, in its currency (the US ones until it has them).
    applyRoiDefaults(draft, await marketRoi(db, market));
  }
  // Customer roles marked "Default on new deals" in Settings → Types, with their starting hours.
  const roles = (await getList(db, 'roles')).filter((o) => o.active && o.meta.defaultOn);
  draft.resources = addDefaultRoles([], roles.map((o) => ({ name: o.name, builtin: o.builtin, description: o.meta.description, hours: o.meta.hours })), draft.implementationPlan).resources;
  const tx = await db.transaction('write');
  try {
    const deal = market
      ? await tx.execute({ sql: 'INSERT INTO deals (customer_name, owner_id, market) VALUES (?, ?, ?) RETURNING id', args: [name, userId, market] })
      : await tx.execute({ sql: 'INSERT INTO deals (customer_name, owner_id) VALUES (?, ?) RETURNING id', args: [name, userId] });
    const dealId = Number(deal.rows[0].id);
    const quote = await tx.execute({ sql: "INSERT INTO quotes (deal_id, name, created_by) VALUES (?, 'Proposal', ?) RETURNING id", args: [dealId, userId] });
    const quoteId = Number(quote.rows[0].id);
    await tx.execute({
      sql: "INSERT INTO quote_versions (quote_id, version_no, status, inputs_json, created_by) VALUES (?, 1, 'draft', ?, ?)",
      args: [quoteId, json(draft), userId],
    });
    await tx.commit();
    return { dealId, quoteId };
  } catch (e) {
    await tx.rollback();
    throw e;
  }
}

function versionSummary(r: Row): VersionSummary {
  // Either the whole stored JSON, or just the figures the list shows (k_… / g_… columns).
  const out = r.outputs_json ? (JSON.parse(String(r.outputs_json)) as StoredOutputs) : null;
  const g = r.guardrail_json ? (JSON.parse(String(r.guardrail_json)) as GuardrailResult) : null;
  const num = (x: unknown) => (x == null ? null : Number(x));
  return {
    id: Number(r.id),
    versionNo: Number(r.version_no),
    status: String(r.status),
    savedAt: r.saved_at ? String(r.saved_at) : null,
    sentAt: r.sent_at ? String(r.sent_at) : null,
    changeNote: r.change_note ? String(r.change_note) : null,
    engineVersion: r.engine_version ? String(r.engine_version) : null,
    totalInvestment12: out ? out.kpis.totalInvestment12 ?? null : num(r.k_investment12),
    netBenefit12: out ? out.kpis.netBenefit12 ?? null : num(r.k_net12),
    rung: g ? g.rung ?? null : num(r.g_rung) as GuardrailResult['rung'] | null,
    requiredApprover: g ? g.requiredApprover ?? null : ((r.g_approver ?? null) as GuardrailResult['requiredApprover'] | null),
    savedByName: r.saved_by_name ? String(r.saved_by_name) : null,
    sentByName: r.sent_by_name ? String(r.sent_by_name) : null,
    changes: r.changes_json ? (JSON.parse(String(r.changes_json)) as string[]) : [],
    auto: Number(r.auto_saved ?? 0) === 1,
    edits: r.edits_json ? (JSON.parse(String(r.edits_json)) as VersionEdit[]).filter((e) => e.changes?.length).sort((a, b) => b.at.localeCompare(a.at)) : [],
  };
}


/** The version the draft is based on: the one last saved or made active (else the latest saved). */
async function activeVersionId(db: Pick<Client, 'execute'>, quoteId: number): Promise<number | null> {
  const r = await db.execute({
    sql: `SELECT COALESCE((SELECT active_version_id FROM quotes WHERE id = ?),
                          (SELECT id FROM quote_versions WHERE quote_id = ? AND status <> 'draft' ORDER BY version_no DESC LIMIT 1)) AS id`,
    args: [quoteId, quoteId],
  });
  return r.rows[0]?.id == null ? null : Number(r.rows[0].id);
}

export async function getQuoteEditor(db: Client, quoteId: number): Promise<QuoteEditorData | null> {
  const q = await db.execute({ sql: 'SELECT id, deal_id, name FROM quotes WHERE id = ?', args: [quoteId] });
  if (!q.rows.length) return null;
  const vs = await db.execute({
    // Only what the version list shows (not each version's full inputs and results, which can run to megabytes):
    // the inputs of the draft and the active version alone.
    sql: `SELECT v.id, v.version_no, v.status, v.saved_at, v.sent_at, v.change_note, v.engine_version, v.updated_at, v.changes_json, v.auto_saved,
                 (SELECT json_group_array(json_object('at', e.updated_at, 'by', (SELECT name FROM users u WHERE u.id = e.user_id), 'changes', json(e.changes_json)))
                    FROM version_edits e WHERE e.version_id = v.id) AS edits_json,
                 json_extract(v.outputs_json, '$.kpis.totalInvestment12') AS k_investment12,
                 json_extract(v.outputs_json, '$.kpis.netBenefit12') AS k_net12,
                 json_extract(v.guardrail_json, '$.rung') AS g_rung,
                 json_extract(v.guardrail_json, '$.requiredApprover') AS g_approver,
                 CASE WHEN v.status = 'draft' OR v.id = COALESCE((SELECT active_version_id FROM quotes WHERE id = v.quote_id),
                   (SELECT id FROM quote_versions x WHERE x.quote_id = v.quote_id AND x.status <> 'draft' ORDER BY x.version_no DESC LIMIT 1))
                   THEN v.inputs_json END AS inputs_json,
                 (SELECT name FROM users u WHERE u.id = v.saved_by) AS saved_by_name,
                 (SELECT name FROM users u WHERE u.id = v.sent_by) AS sent_by_name
          FROM quote_versions v WHERE v.quote_id = ? ORDER BY v.version_no DESC`,
    args: [quoteId],
  });
  const draftRow = vs.rows.find((r) => r.status === 'draft');
  if (!draftRow) throw new Error(`Quote ${quoteId} has no draft`);
  const { products, book } = await loadPriceBook(db, await quoteMarket(db, quoteId));
  const activeId = await activeVersionId(db, quoteId);
  const activeRow = vs.rows.find((r) => Number(r.id) === activeId && r.status !== 'draft');
  return {
    activeVersionId: activeRow ? activeId : null,
    activeInputs: activeRow ? normalizeDraft(JSON.parse(String(activeRow.inputs_json))) : null,
    dealId: Number(q.rows[0].deal_id),
    quoteId,
    quoteName: String(q.rows[0].name),
    draftVersionId: Number(draftRow.id),
    draftVersionNo: Number(draftRow.version_no),
    // A market that doesn't sell equipment purchase opens as a subscription.
    draft: onlyWhatsSold(normalizeDraft(JSON.parse(String(draftRow.inputs_json))), book),
    draftUpdatedAt: String(draftRow.updated_at),
    versions: vs.rows.filter((r) => r.status !== 'draft').map(versionSummary),
    products,
    lineup: (await getLineup(db)).lineup,
    duplicatedFrom: await duplicatedFrom(db, Number(q.rows[0].deal_id)),
  };
}

/** Just the deal's draft (for checks on save, without loading the whole editor). */
export async function getDraftInputs(db: Pick<Client, 'execute'>, quoteId: number): Promise<QuoteDraft | null> {
  const r = await db.execute({ sql: "SELECT inputs_json FROM quote_versions WHERE quote_id = ? AND status = 'draft'", args: [quoteId] });
  return r.rows.length ? normalizeDraft(JSON.parse(String(r.rows[0].inputs_json))) : null;
}

async function duplicatedFrom(db: Client, dealId: number): Promise<QuoteEditorData['duplicatedFrom']> {
  const r = await db.execute({
    sql: 'SELECT d.duplicated_from_name, d.duplicated_from_version, (SELECT q.id FROM quotes q WHERE q.deal_id = d.duplicated_from_deal LIMIT 1) AS src_quote FROM deals d WHERE d.id = ?',
    args: [dealId],
  });
  const x = r.rows[0];
  if (!x || x.duplicated_from_name == null) return null;
  return { name: String(x.duplicated_from_name), versionNo: x.duplicated_from_version == null ? null : Number(x.duplicated_from_version), quoteId: x.src_quote == null ? null : Number(x.src_quote) };
}

/** Minimal shape check on a draft coming from the browser. */
export function assertDraft(d: unknown): asserts d is QuoteDraft {
  const x = d as QuoteDraft;
  if (!x || typeof x !== 'object' || !Array.isArray(x.communities) || typeof x.commercial !== 'object' || typeof x.schedule !== 'object') {
    throw new Error('Invalid quote draft');
  }
}

/** The draft changed since this copy was loaded (another tab, or another person). */
export class DraftConflictError extends Error {
  status = 409 as const;
  constructor() {
    super('This deal was changed in another tab or by someone else since you opened it. Reload to get the latest — changes made here since then were not saved.');
  }
}

/**
 * Save the draft. When `baseUpdatedAt` is given (the editor always sends it),
 * the save only applies if the draft is still at that revision — so an older
 * tab can't silently overwrite newer edits made elsewhere.
 */
export async function saveDraft(db: Client, quoteId: number, draft: QuoteDraft, baseUpdatedAt?: string | null, tab?: string | null): Promise<{ updatedAt: string }> {
  assertDraft(draft);
  await assertKnownLineup(db, draft);
  // Equipment purchase can't be chosen in a market that doesn't sell it.
  if (draft.presentation !== 'opex') onlyWhatsSold(draft, (await loadPriceBook(db, await quoteMarket(db, quoteId))).book);
  const t = tab ? String(tab).slice(0, 64) : null;
  // A save applies when the draft is still at the revision this tab saw, or when this same tab made the last save
  // (its own earlier save landing first, or a reply lost on the way back, is not a conflict).
  const guard = baseUpdatedAt ? (t ? ' AND (updated_at = ? OR draft_tab = ?)' : ' AND updated_at = ?') : '';
  const rs = await db.execute({
    // Millisecond timestamps so two saves within the same second are still distinguishable.
    sql: `UPDATE quote_versions SET inputs_json = ?, roi_case = ?, draft_tab = ?, updated_at = strftime('%Y-%m-%d %H:%M:%f', 'now') WHERE quote_id = ? AND status = 'draft'${guard} RETURNING updated_at`,
    args: [json(draft), draft.roiCase, t, quoteId, ...(baseUpdatedAt ? (t ? [baseUpdatedAt, t] : [baseUpdatedAt]) : [])],
  });
  if (!rs.rows.length) {
    if (baseUpdatedAt) {
      const exists = await db.execute({ sql: "SELECT 1 FROM quote_versions WHERE quote_id = ? AND status = 'draft'", args: [quoteId] });
      if (exists.rows.length) throw new DraftConflictError();
    }
    throw new Error(`Quote ${quoteId} has no draft`);
  }
  await db.execute({
    sql: "UPDATE deals SET customer_name = ?, updated_at = datetime('now') WHERE id = (SELECT deal_id FROM quotes WHERE id = ?)",
    args: [draft.customerName.trim() || 'Untitled customer', quoteId],
  });
  return { updatedAt: String(rs.rows[0].updated_at) };
}

/** A saved version's community rows and price lines (replacing any it had). */
export async function writeVersionRows(tx: Pick<Client, 'execute'>, versionId: number, draft: QuoteDraft, lines: PriceLine[]): Promise<void> {
  await tx.execute({ sql: 'DELETE FROM communities WHERE quote_version_id = ?', args: [versionId] });
  await tx.execute({ sql: 'DELETE FROM quote_version_lines WHERE quote_version_id = ?', args: [versionId] });
  for (const [i, c] of draft.communities.entries()) {
    await tx.execute({
      sql: `INSERT INTO communities (quote_version_id, position, name, market, beds, il_beds, al_beds, mc_beds, snf_beds, coverage, ecall, is_pilot, pilot_units, occupancy, go_live_month, roi_delay_months, additional_sensors)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [versionId, i, c.name, c.market, c.ilBeds + c.alBeds + c.mcBeds, c.ilBeds, c.alBeds, c.mcBeds, c.snfBeds, c.coverage, hasEcall(c) ? 1 : 0, c.pilot ? 1 : 0, c.pilotUnits, c.occupancy, c.goLiveMonth, c.roiDelayMonths, c.additionalSensors],
    });
  }
  for (const l of lines) {
    await tx.execute({
      sql: `INSERT INTO quote_version_lines (quote_version_id, community_position, sku, description, qty, unit_list, unit_net, billing, start_month, term_months, concession_code, phase)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [versionId, l.communityPosition, l.sku, l.description, l.qty, l.unitList, l.unitNet, l.billing, l.startMonth, l.termMonths, l.concessionCode, l.phase ?? null],
    });
  }
}

/**
 * Freeze the current draft as a saved version (outputs computed here, on the
 * server, from the stored inputs) and open the next draft as a copy.
 */
export async function saveVersion(db: Client, quoteId: number, changeNote: string | null, userId: number | null = null): Promise<{ versionId: number; versionNo: number }> {
  const { book } = await loadPriceBook(db, await quoteMarket(db, quoteId));
  const { softwareBilling, families } = await getPriceBookSettings(db);
  const money = moneyOf(await quoteMoney(db, quoteId));
  const tx = await db.transaction('write');
  try {
    const d = await tx.execute({ sql: "SELECT id, version_no, inputs_json FROM quote_versions WHERE quote_id = ? AND status = 'draft'", args: [quoteId] });
    if (!d.rows.length) throw new Error(`Quote ${quoteId} has no draft`);
    const versionId = Number(d.rows[0].id);
    const versionNo = Number(d.rows[0].version_no);
    const inputsJson = String(d.rows[0].inputs_json);
    // The version keeps the proposal names as they are now (price book display and card names, product families):
    // a saved or sent proposal never changes when the price book does; the next version picks changes up.
    const draft = onlyWhatsSold({ ...normalizeDraft(JSON.parse(inputsJson) as QuoteDraft), names: namesFromBook(book, families) }, book);
    const { outputs, guardrails, lines } = computeOutputs(draft, book, money);
    // What changed from the version this draft was based on.
    const baseId = await activeVersionId(tx, quoteId);
    const base = baseId ? await tx.execute({ sql: 'SELECT inputs_json FROM quote_versions WHERE id = ?', args: [baseId] }) : null;
    const changes = base?.rows.length ? changeLines(diffDrafts(normalizeDraft(JSON.parse(String(base.rows[0].inputs_json))), draft, money)) : [];

    await tx.execute({
      sql: `UPDATE quote_versions SET status = 'saved', inputs_json = ?, engine_version = ?, outputs_json = ?, guardrail_json = ?, inputs_hash = ?,
              change_note = ?, roi_case = ?, saved_by = ?, saved_at = datetime('now'), updated_at = datetime('now'), changes_json = ? WHERE id = ?`,
      args: [json(draft), ENGINE_VERSION, json(outputs), json(guardrails), createHash('sha256').update(inputsJson).digest('hex'), changeNote?.trim() || null, draft.roiCase, userId, json(changes), versionId],
    });
    await tx.execute({ sql: 'UPDATE quotes SET active_version_id = ? WHERE id = ?', args: [versionId, quoteId] });
    // The proposal's wording and layout (both formats) carry over from the version this draft was based on,
    // so a new version keeps every customization; "Reset to standard" on the proposal clears them.
    if (baseId) {
      await tx.execute({
        sql: `INSERT OR IGNORE INTO proposal_text (quote_version_id, edits_json, layout_json, updated_by, updated_at)
              SELECT ?, edits_json, layout_json, ?, datetime('now') FROM proposal_text WHERE quote_version_id = ?`,
        args: [versionId, userId, baseId],
      });
    }
    // Its proposal uses the newest default text (a deal's first version also starts from the default layout).
    await pinDefaults(tx, versionId, userId, { first: !baseId });
    await writeVersionRows(tx, versionId, draft, lines);
    // Record what would need approval — the foundation for the approval workflow. Nothing blocks yet.
    for (const f of guardrails.findings.filter((x) => x.requiredApprover)) {
      await tx.execute({
        sql: 'INSERT INTO approval_events (quote_version_id, rule_code, required_role, note, requested_by) VALUES (?, ?, ?, ?, ?)',
        args: [versionId, f.code, f.requiredApprover!, f.message, userId],
      });
    }
    await tx.execute({
      sql: "INSERT INTO quote_versions (quote_id, version_no, parent_version_id, status, roi_case, inputs_json, created_by) VALUES (?, ?, ?, 'draft', ?, ?, ?)",
      args: [quoteId, versionNo + 1, versionId, draft.roiCase, inputsJson, userId],
    });
    await tx.execute({ sql: "UPDATE deals SET updated_at = datetime('now') WHERE id = (SELECT deal_id FROM quotes WHERE id = ?)", args: [quoteId] });
    await tx.commit();
    return { versionId, versionNo };
  } catch (e) {
    await tx.rollback();
    throw e;
  }
}

/**
 * Make a saved version the active one: the draft's inputs become that
 * version's (anything unsaved in the draft is replaced) and later saves are
 * compared with it.
 */
export async function activateVersion(db: Client, quoteId: number, versionId: number): Promise<void> {
  const v = await db.execute({ sql: "SELECT inputs_json FROM quote_versions WHERE id = ? AND quote_id = ? AND status <> 'draft'", args: [versionId, quoteId] });
  if (!v.rows.length) throw Object.assign(new Error('Version not found'), { status: 404 });
  const tx = await db.transaction('write');
  try {
    await tx.execute({
      sql: "UPDATE quote_versions SET inputs_json = ?, updated_at = strftime('%Y-%m-%d %H:%M:%f', 'now') WHERE quote_id = ? AND status = 'draft'",
      args: [String(v.rows[0].inputs_json), quoteId],
    });
    await tx.execute({ sql: 'UPDATE quotes SET active_version_id = ? WHERE id = ?', args: [versionId, quoteId] });
    await tx.commit();
  } catch (e) {
    await tx.rollback();
    throw e;
  }
}

/**
 * Delete a saved version outright, with everything stored for it (its lines,
 * communities, approvals, proposal wording and exports). Versions saved from
 * it keep working; if it was the active one, the latest remaining version
 * becomes active.
 */
export async function deleteVersion(db: Client, quoteId: number, versionId: number): Promise<void> {
  const v = await db.execute({ sql: "SELECT id FROM quote_versions WHERE id = ? AND quote_id = ? AND status <> 'draft'", args: [versionId, quoteId] });
  if (!v.rows.length) throw Object.assign(new Error('Version not found'), { status: 404 });
  const tx = await db.transaction('write');
  try {
    for (const t of ['quote_version_lines', 'communities', 'approval_events', 'proposal_text', 'proposal_exports']) {
      await tx.execute({ sql: `DELETE FROM ${t} WHERE quote_version_id = ?`, args: [versionId] });
    }
    await tx.execute({ sql: 'DELETE FROM version_edits WHERE version_id = ?', args: [versionId] });
    await tx.execute({ sql: 'UPDATE quote_versions SET parent_version_id = NULL WHERE parent_version_id = ?', args: [versionId] });
    // Comments stay with the deal (they keep the version number they were made on).
    await tx.execute({ sql: 'UPDATE proposal_comments SET version_id = NULL WHERE version_id = ?', args: [versionId] });
    await tx.execute({
      sql: `UPDATE quotes SET active_version_id = (SELECT id FROM quote_versions WHERE quote_id = ? AND status <> 'draft' AND id <> ? ORDER BY version_no DESC LIMIT 1)
            WHERE id = ? AND active_version_id = ?`,
      args: [quoteId, versionId, quoteId, versionId],
    });
    await tx.execute({ sql: 'DELETE FROM quote_versions WHERE id = ?', args: [versionId] });
    await tx.commit();
  } catch (e) {
    await tx.rollback();
    throw e;
  }
}

/** A frozen version's stored inputs and outputs — exactly what was saved. */
export async function getVersion(db: Client, versionId: number) {
  const rs = await db.execute({
    sql: `SELECT v.*, (SELECT name FROM users u WHERE u.id = v.saved_by) AS saved_by_name, (SELECT name FROM users u WHERE u.id = v.sent_by) AS sent_by_name
          FROM quote_versions v WHERE v.id = ?`,
    args: [versionId],
  });
  if (!rs.rows.length) return null;
  const r = rs.rows[0];
  return {
    ...versionSummary(r),
    quoteId: Number(r.quote_id),
    inputs: normalizeDraft(JSON.parse(String(r.inputs_json)) as QuoteDraft),
    outputs: r.outputs_json ? (JSON.parse(String(r.outputs_json)) as StoredOutputs) : null,
    guardrails: r.guardrail_json ? (JSON.parse(String(r.guardrail_json)) as GuardrailResult) : null,
    sentTo: r.sent_to ? String(r.sent_to) : null,
  };
}

/** The price lines stored when a version was saved, with community names from the version's inputs. */
export async function getVersionLines(db: Client, versionId: number, communityNames: string[]): Promise<PriceLine[]> {
  const rs = await db.execute({ sql: 'SELECT * FROM quote_version_lines WHERE quote_version_id = ? ORDER BY id', args: [versionId] });
  return rs.rows.map((r) => ({
    communityPosition: Number(r.community_position),
    communityName: communityNames[Number(r.community_position)] ?? '',
    sku: String(r.sku),
    description: String(r.description ?? ''),
    qty: Number(r.qty),
    unitList: Number(r.unit_list),
    unitNet: Number(r.unit_net),
    billing: String(r.billing) as PriceLine['billing'],
    startMonth: Number(r.start_month),
    termMonths: r.term_months == null ? null : Number(r.term_months),
    concessionCode: r.concession_code ? String(r.concession_code) : null,
    ...(r.phase === 'pilot' || r.phase === 'conversion' ? { phase: r.phase as PriceLine['phase'] } : {}),
  }));
}

export const PROPOSAL_TEMPLATE_VERSION = '1';

export interface ProposalExport {
  id: number;
  createdAt: string;
  templateVersion: string;
  createdByName: string | null;
}

/**
 * Record that a version's proposal was sent: the version moves to 'sent' (its
 * inputs and outputs stay frozen) and the exact HTML that was viewed is kept.
 */
export async function markSent(db: Client, versionId: number, sentTo: string, html: string, userId: number | null = null): Promise<{ exportId: number }> {
  if (!sentTo.trim()) throw new Error('Say who it was sent to');
  if (!html || html.length < 100) throw new Error('Missing proposal snapshot');
  // The contracting entity as it stands now, copied in (editing it later never changes what was sent).
  const dealId = (await db.execute({ sql: 'SELECT q.deal_id FROM quote_versions v JOIN quotes q ON q.id = v.quote_id WHERE v.id = ?', args: [versionId] })).rows[0]?.deal_id;
  const entity = dealId == null ? null : await dealEntitySnapshot(db, Number(dealId));
  const tx = await db.transaction('write');
  try {
    const v = await tx.execute({ sql: 'SELECT status FROM quote_versions WHERE id = ?', args: [versionId] });
    if (!v.rows.length) throw new Error('Version not found');
    if (v.rows[0].status === 'draft') throw new Error('Save the draft as a version before sending it');
    await tx.execute({ sql: "UPDATE quote_versions SET status = 'sent', sent_at = datetime('now'), sent_to = ?, sent_by = ? WHERE id = ?", args: [sentTo.trim(), userId, versionId] });
    if (entity) await tx.execute({ sql: 'UPDATE quote_versions SET entity_json = ? WHERE id = ?', args: [JSON.stringify(entity), versionId] });
    const ex = await tx.execute({
      sql: 'INSERT INTO proposal_exports (quote_version_id, html_snapshot, template_version, created_by) VALUES (?, ?, ?, ?) RETURNING id',
      args: [versionId, html, PROPOSAL_TEMPLATE_VERSION, userId],
    });
    await tx.commit();
    return { exportId: Number(ex.rows[0].id) };
  } catch (e) {
    await tx.rollback();
    throw e;
  }
}

export async function listExports(db: Client, versionId: number): Promise<ProposalExport[]> {
  const rs = await db.execute({
    sql: 'SELECT e.id, e.created_at, e.template_version, (SELECT name FROM users u WHERE u.id = e.created_by) AS by_name FROM proposal_exports e WHERE e.quote_version_id = ? ORDER BY e.id DESC',
    args: [versionId],
  });
  return rs.rows.map((r) => ({ id: Number(r.id), createdAt: String(r.created_at), templateVersion: String(r.template_version), createdByName: r.by_name ? String(r.by_name) : null }));
}

export async function getExportHtml(db: Client, exportId: number): Promise<string | null> {
  const rs = await db.execute({ sql: 'SELECT html_snapshot FROM proposal_exports WHERE id = ?', args: [exportId] });
  return rs.rows.length ? String(rs.rows[0].html_snapshot) : null;
}
