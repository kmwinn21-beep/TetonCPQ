/**
 * Contracting entities: the Teton company that signs a deal. A list (Settings → Contracting entities), one marked
 * default; each market can point at one (else the default), and a deal can be switched to another (deal desk, admin).
 * The currency stays with the market, so one entity can contract in several currencies. When a proposal version is
 * marked sent or an agreement goes out for signature, the entity's details are copied in (`entity_json`), so editing
 * an entity later never changes what was sent or signed.
 */
import type { Client } from '@libsql/client';

export interface Entity {
  id: number;
  /** What the team calls it ("Teton", "Teton UK Ltd"). */
  name: string;
  /** As written on contracts; null: the name (the seeded entity: TETON_LEGAL_NAME). */
  legalName: string | null;
  address: string;
  registrationNo: string;
  taxNo: string;
  bankDetails: string;
  isDefault: boolean;
  /** The markets that point at it (the default also covers markets with none). */
  markets: string[];
  /** Deals switched to it by hand. */
  deals: number;
}

/** What's copied into a sent version or signature request. */
export interface EntitySnapshot {
  id: number;
  name: string;
  legalName: string;
  address: string;
  registrationNo: string;
  taxNo: string;
  bankDetails: string;
}

export type EntitySource = 'deal' | 'market' | 'default';

const bad = (msg: string, status = 400) => Object.assign(new Error(msg), { status });
const str = (v: unknown) => (v == null ? '' : String(v));
const text = (v: unknown, max: number) => String(v ?? '').trim().slice(0, max);

async function hasEntities(db: Client): Promise<boolean> {
  const rs = await db.execute("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'contracting_entities'").catch(() => null);
  return !!rs?.rows.length;
}

/** The legal name on a contract: the entity's own, else (the seeded one) TETON_LEGAL_NAME, else its name. */
export const legalNameOf = (e: Pick<Entity, 'legalName' | 'name' | 'isDefault'>): string => e.legalName || (e.isDefault ? process.env.TETON_LEGAL_NAME : '') || e.name;

export const snapshotOf = (e: Entity): EntitySnapshot => ({ id: e.id, name: e.name, legalName: legalNameOf(e), address: e.address, registrationNo: e.registrationNo, taxNo: e.taxNo, bankDetails: e.bankDetails });

export async function listEntities(db: Client): Promise<Entity[]> {
  if (!(await hasEntities(db))) return [];
  const rs = await db.execute(`
    SELECT e.*, (SELECT GROUP_CONCAT(code) FROM markets m WHERE m.entity_id = e.id) AS market_codes,
           (SELECT COUNT(*) FROM deals d WHERE d.entity_id = e.id) AS deal_count
    FROM contracting_entities e ORDER BY e.is_default DESC, e.name`);
  return rs.rows.map((r) => ({
    id: Number(r.id),
    name: str(r.name),
    legalName: r.legal_name == null || r.legal_name === '' ? null : str(r.legal_name),
    address: str(r.address),
    registrationNo: str(r.registration_no),
    taxNo: str(r.tax_no),
    bankDetails: str(r.bank_details),
    isDefault: Number(r.is_default) === 1,
    markets: r.market_codes == null ? [] : str(r.market_codes).split(',').filter(Boolean),
    deals: Number(r.deal_count ?? 0),
  }));
}

