'use client';

import { useState } from 'react';
import type { Role, RoleDef } from '@/lib/auth/roles';
import type { TeamUser } from '@/lib/data/userTokens';
import { Collapse } from '@/components/form/fields';
import { UserMarketsDrawer, type MarketChoice } from '@/components/settings/UserMarketsDrawer';
import { accessSummary } from '@/lib/markets/access';

async function call(url: string, method: string, body?: unknown) {
  const res = await fetch(url, { method, headers: { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? 'Request failed');
  return data;
}

const shortDay = (s: string) => {
  const d = new Date(`${s.replace(' ', 'T')}${/Z$/.test(s) ? '' : 'Z'}`);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'America/Chicago' });
};
const sentWhen = (s: string) => {
  const d = new Date(`${s.replace(' ', 'T')}Z`);
  const mins = (Date.now() - d.getTime()) / 60000;
  return mins < 2 ? 'just now' : mins < 60 ? `${Math.round(mins)} min ago` : shortDay(s);
};
const first = (n: string | null) => (n ?? '').trim().split(/\s+/)[0] || 'an admin';

const PILL: Record<TeamUser['status'], [string, string]> = {
  active: ['Active', 'bg-[#E6F4EC] text-[#1E7A4C]'],
  invited: ['Invited', 'bg-[#EFEAFC] text-[#5B47C2]'],
  expired: ['Invite expired', 'bg-[#FBEFD9] text-[#8A5A0E]'],
  off: ['Switched off', 'bg-[#ECEEF1] text-[#4A5563]'],
};

