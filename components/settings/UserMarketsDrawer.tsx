'use client';

/**
 * Settings → Users: one person's home market (where their new deals go) and which markets they can see.
 * The rules are in lib/markets/access.ts; the server checks them on every deal.
 */
import { useEffect, useState } from 'react';
import { SegGroup } from '@/components/form/SegGroup';
import { Collapse } from '@/components/form/fields';
import { MARKET_ACCESS, MARKET_ACCESS_LABEL, accessOf, defaultAccess, homeOf, type MarketAccess } from '@/lib/markets/access';
import type { TeamUser } from '@/lib/data/userTokens';

export interface MarketChoice {
  code: string;
  name: string;
  currency: string;
  status: 'live' | 'reference';
}

/** Keeps the last value while the drawer slides out. */
function useLeaving<T>(value: T | null, ms = 200): [T | null, boolean] {
  const [shown, setShown] = useState<T | null>(value);
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    if (value) {
      setShown(value);
      setLeaving(false);
      return;
    }
    if (!shown) return;
    setLeaving(true);
    const t = window.setTimeout(() => {
      setShown(null);
      setLeaving(false);
    }, ms);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  return [shown, leaving];
}

export function UserMarketsDrawer({ user, markets, roleName, onClose, onSaved }: { user: TeamUser | null; markets: MarketChoice[]; roleName: (role: string) => string; onClose: () => void; onSaved: () => Promise<void> }) {
  const [shown, leaving] = useLeaving(user);
  if (!shown) return null;
  return <Panel key={shown.id} user={shown} markets={markets} roleName={roleName} leaving={leaving} onClose={onClose} onSaved={onSaved} />;
}

function Panel({ user, markets, roleName, leaving, onClose, onSaved }: { user: TeamUser; markets: MarketChoice[]; roleName: (role: string) => string; leaving: boolean; onClose: () => void; onSaved: () => Promise<void> }) {
  const isAdmin = user.role === 'admin';
  const [home, setHome] = useState(homeOf(user));
  const [access, setAccess] = useState<MarketAccess>(accessOf(user));
  const [list, setList] = useState<string[]>(user.marketList ?? []);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === 'Escape' && !busy && onClose();
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [busy, onClose]);

  const roleDefault = defaultAccess(user.role);
  const others = markets.filter((m) => m.code !== home);
  const homeMarket = markets.find((m) => m.code === home);
  const toggle = (code: string) => setList((l) => (l.includes(code) ? l.filter((c) => c !== code) : [...l, code]));

  const save = async () => {
    setBusy(true);
    setErr(null);
    try {
      const res = await fetch(`/api/users/${user.id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ homeMarket: home, ...(isAdmin ? {} : { marketAccess: access, marketList: access === 'chosen' ? list.filter((c) => c !== home) : [] }) }),
      });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error ?? 'Could not save');
      await onSaved();
      onClose();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not save');
      setBusy(false);
    }
  };

  const lbl = 'block text-[12.5px] font-semibold text-teton-ink mb-1.5';
  const hint = 'block mt-1 text-[12px] text-[#8A919C]';
  return (
    <div className="fixed inset-0 z-[70] flex justify-end">
      <div className={`absolute inset-0 bg-[#1C1F24]/25 transition-opacity duration-200 motion-reduce:transition-none ${leaving ? 'opacity-0' : 'opacity-100 animate-[fadeIn_.2s_ease-out]'}`} onClick={() => !busy && onClose()} />
      <aside role="dialog" aria-modal="true" aria-label={`Markets for ${user.name}`} className={`relative flex flex-col w-full sm:w-[440px] h-full bg-white shadow-2xl ${leaving ? 'drawer-out' : 'drawer-in'}`}>
        <div className="flex items-center justify-between px-5 h-14 border-b border-[#ECE8DF] flex-shrink-0">
          <div className="min-w-0">
            <h2 className="text-[16px] font-bold truncate">Markets · {user.name}</h2>
          </div>
          <button type="button" className="grid place-items-center w-9 h-9 rounded-lg text-teton-ui-gray hover:bg-[#F1EEE8]" aria-label="Close" onClick={onClose}>
            ×
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-6">
          <div>
            <label className={lbl} htmlFor="um-home">Home market</label>
            <select id="um-home" className="input-field" value={home} onChange={(e) => setHome(e.target.value)}>
              {markets.map((m) => (
                <option key={m.code} value={m.code}>
                  {m.name} · {m.currency}{m.status === 'live' ? '' : ' (reference only)'}
                </option>
              ))}
            </select>
            <span className={hint}>
              {homeMarket?.status === 'live'
                ? 'Their new deals go in this market, and their deals list opens on it.'
                : `${homeMarket?.name ?? 'This market'} isn’t live yet, so their new deals go in the United States until it is.`}
            </span>
          </div>

          <fieldset>
            <legend className={lbl}>Market access</legend>
            {isAdmin ? (
              <p className="text-[13px] text-teton-ui-gray">Admins see every market.</p>
            ) : (
              <>
                <SegGroup label="Market access" thumbClass="bg-white" className="grid grid-cols-3 gap-1 rounded-xl bg-[#F1EEE8] p-1">
                  {MARKET_ACCESS.map((a) => (
                    <button key={a} type="button" role="radio" aria-checked={access === a} className={`min-h-[40px] rounded-lg px-1 text-[12.5px] font-semibold transition-colors duration-200 ${access === a ? 'text-teton-ink' : 'text-teton-ui-gray'}`} onClick={() => setAccess(a)}>
                      {MARKET_ACCESS_LABEL[a]}
                    </button>
                  ))}
                </SegGroup>
                <span className={hint}>
                  {roleName(user.role)} starts with {MARKET_ACCESS_LABEL[roleDefault].toLowerCase()}. Deals they own or collaborate on stay open to them in any market.
                </span>
                <Collapse open={access === 'chosen'}>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-3">
                    <label className="flex items-center gap-2.5 min-h-[44px] rounded-lg border border-[#ECE8DF] bg-[#FBFAF7] px-3 text-[13px] text-teton-ui-gray">
                      <input type="checkbox" checked disabled className="h-4 w-4" />
                      <span className="font-semibold text-teton-ink">{home}</span> <span className="truncate">{homeMarket?.name}</span> <span className="ml-auto text-[11px]">home</span>
                    </label>
                    {others.map((m) => (
                      <label key={m.code} className="flex items-center gap-2.5 min-h-[44px] rounded-lg border border-[#ECE8DF] px-3 text-[13px] cursor-pointer hover:bg-[#FBFAF7]">
                        <input type="checkbox" className="h-4 w-4" checked={list.includes(m.code)} onChange={() => toggle(m.code)} />
                        <span className="font-semibold">{m.code}</span> {m.name}
                      </label>
                    ))}
                  </div>
                </Collapse>
              </>
            )}
          </fieldset>
          {err && <p role="alert" className="text-sm rounded-lg px-3 py-2 bg-teton-red/30">{err}</p>}
        </div>
        <div className="flex justify-end gap-2 px-5 py-3 border-t border-[#ECE8DF] flex-shrink-0">
          <button type="button" className="btn-secondary" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="button" className="btn-primary" onClick={() => void save()} disabled={busy}>
            {busy ? 'Saving…' : 'Save'}
          </button>
        </div>
      </aside>
    </div>
  );
}
