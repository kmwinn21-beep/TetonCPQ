/**
 * One-time links for team members: an invite (set up the account by choosing a password) or a password reset.
 * Only a sha256 of each token is stored, so the database alone can't be used to open an account. A link works once,
 * until it expires, and stops working when a newer link of the same kind is sent or it's cancelled.
 */
import { createHash, randomBytes } from 'node:crypto';
import { marketFieldsOf } from './markets';
import type { Client, Row } from '@libsql/client';
import type { User } from '@/lib/auth/roles';
import { checkPasswordRules, hashPassword } from '@/lib/auth/password';
import { getUser } from './users';

export type TokenPurpose = 'invite' | 'reset';
export const INVITE_DAYS = 7;
export const RESET_HOURS = 24;

const sqlTime = (d: Date) => d.toISOString().replace('T', ' ').slice(0, 19);
const fromSql = (s: string) => new Date(`${s.replace(' ', 'T')}Z`);
export const hashToken = (t: string) => createHash('sha256').update(t).digest('hex');

/** A new link for this user (cancelling their earlier open ones of the same kind). The token goes in the URL. */
export async function issueToken(db: Client, userId: number, purpose: TokenPurpose, createdBy: number | null, now = new Date()): Promise<{ token: string; expiresAt: string }> {
  const token = randomBytes(32).toString('base64url');
  const expires = new Date(now.getTime() + (purpose === 'invite' ? INVITE_DAYS * 86400_000 : RESET_HOURS * 3600_000));
  await db.batch(
    [
      { sql: 'UPDATE user_tokens SET cancelled_at = ? WHERE user_id = ? AND purpose = ? AND used_at IS NULL AND cancelled_at IS NULL', args: [sqlTime(now), userId, purpose] },
      { sql: 'INSERT INTO user_tokens (user_id, purpose, token_hash, expires_at, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?)', args: [userId, purpose, hashToken(token), sqlTime(expires), createdBy, sqlTime(now)] },
    ],
    'write',
  );
  return { token, expiresAt: sqlTime(expires) };
}

export interface OpenLink {
  tokenId: number;
  purpose: TokenPurpose;
  user: User;
  /** Who sent it (null: the person asked for a reset themselves). */
  sentBy: string | null;
  sentById: number | null;
  expiresAt: string;
}

/**
 * The link's details while it still works: not used, not cancelled, not expired, and the account switched on (an
 * invite also needs the account to have no password yet). Null otherwise; callers show one "expired" answer for all.
 */
export async function checkToken(db: Client, token: unknown, now = new Date()): Promise<OpenLink | null> {
  if (typeof token !== 'string' || token.length < 20 || token.length > 100) return null;
  const r = await db.execute({
    sql: `SELECT t.*, u.password_hash, u.active, s.name AS sent_by FROM user_tokens t JOIN users u ON u.id = t.user_id LEFT JOIN users s ON s.id = t.created_by
          WHERE t.token_hash = ?`,
    args: [hashToken(token)],
  });
  const row: Row | undefined = r.rows[0];
  if (!row || row.used_at != null || row.cancelled_at != null || Number(row.active) !== 1) return null;
  if (fromSql(String(row.expires_at)).getTime() <= now.getTime()) return null;
  const purpose = String(row.purpose) as TokenPurpose;
  if (purpose === 'invite' && row.password_hash != null) return null;
  const user = await getUser(db, Number(row.user_id));
  if (!user) return null;
  return { tokenId: Number(row.id), purpose, user, sentBy: row.sent_by == null ? null : String(row.sent_by), sentById: row.created_by == null ? null : Number(row.created_by), expiresAt: String(row.expires_at) };
}

/**
 * Use the link: set the password (and, for an invite, the name they confirmed), mark the link used and cancel the
 * user's other open links. Returns the user and the link's details; throws on a dead link or a bad password.
 */
