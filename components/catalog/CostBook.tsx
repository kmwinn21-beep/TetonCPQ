'use client';

/**
 * The cost book (price book → Cost book): what it costs Teton to deliver. Internal: used only by the deal margin on
 * each deal's results, never shown to customers. Edits go into a draft; publishing puts the draft into effect as the
 * next version. Values can be imported from the pricing workbook's "Cost analysis" sheet.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { SegGroup } from '@/components/form/SegGroup';
import { SwipeSheet, usePhone } from '@/components/form/SwipeSheet';
import { Collapse } from '@/components/form/fields';
import type { CostBookState } from '@/lib/data/costBook';
import type { MarketRow } from '@/lib/data/markets';
import { US_MONEY, symbolOnly, type MoneyFormat } from '@/lib/money';
import { COST_DEF, COST_DEFS, COST_GROUPS, COST_KEYS, COST_SOURCES, emptyCostInputs, formatCost, missingCosts, normalizeCostInputs, sourceCounts, type CostInput, type CostInputs, type CostKey, type CostSource } from '@/lib/margin/costBook';

export const SOURCE_CHIP: Record<CostSource, string> = {
  measured: 'bg-[#E3F4EA] text-[#23774A]',
  partner: 'bg-[#E9F0FC] text-[#2F78C8]',
  derived: 'bg-[#EFEAFC] text-[#6E5BD0]',
  assumption: 'bg-[#FDF1DC] text-[#8A5A00]',
};
const SOURCE_BAR: Record<CostSource, string> = { measured: '#2f9e62', partner: '#2F78C8', derived: '#6E5BD0', assumption: '#E2A23B' };
const sourceLabel = (s: CostSource) => COST_SOURCES.find(([k]) => k === s)![1];
export const SourceChip = ({ s }: { s: CostSource }) => <span className={`inline-block rounded-full px-2 py-px text-[10.5px] font-bold whitespace-nowrap ${SOURCE_CHIP[s]}`}>{sourceLabel(s)}</span>;

const day = (iso: string) => {
  const d = new Date(/Z|[+-]\d\d:?\d\d$/.test(iso) ? iso : iso.replace(' ', 'T') + 'Z');
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
};
const same = (a: CostInput, b: CostInput) => a.value === b.value && a.source === b.source && a.basis === b.basis;

async function call(url: string, init?: RequestInit): Promise<CostBookState> {
  const r = await fetch(url, init);
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'Something went wrong');
  return j as CostBookState;
}

export function CostBook({ initial, canEdit, markets = [], market = 'US', onMarket }: { initial: CostBookState; canEdit: boolean; /** One cost book per market, in its currency. */ markets?: MarketRow[]; market?: string; onMarket?: (code: string) => void }) {
  const phone = usePhone();
  const [state, setState] = useState(initial);
  const mRow = markets.find((x) => x.code === market);
  const mf: MoneyFormat = mRow?.money ?? US_MONEY;
  const usRate = markets.find((x) => x.code === market)?.usdRate ?? null;
  // The US book is the one a market's book starts from (the page always loads it first).
  const usLive = initial.market !== 'US' || !!initial.live || (state.market === 'US' && !!state.live);
  const q2 = market === 'US' ? '' : `?market=${market}`;
  const [loading, setLoading] = useState(false);
  // Another market's book: load it (the US one came with the page).
  useEffect(() => {
    if (state.market === market) return;
    let on = true;
    setLoading(true);
    setMsg(null);
    setSel(null);
    call(`/api/cost-book${q2}`)
      .then((s) => on && setState(s))
      .catch((e: Error) => on && setMsg({ ok: false, text: e.message }))
      .finally(() => on && setLoading(false));
    return () => {
      on = false;
    };
  }, [market]); // eslint-disable-line react-hooks/exhaustive-deps
  const live = state.live?.inputs ?? emptyCostInputs();
  const inputs: CostInputs = state.draft?.inputs ?? live;
  const [filter, setFilter] = useState<'all' | CostSource>('all');
  const [q, setQ] = useState('');
  const [sel, setSel] = useState<CostKey | null>(null);
  const [shown, setShown] = useState<CostKey | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [note, setNote] = useState('');
  const file = useRef<HTMLInputElement>(null);

  // The drawer keeps showing the last input while it slides away.
  useEffect(() => {
    if (sel) {
      setShown(sel);
      setLeaving(false);
      return;
    }
    if (!shown) return;
    setLeaving(true);
    const t = setTimeout(() => (setShown(null), setLeaving(false)), 200);
    return () => clearTimeout(t);
  }, [sel]); // eslint-disable-line react-hooks/exhaustive-deps

  const counts = sourceCounts(inputs);
  const missing = missingCosts(inputs);
  const changed = state.draft ? COST_KEYS.filter((k) => !same(inputs[k], live[k])) : [];
  const updated = useMemo(() => {
    const m = new Map<CostKey, string>();
    for (const v of [...state.history].reverse()) for (const k of v.changed as CostKey[]) m.set(k, day(v.publishedAt));
    // First version: everything entered then.
    const first = state.history[state.history.length - 1];
    if (first) for (const k of COST_KEYS) if (!m.has(k)) m.set(k, day(first.publishedAt));
    return m;
  }, [state.history]);

  const run = async (f: () => Promise<CostBookState>, ok?: string) => {
    setBusy(true);
    setMsg(null);
    try {
      setState(await f());
      if (ok) setMsg({ ok: true, text: ok });
      return true;
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
      return false;
    } finally {
      setBusy(false);
    }
  };
  const saveDraft = (next: CostInputs, ok?: string) => run(() => call('/api/cost-book', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ inputs: next, market }) }), ok);

  const importFile = async (f: File) => {
    setBusy(true);
    setMsg(null);
    try {
      const fd = new FormData();
      fd.append('file', f);
      const r = await fetch('/api/cost-book/import', { method: 'POST', body: fd });
      const j = (await r.json().catch(() => ({}))) as { inputs?: Partial<CostInputs>; found?: CostKey[]; missing?: CostKey[]; error?: string };
      if (!r.ok) throw new Error(j.error || 'That workbook couldn’t be read');
      if (!j.found?.length) throw new Error('No cost inputs found on the “Cost analysis” sheet');
      setBusy(false);
      const next = normalizeCostInputs({ ...inputs, ...j.inputs });
      const miss = j.missing?.length ? ` Not found: ${j.missing.map((k) => COST_DEF[k].label).join(', ')}.` : '';
      await saveDraft(next, `Imported ${j.found.length} of ${COST_KEYS.length} inputs into the draft. Review them, then publish.${miss}`);
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
      setBusy(false);
    }
  };

  const term = q.trim().toLowerCase();
  const visible = (k: CostKey) => (filter === 'all' || inputs[k].source === filter) && (!term || `${COST_DEF[k].label} ${inputs[k].basis}`.toLowerCase().includes(term));
  const chip = (on: boolean) => `relative z-[1] h-[26px] px-2.5 rounded-full text-[11.5px] font-semibold whitespace-nowrap transition-colors duration-200 ${on ? 'text-white' : 'text-[#5A6270]'}`;
  const btn = 'h-9 px-3 rounded-[10px] border border-[#D5D9DE] bg-white text-[12.5px] font-semibold hover:bg-teton-almost-white disabled:opacity-50 whitespace-nowrap';
  const dark = 'h-9 px-3 rounded-[10px] bg-teton-ink text-white text-[12.5px] font-semibold disabled:opacity-50 whitespace-nowrap';

  const versionLine = state.live ? (
    <>
      <b>v{state.live.versionNo}</b>, in effect since {day(state.live.publishedAt)}
      {state.live.publishedBy ? `, published by ${state.live.publishedBy}` : ''}.
    </>
  ) : (
    <>Not set up yet: no deal shows a margin until the first version is published.</>
  );

  const detail = shown && (
    <CostDetail
      key={shown + (state.draft?.updatedAt ?? '') + (state.live?.versionNo ?? 0)}
      k={shown}
      input={inputs[shown]}
      liveInput={live[shown]}
      history={state.history.filter((v) => (v.changed as CostKey[]).includes(shown))}
      canEdit={canEdit}
      busy={busy}
      mf={mf}
      bare={phone}
      onClose={() => setSel(null)}
      onSave={async (v) => {
        if (await saveDraft({ ...inputs, [shown]: v }, `${COST_DEF[shown].label} saved to the draft.`)) setSel(null);
      }}
    />
  );

  return (
    <div className="flex-1 min-h-0 flex">
      <div className="flex-1 min-w-0 overflow-y-auto px-4 lg:px-6 pt-5 pb-12">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-[22px] font-bold leading-tight">
              Cost book
              <span className="ml-2 inline-flex items-center gap-1.5 rounded-full bg-[#FFF4D6] px-2.5 py-0.5 align-[4px] text-[11px] font-bold text-[#8A5A00]">🔒 Internal · never shown to customers</span>
            </h2>
            <p className="mt-1 text-[13px] text-[#6B7380]">
              What it costs Teton to deliver{markets.length > 1 ? `, in ${mRow?.name ?? market} (${mf.currency})` : ''}. Used only for the internal deal margin on each deal’s results{market === 'US' ? '' : ` in ${mRow?.name ?? market}`}. {versionLine}
            </p>
          </div>
          {markets.length > 1 && onMarket && (
            <label className="flex items-center gap-2 text-[12.5px] font-semibold text-[#5A6270]">
              Market
              <select value={market} onChange={(e) => onMarket(e.target.value)} disabled={busy} aria-label="Cost book market" className="h-9 rounded-[10px] border border-[#D5D9DE] bg-white px-2 text-[13px] font-semibold text-teton-ink">
                {markets.map((x) => (
                  <option key={x.code} value={x.code}>
                    {x.code} · {x.name} ({x.currency})
                  </option>
                ))}
              </select>
            </label>
          )}
          {canEdit && (
            <div className="flex flex-wrap gap-2">
              <input ref={file} type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" className="hidden" onChange={(e) => (e.target.files?.[0] && importFile(e.target.files[0]), (e.target.value = ''))} />
              <button type="button" className={btn} disabled={busy} onClick={() => file.current?.click()}>
                ⤒ Import from Excel
              </button>
              {state.draft && (
                <button type="button" className={btn} disabled={busy} onClick={() => confirm('Throw away the draft changes?') && run(() => call(`/api/cost-book${q2}`, { method: 'DELETE' }), 'Draft discarded.')}>
                  Discard draft
                </button>
              )}
              <button type="button" className={dark} disabled={busy || !state.draft} onClick={() => setPublishing((p) => !p)}>
                Publish v{(state.live?.versionNo ?? 0) + 1}
              </button>
            </div>
          )}
        </div>

        <Collapse open={publishing && !!state.draft}>
          <div className="mt-3 flex flex-wrap items-center gap-2 rounded-[12px] border border-[#ECE8DF] bg-white p-3">
            <span className="text-[12.5px] text-[#6B7380]">
              {changed.length} {changed.length === 1 ? 'change' : 'changes'}. Every deal’s margin uses the new version once it’s published; proposals and prices don’t change.
            </span>
            <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} placeholder="What changed (optional)" className="h-9 min-w-0 flex-1 rounded-[10px] border border-[#E4E0D6] px-3 text-[13px] sm:min-w-[220px]" />
            <button type="button" className={dark} disabled={busy} onClick={async () => (await run(() => call('/api/cost-book/publish', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ note, market }) }), 'Published.')) && (setPublishing(false), setNote(''))}>
              Publish
            </button>
          </div>
        </Collapse>

        {loading && <p className="mt-3 text-[12.5px] text-[#8A919C]">Loading {mRow?.name ?? market}’s cost book…</p>}
        <Collapse open={!loading && market !== 'US' && !state.live && !state.draft}>
          <div className="mt-3 flex flex-wrap items-center gap-3 rounded-[12px] border border-[#ECE8DF] bg-white px-4 py-3">
            <span className="min-w-0 flex-1 text-[12.5px] text-[#4E5562]">
              <b>{mRow?.name ?? market} has no cost book yet.</b> Deals there show no margin until it has one.{' '}
              {!usLive ? 'Publish the US cost book first to start from it, or enter each input here.' : usRate ? `Start from the US cost book: money inputs are converted at 1 USD = ${usRate} ${mf.currency}, the rest are copied, and the draft is marked to check.` : `Set ${mRow?.name ?? market}’s rate to USD in Settings → Markets to start from the US cost book, or enter each input.`}
            </span>
            {canEdit && usRate && usLive && (
              <button type="button" className={dark} disabled={busy} onClick={() => run(() => call('/api/cost-book/start', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ market }) }), 'Started from the US cost book. Check the converted values, then publish.')}>
                Start from the US cost book
              </button>
            )}
          </div>
        </Collapse>
        {state.converted && !state.live && (
          <p className="mt-3 rounded-[10px] border border-[#F5D9A8] bg-[#FFF6E5] px-3 py-2 text-[12.5px] text-[#7A4B00]">
            ⚠ <b>Converted, check these.</b> Started from the US cost book at 1 USD = {state.converted.rate} {mf.currency} on {day(state.converted.at)}. Costs abroad aren’t US costs times a rate: check each money input (installers, shipping, support) before publishing.
          </p>
        )}
        {state.draft && (
          <p className="mt-3 rounded-[10px] border border-[#CFE0F7] bg-[#F3F8FE] px-3 py-2 text-[12.5px] text-[#2F5E99]">
            <b>Draft</b> · {changed.length} {changed.length === 1 ? 'change' : 'changes'} not in effect yet
            {state.draft.updatedBy ? ` · last edited by ${state.draft.updatedBy}` : ''}
            {state.draft.updatedAt ? `, ${day(state.draft.updatedAt)}` : ''}.
          </p>
        )}
        {msg && <p className={`mt-3 rounded-[10px] px-3 py-2 text-[12.5px] ${msg.ok ? 'bg-[#E9F6EF] text-[#23774A]' : 'bg-[#FDECEA] text-[#B4232C]'}`}>{msg.text}</p>}

        {/* Where the numbers come from */}
        <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-[1.3fr_repeat(4,minmax(0,1fr))]">
          <div className="col-span-2 rounded-[12px] border border-[#ECE8DF] bg-white px-3.5 py-2.5 sm:col-span-1">
            <p className="text-[11.5px] text-[#6B7380]">Where the numbers come from</p>
            <b className="mt-0.5 block text-[20px]">
              {COST_KEYS.length - missing.length} of {COST_KEYS.length} inputs
            </b>
            <div className="mt-2 flex h-2 gap-0.5 overflow-hidden rounded-full bg-[#F1EEE8]">
              {COST_SOURCES.map(([s]) => (counts[s] ? <i key={s} style={{ flex: counts[s], background: SOURCE_BAR[s] }} /> : null))}
            </div>
          </div>
          {COST_SOURCES.map(([s]) => (
            <button key={s} type="button" onClick={() => setFilter((f) => (f === s ? 'all' : s))} className={`rounded-[12px] border px-3.5 py-2.5 text-left transition-colors duration-200 ${s === 'assumption' ? 'border-[#F5D9A8] bg-[#FFFBF1]' : 'border-[#ECE8DF] bg-white'} ${filter === s ? 'ring-2 ring-teton-ink/70' : ''}`}>
              <p className="text-[11.5px] text-[#6B7380]">
                <SourceChip s={s} />
                {s === 'assumption' && ' to firm up'}
              </p>
              <b className="mt-0.5 block text-[20px]">{counts[s]}</b>
            </button>
          ))}
        </div>
        {missing.length > 0 && (
          <p className="mt-3 rounded-[10px] border border-[#F5D9A8] bg-[#FFF6E5] px-3 py-2 text-[12.5px] text-[#7A4B00]">
            ⚠ {missing.length} {missing.length === 1 ? 'input has' : 'inputs have'} no value yet. Deal margins need all {COST_KEYS.length}.{canEdit ? ' Import them from the pricing workbook, or enter each one.' : ''}
          </p>
        )}

        <div className="mt-4 mb-3 flex flex-wrap items-center gap-2">
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search cost inputs…" className="h-9 w-full rounded-[10px] border border-[#E4E0D6] bg-white px-3 text-[13px] sm:w-[300px]" />
          <SegGroup className="relative inline-flex flex-wrap gap-1" thumbClass="bg-teton-ink rounded-full" label="Source">
            {([['all', 'All'], ...COST_SOURCES] as Array<['all' | CostSource, string]>).map(([s, l]) => (
              <button key={s} type="button" role="radio" aria-checked={filter === s} onClick={() => setFilter(s)} className={chip(filter === s)}>
                {l}
              </button>
            ))}
          </SegGroup>
        </div>

        {COST_GROUPS.map((g) => {
          const keys = COST_DEFS.filter((d) => d.group === g.key && visible(d.key)).map((d) => d.key);
          if (!keys.length) return null;
          return (
            <section key={g.key} className="mb-3 overflow-hidden rounded-[14px] border border-[#ECE8DF] bg-white">
              <div className="flex h-10 items-center gap-2.5 border-b border-[#ECE8DF] bg-[#FBFAF7] px-4">
                <b className="text-[11px] uppercase tracking-[1.6px] text-[#4E5562]">{g.label}</b>
                <span className="grid h-5 min-w-[22px] place-items-center rounded-full bg-[#E9E5DC] px-1.5 text-[11px] font-semibold">{keys.length}</span>
                {g.note && <small className="hidden truncate text-[12px] text-[#6B7380] sm:inline">{g.note}</small>}
              </div>
              <div className="hidden grid-cols-[minmax(0,1.2fr)_110px_150px_108px_minmax(0,1.6fr)_96px] gap-3 px-4 py-[7px] text-[10px] font-bold uppercase tracking-[1.3px] text-[#8A919C] md:grid">
                <span>Input</span>
                <span className="text-right">Value</span>
                <span>Unit</span>
                <span>Source</span>
                <span>Basis</span>
                <span>Updated</span>
              </div>
              {keys.map((k) => {
                const d = COST_DEF[k];
                const c = inputs[k];
                const isDraft = changed.includes(k);
                return (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setSel((s) => (s === k ? null : k))}
                    className={`grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 border-t border-[#F1EEE7] px-4 py-2.5 text-left text-[12.5px] transition-colors duration-150 hover:bg-[#FBFAF7] md:grid-cols-[minmax(0,1.2fr)_110px_150px_108px_minmax(0,1.6fr)_96px] md:py-[9px] ${sel === k ? 'bg-[#F3F8FE] shadow-[inset_3px_0_0_#3F8CEA]' : ''}`}
                  >
                    <span className="min-w-0">
                      {d.label}
                      {d.target && <span className="ml-1.5 inline-block rounded-full bg-[#E3F4EA] px-2 py-px text-[10.5px] font-bold text-[#23774A]">Target</span>}
                    </span>
                    <span className={`text-right font-bold tabular-nums ${c.value == null ? 'text-[#C2412D]' : d.target ? 'text-[#2f9e62]' : ''}`}>{c.value == null ? 'Not set' : formatCost(k, c.value, mf)}</span>
                    <span className="text-[#6B7380] md:block">{d.kind === 'months' ? '' : d.unit}</span>
                    <span className="justify-self-end md:justify-self-start">
                      <SourceChip s={c.source} />
                    </span>
                    <span className="col-span-2 truncate text-[12px] text-[#6B7380] md:col-span-1">{c.basis || '—'}</span>
                    <span className="hidden text-[11.5px] md:block">{isDraft ? <span className="font-semibold text-[#2F78C8]">● Draft</span> : <span className="text-[#8A919C]">{updated.get(k) ?? '—'}</span>}</span>
                  </button>
                );
              })}
            </section>
          );
        })}
        {COST_KEYS.every((k) => !visible(k)) && <p className="py-10 text-center text-[13px] text-[#8A919C]">No cost inputs match.</p>}
      </div>

      {!phone && shown && <div className={`w-[384px] flex-shrink-0 overflow-y-auto border-l border-[#ECE8DF] bg-white ${leaving ? 'drawer-out' : 'drawer-in'}`}>{detail}</div>}
      {phone && (
        <SwipeSheet open={!!sel} onClose={() => setSel(null)} eyebrow={shown ? COST_GROUPS.find((g) => g.key === COST_DEF[shown].group)?.label : undefined} title={shown ? COST_DEF[shown].label : ''}>
          {detail}
        </SwipeSheet>
      )}
    </div>
  );
}