export function UsersAdmin({ initial, meId, roles, markets }: { initial: TeamUser[]; meId: number; /** Every role, in order (from Roles & permissions). */ roles: RoleDef[]; /** Settings → Markets, for home market and market access. */ markets: MarketChoice[] }) {
  const [users, setUsers] = useState(initial);
  const [marketsFor, setMarketsFor] = useState<TeamUser | null>(null);
  const roleName = (key: string) => roles.find((r) => r.key === key)?.name ?? 'This role';
  const [form, setForm] = useState({ name: '', email: '', role: 'rep' as Role, password: '' });
  const [withPassword, setWithPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const roleOptions = roles.map((r) => (
    <option key={r.key} value={r.key} title={r.description || undefined}>
      {r.name}{r.builtin ? '' : ' (custom)'}
    </option>
  ));
  const replace = (u: TeamUser) => setUsers((us) => us.map((x) => (x.id === u.id ? u : x)));
  const run = async (fn: () => Promise<void>) => {
    setMsg(null);
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
    }
  };
  const refresh = async () => setUsers(await call('/api/users', 'GET'));

  const copyLink = (u: TeamUser) =>
    run(async () => {
      const j = await call(`/api/users/${u.id}/invite`, 'POST', { copy: true });
      replace(j.user);
      try {
        await navigator.clipboard.writeText(j.url);
        setMsg({ ok: true, text: `Invite link for ${u.name} copied. It replaces the link in their email; it works once and for 7 days.` });
      } catch {
        window.prompt(`Invite link for ${u.name} (works once, for 7 days; the emailed link no longer works):`, j.url);
      }
    });
  const resend = (u: TeamUser) =>
    run(async () => {
      replace((await call(`/api/users/${u.id}/invite`, 'POST', {})).user);
      setMsg({ ok: true, text: `New invite sent to ${u.email}. The earlier link no longer works.` });
    });
  const cancel = (u: TeamUser, verb: string) => {
    if (!window.confirm(`${verb} for ${u.name}? Their link stops working and they’re switched off. You can invite them again later.`)) return;
    void run(async () => {
      replace((await call(`/api/users/${u.id}/invite`, 'DELETE')).user);
      setMsg({ ok: true, text: `Invite for ${u.name} cancelled.` });
    });
  };
  const reset = (u: TeamUser) =>
    run(async () => {
      await call(`/api/users/${u.id}/reset`, 'POST');
      setMsg({ ok: true, text: `Password reset link sent to ${u.email}. It works once and for a day.` });
    });
  const toggle = (u: TeamUser) =>
    run(async () => {
      await call(`/api/users/${u.id}`, 'PATCH', { active: u.status === 'off' });
      await refresh();
    });

  const meta = (u: TeamUser) =>
    u.status === 'invited' && u.invite
      ? `Sent ${sentWhen(u.invite.sentAt)} by ${first(u.invite.sentBy)} · expires ${shortDay(u.invite.expiresAt)}`
      : u.status === 'expired' && u.invite
        ? `Sent ${shortDay(u.invite.sentAt)} · not accepted`
        : u.status === 'active' && u.joinedAt
          ? `Joined ${shortDay(u.joinedAt)} from an invite`
          : null;

  const actions = (u: TeamUser) => {
    const b = (label: string, onClick: () => void, red = false) => (
      <button key={label} type="button" disabled={busy} className={`btn-ghost min-h-[36px] px-2 ${red ? 'text-[#B3402A]' : ''}`} onClick={onClick}>
        {label}
      </button>
    );
    if (u.status === 'invited') return [b('Resend', () => void resend(u)), b('Copy link', () => void copyLink(u)), b('Cancel invite', () => cancel(u, 'Cancel the invite'), true)];
    if (u.status === 'expired') return [b('Send a new invite', () => void resend(u)), b('Remove', () => cancel(u, 'Remove the invite'), true)];
    if (u.status === 'off') return u.invite ? [b('Send a new invite', () => void resend(u))] : [b('Switch on', () => void toggle(u))];
    return [b('Send password reset', () => void reset(u)), ...(u.id === meId ? [] : [b('Switch off', () => void toggle(u))])];
  };

  return (
    <div className="max-w-5xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Users</h1>
        <p className="text-sm text-teton-ui-gray">Invite the team, set roles, and switch people off when they leave.</p>
      </div>

      <form
        className="card p-0"
        onSubmit={(e) => {
          e.preventDefault();
          void run(async () => {
            const body = withPassword ? form : { ...form, password: '' };
            const u = (await call('/api/users', 'POST', body)) as TeamUser;
            setUsers((us) => [...us.filter((x) => x.id !== u.id), u]);
            setForm({ name: '', email: '', role: form.role, password: '' });
            setMsg({ ok: true, text: withPassword ? `Added ${u.name}. Share the starting password with them directly.` : `✓ Invite sent to ${u.email}.` });
          });
        }}
      >
        <div className="px-4 pt-4">
          <h2 className="text-[15px] font-semibold">Invite someone</h2>
          <p className="text-xs text-teton-ui-gray mt-0.5">They get an email with a link to set up their account. The link works once and expires after 7 days.</p>
        </div>
        <div className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-[1fr_1.3fr_10rem_auto] items-end">
          <div>
            <label className="label" htmlFor="nu-name">Name</label>
            <input id="nu-name" className="input-field" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
          </div>
          <div>
            <label className="label" htmlFor="nu-email">Email</label>
            <input id="nu-email" type="email" className="input-field" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required />
          </div>
          <div>
            <label className="label" htmlFor="nu-role">Role</label>
            <select id="nu-role" className="input-field" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as Role })}>
              {roleOptions}
            </select>
          </div>
          <button className="btn-primary min-h-[40px]" disabled={busy}>{withPassword ? 'Add user' : 'Send invite'}</button>
        </div>
        <Collapse open={withPassword}>
          <div className="px-4 pb-1 sm:max-w-xs">
            <label className="label" htmlFor="nu-pw">Starting password</label>
            <input id="nu-pw" type="text" autoComplete="off" className="input-field" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} required={withPassword} minLength={10} tabIndex={withPassword ? 0 : -1} />
            <p className="hint">No email is sent. Share it with them directly; they can change it under their account.</p>
          </div>
        </Collapse>
        <div className="px-4 pb-3">
          <button type="button" className="text-xs text-[#1F5FB5] hover:underline" onClick={() => setWithPassword((w) => !w)} aria-expanded={withPassword}>
            {withPassword ? 'Send an invite instead' : 'Email not working? Set a starting password instead'}
          </button>
        </div>
        <Collapse open={!!msg}>
          <p role="status" className={`mx-4 mb-3 text-sm rounded-lg px-3 py-2 ${msg?.ok ? 'bg-[#E6F4EC] text-[#14553A]' : 'bg-teton-red/30'}`}>{msg?.text}</p>
        </Collapse>
      </form>

      <div className="card p-0 overflow-x-auto">
        <table className="m-stack w-full text-sm sm:min-w-[760px]">
          <thead className="bg-teton-almost-white text-left text-xs text-teton-dark-gray">
            <tr>
              <th className="px-4 py-2.5 font-medium">Person</th>
              <th className="px-4 py-2.5 font-medium">Role</th>
              <th className="px-4 py-2.5 font-medium">Markets</th>
              <th className="px-4 py-2.5 font-medium">Status</th>
              <th className="px-4 py-2.5 font-medium" />
            </tr>
          </thead>
          <tbody>
            {users.map((u) => {
              const [label, tone] = PILL[u.status];
              const m = meta(u);
              return (
                <tr key={u.id} className={`border-t border-teton-off-white ${u.status === 'off' ? 'text-teton-ui-gray' : ''}`}>
                  <td className="px-4 py-3">
                    <p className="font-medium">{u.name}{u.id === meId && <span className="badge-gray ml-2">you</span>}</p>
                    <p className="text-xs text-teton-ui-gray break-all">{u.email}</p>
                  </td>
                  <td className="px-4 py-3">
                    <select
                      aria-label={`Role for ${u.name}`}
                      className="input-field py-1"
                      value={u.role}
                      disabled={busy}
                      onChange={(e) => void run(async () => { await call(`/api/users/${u.id}`, 'PATCH', { role: e.target.value }); await refresh(); })}
                    >
                      {roleOptions}
                    </select>
                  </td>
                  <td className="px-4 py-3">
                    <button
                      type="button"
                      aria-label={`Markets for ${u.name}: ${accessSummary(u)}`}
                      className="inline-flex items-center gap-1.5 min-h-[36px] rounded-lg border border-[#E3DED4] bg-white px-2.5 text-[12.5px] font-medium whitespace-nowrap hover:bg-[#FBFAF7] disabled:opacity-50"
                      disabled={busy}
                      onClick={() => setMarketsFor(u)}
                    >
                      {accessSummary(u)}
                      <span aria-hidden="true" className="text-teton-ui-gray">›</span>
                    </button>
                  </td>
                  <td className="px-4 py-3">
                    <span className={`inline-block whitespace-nowrap rounded-md px-2 py-0.5 text-[11px] font-bold ${tone}`}>{label}</span>
                    {m && <span className="block text-[11px] text-teton-ui-gray mt-1">{m}</span>}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap justify-end gap-1">{actions(u)}</div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <UserMarketsDrawer user={marketsFor} markets={markets} roleName={roleName} onClose={() => setMarketsFor(null)} onSaved={refresh} />
    </div>
  );
}
