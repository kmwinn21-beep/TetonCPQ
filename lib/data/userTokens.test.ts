import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createClient, type Client } from '@libsql/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { migrate } from '@/lib/db/migrate';
import { authenticate, createFirstAdmin, createUser, updateUser } from './users';
import { cancelInvites, checkToken, hashToken, issueToken, listTeam, redeemToken } from './userTokens';
import { notifyInviteAccepted, unreadTeamNotices, markTeamNoticesRead } from './teamNotices';

let db: Client;
let dir: string;
let adminId: number;
const PW = 'a-good-long-password';
beforeAll(async () => {
  dir = mkdtempSync(path.join(tmpdir(), 'teton-tokens-'));
  db = createClient({ url: `file:${path.join(dir, 't.db')}` });
  await migrate(db);
  adminId = (await createFirstAdmin(db, { email: 'admin@example.com', name: 'Admin Person', password: PW })).id;
});
afterAll(() => {
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

const invitee = async (email: string) => createUser(db, { email, name: 'New Person', role: 'rep' });
const status = async (id: number) => (await listTeam(db)).find((u) => u.id === id)!;

describe('invite links', () => {
  it('an invited account has no password and can’t sign in', async () => {
    const u = await invitee('a@example.com');
    expect(await authenticate(db, 'a@example.com', '')).toBeNull();
    expect((await status(u.id)).status).toBe('expired'); // no link sent yet
    await issueToken(db, u.id, 'invite', adminId);
    expect(await status(u.id)).toMatchObject({ status: 'invited', invite: { sentBy: 'Admin Person' } });
  });

  it('stores only a hash; accepting sets the password, name and joined date, and signs them in once', async () => {
    const u = await invitee('b@example.com');
    const { token } = await issueToken(db, u.id, 'invite', adminId);
    const rows = (await db.execute({ sql: 'SELECT token_hash FROM user_tokens WHERE user_id = ?', args: [u.id] })).rows;
    expect(rows.map((r) => r.token_hash)).toEqual([hashToken(token)]);
    expect(JSON.stringify(rows)).not.toContain(token);
    expect((await checkToken(db, token))?.purpose).toBe('invite');
    await expect(redeemToken(db, token, { password: 'short', name: 'B' })).rejects.toThrow(/at least 10/);
    const { user } = await redeemToken(db, token, { password: PW, name: '  Bea Lee ' });
    expect(user.name).toBe('Bea Lee');
    expect(await authenticate(db, 'b@example.com', PW)).not.toBeNull();
    expect(await status(u.id)).toMatchObject({ status: 'active', invite: null });
    expect((await status(u.id)).joinedAt).toBeTruthy();
    // Used: dead now.
    expect(await checkToken(db, token)).toBeNull();
    await expect(redeemToken(db, token, { password: PW })).rejects.toThrow(/expired/);
  });

  it('expires after 7 days', async () => {
    const u = await invitee('c@example.com');
    const sent = new Date('2026-12-01T12:00:00Z');
    const { token } = await issueToken(db, u.id, 'invite', adminId, sent);
    expect(await checkToken(db, token, new Date('2026-12-08T11:59:00Z'))).not.toBeNull();
    expect(await checkToken(db, token, new Date('2026-12-08T12:00:01Z'))).toBeNull();
    expect((await listTeam(db, new Date('2026-12-09T00:00:00Z'))).find((x) => x.id === u.id)?.status).toBe('expired');
  });

  it('resending voids the earlier link; cancelling voids the open one', async () => {
    const u = await invitee('d@example.com');
    const one = (await issueToken(db, u.id, 'invite', adminId)).token;
    const two = (await issueToken(db, u.id, 'invite', adminId)).token;
    expect(await checkToken(db, one)).toBeNull();
    expect(await checkToken(db, two)).not.toBeNull();
    await cancelInvites(db, u.id);
    expect(await checkToken(db, two)).toBeNull();
  });

  it('a switched-off account’s link doesn’t work', async () => {
    const u = await invitee('e@example.com');
    const { token } = await issueToken(db, u.id, 'invite', adminId);
    await updateUser(db, adminId, u.id, { active: false });
    expect(await checkToken(db, token)).toBeNull();
    expect((await status(u.id)).status).toBe('off');
    await updateUser(db, adminId, u.id, { active: true });
    expect(await checkToken(db, token)).not.toBeNull();
  });

  it('junk and unknown tokens are dead', async () => {
    expect(await checkToken(db, undefined)).toBeNull();
    expect(await checkToken(db, 'x')).toBeNull();
    expect(await checkToken(db, 'a'.repeat(43))).toBeNull();
  });
});

describe('password reset links', () => {
  it('sets a new password; the old one keeps working until then; other open links are voided', async () => {
    const u = await createUser(db, { email: 'f@example.com', name: 'Fay', role: 'rep', password: PW });
    const { token } = await issueToken(db, u.id, 'reset', null);
    expect(await authenticate(db, 'f@example.com', PW)).not.toBeNull();
    const other = (await issueToken(db, u.id, 'invite', adminId)).token;
    expect(await checkToken(db, other)).toBeNull(); // an invite for an account with a password is dead
    const { user } = await redeemToken(db, token, { password: 'another-long-password', name: 'Ignored' });
    expect(user.name).toBe('Fay');
    expect(await authenticate(db, 'f@example.com', PW)).toBeNull();
    expect(await authenticate(db, 'f@example.com', 'another-long-password')).not.toBeNull();
    expect((await status(u.id)).joinedAt).toBeNull();
  });

  it('expires after a day', async () => {
    const u = await createUser(db, { email: 'g@example.com', name: 'Gus', role: 'rep', password: PW });
    const { token } = await issueToken(db, u.id, 'reset', adminId, new Date('2026-12-01T12:00:00Z'));
    expect(await checkToken(db, token, new Date('2026-12-02T11:00:00Z'))).not.toBeNull();
    expect(await checkToken(db, token, new Date('2026-12-02T12:00:01Z'))).toBeNull();
  });
});

describe('team notices', () => {
  it('tells the inviter, and marks read', async () => {
    const u = await invitee('h@example.com');
    await notifyInviteAccepted(db, adminId, u.id);
    const list = await unreadTeamNotices(db, adminId);
    expect(list[0]).toMatchObject({ kind: 'invite_accepted', who: { id: u.id, name: 'New Person' } });
    await markTeamNoticesRead(db, adminId, [list[0].id]);
    expect(await unreadTeamNotices(db, adminId)).toEqual([]);
  });
});
