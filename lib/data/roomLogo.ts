/**
 * The customer's logo in a website room's header, beside Teton's. The browser fits the upload into a small PNG (an
 * SVG is drawn into one too, so no script ever comes back from here); without one, the header shows the customer's
 * initials.
 */
import type { Client } from '@libsql/client';

const httpError = (message: string, status = 400) => Object.assign(new Error(message), { status });
export const LOGO_MAX = 600 * 1024;

/** When the deal's logo last changed (its address's version), or null: no logo. */
export async function logoVersion(db: Client, dealId: number): Promise<string | null> {
  const r = await db.execute({ sql: 'SELECT updated_at FROM room_logos WHERE deal_id = ?', args: [dealId] });
  return r.rows.length ? String(r.rows[0].updated_at) : null;
}

export async function getLogo(db: Client, dealId: number): Promise<{ data: Uint8Array; mime: string } | null> {
  const r = await db.execute({ sql: 'SELECT data, mime FROM room_logos WHERE deal_id = ?', args: [dealId] });
  if (!r.rows.length) return null;
  const d = r.rows[0].data as unknown as ArrayBuffer | Uint8Array;
  return { data: d instanceof Uint8Array ? d : new Uint8Array(d), mime: String(r.rows[0].mime) };
}

/** Sets the logo (or, with null, takes it away). Returns its new version. */
export async function setLogo(db: Client, dealId: number, logo: { data: Uint8Array; mime: string } | null, userId: number | null): Promise<string | null> {
  if (!logo) {
    await db.execute({ sql: 'DELETE FROM room_logos WHERE deal_id = ?', args: [dealId] });
    return null;
  }
  if (!/^image\/(png|jpeg|webp)$/.test(logo.mime)) throw httpError('Logos must be PNG, JPG or WebP');
  if (!logo.data.byteLength || logo.data.byteLength > LOGO_MAX) throw httpError('That logo is too large');
  const r = await db.execute({
    sql: `INSERT INTO room_logos (deal_id, data, mime, updated_by, updated_at) VALUES (?, ?, ?, ?, strftime('%Y%m%d%H%M%f','now'))
          ON CONFLICT(deal_id) DO UPDATE SET data = excluded.data, mime = excluded.mime, updated_by = excluded.updated_by, updated_at = excluded.updated_at
          RETURNING updated_at`,
    args: [dealId, logo.data, logo.mime, userId],
  });
  return String(r.rows[0].updated_at);
}
