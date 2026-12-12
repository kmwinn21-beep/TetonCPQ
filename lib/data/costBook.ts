/**
 * The cost book in the database, one per market in its currency: published versions (cost_book_versions, numbered
 * within their market) and the draft an editor is working on (price_book_settings 'costbook.draft', or
 * 'costbook.draft.<MARKET>' outside the US). Deals' margins use the latest published version of their market's book.
 *
 * A market's first cost book starts from the US one converted at the market's hand-entered rate, and stays marked
 * "converted, check these" until someone publishes it.
 */
import type { Client } from '@libsql/client';
import { COST_DEF, COST_KEYS, normalizeCostInputs, type CostInputs } from '@/lib/margin/costBook';
import { DEFAULT_MARKET } from '@/lib/markets/access';

const draftKey = (market: string) => (market === DEFAULT_MARKET ? 'costbook.draft' : `costbook.draft.${market}`);
const convertedKey = (market: string) => `costbook.converted.${market}`;

export interface CostBookVersion {
  versionNo: number;
  inputs: CostInputs;
  note: string | null;
  publishedAt: string;
  publishedBy: string | null;
}
/** The draft was started from the US cost book at this rate and nobody has published it yet. */
export interface CostConversion {
  rate: number;
  at: string;
}
export interface CostBookState {
  market: string;
  live: CostBookVersion | null;
  /** The draft (unpublished changes), or null when there are none. */
  draft: { inputs: CostInputs; updatedAt: string; updatedBy: string | null } | null;
  history: Array<Omit<CostBookVersion, 'inputs'> & { changed: string[] }>;
  converted: CostConversion | null;
}

const toVersion = (r: Record<string, unknown>): CostBookVersion => ({
  versionNo: Number(r.version_no),
  inputs: normalizeCostInputs(JSON.parse(String(r.inputs_json))),
  note: r.note == null ? null : String(r.note),
  publishedAt: String(r.published_at),
  publishedBy: r.name == null ? null : String(r.name),
});

/** Before migration 71 there was one cost book (no market column). */
async function hasMarketColumn(db: Client): Promise<boolean> {
  return (await db.execute("SELECT 1 FROM pragma_table_info('cost_book_versions') WHERE name = 'market'")).rows.length > 0;
}
async function versionRows(db: Client, market: string, limit?: number): Promise<CostBookVersion[]> {
  const byMarket = await hasMarketColumn(db);
  if (!byMarket && market !== DEFAULT_MARKET) return [];
  const rs = await db.execute({
    sql: `SELECT v.*, u.name FROM cost_book_versions v LEFT JOIN users u ON u.id = v.published_by ${byMarket ? 'WHERE v.market = ?' : ''} ORDER BY v.version_no DESC ${limit ? `LIMIT ${limit}` : ''}`,
    args: byMarket ? [market] : [],
  });
  return rs.rows.map((r) => toVersion(r as Record<string, unknown>));
}

/** A market's cost book in effect (latest published), or null before its first publish. */
export async function liveCostBook(db: Client, market: string = DEFAULT_MARKET): Promise<CostBookVersion | null> {
  return (await versionRows(db, market, 1))[0] ?? null;
}

async function setting(db: Client, key: string) {
  return (await db.execute({ sql: 'SELECT value, updated_at, updated_by FROM price_book_settings WHERE key = ?', args: [key] })).rows[0];
}
async function putSetting(db: Client, key: string, value: string, userId: number | null) {
  await db.execute({
    sql: "INSERT INTO price_book_settings (key, value, updated_at, updated_by) VALUES (?, ?, datetime('now'), ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at, updated_by = excluded.updated_by",
    args: [key, value, userId],
  });
}

export async function costConversion(db: Client, market: string): Promise<CostConversion | null> {
  const c = await setting(db, convertedKey(market));
  if (!c?.value) return null;
  try {
    const v = JSON.parse(String(c.value)) as CostConversion;
    return Number.isFinite(v.rate) ? v : null;
  } catch {
    return null;
  }
}

