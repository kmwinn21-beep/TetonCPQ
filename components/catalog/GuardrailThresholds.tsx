'use client';

/**
 * Item drawer → Guardrails: the prices that will need approval on this item. A ruler shows the bands (rep can quote,
 * each approval tier, can't quote); below it the rep limit, the tiers (approval role + lowest price), the hard floor,
 * the other conditions, markets and a note for approvers. Admins and Rev Ops edit (permission "Edit approval
 * thresholds"); everyone else sees it read-only. The approval workflow that reads these comes later.
 */
import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { SegGroup } from '@/components/form/SegGroup';
import type { PriceBookRow } from '@/lib/data/priceBook';
import { billingOf } from '@/lib/pricing/catalog';
import { MARKETS, formatMarketPrice } from '@/lib/pricing/markets';
import { CONDITION_DEFS, defaultThresholds, emptyMarket, normalizeThresholds, thresholdProblems, type ApprovalRole, type ItemThresholds, type MarketThresholds } from '@/lib/pricing/thresholds';

export interface ThresholdsCtx {
  canEdit: boolean;
  roles: ApprovalRole[];
  setRoles: (r: ApprovalRole[]) => void;
  /** People who can be picked as approvers. */
  people: Array<{ id: number; name: string }>;
}
export const ThresholdsContext = createContext<ThresholdsCtx>({ canEdit: false, roles: [], setRoles: () => {}, people: [] });

const TONES = ['#FFE2A8', '#E4DCFA', '#CFE3FB', '#F9D6E8', '#D6F0EE', '#E9E3D6'];
const box = 'rounded-[12px] border border-[#ECE8DF] p-3 mt-3';
const h4 = 'mb-2 flex items-center gap-2 text-[10.5px] font-extrabold uppercase tracking-[1.3px] text-[#8A919C]';
const inp = 'h-8 w-[84px] rounded-[8px] border border-[#D5D9DE] bg-white px-2 text-right text-[12.5px] font-semibold tabular-nums outline-none focus:border-[#2F78C8] focus:ring-2 focus:ring-[#2F78C8]/15 disabled:bg-[#F7F5F0] disabled:text-[#6B7380]';
const sel = 'h-8 rounded-[8px] border border-[#D5D9DE] bg-white px-2 text-[12px] font-semibold outline-none focus:border-[#2F78C8] disabled:bg-[#F7F5F0]';
const seg = 'relative inline-flex rounded-[8px] bg-[#F1EEE8] p-[2px] gap-0.5';
const segBtn = (on: boolean) => `relative z-[1] h-7 px-2.5 rounded-[6px] text-[11.5px] font-semibold whitespace-nowrap transition-colors duration-200 ${on ? 'text-teton-ink' : 'text-teton-ui-gray'}`;

function NumField({ value, onChange, disabled, label, suffix, prefix, width }: { value: number | null; onChange: (v: number | null) => void; disabled?: boolean; label: string; suffix?: string; prefix?: string; width?: string }) {
  const [text, setText] = useState(value == null ? '' : String(value));
  const [focus, setFocus] = useState(false);
  useEffect(() => {
    if (!focus) setText(value == null ? '' : String(value));
  }, [value, focus]);
  return (
    <span className="inline-flex items-center gap-1">
      {prefix && <span className="text-[12px] text-[#8A919C]">{prefix}</span>}
      <input
        inputMode="decimal"
        aria-label={label}
        disabled={disabled}
        value={text}
        placeholder="—"
        onFocus={() => setFocus(true)}
        onBlur={() => setFocus(false)}
        onChange={(e) => {
          setText(e.target.value);
          const t = e.target.value.trim();
          const n = Number(t);
          onChange(t === '' ? null : Number.isFinite(n) && n >= 0 ? n : value);
        }}
        className={`${inp} ${width ?? ''}`}
      />
      {suffix && <span className="text-[11.5px] text-[#8A919C]">{suffix}</span>}
    </span>
  );
}

