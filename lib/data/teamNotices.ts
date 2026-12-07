/** Notifications about the team rather than a deal: someone accepted your invite. */
import type { Client } from '@libsql/client';

export interface TeamNotice {
  id: number;
  kind: 'invite_accepted';
  who: { id: number; name: string } | null;
  createdAt: string;
}

export async function notifyInviteAccepted(db: Client, inviterId: number, userId: number): Promise<void> {
  if (inviterId === userId) return;
  await db.execute({ sql: "INSERT INTO team_notices (user_id, kind, about_user_id) VALUES (?, 'invite_accepted', ?)", args: [inviterId, userId] });
}

export async function unreadTeamNotices(db: Client, userId: number): Promise<TeamNotice[]> {
  const r = await db.execute({
    sql: 'SELECT n.*, u.name AS who FROM team_notices n LEFT JOIN users u ON u.id = n.about_user_id WHERE n.user_id = ? AND n.read_at IS NULL ORDER BY n.id DESC',
    args: [userId],
  });
  return r.rows.map((x) => ({ id: Number(x.id), kind: 'invite_accepted', who: x.about_user_id == null ? null : { id: Number(x.about_user_id), name: String(x.who ?? '') }, createdAt: String(x.created_at) }));
}

/** Mark the listed notices read, or all of them. */
export async function markTeamNoticesRead(db: Client, userId: number, ids: number[] | 'all'): Promise<void> {
  if (ids === 'all') {
    await db.execute({ sql: "UPDATE team_notices SET read_at = datetime('now') WHERE user_id = ? AND read_at IS NULL", args: [userId] });
    return;
  }
  const list = ids.filter((n) => Number.isInteger(n));
  if (!list.length) return;
  await db.execute({ sql: `UPDATE team_notices SET read_at = datetime('now') WHERE user_id = ? AND id IN (${list.map(() => '?').join(',')})`, args: [userId, ...list] });
}
