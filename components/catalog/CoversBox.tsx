'use client';

/**
 * What an E-Call item's price covers: how many wearables (pendants) and wall devices (wall buttons / pull-cords)
 * each bed's price includes. Devices beyond that are charged as additional devices. Installation-only items and
 * the takeover include none (every device is bought). New deals pick the counts up; open deals keep theirs.
 */
import { useEffect, useState } from 'react';
import { Counter } from '@/components/form/Counter';
import { COVER_DEFAULTS, coversOf } from '@/lib/pricing/catalog';
import type { PriceBookRow } from '@/lib/data/priceBook';

const box = 'rounded-[14px] border border-[#E8E4DC] px-3.5 py-3 mb-3';
const h4 = 'mb-2 text-[10px] font-extrabold uppercase tracking-[1.5px] text-[#8A919C]';

export function CoversBox({ r, canEdit, onSaved }: { r: PriceBookRow; canEdit: boolean; onSaved: (r: PriceBookRow) => void }) {
  const base = coversOf(r, r.sku) ?? { wear: 0, wall: 0 };
  const [wear, setWear] = useState(base.wear);
  const [wall, setWall] = useState(base.wall);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    setWear(base.wear);
    setWall(base.wall);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [r.sku, base.wear, base.wall]);
  if (!(r.sku in COVER_DEFAULTS)) return null;
  const ino = /INOVONICS/i.test(r.sku);
  const names = ino ? { wear: 'Pendants', wall: 'Pull-cords' } : { wear: 'Wearables', wall: 'Wall buttons' };
  const dirty = wear !== base.wear || wall !== base.wall;
  const save = async () => {
    setBusy(true);
    setErr(null);
    try {
      const res = await fetch(`/api/catalog/${encodeURIComponent(r.sku)}/details`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ covers: { wear, wall } }) });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error ?? 'Couldn’t save');
      onSaved(j.item);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className={box}>
      <p className={h4}>What the price covers</p>
      <p className="mb-2.5 text-[12.5px] leading-snug text-[#4E5562]">Devices included in each bed’s price. More than this are charged as additional devices; common area devices are always additional.</p>
      <div className="grid grid-cols-2 gap-3">
        {(
          [
            ['wear', names.wear, wear, setWear],
            ['wall', names.wall, wall, setWall],
          ] as const
        ).map(([k, label, v, set]) => (
          <div key={k}>
            <span className="mb-1 block text-[11px] font-semibold text-[#6B7380]">{label} / bed</span>
            <Counter size="sm" value={v} onChange={set} min={0} max={10} disabled={!canEdit} reason={canEdit ? undefined : 'Price book editors can change this'} aria-label={`${label} covered per bed`} />
          </div>
        ))}
      </div>
      {canEdit && (
        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          <button type="button" disabled={!dirty || busy} onClick={save} className="h-9 px-3 rounded-[10px] bg-teton-ink text-[12.5px] font-semibold text-white disabled:opacity-40">
            {busy ? 'Saving…' : 'Save'}
          </button>
          {dirty && (
            <button type="button" onClick={() => (setWear(base.wear), setWall(base.wall))} className="h-9 px-3 rounded-[10px] text-[12.5px] text-[#6B7380] hover:bg-[#F1EEE8]">
              Cancel
            </button>
          )}
          <span className="text-[11.5px] text-[#8A919C]">New deals use it; open deals keep theirs.</span>
        </div>
      )}
      {err && <p role="alert" className="mt-2 text-[12px] text-[#B4442C]">{err}</p>}
    </div>
  );
}
