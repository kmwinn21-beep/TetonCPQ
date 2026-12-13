'use client';

/**
 * Settings → Markets: the markets the price book knows, which ones deals can be priced in (Live), how many people and
 * deals are in each, and each market's format drawer: how it writes money (currency, symbol, separators, decimals,
 * rounding), the hand-entered monthly rate to USD (leaders' roll-ups and a new cost book only; never prices a deal) and
 * its ROI defaults (the money figures a new deal's business case starts from, in its currency).
 * A market goes Live from the price book, after its readiness check.
 */
import { useEffect, useMemo, useState } from 'react';
import { SegGroup } from '@/components/form/SegGroup';
import { convertRoi, ROI_FIELDS, US_ROI, type RoiDefaults, type RoiKey } from '@/lib/markets/roi';
import { formatMoney, US_MONEY, ROUND_STEPS, SEPARATORS, separatorKey, symbolWithSpacing, type MoneyFormat, type SeparatorKey } from '@/lib/money';
import type { MarketRow, MarketRate } from '@/lib/data/markets';

const Code = ({ code, on }: { code: string; on?: boolean }) => (
  <span className={`inline-grid place-items-center min-w-[30px] h-[22px] px-1.5 rounded-md border text-[10.5px] font-extrabold tracking-wide ${on ? 'bg-teton-ink text-white border-teton-ink' : 'bg-white border-[#D9D4CA] text-teton-ink'}`}>{code}</span>
);

const Status = ({ live }: { live: boolean }) =>
  live ? (
    <span className="inline-block whitespace-nowrap rounded-md px-2 py-0.5 text-[11px] font-bold bg-[#E6F4EC] text-[#1E7A4C]">Live</span>
  ) : (
    <span className="inline-block whitespace-nowrap rounded-md px-2 py-0.5 text-[11px] font-bold bg-[#ECEEF1] text-[#4A5563]">Reference only</span>
  );

const shortDate = (iso: string | null) => {
  if (!iso) return '';
  const d = new Date(iso.includes('T') ? iso : `${iso.replace(' ', 'T')}Z`);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
};

