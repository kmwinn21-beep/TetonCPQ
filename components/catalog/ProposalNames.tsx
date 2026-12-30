'use client';

/**
 * Proposal names in the price book: what customers see for an item.
 * - The item drawer's Proposal tab: display name and card name, with a preview of every place they appear.
 * - The Proposal names view of the list: every item's names, edited in place.
 * - Core products: the product family names (Resident Monitoring, E-Call).
 * Empty names fall back to the item name. New versions use them; saved and sent proposals keep their names.
 */
import { useEffect, useMemo, useState } from 'react';
import type { PriceBookRow } from '@/lib/data/priceBook';
import type { ProductFamilies } from '@/lib/proposal/names';
import { nameUses } from '@/lib/proposal/nameUses';
import { billingOf } from '@/lib/pricing/catalog';
import { includedText, parseIncluded, roomCardOf, type RoomCard } from '@/lib/pricing/roomCard';

const box = 'rounded-[14px] border border-[#E8E4DC] px-3.5 py-3 mb-3';
const h4 = 'mb-2 text-[10px] font-extrabold uppercase tracking-[1.5px] text-[#8A919C]';
const input = 'w-full h-10 rounded-[10px] border border-[#D9D4CA] bg-white px-3 text-[13.5px] text-teton-ink placeholder:text-[#A8A39A] focus:outline-none focus:ring-2 focus:ring-brand-accent disabled:bg-[#F7F5F0]';

async function patchNames(sku: string, body: { displayName?: string; cardName?: string; roomCard?: RoomCard | null }): Promise<PriceBookRow> {
  const r = await fetch(`/api/catalog/${encodeURIComponent(sku)}/details`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error ?? 'Couldn’t save');
  return j.item as PriceBookRow;
}

const price = (r: PriceBookRow) => (r.pricingModel === 'multiplier' ? `${r.list}×` : `$${Number(r.list).toLocaleString('en-US', { maximumFractionDigits: 2 })}`);

