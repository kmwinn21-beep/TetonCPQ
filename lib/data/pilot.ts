/**
 * Storing each price book item's pilot pricing (lib/pricing/pilot). Items added in the price book keep their rule
 * in products.pilot_rule (deals snapshot it with the line-up); the rest of the settings live in product_pilot.
 * Changes go in the item's History.
 */
import type { Client } from '@libsql/client';
import type { PilotRule, PricingModel } from '@/lib/pricing/catalog';
import { normalizePilot, pilotOf, pilotSummary, type PilotSettings } from '@/lib/pricing/pilot';

const httpError = (message: string, status = 400) => Object.assign(new Error(message), { status });

/** Every item's saved pilot settings, by SKU (items without any are left out). */
export async function pilotBySku(db: Client): Promise<Record<string, PilotSettings>> {
  try {
    const rs = await db.execute('SELECT sku, settings_json FROM product_pilot');
    const out: Record<string, PilotSettings> = {};
    for (const r of rs.rows) {
      try {
        out[String(r.sku)] = JSON.parse(String(r.settings_json)) as PilotSettings;
      } catch {
        // Unreadable: the item's defaults.
      }
    }
    return out;
  } catch {
    return {};
  }
}

/** Save an item's pilot pricing ({ rule?, price?, credit?, editable? }); logs the change. */
export async function setItemPilot(db: Client, sku: string, raw: unknown, userId: number | null): Promise<void> {
  const r = await db.execute({ sql: 'SELECT sku, pricing_model, billing, generic, pilot_rule FROM products WHERE sku = ? AND active = 1', args: [sku] });
  if (!r.rows.length) throw httpError('Product not found', 404);
  const row = r.rows[0];
  const product = { sku, pricingModel: String(row.pricing_model) as PricingModel, billing: (row.billing == null ? undefined : String(row.billing)) as never, generic: Number(row.generic) === 1, pilotRule: (row.pilot_rule == null ? null : String(row.pilot_rule)) as PilotRule | null };
  const saved = (await pilotBySku(db))[sku] ?? null;
  const before = pilotOf({ ...product, pilot: saved });
  if (before.kind === 'fixed') throw httpError('This item’s pilot pricing is fixed');
  const x = (raw && typeof raw === 'object' ? raw : {}) as PilotSettings;
  const next = normalizePilot(x, before);
  let rule = product.pilotRule;
  if (product.generic && x.rule != null) {
    if (!before.rules.includes(x.rule)) throw httpError('Choose how pilot sites are charged');
    rule = x.rule;
    await db.execute({ sql: 'UPDATE products SET pilot_rule = ? WHERE sku = ?', args: [rule, sku] });
  }
  await db.execute({
    sql: `INSERT INTO product_pilot (sku, settings_json, updated_by, updated_at) VALUES (?, ?, ?, datetime('now'))
          ON CONFLICT(sku) DO UPDATE SET settings_json = excluded.settings_json, updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
    args: [sku, JSON.stringify(next), userId],
  });
  const was = pilotSummary(before);
  const now = pilotSummary(pilotOf({ ...product, pilotRule: rule, pilot: next }));
  if (was !== now) await db.execute({ sql: 'INSERT INTO product_history (sku, field, old_value, new_value, user_id) VALUES (?, ?, ?, ?, ?)', args: [sku, 'pilot', was, now, userId] });
}