/** Add ({ id: null }) or edit an entity. Name required; the rest optional. `isDefault: true` moves the default here. */
export async function saveEntity(db: Client, id: number | null, raw: unknown, userId: number | null): Promise<Entity[]> {
  const x = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const name = text(x.name, 120);
  if (!name) throw bad('Give the entity a name');
  const f = [name, text(x.legalName, 200) || null, text(x.address, 600), text(x.registrationNo, 80), text(x.taxNo, 80), text(x.bankDetails, 600)];
  if (id == null) {
    const rs = await db.execute({ sql: 'INSERT INTO contracting_entities (name, legal_name, address, registration_no, tax_no, bank_details, updated_by) VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id', args: [...f, userId] });
    id = Number(rs.rows[0].id);
  } else {
    const rs = await db.execute({ sql: "UPDATE contracting_entities SET name = ?, legal_name = ?, address = ?, registration_no = ?, tax_no = ?, bank_details = ?, updated_by = ?, updated_at = datetime('now') WHERE id = ?", args: [...f, userId, id] });
    if (!rs.rowsAffected) throw bad('Unknown entity', 404);
  }
  if (x.isDefault === true) {
    await db.execute({ sql: 'UPDATE contracting_entities SET is_default = CASE WHEN id = ? THEN 1 ELSE 0 END', args: [id] });
  }
  return listEntities(db);
}

/** Remove an entity nothing uses (not the default, no market or deal pointing at it). */
export async function deleteEntity(db: Client, id: number): Promise<Entity[]> {
  const e = (await listEntities(db)).find((x) => x.id === id);
  if (!e) throw bad('Unknown entity', 404);
  if (e.isDefault) throw bad('The default entity can’t be removed. Make another one the default first.');
  if (e.markets.length || e.deals) throw bad('Markets or deals still use this entity. Point them elsewhere first.');
  // Sent versions and signature requests keep their own copy, so nothing they show changes.
  await db.execute({ sql: 'DELETE FROM contracting_entities WHERE id = ?', args: [id] });
  return listEntities(db);
}

/** Point a market at an entity (null: the default). New deals there pick it up; existing ones follow too unless switched by hand. */
export async function setMarketEntity(db: Client, code: string, entityId: number | null): Promise<Entity[]> {
  if (entityId != null && !(await listEntities(db)).some((e) => e.id === entityId)) throw bad('Unknown entity');
  const rs = await db.execute({ sql: 'UPDATE markets SET entity_id = ? WHERE code = ?', args: [entityId, code] });
  if (!rs.rowsAffected) throw bad('Unknown market');
  return listEntities(db);
}

/** The entity a market contracts under (its own, else the default). */
export async function marketEntity(db: Client, code: string): Promise<{ entity: Entity; own: boolean } | null> {
  const all = await listEntities(db);
  if (!all.length) return null;
  const own = all.find((e) => e.markets.includes(code));
  return { entity: own ?? all.find((e) => e.isDefault) ?? all[0], own: !!own };
}

/** The entity a deal contracts under: switched by hand, else its market's, else the default. */
export async function dealEntity(db: Client, dealId: number): Promise<{ entity: Entity; source: EntitySource } | null> {
  const all = await listEntities(db);
  if (!all.length) return null;
  const rs = await db.execute({ sql: 'SELECT d.entity_id, m.entity_id AS market_entity FROM deals d LEFT JOIN markets m ON m.code = d.market WHERE d.id = ?', args: [dealId] });
  const r = rs.rows[0];
  const byId = (v: unknown) => (v == null ? undefined : all.find((e) => e.id === Number(v)));
  const deal = byId(r?.entity_id);
  if (deal) return { entity: deal, source: 'deal' };
  const market = byId(r?.market_entity);
  if (market) return { entity: market, source: 'market' };
  return { entity: all.find((e) => e.isDefault) ?? all[0], source: 'default' };
}

/** Switch one deal to another entity (null: back to its market's). */
export async function setDealEntity(db: Client, dealId: number, entityId: number | null): Promise<{ entity: Entity; source: EntitySource } | null> {
  if (entityId != null && !(await listEntities(db)).some((e) => e.id === entityId)) throw bad('Unknown entity');
  await db.execute({ sql: 'UPDATE deals SET entity_id = ? WHERE id = ?', args: [entityId, dealId] });
  return dealEntity(db, dealId);
}

/** The deal's entity as it stands now, to copy into what's going out (null on a database from before entities). */
export async function dealEntitySnapshot(db: Client, dealId: number): Promise<EntitySnapshot | null> {
  const e = await dealEntity(db, dealId);
  return e ? snapshotOf(e.entity) : null;
}
