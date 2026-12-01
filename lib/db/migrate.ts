import type { Client } from '@libsql/client';
import { BUILTIN_DETAILS, GENERIC_SEED, PROPOSAL_NAME_DEFAULTS, SEED_PRODUCTS } from '@/lib/pricing/catalog';
import { ITEM_CODES, MARKET_SEED } from '@/lib/pricing/markets';
import { MIGRATIONS } from './migrations';

const appliedIds = async (db: Client) => new Set((await db.execute('SELECT id FROM _migrations')).rows.map((r) => Number(r.id)));
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Apply pending migrations and seed the price book (insert-only: existing
 * prices are never overwritten).
 *
 * Several serverless instances can cold-start at once and all try to migrate
 * the same database. Each migration is one atomic batch, so at most one wins;
 * a loser's batch fails (e.g. "table users already exists"). When that
 * happens, re-read what's applied: if another instance finished it, carry on.
 * Otherwise retry briefly, then fail with the migration named.
 */
export async function migrate(db: Client): Promise<void> {
  // One round trip when the database is up to date: the bookkeeping tables, what's applied, and which seed is in.
  const [, , applied, seeded] = await db.batch(
    [
      `CREATE TABLE IF NOT EXISTS _migrations (id INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at TEXT NOT NULL DEFAULT (datetime('now')))`,
      'CREATE TABLE IF NOT EXISTS _meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)',
      'SELECT id FROM _migrations',
      { sql: 'SELECT value FROM _meta WHERE key = ?', args: [SEED_KEY] },
    ],
    'write',
  );
  let done = new Set(applied.rows.map((r) => Number(r.id)));
  let ranAny = false;
  for (const m of MIGRATIONS) {
    for (let attempt = 1; !done.has(m.id); attempt++) {
      try {
        await db.batch([...m.sql, { sql: 'INSERT INTO _migrations (id, name) VALUES (?, ?)', args: [m.id, m.name] }], 'write');
        done.add(m.id);
        ranAny = true;
      } catch (e) {
        done = await appliedIds(db);
        if (done.has(m.id)) break; // another instance applied it first
        if (attempt >= 4) {
          throw new Error(`Database migration ${m.id} (“${m.name}”) failed: ${e instanceof Error ? e.message : String(e)}`);
        }
        await sleep(200 * attempt);
        done = await appliedIds(db);
      }
    }
  }
  // The price book seed (insert-only, edits kept) runs only when it changed or a migration ran: not on every cold
  // start, where it was six write batches before any request could be answered.
  const print = seedFingerprint();
  if (!ranAny && seeded.rows[0]?.value === print) return;
  await seed(db);
  await db.execute({ sql: 'INSERT INTO _meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', args: [SEED_KEY, print] });
}

const SEED_KEY = 'seed';
/** A fingerprint of everything the seed writes, so a release that changes it seeds again. */
function seedFingerprint(): string {
  const text = JSON.stringify([SEED_PRODUCTS, ITEM_CODES, PROPOSAL_NAME_DEFAULTS, BUILTIN_DETAILS, GENERIC_SEED, MARKET_SEED]);
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return `${text.length}:${(h >>> 0).toString(36)}`;
}

/** Seed the price book (insert-only: existing prices are never overwritten). */
async function seed(db: Client): Promise<void> {
  await db.batch(
    SEED_PRODUCTS.map((p) => ({
      sql: 'INSERT OR IGNORE INTO products (sku, name, pricing_model, list_price, description) VALUES (?, ?, ?, ?, ?)',
      args: [p.sku, p.name, p.pricingModel, p.list, p.description],
    })),
    'write',
  );
  // SKUs: filled in where a product has none (edits are kept).
  await db.batch(
    Object.entries(ITEM_CODES).map(([sku, code]) => ({
      sql: 'UPDATE products SET item_code = ? WHERE sku = ? AND item_code IS NULL AND NOT EXISTS (SELECT 1 FROM products x WHERE x.item_code = ?)',
      args: [code, sku, code],
    })),
    'write',
  );
  // Proposal names of the built-in items: today's wording, where none was ever set (a cleared name is '' and stays).
  await db
    .batch(
      Object.entries(PROPOSAL_NAME_DEFAULTS).map(([sku, n]) => ({
        sql: 'UPDATE products SET display_name = ?, card_name = ? WHERE sku = ? AND display_name IS NULL AND card_name IS NULL',
        args: [n.display, n.card ?? '', sku],
      })),
      'write',
    )
    .catch(() => {});
  // Item details of the built-in items: filled in where a product has none (edits are kept).
  await db.batch(
    Object.entries(BUILTIN_DETAILS).map(([sku, d]) => ({
      sql: 'UPDATE products SET billing = ?, every_years = ?, per_unit = ? WHERE sku = ? AND billing IS NULL',
      args: [d.billing, d.everyYears ?? null, d.per, sku],
    })),
    'write',
  );
  // Items priced from their own details that ship with the app (added once; edits are kept). Not in any core
  // product until an admin adds one: the equipment-purchase common area sensor has no confirmed price yet.
  await db.batch(
    GENERIC_SEED.map((g) => ({
      sql: `INSERT OR IGNORE INTO products (sku, name, pricing_model, list_price, description, item_code, billing, per_unit, counted, pilot_rule, category, sub, generic)
            SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1 WHERE NOT EXISTS (SELECT 1 FROM products x WHERE x.item_code = ? AND x.sku <> ?)`,
      args: [g.sku, g.name, g.pricingModel, g.list, g.description, g.itemCode, g.billing, g.per, g.counted, g.pilotRule, g.category, g.sub, g.itemCode, g.sku],
    })),
    'write',
  );
  // Reference prices outside the US: seeded once per product and market (edits are kept).
  await db.batch(
    Object.entries(MARKET_SEED).flatMap(([sku, prices]) =>
      Object.entries(prices).map(([market, v]) => ({
        sql: 'INSERT OR IGNORE INTO product_market_prices (sku, market, price, not_sold) VALUES (?, ?, ?, ?)',
        args: [sku, market, v === 'ns' || v == null ? null : v, v === 'ns' ? 1 : 0],
      })),
    ),
    'write',
  );
}
