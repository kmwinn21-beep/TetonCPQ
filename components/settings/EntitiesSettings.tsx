'use client';

/**
 * Settings → Contracting entities: the Teton companies that sign deals. One is the default; a market can point at
 * another, and deal desk can switch a single deal on Deal details. The currency stays with the market. Whatever was
 * sent or signed keeps the copy it went out with.
 */
import { useState } from 'react';
import type { Entity } from '@/lib/data/entities';

const Code = ({ code, on }: { code: string; on?: boolean }) => (
  <span className={`inline-grid place-items-center min-w-[30px] h-[22px] px-1.5 rounded-md border text-[10.5px] font-extrabold tracking-wide ${on ? 'bg-teton-ink text-white border-teton-ink' : 'bg-white border-[#D9D4CA] text-teton-ink'}`}>{code}</span>
);

type Market = { code: string; name: string };

/** The markets an entity covers: its own, plus (the default) every market without one. */
const coveredBy = (e: Entity, all: Entity[], markets: Market[]) => (e.isDefault ? markets.filter((m) => e.markets.includes(m.code) || !all.some((x) => x.markets.includes(m.code))).map((m) => m.code) : e.markets);

const details = (e: Entity) => [e.address, e.registrationNo && `Reg. ${e.registrationNo}`, e.taxNo && `Tax ${e.taxNo}`].filter(Boolean).join(' · ');