export function MarketsSettings({ markets: initial, openMarket = null }: { markets: MarketRow[]; /** From the price book's readiness check (?market=). */ openMarket?: string | null }) {
  const [markets, setMarkets] = useState(initial);
  const [open, setOpen] = useState<string | null>(initial.some((m) => m.code === openMarket) ? openMarket : null);
  const [leaving, setLeaving] = useState(false);
  const live = markets.filter((m) => m.status === 'live');
  const sel = markets.find((m) => m.code === open) ?? null;
  const close = () => {
    setLeaving(true);
    window.setTimeout(() => {
      setOpen(null);
      setLeaving(false);
    }, 200);
  };

  return (
    <div className="pb-24">
      <div className="mb-4">
        <h1 className="text-2xl font-semibold">Markets</h1>
        <p className="text-sm text-teton-ui-gray max-w-3xl">
          Every deal belongs to one market and is priced in its currency, from that market’s own prices. Deals can only be priced in a <b className="text-teton-ink font-semibold">Live</b> market; a market goes Live from the price book once its readiness check is clear. Open a market to set how it writes money, its monthly rate to USD and the ROI figures its deals start from.
        </p>
      </div>

      <div className="card p-0 overflow-x-auto">
        <table className="m-stack w-full text-sm sm:min-w-[760px]">
          <thead className="bg-teton-almost-white text-left text-xs text-teton-dark-gray">
            <tr>
              <th className="px-4 py-2.5 font-medium">Market</th>
              <th className="px-4 py-2.5 font-medium">Currency</th>
              <th className="px-4 py-2.5 font-medium">Prices show as</th>
              <th className="px-4 py-2.5 font-medium">Rate to USD</th>
              <th className="px-4 py-2.5 font-medium text-right">People</th>
              <th className="px-4 py-2.5 font-medium text-right">Deals</th>
              <th className="px-4 py-2.5 font-medium">Status</th>
            </tr>
          </thead>
          <tbody>
            {markets.map((m) => (
              <tr key={m.code} className="border-t border-teton-off-white cursor-pointer hover:bg-[#FBFAF7] transition-colors duration-150" onClick={() => setOpen(m.code)}>
                <td className="px-4 py-3">
                  <button type="button" className="inline-flex items-center gap-2.5 font-medium text-left" onClick={(e) => (e.stopPropagation(), setOpen(m.code))} aria-label={`${m.name}: format and rate`}>
                    <Code code={m.code} on={m.status === 'live'} />
                    {m.name}
                  </button>
                </td>
                <td className="px-4 py-3">
                  <span className="sm:hidden text-[11px] text-teton-ui-gray block">Currency</span>
                  {m.currency}
                </td>
                <td className="px-4 py-3 tabular-nums whitespace-nowrap">
                  <span className="sm:hidden text-[11px] text-teton-ui-gray block">Prices show as</span>
                  {formatMoney(m.money, 1450.5, { cents: true })}
                </td>
                <td className="px-4 py-3 tabular-nums whitespace-nowrap">
                  <span className="sm:hidden text-[11px] text-teton-ui-gray block">Rate to USD</span>
                  {m.code === 'US' ? <span className="text-teton-ui-gray">—</span> : m.usdRate ? `1 USD = ${m.usdRate} ${m.currency}` : <span className="text-[#B4541E]">Not set</span>}
                </td>
                <td className="px-4 py-3 sm:text-right tabular-nums">
                  <span className="sm:hidden text-[11px] text-teton-ui-gray block">People (home)</span>
                  {m.people}
                </td>
                <td className="px-4 py-3 sm:text-right tabular-nums">
                  <span className="sm:hidden text-[11px] text-teton-ui-gray block">Deals</span>
                  {m.deals}
                </td>
                <td className="px-4 py-3">
                  <Status live={m.status === 'live'} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-[12.5px] text-teton-ui-gray max-w-3xl">
        {live.length === 1 ? `${live[0].name} is the only live market.` : `${live.length} live markets: ${live.map((m) => m.name).join(', ')}.`} To make another market Live, open it in the price book’s market list.
      </p>

      {sel && <FormatDrawer key={sel.code} market={sel} leaving={leaving} onClose={close} onSaved={setMarkets} />}
    </div>
  );
}

function FormatDrawer({ market: m, leaving, onClose, onSaved }: { market: MarketRow; leaving: boolean; onClose: () => void; onSaved: (all: MarketRow[]) => void }) {
  const [currency, setCurrency] = useState(m.currency);
  const [symbol, setSymbol] = useState(m.symbol.replace(/[\s ]/g, ''));
  const [after, setAfter] = useState(m.after);
  const [sep, setSep] = useState<SeparatorKey>(separatorKey(m.money));
  const [minor, setMinor] = useState<0 | 2>(m.money.minor);
  const [round, setRound] = useState<number | null>(m.money.round ?? null);
  const [rate, setRate] = useState(m.usdRate == null ? '' : String(m.usdRate));
  const [rates, setRates] = useState<MarketRate[]>([]);
  const [busy, setBusy] = useState<'format' | 'rate' | 'roi' | null>(null);
  const roiText = (r: RoiDefaults | null) => Object.fromEntries(ROI_FIELDS.map((f) => [f.key, r ? String(r[f.key]) : ''])) as Record<RoiKey, string>;
  const [roi, setRoi] = useState(roiText(m.roi));
  const roiDirty = ROI_FIELDS.some((f) => roi[f.key] !== roiText(m.roi)[f.key]);
  const roiFull = ROI_FIELDS.every((f) => roi[f.key] !== '');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (m.code === 'US') return;
    fetch(`/api/markets/${m.code}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((b) => b && setRates(b.rates ?? []))
      .catch(() => {});
  }, [m.code]);

  // The format as it would be saved, for the previews.
  const preview: MoneyFormat = useMemo(() => {
    const keepSpacing = symbol === m.symbol.replace(/[\s ]/g, '') && after === m.after;
    return { ...m.money, currency, symbol: keepSpacing ? m.symbol : symbolWithSpacing(symbol || '?', after), after, group: SEPARATORS[sep].group, decimal: SEPARATORS[sep].decimal, minor, ...(round ? { round } : { round: undefined }) };
  }, [m, currency, symbol, after, sep, minor, round]);

  const dirty = currency !== m.currency || symbol !== m.symbol.replace(/[\s ]/g, '') || after !== m.after || sep !== separatorKey(m.money) || minor !== m.money.minor || (round ?? null) !== (m.money.round ?? null);

  const send = async (url: string, method: string, body: unknown, what: 'format' | 'rate' | 'roi') => {
    setBusy(what);
    setMsg(null);
    try {
      const res = await fetch(url, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      const b = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(b.error ?? 'Could not save');
      onSaved(b.markets as MarketRow[]);
      if (what === 'rate') {
        setRates(b.rates ?? []);
        setMsg({ ok: true, text: b.startedCostBook ? `Rate saved. ${m.name}’s cost book was started from the US one at this rate; check it in the price book’s Cost book tab.` : 'Rate saved.' });
      } else if (what === 'roi') setMsg({ ok: true, text: `ROI defaults saved. New ${m.name} deals start from them.` });
      else setMsg({ ok: true, text: 'Format saved. Every deal in this market now reads this way.' });
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : 'Could not save' });
    } finally {
      setBusy(null);
    }
  };

  const seg = (on: boolean) => `relative z-[1] px-3 py-1.5 text-[12.5px] rounded-[8px] transition-colors duration-200 ${on ? 'font-semibold text-teton-ink' : 'text-[#5A6270]'}`;
  const label = 'block text-[11px] font-bold uppercase tracking-[.08em] text-[#6B7380] mb-1.5';
  const input = 'h-10 w-full rounded-[10px] border border-[#DAD5CB] bg-white px-3 text-[14px] focus:outline-none focus:border-teton-ink';

  return (
    <div className="fixed inset-0 z-[60]" role="dialog" aria-modal="true" aria-label={`${m.name}: format`}>
      <div className={`absolute inset-0 bg-[#1C1F24]/20 transition-opacity duration-200 motion-reduce:transition-none ${leaving ? 'opacity-0' : 'opacity-100'}`} onClick={onClose} />
      <div className={`absolute right-0 top-0 h-full w-[460px] max-w-full bg-white border-l border-[#ECE8DF] shadow-xl flex flex-col ${leaving ? 'drawer-out' : 'drawer-in'}`}>
        <div className="px-5 pt-4 pb-3 border-b border-[#F1EEE7] flex items-start gap-3">
          <Code code={m.code} on={m.status === 'live'} />
          <span className="min-w-0 flex-1">
            <span className="block text-[17px] font-bold leading-tight">{m.name}</span>
            <span className="mt-1 block"><Status live={m.status === 'live'} /></span>
          </span>
          <button type="button" onClick={onClose} className="h-9 w-9 -mr-1 grid place-items-center rounded-full text-[#5A6270] hover:bg-[#F3F1EC]" aria-label="Close">
            ✕
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className={label}>Currency</span>
              <input className={`${input} uppercase`} value={currency} maxLength={3} onChange={(e) => setCurrency(e.target.value.toUpperCase().replace(/[^A-Z]/g, ''))} aria-label="Currency code" />
            </label>
            <label className="block">
              <span className={label}>Symbol</span>
              <input className={input} value={symbol} maxLength={5} onChange={(e) => setSymbol(e.target.value.replace(/\s/g, ''))} aria-label="Symbol" />
            </label>
          </div>
          <div>
            <span className={label}>Symbol goes</span>
            <SegGroup className="relative inline-flex rounded-[10px] bg-[#F1EEE8] p-[3px] gap-0.5" thumbClass="bg-white shadow-sm rounded-[8px]" label="Symbol position">
              <button type="button" role="radio" aria-checked={!after} className={seg(!after)} onClick={() => setAfter(false)}>Before</button>
              <button type="button" role="radio" aria-checked={after} className={seg(after)} onClick={() => setAfter(true)}>After</button>
            </SegGroup>
          </div>
          <label className="block">
            <span className={label}>Thousands / decimal</span>
            <select className={input} value={sep} onChange={(e) => setSep(e.target.value as SeparatorKey)}>
              {(Object.keys(SEPARATORS) as SeparatorKey[]).map((k) => (
                <option key={k} value={k}>
                  {{ 'comma-dot': 'Comma and point', 'dot-comma': 'Point and comma', 'space-comma': 'Space and comma', 'apos-dot': 'Apostrophe and point' }[k]} ({SEPARATORS[k].example.replace(/ /g, ' ')})
                </option>
              ))}
            </select>
          </label>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <span className={label}>Decimals</span>
              <SegGroup className="relative inline-flex rounded-[10px] bg-[#F1EEE8] p-[3px] gap-0.5" thumbClass="bg-white shadow-sm rounded-[8px]" label="Decimals">
                <button type="button" role="radio" aria-checked={minor === 0} className={seg(minor === 0)} onClick={() => setMinor(0)}>None</button>
                <button type="button" role="radio" aria-checked={minor === 2} className={seg(minor === 2)} onClick={() => setMinor(2)}>2</button>
              </SegGroup>
              <span className="mt-1 block text-[11.5px] text-[#6B7380]">{minor === 0 ? 'No decimals anywhere.' : 'Prices can show cents; totals are whole.'}</span>
            </div>
            <label className="block">
              <span className={label}>Round prices to</span>
              <select className={input} value={round == null ? '' : String(round)} onChange={(e) => setRound(e.target.value ? Number(e.target.value) : null)} disabled={minor === 0}>
                <option value="">No rounding</option>
                {ROUND_STEPS.map((r) => (
                  <option key={r} value={r}>
                    Nearest {r.toFixed(2)}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="rounded-[12px] bg-[#FAF8F4] border border-[#F0ECE4] px-3.5 py-2.5 text-[12.5px] text-[#5A6270]">
            <b className="text-teton-ink font-semibold">Dates</b> stay in English month names (1 Mar 2027), since proposals are in English.
          </div>

          <div className="rounded-[12px] border border-[#ECE8DF]">
            <div className="px-3.5 py-2 border-b border-[#F1EEE7] text-[11px] font-bold uppercase tracking-[.08em] text-[#6B7380]">Shows as</div>
            {[
              ['Price', formatMoney(preview, 1450)],
              ['Monthly per bed', `${formatMoney(preview, 1250)} / bed / month`],
              ['Total, 3 years', formatMoney(preview, 4815000)],
              ['Small number', formatMoney(preview, 12.53, { cents: true })],
            ].map(([k, v]) => (
              <div key={k} className="flex items-center justify-between gap-3 px-3.5 py-2 border-b last:border-b-0 border-[#F6F3EE] text-[13px]">
                <span className="text-[#5A6270]">{k}</span>
                <span className="font-semibold tabular-nums whitespace-nowrap">{v}</span>
              </div>
            ))}
          </div>

          <div className="flex justify-end">
            <button type="button" disabled={!dirty || busy != null || currency.length !== 3 || !symbol} onClick={() => send(`/api/markets/${m.code}`, 'PATCH', { currency, symbol, after, separators: sep, minor, round }, 'format')} className="h-10 px-4 rounded-full bg-teton-ink text-white text-[13px] font-semibold disabled:opacity-40 transition-opacity duration-150">
              {busy === 'format' ? 'Saving…' : 'Save format'}
            </button>
          </div>

          {m.code !== 'US' && (
            <div className="pt-3 border-t border-[#F1EEE7]">
              <span className={label}>Rate to USD (only for roll-ups and starting a cost book)</span>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[14px] whitespace-nowrap">1 USD =</span>
                <input className={`${input} w-[120px] tabular-nums`} inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value.replace(/[^\d.,]/g, ''))} aria-label={`${m.currency} per US dollar`} />
                <span className="text-[14px]">{m.currency}</span>
                <button type="button" disabled={!rate || busy != null || rate === String(m.usdRate ?? '')} onClick={() => send(`/api/markets/${m.code}/rate`, 'POST', { rate }, 'rate')} className="h-10 px-4 rounded-full border border-[#DAD5CB] text-[13px] font-semibold disabled:opacity-40 transition-opacity duration-150">
                  {busy === 'rate' ? 'Saving…' : 'Save rate'}
                </button>
              </div>
              <p className="mt-1.5 text-[12px] text-[#6B7380]">
                {m.usdRate ? `Set ${shortDate(m.rateSetAt)}. ` : ''}Entered by hand each month to match finance. Never used to price a deal.
              </p>
              {rates.length > 1 && (
                <ul className="mt-2 text-[12px] text-[#6B7380] space-y-0.5">
                  {rates.slice(1, 6).map((r, i) => (
                    <li key={i} className="tabular-nums">
                      {shortDate(r.at)}: 1 USD = {r.rate} {m.currency}
                      {r.by ? ` · ${r.by}` : ''}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {m.code !== 'US' && (
            <div className="pt-3 border-t border-[#F1EEE7]">
              <span className={label}>ROI defaults</span>
              <p className="text-[12.5px] text-[#5A6270] mb-2.5">
                Where a new {m.name} deal’s business case starts, in {m.currency}. Reps can still change them on a deal. Rates and ratios (occupancy, falls, staffing) are the same everywhere.
              </p>
              <div className="rounded-[12px] border border-[#ECE8DF] divide-y divide-[#F6F3EE]">
                {ROI_FIELDS.map((f) => (
                  <label key={f.key} className="flex flex-wrap sm:flex-nowrap items-center gap-x-3 gap-y-1 px-3.5 py-2">
                    <span className="basis-full sm:basis-auto min-w-0 flex-1 text-[13px]">
                      <span className="block font-medium">{f.label}</span>
                      <span className="block text-[11.5px] text-[#8A919C] tabular-nums">US: {formatMoney(US_MONEY, US_ROI[f.key])}{f.unit ? ` ${f.unit}` : ''}</span>
                    </span>
                    <span className="ml-auto flex items-center gap-1.5">
                      <input className={`${input} w-[120px] text-right tabular-nums`} inputMode="decimal" value={roi[f.key]} onChange={(e) => setRoi({ ...roi, [f.key]: e.target.value.replace(/[^\d.,]/g, '') })} aria-label={`${f.label} (${m.currency})`} />
                      <span className="w-9 text-[12.5px] text-[#6B7380]">{m.currency}</span>
                    </span>
                  </label>
                ))}
              </div>
              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                {m.usdRate ? (
                  <button type="button" className="text-[12.5px] font-semibold text-[#2F78C8] hover:underline" onClick={() => setRoi(roiText(convertRoi(m.usdRate as number)))}>
                    Fill from the US at 1 USD = {m.usdRate} {m.currency}
                  </button>
                ) : (
                  <span className="text-[12px] text-[#6B7380]">Set the rate to USD to fill these from the US figures.</span>
                )}
                <button type="button" disabled={!roiDirty || !roiFull || busy != null} onClick={() => send(`/api/markets/${m.code}/roi`, 'POST', { roi }, 'roi')} className="h-10 px-4 rounded-full bg-teton-ink text-white text-[13px] font-semibold disabled:opacity-40 transition-opacity duration-150">
                  {busy === 'roi' ? 'Saving…' : 'Save ROI defaults'}
                </button>
              </div>
              <p className="mt-1.5 text-[12px] text-[#6B7380]">
                {m.roi ? `Set ${shortDate(m.roiSetAt)}. Existing deals keep their figures.` : `Not set yet: ${m.name} deals start from the US figures.`}
              </p>
            </div>
          )}

          {msg && <p className={`text-[12.5px] ${msg.ok ? 'text-[#1E7A4C]' : 'text-[#8E3524]'}`} role="status">{msg.text}</p>}
        </div>
      </div>
    </div>
  );
}