function CostDetail({ k, input, liveInput, history, canEdit, busy, mf, bare, onClose, onSave }: { k: CostKey; input: CostInput; liveInput: CostInput; history: CostBookState['history']; canEdit: boolean; busy: boolean; mf: MoneyFormat; bare?: boolean; onClose: () => void; onSave: (v: CostInput) => void }) {
  const d = COST_DEF[k];
  const pct = d.kind === 'pct';
  const [value, setValue] = useState(input.value == null ? '' : String(pct ? Math.round(input.value * 10000) / 100 : input.value));
  const [source, setSource] = useState<CostSource>(input.source);
  const [basis, setBasis] = useState(input.basis);
  const n = value.trim() === '' ? null : Number(value);
  const bad = n != null && (!Number.isFinite(n) || n < 0 || (pct && n > 100));
  const next: CostInput = { value: n == null || bad ? null : pct ? n / 100 : n, source, basis: basis.trim() };
  const dirty = !same(next, input);
  const lab = 'mb-1.5 text-[10.5px] font-bold uppercase tracking-[1.4px] text-[#8A919C]';
  const pill = (on: boolean) => `relative z-[1] h-8 flex-1 rounded-[8px] text-[12px] font-semibold whitespace-nowrap transition-colors duration-200 ${on ? 'text-teton-ink' : 'text-teton-ui-gray'}`;
  const group = COST_GROUPS.find((g) => g.key === d.group)!;

  return (
    <div className={`flex flex-col gap-4 ${bare ? 'pb-4' : 'min-h-full p-5'}`}>
      {!bare && (
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <SourceChip s={source} /> <span className="inline-block rounded-full bg-[#F1F2F4] px-2 py-px text-[10.5px] font-bold text-[#4a5058]">{group.label}</span>
            <h3 className="mt-1.5 text-[17px] font-bold leading-snug">{d.label}</h3>
          </div>
          <button type="button" aria-label="Close" onClick={onClose} className="grid h-[30px] w-[30px] flex-shrink-0 place-items-center rounded-[9px] border border-[#E4E0D6] text-[#6B7380] hover:bg-[#FBFAF7]">
            ✕
          </button>
        </div>
      )}
      <div>
        <div className={lab}>Value</div>
        <label className={`flex h-11 items-center gap-2 rounded-[10px] border px-3 ${bad ? 'border-[#E5484D]' : 'border-[#E4E0D6]'} focus-within:border-teton-ink`}>
          {d.kind === 'money' && !mf.after && <span className="text-[14px] text-[#6B7380]">{symbolOnly(mf)}</span>}
          <input value={value} onChange={(e) => setValue(e.target.value)} disabled={!canEdit} inputMode="decimal" placeholder="Not set" className="min-w-0 flex-1 bg-transparent text-[15px] font-semibold tabular-nums outline-none disabled:text-teton-ink" />
          <span className="text-[12.5px] text-[#6B7380]">{d.kind === 'money' && mf.after ? `${symbolOnly(mf)} ` : ''}{pct ? `% ${d.unit}` : d.unit}</span>
        </label>
        {bad && <p className="mt-1 text-[12px] text-[#B4232C]">{pct ? 'A percentage from 0 to 100.' : 'A number, 0 or more.'}</p>}
        {liveInput.value !== input.value && <p className="mt-1 text-[12px] text-[#2F78C8]">In effect now: {formatCost(k, liveInput.value, mf)}</p>}
      </div>
      <div>
        <div className={lab}>Where it comes from</div>
        {canEdit ? (
          <SegGroup className="relative flex gap-0.5 rounded-[10px] bg-[#F1EEE8] p-[3px]" thumbClass="bg-white shadow-sm rounded-[8px]" label="Source">
            {COST_SOURCES.map(([s, l]) => (
              <button key={s} type="button" role="radio" aria-checked={source === s} onClick={() => setSource(s)} className={pill(source === s)}>
                {l}
              </button>
            ))}
          </SegGroup>
        ) : (
          <SourceChip s={source} />
        )}
      </div>
      <div>
        <div className={lab}>Basis</div>
        <textarea value={basis} onChange={(e) => setBasis(e.target.value)} disabled={!canEdit} maxLength={300} rows={3} placeholder="Where the number comes from" className="w-full resize-y rounded-[10px] border border-[#E4E0D6] px-3 py-2 text-[12.5px] outline-none focus:border-teton-ink disabled:bg-white" />
      </div>
      <Collapse open={source === 'assumption'}>
        <div className="rounded-[10px] border border-[#F5D9A8] bg-[#FFF6E5] px-3 py-2 text-[12px] text-[#7A4B00]">
          ⚠ <b>Assumption.</b> Deal margins using this cost show it as an assumption. Mark it Measured once it’s been measured.
        </div>
      </Collapse>
      {d.target && <p className="text-[12px] text-[#6B7380]">A target rate: deal margins compare against it (“At target install rates”), it isn’t the base case.</p>}
      <p className="text-[12px] text-[#6B7380]">Changing it changes every deal’s internal margin once published. Proposals and prices don’t change.</p>
      <div>
        <div className={lab}>History</div>
        {history.length ? (
          history.map((v) => (
            <div key={v.versionNo} className="grid grid-cols-[44px_1fr_auto] gap-2 border-b border-[#F1EEE7] py-1.5 text-[12px]">
              <b>v{v.versionNo}</b>
              <span className="truncate text-[#6B7380]">
                {v.versionNo === 1 ? 'entered' : 'changed'}
                {v.publishedBy ? ` · ${v.publishedBy}` : ''}
                {v.note ? ` · ${v.note}` : ''}
              </span>
              <span className="text-[#8A919C]">{day(v.publishedAt)}</span>
            </div>
          ))
        ) : (
          <p className="text-[12px] text-[#8A919C]">Not published yet.</p>
        )}
      </div>
      {canEdit && (
        <div className="mt-auto flex gap-2 pt-2">
          <button type="button" onClick={onClose} className="h-10 flex-1 rounded-[10px] border border-[#D5D9DE] bg-white text-[13px] font-semibold">
            Cancel
          </button>
          <button type="button" disabled={!dirty || bad || busy} onClick={() => onSave(next)} className="h-10 flex-1 rounded-[10px] bg-teton-ink text-[13px] font-semibold text-white disabled:opacity-40">
            Save to draft
          </button>
        </div>
      )}
    </div>
  );
}
