/** Users. Every function takes the DB client so it's testable. */
import type { Client, Row } from '@libsql/client';
import { checkPasswordRules, hashPassword, verifyPassword } from '@/lib/auth/password';

import { type Role, type User } from '@/lib/auth/roles';
import { legacyRole } from './roles';
import { marketFieldsOf } from './markets';

export { ROLES, ROLE_LABEL, type Role, type User } from '@/lib/auth/roles';

const toUser = (r: Row): User => ({
  id: Number(r.id),
  email: String(r.email),
  name: String(r.name),
  // role_key holds any role (custom ones too); users.role is a built-in stand-in kept for its fixed list.
  role: String(r.role_key ?? r.role),
  active: Number(r.active) === 1,
  createdAt: String(r.created_at),
  ...marketFieldsOf(r),
});

let dummy: Promise<string> | null = null;
const dummyHash = () => (dummy ??= hashPassword('not-a-real-password'));

export const normalizeEmail = (e: string) => e.trim().toLowerCase();

export async function countUsers(db: Client): Promise<number> {
  return Number((await db.execute('SELECT COUNT(*) AS n FROM users')).rows[0].n);
}

export async function getUser(db: Client, id: number): Promise<User | null> {
  const rs = await db.execute({ sql: 'SELECT * FROM users WHERE id = ?', args: [id] });
  return rs.rows.length ? toUser(rs.rows[0]) : null;
}

/** A role that exists (from the roles table). */
async function roleRow(db: Client, key: string): Promise<{ key: string; basedOn: string | null }> {
  const r = await db.execute({ sql: 'SELECT key, based_on FROM roles WHERE key = ?', args: [String(key ?? '')] });
  if (!r.rows.length) throw new Error('Unknown role');
  return { key: String(r.rows[0].key), basedOn: r.rows[0].based_on == null ? null : String(r.rows[0].based_on) };
}

export async function listUsers(db: Client): Promise<User[]> {
  return (await db.execute('SELECT * FROM users ORDER BY active DESC, name')).rows.map(toUser);
}

/** Active users per role (for the roles & permissions page). */
export async function countByRole(db: Client): Promise<Record<string, number>> {
  const r = await db.execute('SELECT COALESCE(role_key, role) AS role, COUNT(*) AS n FROM users WHERE active = 1 GROUP BY 1');
  return Object.fromEntries(r.rows.map((x) => [String(x.role), Number(x.n)]));
}

/** A new account. Without a password (an invite) it can't sign in until the person sets one from their link. */
export async function createUser(db: Client, u: { email: string; name: string; role: Role; password?: string | null }): Promise<User> {
  const email = normalizeEmail(u.email);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Enter a valid email');
  if (!u.name.trim()) throw new Error('Name is required');
  const role = await roleRow(db, u.role);
  const withPassword = u.password != null;
  const bad = withPassword ? checkPasswordRules(u.password as string) : null;
  if (bad) throw new Error(bad);
  const exists = await db.execute({ sql: 'SELECT 1 FROM users WHERE email = ?', args: [email] });
  if (exists.rows.length) throw new Error('A user with that email already exists');
  const rs = await db.execute({
    sql: 'INSERT INTO users (email, name, role, role_key, password_hash) VALUES (?, ?, ?, ?, ?) RETURNING *',
    args: [email, u.name.trim(), legacyRole(role.key, role.basedOn), role.key, withPassword ? await hashPassword(u.password as string) : null],
  });
  return toUser(rs.rows[0]);
}

/** The first account becomes an admin; refused once any user exists. */
export async function createFirstAdmin(db: Client, u: { email: string; name: string; password: string }): Promise<User> {
  if ((await countUsers(db)) > 0) throw new Error('Setup is already complete');
  return createUser(db, { ...u, role: 'admin' });
}

/** Returns the user if the email/password match an active account. Same answer for unknown email and wrong password. */
export async function authenticate(db: Client, email: string, password: string): Promise<User | null> {
  const rs = await db.execute({ sql: 'SELECT * FROM users WHERE email = ?', args: [normalizeEmail(email ?? '')] });
  const row = rs.rows[0];
  // Compare against a dummy hash when the user doesn't exist, so timing doesn't reveal which emails exist.
  const hash = row?.password_hash ? String(row.password_hash) : await dummyHash();
  const ok = await verifyPassword(password ?? '', hash);
  if (!row || !ok || Number(row.active) !== 1) return null;
  return toUser(row);
}

export async function setPassword(db: Client, id: number, password: string): Promise<void> {
  const bad = checkPasswordRules(password);
  if (bad) throw new Error(bad);
  await db.execute({ sql: 'UPDATE users SET password_hash = ? WHERE id = ?', args: [await hashPassword(password), id] });
}

export async function changeOwnPassword(db: Client, id: number, current: string, next: string): Promise<void> {
  const rs = await db.execute({ sql: 'SELECT password_hash FROM users WHERE id = ?', args: [id] });
  if (!rs.rows.length || !(await verifyPassword(current ?? '', String(rs.rows[0].password_hash ?? '')))) throw new Error('Current password is incorrect');
  await setPassword(db, id, next);
}

export async function updateUser(db: Client, actorId: number, id: number, patch: { role?: Role; active?: boolean; name?: string }): Promise<User> {
  const u = await getUser(db, id);
  if (!u) throw new Error('User not found');
  const role = patch.role ? await roleRow(db, patch.role) : null;
  const losingAdmin = (patch.role && patch.role !== 'admin') || patch.active === false;
  if (u.role === 'admin' && losingAdmin) {
    if (id === actorId) throw new Error('You can’t remove your own admin access');
    const admins = Number((await db.execute("SELECT COUNT(*) AS n FROM users WHERE COALESCE(role_key, role) = 'admin' AND active = 1")).rows[0].n);
    if (admins <= 1) throw new Error('There must be at least one active admin');
  }
  const rs = await db.execute({
    sql: 'UPDATE users SET role = COALESCE(?, role), role_key = COALESCE(?, role_key), active = COALESCE(?, active), name = COALESCE(?, name) WHERE id = ? RETURNING *',
    args: [role ? legacyRole(role.key, role.basedOn) : null, role?.key ?? null, patch.active == null ? null : patch.active ? 1 : 0, patch.name?.trim() || null, id],
  });
  return toUser(rs.rows[0]);
}