export async function costBookState(db: Client, market: string = DEFAULT_MARKET): Promise<CostBookState> {
  const rows = await versionRows(db, market);
  const d = await setting(db, draftKey(market));
  let draft: CostBookState['draft'] = null;
  if (d?.value) {
    const who = d.updated_by == null ? null : String((await db.execute({ sql: 'SELECT name FROM users WHERE id = ?', args: [Number(d.updated_by)] })).rows[0]?.name ?? '') || null;
    draft = { inputs: normalizeCostInputs(JSON.parse(String(d.value))), updatedAt: String(d.updated_at ?? ''), updatedBy: who };
  }
  const history = rows.map((v, i) => {
    const prev = rows[i + 1]?.inputs;
    const changed = prev ? (Object.keys(v.inputs) as Array<keyof CostInputs>).filter((k) => v.inputs[k].value !== prev[k].value || v.inputs[k].source !== prev[k].source) : (Object.keys(v.inputs) as Array<keyof CostInputs>).filter((k) => v.inputs[k].value != null);
    const { inputs: _inputs, ...rest } = v;
    return { ...rest, changed };
  });
  return { market, live: rows[0] ?? null, draft, history, converted: await costConversion(db, market) };
}

/** Save the draft (the editor's working copy). */
export async function saveCostDraft(db: Client, inputs: unknown, userId: number | null, market: string = DEFAULT_MARKET): Promise<void> {
  await putSetting(db, draftKey(market), JSON.stringify(normalizeCostInputs(inputs)), userId);
}

export async function discardCostDraft(db: Client, market: string = DEFAULT_MARKET): Promise<void> {
  await db.execute({ sql: 'DELETE FROM price_book_settings WHERE key = ?', args: [draftKey(market)] });
  // Discarding a converted draft before it was ever published: nothing is converted any more.
  if (!(await liveCostBook(db, market))) await db.execute({ sql: 'DELETE FROM price_book_settings WHERE key = ?', args: [convertedKey(market)] });
}

/** Put the draft into effect as the market's next version (publishing a converted book is the check). */
export async function publishCostBook(db: Client, userId: number | null, note: unknown, market: string = DEFAULT_MARKET): Promise<CostBookVersion> {
  const s = await costBookState(db, market);
  if (!s.draft) throw Object.assign(new Error('There are no changes to publish'), { status: 400 });
  const next = (s.live?.versionNo ?? 0) + 1;
  const text = String(note ?? '').replace(/\s+/g, ' ').trim().slice(0, 200) || null;
  if (await hasMarketColumn(db)) {
    await db.execute({ sql: 'INSERT INTO cost_book_versions (market, version_no, inputs_json, note, published_by) VALUES (?, ?, ?, ?, ?)', args: [market, next, JSON.stringify(s.draft.inputs), text, userId] });
  } else {
    if (market !== DEFAULT_MARKET) throw new Error('Cost books per market need the latest database update');
    await db.execute({ sql: 'INSERT INTO cost_book_versions (version_no, inputs_json, note, published_by) VALUES (?, ?, ?, ?)', args: [next, JSON.stringify(s.draft.inputs), text, userId] });
  }
  await db.execute({ sql: 'DELETE FROM price_book_settings WHERE key IN (?, ?)', args: [draftKey(market), convertedKey(market)] });
  return (await liveCostBook(db, market))!;
}

/** The US cost book's figures converted at a rate (1 USD = rate): amounts are multiplied, percentages and months kept. */
export function convertCostInputs(us: CostInputs, rate: number): CostInputs {
  const out = normalizeCostInputs(us);
  for (const k of COST_KEYS) {
    const v = out[k].value;
    if (v != null && COST_DEF[k].kind === 'money') out[k] = { ...out[k], value: Math.round(v * rate * 100) / 100, basis: `Converted from the US at 1 USD = ${rate}${out[k].basis ? ` · ${out[k].basis}` : ''}`.slice(0, 300) };
  }
  return out;
}

/**
 * Start a market's cost book from the US one at its rate, when it has none (no version, no draft) and the US has a
 * published book. Returns whether it started one.
 */
export async function startConvertedCostBook(db: Client, market: string, rate: number, userId: number | null): Promise<boolean> {
  if (market === DEFAULT_MARKET || !(rate > 0)) return false;
  if ((await liveCostBook(db, market)) || (await setting(db, draftKey(market)))?.value) return false;
  const us = await liveCostBook(db, DEFAULT_MARKET);
  if (!us) return false;
  await saveCostDraft(db, convertCostInputs(us.inputs, rate), userId, market);
  await putSetting(db, convertedKey(market), JSON.stringify({ rate, at: new Date().toISOString().slice(0, 10) }), userId);
  return true;
}