export function GuardrailThresholds({ r, onSaved, archived = false }: { r: PriceBookRow; onSaved: (r: PriceBookRow) => void; archived?: boolean }) {
  const { canEdit: canEditAll, roles, people, setRoles } = useContext(ThresholdsContext);
  const canEdit = canEditAll && !archived;
  const saved = useMemo(() => r.thresholds ?? defaultThresholds(), [r.thresholds]);
  const [t, setT] = useState<ItemThresholds>(saved);
  const [market, setMarket] = useState('US');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [rolesOpen, setRolesOpen] = useState(false);
  useEffect(() => setT(saved), [saved]);
  const dirty = JSON.stringify(normalizeThresholds(t)) !== JSON.stringify(normalizeThresholds(saved));

  const editMarket = t.sameEverywhere ? 'US' : market;
  const m = t.markets[editMarket] ?? emptyMarket();
  const listIn = (code: string) => (code === 'US' ? r.list : r.markets[code]?.price ?? null);
  const list = listIn(editMarket);
  const mult = r.pricingModel === 'multiplier';
  const money = (v: number) => (mult ? `${v}×` : formatMarketPrice(editMarket, v, Number.isInteger(v) ? 0 : 2));
  const symbol = MARKETS.find((x) => x.code === editMarket)?.symbol.trim() ?? '$';
  const pct = t.mode === 'pct';
  const problems = thresholdProblems(m, t.mode, list);
  const allProblems = Object.entries(t.markets).flatMap(([code, x]) => thresholdProblems(x, t.mode, listIn(code)));

  const setM = (patch: Partial<MarketThresholds>) => setT((x) => ({ ...x, markets: { ...x.markets, [editMarket]: { ...(x.markets[editMarket] ?? emptyMarket()), ...patch } } }));
  const roleName = (id: string) => roles.find((x) => x.id === id)?.name ?? id;
  // The other way of reading a value: % off for a price, the price for a % off.
  const other = (v: number | null) => {
    if (v == null || list == null || list <= 0 || mult) return '';
    return pct ? money(Math.round(list * (1 - v / 100) * 100) / 100) : `${Math.round((1 - v / list) * 100)}% off`;
  };

  // The ruler: price from 0 to list (in % mode, 100% off to 0% off), each band coloured by who can approve it.
  const toPos = (v: number) => (pct ? 100 - v : list && list > 0 ? (v / list) * 100 : 0);
  const steps = [
    ...(m.repLimit != null ? [{ at: m.repLimit, label: 'Rep', tone: '#BFE6CD' }] : []),
    ...m.tiers.map((x, i) => ({ at: x.down, label: roleName(x.role), tone: TONES[i % TONES.length] })).filter((x): x is { at: number; label: string; tone: string } => x.at != null),
  ];
  const ruler = (pct || (list != null && list > 0)) && (m.repLimit != null || m.tiers.length > 0 || m.floor != null);

  // Switching between $ price and % off list converts what's set, market by market (against that market's list).
  const switchMode = (mode: 'price' | 'pct') => {
    if (mode === t.mode) return;
    setT((x) => {
      const conv = (code: string) => (v: number | null) => {
        const l = listIn(code);
        if (v == null || l == null || l <= 0 || mult) return v;
        return mode === 'pct' ? Math.max(0, Math.round((1 - v / l) * 1000) / 10) : Math.max(0, Math.round(l * (1 - v / 100) * 100) / 100);
      };
      const markets = Object.fromEntries(Object.entries(x.markets).map(([code, mk]) => {
        const c = conv(code);
        return [code, { repLimit: c(mk.repLimit), tiers: mk.tiers.map((y) => ({ ...y, down: c(y.down) })), floor: c(mk.floor) }];
      }));
      return { ...x, mode, markets };
    });
  };

  const save = async () => {
    setBusy(true);
    setErr(null);
    try {
      const res = await fetch(`/api/catalog/${encodeURIComponent(r.sku)}/thresholds`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ thresholds: t }) });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error ?? 'Could not save the thresholds');
      onSaved(body as PriceBookRow);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not save the thresholds');
    } finally {
      setBusy(false);
    }
  };

  const conds = CONDITION_DEFS.filter((d) => d.billing.includes(billingOf(r)));
  const setCond = (key: string, patch: Partial<ItemThresholds['conditions'][number]>) => setT((x) => ({ ...x, conditions: x.conditions.map((c) => (c.key === key ? { ...c, ...patch } : c)) }));

  return (
    <div>
      {/* Overview: the bands at a glance. */}
      <div className={box} style={{ marginTop: 0 }}>
        <p className={h4}>
          Approval thresholds · {MARKETS.find((x) => x.code === editMarket)?.name}
          {!canEdit && <span className="ml-auto normal-case tracking-normal font-semibold text-[#8A919C]">read-only</span>}
        </p>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[12px] text-[#6B7380]">
            List price <b className="text-[14px] text-teton-ink">{list != null ? money(list) : '—'}</b>
          </span>
          <SegGroup className={seg} thumbClass="bg-white shadow-sm rounded-[6px]" label="Thresholds as">
            <button type="button" role="radio" aria-checked={!pct} disabled={!canEdit} onClick={() => switchMode('price')} className={segBtn(!pct)}>
              {symbol} price
            </button>
            <button type="button" role="radio" aria-checked={pct} disabled={!canEdit} onClick={() => switchMode('pct')} className={segBtn(pct)}>
              % off list
            </button>
          </SegGroup>
        </div>
        {ruler ? (
          <div className="mt-2">
            <div className="relative h-3 overflow-hidden rounded-full bg-[#F6C9C7]">
              {steps.map((s, i) => {
                const left = Math.max(0, Math.min(100, toPos(s.at)));
                const right = i === 0 ? 100 : Math.max(0, Math.min(100, toPos(steps[i - 1].at)));
                return <span key={i} className="absolute inset-y-0 transition-all duration-300 motion-reduce:transition-none" style={{ left: `${left}%`, width: `${Math.max(0, right - left)}%`, background: s.tone }} />;
              })}
              {m.repLimit != null && <span className="absolute inset-y-0 bg-[#BFE6CD]" style={{ left: `${Math.min(100, toPos(m.repLimit))}%`, right: 0 }} />}
              {m.floor != null && <span className="absolute inset-y-0 left-0 bg-[#F6C9C7]" style={{ width: `${Math.max(0, Math.min(100, toPos(m.floor)))}%` }} />}
            </div>
            <div className="mt-1 flex justify-between text-[10.5px] text-[#8A919C]">
              <span>{pct ? '100% off' : money(0)}</span>
              <span>{pct ? 'list' : list != null ? money(list) : ''}</span>
            </div>
            <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-[#6B7380]">
              <span><i className="mr-1 inline-block h-2.5 w-2.5 rounded-[3px] bg-[#BFE6CD] align-[-1px]" />Rep can quote</span>
              {m.tiers.map((x, i) => (
                <span key={i}><i className="mr-1 inline-block h-2.5 w-2.5 rounded-[3px] align-[-1px]" style={{ background: TONES[i % TONES.length] }} />{roleName(x.role)}</span>
              ))}
              <span><i className="mr-1 inline-block h-2.5 w-2.5 rounded-[3px] bg-[#F6C9C7] align-[-1px]" />Can’t quote</span>
            </div>
          </div>
        ) : (
          <p className="mt-2 text-[12px] text-[#6B7380]">No thresholds yet: reps can quote any price (today’s checks below still apply).</p>
        )}
      </div>

      {/* Markets */}
      <div className={box}>
        <p className={h4}>Markets</p>
        <label className="flex items-start gap-2.5 text-[12.5px]">
          <input type="checkbox" className="mt-0.5 h-4 w-4 accent-[#15181d]" disabled={!canEdit} checked={t.sameEverywhere} onChange={(e) => setT((x) => ({ ...x, sameEverywhere: e.target.checked }))} />
          <span>
            <b>Same thresholds in every market</b>
            <span className="block text-[11.5px] text-[#6B7380]">{pct ? 'As % off each market’s list price.' : 'Set them as % off list to apply them to every market’s own price; as a price they apply to the US.'}</span>
          </span>
        </label>
        {!t.sameEverywhere && (
          <div className="mt-2 flex flex-wrap gap-1">
            {MARKETS.map((x) => (
              <button
                key={x.code}
                type="button"
                onClick={() => setMarket(x.code)}
                aria-pressed={market === x.code}
                className={`h-7 rounded-full border px-2.5 text-[11.5px] font-semibold transition-colors duration-200 ${market === x.code ? 'border-teton-ink bg-teton-ink text-white' : 'border-[#E2DED6] bg-white text-[#3C424C]'} ${t.markets[x.code] && x.code !== market ? 'ring-1 ring-[#6E5BD0]/40' : ''}`}
              >
                {x.code}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Tiers */}
      <div className={box}>
        <p className={h4}>
          Price tiers
          {canEdit && m.tiers.length < 6 && (
            <button type="button" onClick={() => setM({ tiers: [...m.tiers, { role: roles[Math.min(m.tiers.length, roles.length - 1)]?.id ?? '', down: null }] })} className="ml-auto text-[11.5px] font-semibold normal-case tracking-normal text-[#2F78C8] hover:underline">
              ＋ Add tier
            </button>
          )}
        </p>
        <Step tone="#BFE6CD" title={pct ? 'Rep can quote up to' : 'Rep can quote down to'}>
          <NumField label="Rep limit" value={m.repLimit} onChange={(v) => setM({ repLimit: v })} disabled={!canEdit} prefix={pct ? undefined : symbol} suffix={pct ? '% off' : undefined} />
          <span className="text-[11.5px] text-[#8A919C]">{other(m.repLimit)}{m.repLimit != null ? ' · no approval' : ''}</span>
        </Step>
        {m.tiers.map((x, i) => (
          <Step key={i} tone={TONES[i % TONES.length]} title="Below that, needs approval from">
            <select aria-label={`Tier ${i + 1} approver`} className={`${sel} w-[150px]`} disabled={!canEdit} value={x.role} onChange={(e) => setM({ tiers: m.tiers.map((y, j) => (j === i ? { ...y, role: e.target.value } : y)) })}>
              {roles.map((role) => (
                <option key={role.id} value={role.id}>
                  {role.name}
                </option>
              ))}
            </select>
            <span className="text-[12px] text-[#6B7380]">{pct ? 'up to' : 'down to'}</span>
            <NumField label={`Tier ${i + 1} lowest`} value={x.down} onChange={(v) => setM({ tiers: m.tiers.map((y, j) => (j === i ? { ...y, down: v } : y)) })} disabled={!canEdit} prefix={pct ? undefined : symbol} suffix={pct ? '% off' : undefined} />
            <span className="text-[11.5px] text-[#8A919C]">{other(x.down)}</span>
            {canEdit && (
              <button type="button" aria-label={`Remove tier ${i + 1}`} onClick={() => setM({ tiers: m.tiers.filter((_, j) => j !== i) })} className="ml-auto grid h-7 w-7 place-items-center rounded-md text-[#8A919C] hover:bg-[#F6F3EE] hover:text-[#B4232C]">
                ✕
              </button>
            )}
          </Step>
        ))}
        <Step tone="#F6C9C7" title={pct ? 'Hard floor: can’t go more than' : 'Hard floor: can’t be quoted below'}>
          <NumField label="Hard floor" value={m.floor} onChange={(v) => setM({ floor: v })} disabled={!canEdit} prefix={pct ? undefined : symbol} suffix={pct ? '% off' : undefined} />
          <span className="text-[11.5px] text-[#8A919C]">{other(m.floor)}</span>
        </Step>
        {problems.length > 0 && (
          <p className="mt-2 rounded-[8px] bg-[#FDEEEE] px-2.5 py-1.5 text-[11.5px] font-semibold text-[#B4232C]" role="alert">
            {problems[0]}
          </p>
        )}
        <p className="mt-2 text-[11.5px] text-[#6B7380]">Checked on the net price {r.pricingModel.startsWith('per_bed') ? 'per bed' : 'per unit'} after any discount, on each community.</p>
        <div className="mt-2 flex items-center justify-between gap-2 border-t border-dashed border-[#EFEAE2] pt-2 text-[11.5px] text-[#6B7380]">
          <span>Approvers: {roles.map((x) => `${x.name} (${x.userIds.length})`).join(' · ')}</span>
          {canEditAll && (
            <button type="button" onClick={() => setRolesOpen(true)} className="whitespace-nowrap font-semibold text-[#2F78C8] hover:underline">
              Approval roles…
            </button>
          )}
        </div>
      </div>

      {/* Conditions */}
      {conds.length > 0 && (
        <div className={box}>
          <p className={h4}>Also needs approval when</p>
          {conds.map((d) => {
            const c = t.conditions.find((x) => x.key === d.key)!;
            const unitField = (label: string, v: number | null, onCh: (n: number | null) => void, unit: string) =>
              unit === 'price' ? <NumField label={label} value={v} onChange={onCh} disabled={!canEdit || !c.on} prefix={symbol} /> : <NumField label={label} value={v} onChange={onCh} disabled={!canEdit || !c.on} suffix={unit} width="w-[64px]" />;
            return (
              <div key={d.key} className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-2.5 border-t border-[#F4F1EB] py-2 first-of-type:border-t-0">
                <button
                  type="button"
                  role="switch"
                  aria-checked={c.on}
                  aria-label={d.label}
                  disabled={!canEdit}
                  onClick={() => setCond(d.key, { on: !c.on })}
                  className={`relative mt-0.5 h-[18px] w-[30px] rounded-full transition-colors duration-200 disabled:opacity-60 ${c.on ? 'bg-teton-ink' : 'bg-[#D5D9DE]'}`}
                >
                  <span className={`absolute top-[2px] h-[14px] w-[14px] rounded-full bg-white transition-transform duration-200 motion-reduce:transition-none ${c.on ? 'translate-x-[14px]' : 'translate-x-[2px]'}`} style={{ left: 0 }} />
                </button>
                <div className={c.on ? '' : 'opacity-60'}>
                  <b className="text-[12.5px]">{d.label}</b>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[12px] text-[#6B7380]">
                    {d.key === 'volume' ? (
                      <>
                        From {unitField('Volume beds', c.value, (v) => setCond(d.key, { value: v }), 'beds')} reps can go {unitField('Volume extra %', c.extra ?? null, (v) => setCond(d.key, { extra: v }), '%')} further before approval
                      </>
                    ) : (
                      <>
                        {unitField(`${d.label} (value)`, c.value, (v) => setCond(d.key, { value: v }), d.unit)}
                        {d.key === 'smallDeal' && <span>and priced below list</span>}
                        <span>→</span>
                        <select aria-label={`${d.label} approver`} className={`${sel} w-[140px]`} disabled={!canEdit || !c.on} value={c.role} onChange={(e) => setCond(d.key, { role: e.target.value })}>
                          {roles.map((role) => (
                            <option key={role.id} value={role.id}>
                              {role.name}
                            </option>
                          ))}
                        </select>
                      </>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Note */}
      <div className={box}>
        <p className={h4}>Note for approvers</p>
        <textarea
          aria-label="Note for approvers"
          disabled={!canEdit}
          value={t.note}
          maxLength={500}
          rows={2}
          onChange={(e) => setT((x) => ({ ...x, note: e.target.value }))}
          placeholder={canEdit ? 'Anything an approver should check for this item' : 'No note'}
          className="w-full resize-none rounded-[8px] border border-[#D5D9DE] bg-white px-2.5 py-2 text-[12.5px] outline-none focus:border-[#2F78C8] disabled:bg-[#F7F5F0]"
        />
      </div>

      {canEdit && (
        <div className="sticky bottom-0 z-[2] -mx-[18px] mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#ECE8DF] bg-[#FBF8F3] px-[18px] py-2.5">
          <span className="text-[11.5px] text-[#6B7380]">{err ? <b className="text-[#B4232C]">{err}</b> : dirty ? 'Unsaved changes' : r.thresholds ? 'Saved · changes go in History' : 'Not set yet'}</span>
          <span className="flex gap-1.5">
            {r.thresholds && !dirty && (
              <button type="button" disabled={busy} onClick={() => window.confirm('Clear this item’s approval thresholds?') && void fetch(`/api/catalog/${encodeURIComponent(r.sku)}/thresholds`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ thresholds: null }) }).then(async (res) => res.ok && onSaved((await res.json()) as PriceBookRow))} className="h-8 rounded-[9px] px-2.5 text-[12px] font-semibold text-[#B4232C] hover:bg-[#FDEEEE]">
                Clear
              </button>
            )}
            <button type="button" disabled={!dirty || busy} onClick={() => (setT(saved), setErr(null))} className="h-8 rounded-[9px] border border-[#D5D9DE] bg-white px-3 text-[12px] font-semibold disabled:opacity-40">
              Reset
            </button>
            <button type="button" disabled={!dirty || busy || allProblems.length > 0} onClick={() => void save()} className="h-8 rounded-[9px] bg-teton-ink px-3 text-[12px] font-semibold text-white disabled:opacity-40">
              {busy ? 'Saving…' : 'Save'}
            </button>
          </span>
        </div>
      )}
      {rolesOpen && createPortal(<RolesDialog roles={roles} people={people} onClose={() => setRolesOpen(false)} onSaved={(x) => (setRoles(x), setRolesOpen(false))} />, document.body)}
    </div>
  );
}

function Step({ tone, title, children }: { tone: string; title: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[10px_minmax(0,1fr)] gap-x-2.5 border-t border-dashed border-[#EFEAE2] py-2 first-of-type:border-t-0 first-of-type:pt-0.5">
      <span className="mt-1 h-2.5 w-2.5 rounded-[3px]" style={{ background: tone }} />
      <div>
        <b className="text-[12.5px]">{title}</b>
        <div className="mt-1 flex flex-wrap items-center gap-1.5">{children}</div>
      </div>
    </div>
  );
}

/** Approval roles and who fills each one (every item's tiers point at these). */
function RolesDialog({ roles, people, onClose, onSaved }: { roles: ApprovalRole[]; people: Array<{ id: number; name: string }>; onClose: () => void; onSaved: (r: ApprovalRole[]) => void }) {
  const [list, setList] = useState<ApprovalRole[]>(roles.map((r) => ({ ...r, userIds: [...r.userIds] })));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', k);
    return () => document.removeEventListener('keydown', k);
  }, [onClose]);
  const save = async () => {
    setBusy(true);
    setErr(null);
    try {
      const res = await fetch('/api/catalog/approvers', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ roles: list }) });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error ?? 'Could not save the approval roles');
      onSaved(body.roles as ApprovalRole[]);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not save the approval roles');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="fixed inset-0 z-[90] flex items-end justify-center bg-[#15181d]/40 p-0 sm:items-center sm:p-6" role="dialog" aria-modal="true" aria-label="Approval roles" onClick={onClose}>
      <div className="drawer-in max-h-[90vh] w-full max-w-[560px] overflow-y-auto rounded-t-[16px] bg-white p-5 shadow-xl sm:rounded-[16px]" onClick={(e) => e.stopPropagation()} style={{ fontFamily: 'Inter, system-ui, sans-serif' }}>
        <h2 className="text-[17px] font-bold">Approval roles</h2>
        <p className="mt-0.5 text-[12.5px] text-[#6B7380]">The roles price tiers point to, and who can approve for each. Every item uses these.</p>
        <div className="mt-3 space-y-2.5">
          {list.map((r, i) => (
            <div key={r.id || i} className="rounded-[12px] border border-[#ECE8DF] p-3">
              <div className="flex items-center gap-2">
                <input aria-label="Role name" value={r.name} maxLength={60} onChange={(e) => setList((l) => l.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} className="h-8 min-w-0 flex-1 rounded-[8px] border border-[#D5D9DE] px-2 text-[13px] font-semibold outline-none focus:border-[#2F78C8]" />
                <button type="button" aria-label={`Remove ${r.name}`} onClick={() => setList((l) => l.filter((_, j) => j !== i))} className="grid h-8 w-8 place-items-center rounded-md text-[#8A919C] hover:bg-[#FDEEEE] hover:text-[#B4232C]">
                  ✕
                </button>
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {people.map((p) => {
                  const on = r.userIds.includes(p.id);
                  return (
                    <button key={p.id} type="button" aria-pressed={on} onClick={() => setList((l) => l.map((x, j) => (j === i ? { ...x, userIds: on ? x.userIds.filter((u) => u !== p.id) : [...x.userIds, p.id] } : x)))} className={`h-7 rounded-full border px-2.5 text-[11.5px] font-semibold transition-colors duration-200 ${on ? 'border-[#6E5BD0] bg-[#EFEAFC] text-[#4C3DA8]' : 'border-[#E2DED6] bg-white text-[#6B7380]'}`}>
                      {on ? '✓ ' : ''}
                      {p.name}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
        <button type="button" onClick={() => setList((l) => [...l, { id: '', name: 'New role', userIds: [] }])} className="mt-2 text-[12.5px] font-semibold text-[#2F78C8] hover:underline">
          ＋ Add role
        </button>
        {err && <p className="mt-2 rounded-[8px] bg-[#FDEEEE] px-2.5 py-1.5 text-[12px] font-semibold text-[#B4232C]" role="alert">{err}</p>}
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="h-9 rounded-[10px] border border-[#D5D9DE] bg-white px-3.5 text-[12.5px] font-semibold">
            Cancel
          </button>
          <button type="button" disabled={busy} onClick={() => void save()} className="h-9 rounded-[10px] bg-teton-ink px-3.5 text-[12.5px] font-semibold text-white disabled:opacity-50">
            {busy ? 'Saving…' : 'Save roles'}
          </button>
        </div>
      </div>
    </div>
  );
}
