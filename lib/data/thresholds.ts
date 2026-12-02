/**
 * Storing the price book's approval thresholds (per item) and approval roles (who approves). See
 * lib/pricing/thresholds for the shape. Changes to an item's thresholds go in its History.
 */
import type { Client } from '@libsql/client';
import { MARKET_CODES } from '@/lib/pricing/markets';
import { normalizeApprovalRoles, normalizeThresholds, thresholdProblems, thresholdSummary, type ApprovalRole, type ItemThresholds } from '@/lib/pricing/thresholds';

const httpError = (message: string, status = 400) => Object.assign(new Error(message), { status });

/** Every item's thresholds, by SKU (items without any are left out). */
export async function thresholdsBySku(db: Client): Promise<Record<string, ItemThresholds>> {
  try {
    const rs = await db.execute('SELECT sku, thresholds_json FROM product_thresholds');
    const out: Record<string, ItemThresholds> = {};
    for (const r of rs.rows) {
      try {
        out[String(r.sku)] = normalizeThresholds(JSON.parse(String(r.thresholds_json)), MARKET_CODES);
      } catch {
        // A row that can't be read is treated as none.
      }
    }
    return out;
  } catch {
    return {};
  }
}

/** Save an item's thresholds (null clears them). Rejects steps out of order; logs the change. */
export async function setItemThresholds(db: Client, sku: string, raw: unknown, userId: number | null): Promise<ItemThresholds | null> {
  const p = await db.execute({ sql: 'SELECT list_price FROM products WHERE sku = ? AND active = 1', args: [sku] });
  if (!p.rows.length) throw httpError('Product not found', 404);
  const list = Number(p.rows[0].list_price);
  const roles = await getApprovalRoles(db);
  const before = (await thresholdsBySku(db))[sku] ?? null;
  if (raw === null) {
    await db.execute({ sql: 'DELETE FROM product_thresholds WHERE sku = ?', args: [sku] });
    if (before) await logThresholds(db, sku, thresholdSummary(before, roles), 'none', userId);
    return null;
  }
  const t = normalizeThresholds(raw, MARKET_CODES);
  const known = new Set(roles.map((r) => r.id));
  for (const m of Object.values(t.markets)) for (const x of m.tiers) if (!known.has(x.role)) throw httpError('Pick an approval role for each tier');
  const problems = Object.entries(t.markets).flatMap(([code, m]) => thresholdProblems(m, t.mode, code === 'US' ? list : null).map((x) => (code === 'US' ? x : `${code}: ${x}`)));
  if (problems.length) throw httpError(problems[0]);
  await db.execute({
    sql: `INSERT INTO product_thresholds (sku, thresholds_json, updated_by, updated_at) VALUES (?, ?, ?, datetime('now'))
          ON CONFLICT(sku) DO UPDATE SET thresholds_json = excluded.thresholds_json, updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
    args: [sku, JSON.stringify(t), userId],
  });
  const was = thresholdSummary(before, roles);
  const now = thresholdSummary(t, roles);
  if (was !== now || JSON.stringify(before) !== JSON.stringify(t)) await logThresholds(db, sku, was, now, userId);
  return t;
}

async function logThresholds(db: Client, sku: string, oldValue: string, newValue: string, userId: number | null) {
  await db.execute({ sql: 'INSERT INTO product_history (sku, field, old_value, new_value, user_id) VALUES (?, ?, ?, ?, ?)', args: [sku, 'thresholds', oldValue, newValue, userId] });
}

export async function getApprovalRoles(db: Client): Promise<ApprovalRole[]> {
  try {
    const r = await db.execute("SELECT value FROM price_book_settings WHERE key = 'approval.roles'");
    return normalizeApprovalRoles(r.rows.length ? JSON.parse(String(r.rows[0].value)) : null);
  } catch {
    return normalizeApprovalRoles(null);
  }
}

/** Save the approval roles and their people. A role that items still point at can't be removed. */
export async function setApprovalRoles(db: Client, raw: unknown, userId: number | null): Promise<ApprovalRole[]> {
  const roles = normalizeApprovalRoles(raw);
  const keep = new Set(roles.map((r) => r.id));
  const used = new Set<string>();
  for (const t of Object.values(await thresholdsBySku(db))) {
    for (const m of Object.values(t.markets)) for (const x of m.tiers) used.add(x.role);
    for (const c of t.conditions) if (c.on) used.add(c.role);
  }
  const gone = [...used].find((r) => !keep.has(r));
  if (gone) throw httpError('A role that items’ thresholds still use can’t be removed. Change those items first.');
  await db.execute({
    sql: "INSERT INTO price_book_settings (key, value, updated_by, updated_at) VALUES ('approval.roles', ?, ?, datetime('now')) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_by = excluded.updated_by, updated_at = excluded.updated_at",
    args: [JSON.stringify(roles), userId],
  });
  return roles;
}