export async function redeemToken(db: Client, token: unknown, input: { password?: unknown; name?: unknown }, now = new Date()): Promise<{ user: User; link: OpenLink }> {
  const link = await checkToken(db, token, now);
  if (!link) throw Object.assign(new Error('This link has expired'), { status: 410 });
  const password = typeof input.password === 'string' ? input.password : '';
  const bad = checkPasswordRules(password);
  if (bad) throw new Error(bad);
  const name = link.purpose === 'invite' && typeof input.name === 'string' && input.name.trim() ? input.name.trim().slice(0, 120) : null;
  // Claim the link first so two submits can't both use it.
  const claim = await db.execute({ sql: 'UPDATE user_tokens SET used_at = ? WHERE id = ? AND used_at IS NULL AND cancelled_at IS NULL', args: [sqlTime(now), link.tokenId] });
  if (claim.rowsAffected !== 1) throw Object.assign(new Error('This link has expired'), { status: 410 });
  await db.batch(
    [
      {
        sql: `UPDATE users SET password_hash = ?, name = COALESCE(?, name), joined_at = CASE WHEN ? = 'invite' THEN COALESCE(joined_at, ?) ELSE joined_at END WHERE id = ?`,
        args: [await hashPassword(password), name, link.purpose, sqlTime(now), link.user.id],
      },
      { sql: 'UPDATE user_tokens SET cancelled_at = ? WHERE user_id = ? AND id <> ? AND used_at IS NULL AND cancelled_at IS NULL', args: [sqlTime(now), link.user.id, link.tokenId] },
    ],
    'write',
  );
  return { user: (await getUser(db, link.user.id)) as User, link };
}

/** Stop the user's open invite links. */
export async function cancelInvites(db: Client, userId: number, now = new Date()): Promise<void> {
  await db.execute({ sql: "UPDATE user_tokens SET cancelled_at = ? WHERE user_id = ? AND purpose = 'invite' AND used_at IS NULL AND cancelled_at IS NULL", args: [sqlTime(now), userId] });
}

/** True when the account has no password yet (an invite that hasn't been accepted). */
export async function awaitingSetup(db: Client, userId: number): Promise<boolean> {
  const r = await db.execute({ sql: 'SELECT password_hash FROM users WHERE id = ?', args: [userId] });
  return r.rows.length > 0 && r.rows[0].password_hash == null;
}

export type TeamStatus = 'active' | 'invited' | 'expired' | 'off';
export interface TeamUser extends User {
  status: TeamStatus;
  /** When they set up their account from an invite. */
  joinedAt: string | null;
  /** Their latest invite (for invited and expired people). */
  invite: { sentAt: string; sentBy: string | null; expiresAt: string } | null;
}

/** Everyone on Settings → Users, with where their invite stands. */
export async function listTeam(db: Client, now = new Date()): Promise<TeamUser[]> {
  const r = await db.execute(`SELECT u.*, (u.password_hash IS NOT NULL) AS has_pw,
      t.created_at AS inv_at, t.expires_at AS inv_exp, t.used_at AS inv_used, t.cancelled_at AS inv_cancel, s.name AS inv_by
    FROM users u
    LEFT JOIN user_tokens t ON t.id = (SELECT MAX(id) FROM user_tokens x WHERE x.user_id = u.id AND x.purpose = 'invite')
    LEFT JOIN users s ON s.id = t.created_by
    ORDER BY u.active DESC, u.name`);
  return r.rows.map((x) => {
    const base: User = { id: Number(x.id), email: String(x.email), name: String(x.name), role: String(x.role_key ?? x.role), active: Number(x.active) === 1, createdAt: String(x.created_at), ...marketFieldsOf(x) };
    const hasPw = Number(x.has_pw) === 1;
    const open = x.inv_at != null && x.inv_used == null && x.inv_cancel == null && fromSql(String(x.inv_exp)).getTime() > now.getTime();
    const status: TeamStatus = !base.active ? 'off' : hasPw ? 'active' : open ? 'invited' : 'expired';
    return {
      ...base,
      status,
      joinedAt: x.joined_at == null ? null : String(x.joined_at),
      invite: !hasPw && x.inv_at != null ? { sentAt: String(x.inv_at), sentBy: x.inv_by == null ? null : String(x.inv_by), expiresAt: String(x.inv_exp) } : null,
    };
  });
}

export async function teamUser(db: Client, id: number): Promise<TeamUser | null> {
  return (await listTeam(db)).find((u) => u.id === id) ?? null;
}