export function EntitiesSettings({ entities: initial, markets }: { entities: Entity[]; markets: Market[] }) {
  const [entities, setEntities] = useState(initial);
  const [open, setOpen] = useState<number | 'new' | null>(null);
  const [leaving, setLeaving] = useState(false);
  const sel = open === 'new' ? null : entities.find((e) => e.id === open) ?? null;
  const close = () => {
    setLeaving(true);
    window.setTimeout(() => {
      setOpen(null);
      setLeaving(false);
    }, 200);
  };

  return (
    <div className="pb-24">
      <div className="mb-4 flex flex-wrap items-start gap-3">
        <div className="flex-1 min-w-[240px]">
          <h1 className="text-2xl font-semibold">Contracting entities</h1>
          <p className="text-sm text-teton-ui-gray max-w-3xl">
            The Teton company that signs each deal. Markets without their own use the default; deal desk can switch a single deal on Deal details. Currency stays with the market, so one entity can contract in several currencies. Sent proposals and agreements keep the details they went out with.
          </p>
        </div>
        <button type="button" onClick={() => setOpen('new')} className="btn-primary">
          ＋ New entity
        </button>
      </div>

      <div className="card p-0 overflow-x-auto">
        <table className="m-stack w-full text-sm sm:min-w-[700px]">
          <thead className="bg-teton-almost-white text-left text-xs text-teton-dark-gray">
            <tr>
              <th className="px-4 py-2.5 font-medium">Entity</th>
              <th className="px-4 py-2.5 font-medium">Used by markets</th>
              <th className="px-4 py-2.5 font-medium">Signs as</th>
            </tr>
          </thead>
          <tbody>
            {entities.map((e) => {
              const covered = coveredBy(e, entities, markets);
              return (
                <tr key={e.id} className="border-t border-[#F1EEE7] hover:bg-[#FBFAF7] cursor-pointer" onClick={() => setOpen(e.id)}>
                  <td className="px-4 py-3" data-label="Entity">
                    <button type="button" className="font-medium text-left" onClick={(ev) => (ev.stopPropagation(), setOpen(e.id))} aria-label={`Edit ${e.name}`}>
                      {e.name}
                    </button>
                    {e.isDefault && <span className="ml-2 inline-block rounded-md px-2 py-0.5 text-[11px] font-bold bg-[#E6F1FC] text-[#2F78C8]">Default</span>}
                    {e.deals > 0 && <span className="block text-[12px] text-[#6B7380]">{e.deals} deal{e.deals === 1 ? '' : 's'} switched to it</span>}
                  </td>
                  <td className="px-4 py-3" data-label="Used by markets">
                    {covered.length ? (
                      <span className="flex flex-wrap gap-1">
                        {covered.map((c) => (
                          <Code key={c} code={c} />
                        ))}
                      </span>
                    ) : (
                      <span className="text-[12.5px] text-[#8A919C]">No markets yet</span>
                    )}
                  </td>
                  <td className="px-4 py-3" data-label="Signs as">
                    <span className="block">{e.legalName || (e.isDefault ? 'Teton’s legal name (from the server setting)' : e.name)}</span>
                    {details(e) ? <span className="block text-[12px] text-[#6B7380]">{details(e)}</span> : <span className="block text-[12px] text-[#B4802A]">Address, registration and tax numbers not added yet</span>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-[12.5px] text-teton-ui-gray max-w-3xl">The e-signature page and what’s copied into a sent proposal read from the deal’s entity. Teton’s signer is still the countersigner picked when sending.</p>

      {open != null && <EntityDrawer key={String(open)} entity={sel} all={entities} markets={markets} leaving={leaving} onClose={close} onSaved={setEntities} />}
    </div>
  );
}

function EntityDrawer({ entity: e, all, markets, leaving, onClose, onSaved }: { entity: Entity | null; all: Entity[]; markets: Market[]; leaving: boolean; onClose: () => void; onSaved: (all: Entity[]) => void }) {
  const [f, setF] = useState({ name: e?.name ?? '', legalName: e?.legalName ?? '', address: e?.address ?? '', registrationNo: e?.registrationNo ?? '', taxNo: e?.taxNo ?? '', bankDetails: e?.bankDetails ?? '' });
  const [makeDefault, setMakeDefault] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const cur = e ? all.find((x) => x.id === e.id) ?? e : null;
  const label = 'block text-[11px] font-bold uppercase tracking-[.08em] text-[#6B7380] mb-1.5';
  const input = 'h-10 w-full rounded-[10px] border border-[#DAD5CB] bg-white px-3 text-[14px] focus:outline-none focus:border-teton-ink';
  const area = 'w-full rounded-[10px] border border-[#DAD5CB] bg-white px-3 py-2 text-[14px] focus:outline-none focus:border-teton-ink';

  const call = async (url: string, method: string, body?: unknown, ok?: string) => {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch(url, { method, headers: { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
      const b = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(b.error ?? 'Could not save');
      onSaved(b.entities as Entity[]);
      if (ok) setMsg({ ok: true, text: ok });
      return b.entities as Entity[];
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : 'Could not save' });
      return null;
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    const list = await call(e ? `/api/entities/${e.id}` : '/api/entities', e ? 'PUT' : 'POST', { ...f, isDefault: makeDefault || undefined }, 'Saved.');
    if (list && !e) onClose();
  };

  // A market points here, or (toggled off) back to the default.
  const toggleMarket = (code: string, on: boolean) => cur && call(`/api/markets/${code}/entity`, 'POST', { entityId: on ? cur.id : null }, on ? `${code} now contracts under ${cur.name}. Its new deals pick it up.` : `${code} is back on the default entity.`);

  const field = (k: keyof typeof f, l: string, opts: { area?: boolean; placeholder?: string } = {}) => (
    <label className="block">
      <span className={label}>{l}</span>
      {opts.area ? <textarea rows={3} className={area} value={f[k]} placeholder={opts.placeholder} onChange={(ev) => setF({ ...f, [k]: ev.target.value })} /> : <input className={input} value={f[k]} placeholder={opts.placeholder} onChange={(ev) => setF({ ...f, [k]: ev.target.value })} />}
    </label>
  );

  return (
    <div className="fixed inset-0 z-[60]" role="dialog" aria-modal="true" aria-label={e ? `${e.name}: contracting entity` : 'New contracting entity'}>
      <div className={`absolute inset-0 bg-[#1C1F24]/20 transition-opacity duration-200 motion-reduce:transition-none ${leaving ? 'opacity-0' : 'opacity-100'}`} onClick={onClose} />
      <div className={`absolute right-0 top-0 h-full w-[460px] max-w-full bg-white border-l border-[#ECE8DF] shadow-xl flex flex-col ${leaving ? 'drawer-out' : 'drawer-in'}`}>
        <div className="px-5 pt-4 pb-3 border-b border-[#F1EEE7] flex items-start gap-3">
          <span className="min-w-0 flex-1">
            <span className="block text-[17px] font-bold leading-tight">{e ? e.name : 'New entity'}</span>
            {cur?.isDefault && <span className="mt-1 inline-block rounded-md px-2 py-0.5 text-[11px] font-bold bg-[#E6F1FC] text-[#2F78C8]">Default</span>}
          </span>
          <button type="button" onClick={onClose} className="h-9 w-9 -mr-1 grid place-items-center rounded-full text-[#5A6270] hover:bg-[#F3F1EC]" aria-label="Close">
            ✕
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {field('name', 'Name', { placeholder: 'Teton UK Ltd' })}
          {field('legalName', 'Legal name on contracts', { placeholder: cur?.isDefault ? 'Blank: Teton’s legal name from the server setting' : 'Blank: the name above' })}
          {field('address', 'Address', { area: true })}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {field('registrationNo', 'Registration no.')}
            {field('taxNo', 'Tax no.')}
          </div>
          {field('bankDetails', 'Bank details (for invoices)', { area: true })}
          {!cur?.isDefault && (
            <label className="flex items-center gap-2.5 text-[13px]">
              <input type="checkbox" className="h-4 w-4" checked={makeDefault} onChange={(ev) => setMakeDefault(ev.target.checked)} />
              Make this the default for markets without their own
            </label>
          )}
          <div className="flex justify-end gap-2">
            {cur && !cur.isDefault && (
              <button type="button" disabled={busy} onClick={async () => confirm(`Remove ${cur.name}?`) && (await call(`/api/entities/${cur.id}`, 'DELETE')) && onClose()} className="h-10 px-4 rounded-full border border-[#E7C9C2] text-[#8E3524] text-[13px] font-semibold disabled:opacity-40">
                Remove
              </button>
            )}
            <button type="button" disabled={busy || !f.name.trim()} onClick={save} className="h-10 px-4 rounded-full bg-teton-ink text-white text-[13px] font-semibold disabled:opacity-40 transition-opacity duration-150">
              {busy ? 'Saving…' : e ? 'Save' : 'Add entity'}
            </button>
          </div>

          {cur && (
            <div className="pt-3 border-t border-[#F1EEE7]">
              <span className={label}>Markets that contract under it</span>
              <p className="text-[12.5px] text-[#5A6270] mb-2">{cur.isDefault ? 'Markets without their own entity use this one. Pick a market to give it this one explicitly.' : 'Pick the markets whose deals sign under this entity. Unpicked markets use the default.'}</p>
              <div className="flex flex-wrap gap-1.5">
                {markets.map((m) => {
                  const on = cur.markets.includes(m.code);
                  const other = all.find((x) => x.id !== cur.id && x.markets.includes(m.code));
                  return (
                    <button key={m.code} type="button" role="switch" aria-checked={on} disabled={busy} onClick={() => toggleMarket(m.code, !on)} title={other ? `Now: ${other.name}` : m.name} className={`inline-flex items-center gap-1.5 h-9 px-2.5 rounded-[10px] border text-[12.5px] transition-colors duration-200 disabled:opacity-60 ${on ? 'bg-teton-ink text-white border-teton-ink' : 'bg-white border-[#DAD5CB] text-teton-ink hover:bg-[#FBFAF7]'}`}>
                      <b className="text-[11px] tracking-wide">{m.code}</b>
                      <span className="max-sm:hidden">{m.name}</span>
                      {other && !on && <span className={`text-[10.5px] ${on ? 'text-white/70' : 'text-[#8A919C]'}`}>· {other.name}</span>}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {msg && <p className={`text-[12.5px] ${msg.ok ? 'text-[#1E7A4C]' : 'text-[#8E3524]'}`} role="status">{msg.text}</p>}
        </div>
      </div>
    </div>
  );
}