/** The drawer's Proposal tab. */
export function ProposalNamesTab({ r, canEdit, onSaved }: { r: PriceBookRow; canEdit: boolean; onSaved: (r: PriceBookRow) => void }) {
  const [display, setDisplay] = useState(r.displayName ?? '');
  const [card, setCard] = useState(r.cardName ?? '');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => {
    setDisplay(r.displayName ?? '');
    setCard(r.cardName ?? '');
  }, [r.sku, r.displayName, r.cardName]);
  const dirty = display.trim() !== (r.displayName ?? '') || card.trim() !== (r.cardName ?? '');
  const uses = nameUses(r.sku, !!r.generic);
  const shownDisplay = display.trim() || r.name;
  const shownCard = card.trim() || r.name;
  const save = async () => {
    setBusy(true);
    setMsg(null);
    try {
      onSaved(await patchNames(r.sku, { displayName: display.trim(), cardName: card.trim() }));
      setMsg({ ok: true, text: 'Saved. New versions use it; saved and sent proposals keep their names.' });
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };
  return (
    <div>
      <div className={box}>
        <p className={h4}>Proposal names</p>
        <label className="block text-[12px] font-semibold text-teton-ink mb-1" htmlFor="pn-display">Display name</label>
        <input id="pn-display" className={input} value={display} placeholder={r.name} maxLength={80} disabled={!canEdit} onChange={(e) => setDisplay(e.target.value)} />
        <p className="mt-1 text-[11.5px] leading-snug text-[#8A919C]">What customers see in tables, line items and quotes. Empty: the item name.</p>
        <label className="block mt-3 text-[12px] font-semibold text-teton-ink mb-1" htmlFor="pn-card">
          Card name <span className="font-normal text-[#8A919C]">(optional)</span>
        </label>
        <input id="pn-card" className={input} value={card} placeholder={r.name} maxLength={80} disabled={!canEdit} onChange={(e) => setCard(e.target.value)} />
        <p className="mt-1 text-[11.5px] leading-snug text-[#8A919C]">A shorter name for unit price cards. Empty: the item name.</p>
        {canEdit && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button type="button" disabled={!dirty || busy} onClick={save} className="h-9 px-3 rounded-[10px] bg-teton-ink text-[12.5px] font-semibold text-white disabled:opacity-40">
              {busy ? 'Saving…' : 'Save'}
            </button>
            {dirty && (
              <button type="button" onClick={() => (setDisplay(r.displayName ?? ''), setCard(r.cardName ?? ''))} className="h-9 px-3 rounded-[10px] text-[12.5px] text-[#6B7380] hover:bg-[#F1EEE8]">
                Cancel
              </button>
            )}
          </div>
        )}
        {msg && <p role={msg.ok ? 'status' : 'alert'} className={`mt-2 text-[12px] ${msg.ok ? 'text-[#1F6B3A]' : 'text-[#B4442C]'}`}>{msg.text}</p>}
      </div>
      <div className={box}>
        <p className={h4}>
          Where it appears {uses.length > 0 && <span className="ml-1 rounded-full bg-[#E5EEFA] px-2 py-0.5 text-[10px] tracking-normal text-[#1F5FB5]">{uses.length} {uses.length === 1 ? 'place' : 'places'}</span>}
        </p>
        {uses.length === 0 ? (
          <p className="text-[12.5px] text-[#6B7380]">Not shown by name in proposals.</p>
        ) : (
          <ul>
            {uses.map((u, i) => (
              <li key={i} className="border-t border-[#F3F0EA] py-2.5 first:border-t-0 first:pt-0">
                <p className="flex justify-between gap-2 text-[11px] text-[#8A919C]">
                  <span>{u.where}</span>
                  <span>{u.kind === 'card' ? 'card name' : 'display name'}</span>
                </p>
                {u.kind === 'card' ? (
                  <div className="mt-1.5 max-w-[260px] rounded-[10px] bg-[#0F1720] px-3 py-2.5 text-white">
                    <span className="block text-[9.5px] font-extrabold uppercase tracking-[1.3px]">{shownCard}</span>
                    <b className="block text-[20px] text-[#7FD6A2]">{price(r)}</b>
                  </div>
                ) : (
                  <div className="mt-1.5 flex justify-between gap-3 rounded-[8px] border border-[#ECE8DF] bg-[#FBF8F2] px-2.5 py-1.5 text-[12px]">
                    <b className="text-teton-ink">
                      {u.prefix ?? ''}
                      {shownDisplay}
                      {u.suffix && <span className="font-normal italic text-[#8A919C]">{u.suffix}</span>}
                    </b>
                    <span className="whitespace-nowrap font-semibold text-teton-ink">{price(r)}</span>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
        <p className="mt-2 text-[11.5px] leading-snug text-[#8A919C]">Words a rep types on a proposal still win. The proposal adds what depends on the deal (“— pilot”, “per bed”).</p>
      </div>
      <RoomCardBox r={r} canEdit={canEdit} onSaved={onSaved} />
    </div>
  );
}

/** The Deal room card: what a deal room's List pricing card starts with for this item. */
function RoomCardBox({ r, canEdit, onSaved }: { r: PriceBookRow; canEdit: boolean; onSaved: (r: PriceBookRow) => void }) {
  const per = r.per && r.per !== 'flat' ? r.per : r.pricingModel.startsWith('per_bed') ? 'bed' : 'unit';
  const std = roomCardOf({ description: r.description }, r.sku, per, billingOf(r) === 'monthly');
  const cur = r.roomCard ?? std;
  const [eyebrow, setEyebrow] = useState(cur.eyebrow);
  const [note, setNote] = useState(cur.note);
  const [desc, setDesc] = useState(cur.desc);
  const [incl, setIncl] = useState(includedText(cur.groups));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const reset = (c: RoomCard) => (setEyebrow(c.eyebrow), setNote(c.note), setDesc(c.desc), setIncl(includedText(c.groups)));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => reset(r.roomCard ?? std), [r.sku, JSON.stringify(r.roomCard)]);
  const next: RoomCard = { eyebrow: eyebrow.trim(), note: note.trim(), desc: desc.trim(), groups: parseIncluded(incl) };
  const dirty = JSON.stringify(next) !== JSON.stringify({ ...cur, groups: parseIncluded(includedText(cur.groups)) });
  const save = async (c: RoomCard | null) => {
    setBusy(true);
    setMsg(null);
    try {
      onSaved(await patchNames(r.sku, { roomCard: c }));
      setMsg({ ok: true, text: c ? 'Saved. Deal rooms use it wherever a rep hasn’t typed over it.' : 'Back to the standard wording.' });
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className={box}>
      <p className={h4}>Deal room card</p>
      <p className="mb-2.5 text-[11.5px] leading-snug text-[#8A919C]">What a List pricing card in a deal room starts with for this item. The name comes from Card name above; the price from the deal.</p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <label className="block text-[12px] font-semibold text-teton-ink">
          Eyebrow
          <input className={`${input} mt-1 font-normal`} value={eyebrow} maxLength={40} disabled={!canEdit} onChange={(e) => setEyebrow(e.target.value)} />
        </label>
        <label className="block text-[12px] font-semibold text-teton-ink">
          Billing line
          <input className={`${input} mt-1 font-normal`} value={note} maxLength={80} disabled={!canEdit} onChange={(e) => setNote(e.target.value)} />
        </label>
      </div>
      <label className="block mt-2.5 text-[12px] font-semibold text-teton-ink">
        Description
        <textarea className={`${input} mt-1 h-auto py-2 font-normal resize-y`} rows={2} value={desc} maxLength={300} disabled={!canEdit} onChange={(e) => setDesc(e.target.value)} />
      </label>
      <label className="block mt-2.5 text-[12px] font-semibold text-teton-ink">
        What’s included
        <textarea className={`${input} mt-1 h-auto py-2 font-normal resize-y`} rows={5} value={incl} disabled={!canEdit} onChange={(e) => setIncl(e.target.value)} placeholder={'Care:\nAI fall detection\nBed exit alerts'} />
      </label>
      <p className="mt-1 text-[11.5px] leading-snug text-[#8A919C]">One line each. A line ending in “:” starts a group (“Care:”).</p>
      {canEdit && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button type="button" disabled={!dirty || busy} onClick={() => void save(next)} className="h-9 px-3 rounded-[10px] bg-teton-ink text-[12.5px] font-semibold text-white disabled:opacity-40">
            {busy ? 'Saving…' : 'Save'}
          </button>
          {dirty && <button type="button" onClick={() => reset(cur)} className="h-9 px-3 rounded-[10px] text-[12.5px] text-[#6B7380] hover:bg-[#F1EEE8]">Cancel</button>}
          {r.roomCard && !dirty && <button type="button" disabled={busy} onClick={() => void save(null)} className="h-9 px-3 rounded-[10px] text-[12.5px] font-semibold text-[#1F5FB5] hover:bg-[#EEF5FE]">↺ Standard wording</button>}
        </div>
      )}
      {msg && <p role={msg.ok ? 'status' : 'alert'} className={`mt-2 text-[12px] ${msg.ok ? 'text-[#1F6B3A]' : 'text-[#B4442C]'}`}>{msg.text}</p>}
    </div>
  );
}

/** The list's Proposal names view: every item's display and card names, edited in place (saved on leaving a cell). */
export function ProposalNamesTable({ rows, canEdit, onSaved, search }: { rows: PriceBookRow[]; canEdit: boolean; onSaved: (r: PriceBookRow) => void; search: string }) {
  const [missing, setMissing] = useState(false);
  const [state, setState] = useState<Record<string, 'saving' | 'saved' | string>>({});
  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => (!missing || !r.displayName) && (!q || `${r.name} ${r.displayName ?? ''} ${r.cardName ?? ''} ${r.itemCode ?? ''} ${r.sku}`.toLowerCase().includes(q)));
  }, [rows, missing, search]);
  const save = async (r: PriceBookRow, key: 'displayName' | 'cardName', v: string) => {
    if (v.trim() === (r[key] ?? '')) return;
    setState((s) => ({ ...s, [`${r.sku}.${key}`]: 'saving' }));
    try {
      onSaved(await patchNames(r.sku, { [key]: v.trim() }));
      setState((s) => ({ ...s, [`${r.sku}.${key}`]: 'saved' }));
    } catch (e) {
      setState((s) => ({ ...s, [`${r.sku}.${key}`]: (e as Error).message }));
    }
  };
  const cell = (r: PriceBookRow, key: 'displayName' | 'cardName') => {
    const st = state[`${r.sku}.${key}`];
    return (
      <td className="px-2 py-1.5 align-middle">
        <input
          key={`${r.sku}.${key}.${r[key] ?? ''}`}
          defaultValue={r[key] ?? ''}
          placeholder={r.name}
          maxLength={80}
          disabled={!canEdit}
          aria-label={`${key === 'displayName' ? 'Display name' : 'Card name'} for ${r.name}`}
          onBlur={(e) => void save(r, key, e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
          className={`w-full min-h-9 rounded-[8px] border px-2.5 text-[12.5px] text-teton-ink placeholder:text-[#B4AFA6] focus:outline-none focus:border-teton-blue focus:bg-white ${key === 'displayName' && !r.displayName ? 'border-transparent bg-[#FFFBF1]' : 'border-transparent hover:border-[#E2DDD3] bg-transparent'}`}
        />
        {st && st !== 'saved' && <span className={`block px-2.5 text-[10.5px] ${st === 'saving' ? 'text-[#8A919C]' : 'text-[#B4442C]'}`}>{st === 'saving' ? 'Saving…' : st}</span>}
      </td>
    );
  };
  return (
    <div className="mt-2">
      <div className="mb-2 flex flex-wrap items-center gap-3">
        <p className="text-[12px] text-[#6B7380] flex-1 min-w-[220px]">What customers see in proposals. Empty: the item name. Saved as you leave a cell; new versions use it.</p>
        <label className="inline-flex items-center gap-2 text-[12.5px] min-h-9">
          <input type="checkbox" checked={missing} onChange={(e) => setMissing(e.target.checked)} className="h-4 w-4 accent-teton-near-black" /> Missing display name
        </label>
      </div>
      <div className="overflow-x-auto rounded-[14px] border border-[#ECE8DF] bg-white">
        <table className="w-full min-w-[720px] text-[12.5px]">
          <thead>
            <tr className="text-left text-[10px] font-bold uppercase tracking-[1.2px] text-[#8A919C]">
              <th className="px-3 py-2.5 w-[110px]">SKU</th>
              <th className="px-3 py-2.5">Item name</th>
              <th className="px-3 py-2.5">Display name</th>
              <th className="px-3 py-2.5">Card name</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => (
              <tr key={r.sku} className="border-t border-[#F3F0EA]">
                <td className="px-3 py-1.5 font-mono text-[11.5px] text-[#6B7380]">{r.itemCode ?? r.sku}</td>
                <td className="px-3 py-1.5 text-teton-ink">{r.name}</td>
                {cell(r, 'displayName')}
                {cell(r, 'cardName')}
              </tr>
            ))}
            {shown.length === 0 && (
              <tr>
                <td colSpan={4} className="px-3 py-6 text-center text-[#8A919C]">{missing ? 'Every item has a display name.' : 'No items match.'}</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** Core products: the product family names on scope pills and summaries. */
export function FamilyNames({ initial, canEdit }: { initial: ProductFamilies; canEdit: boolean }) {
  const [saved, setSaved] = useState(initial);
  const [f, setF] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const dirty = f.mon.trim() !== saved.mon || f.ecall.trim() !== saved.ecall;
  const save = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const r = await fetch('/api/catalog/settings', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ families: { mon: f.mon.trim(), ecall: f.ecall.trim() } }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error ?? 'Couldn’t save');
      setSaved(j.families);
      setF(j.families);
      setMsg({ ok: true, text: 'Saved. New versions use them.' });
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="mb-5 rounded-[16px] border border-[#ECE8DF] bg-white p-4">
      <p className={h4}>Product family names</p>
      <p className="mb-3 text-[12.5px] text-[#6B7380]">The names proposals use for each product: the scope pills and the summaries. Empty: the standard name.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="block text-[12px] font-semibold text-teton-ink mb-1">Resident Monitoring</span>
          <input className={input} value={f.mon} maxLength={80} disabled={!canEdit} onChange={(e) => setF((x) => ({ ...x, mon: e.target.value }))} />
        </label>
        <label className="block">
          <span className="block text-[12px] font-semibold text-teton-ink mb-1">E-Call</span>
          <input className={input} value={f.ecall} maxLength={80} disabled={!canEdit} onChange={(e) => setF((x) => ({ ...x, ecall: e.target.value }))} />
        </label>
      </div>
      {canEdit && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button type="button" disabled={!dirty || busy} onClick={save} className="h-9 px-3 rounded-[10px] bg-teton-ink text-[12.5px] font-semibold text-white disabled:opacity-40">
            {busy ? 'Saving…' : 'Save'}
          </button>
          {dirty && (
            <button type="button" onClick={() => setF(saved)} className="h-9 px-3 rounded-[10px] text-[12.5px] text-[#6B7380] hover:bg-[#F1EEE8]">
              Cancel
            </button>
          )}
        </div>
      )}
      {msg && <p role={msg.ok ? 'status' : 'alert'} className={`mt-2 text-[12px] ${msg.ok ? 'text-[#1F6B3A]' : 'text-[#B4442C]'}`}>{msg.text}</p>}
    </section>
  );
}
