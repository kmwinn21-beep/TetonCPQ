'use client';

/**
 * Deals: the market switcher (people with more than one market to look at) and the quiet market chip (everyone else,
 * once more than one market is live). The choice is remembered on the user (PUT /api/me/market). On a phone the list
 * opens as a bottom sheet.
 */
import { useEffect, useRef, useState } from 'react';
import { ALL_MARKETS, type SwitcherMarket } from '@/lib/markets/access';

export const MarketCode = ({ code, dark = false }: { code: string; dark?: boolean }) => (
  <span className={`inline-grid place-items-center min-w-[28px] h-[20px] px-1 rounded-[6px] border text-[10px] font-extrabold tracking-wide ${dark ? 'bg-teton-ink text-white border-teton-ink' : 'bg-white border-[#D9D4CA] text-teton-ink'}`}>{code}</span>
);

/** "NO Norway · NOK" under the title, for people with one market. */
export function MarketChip({ m }: { m: { code: string; name: string; currency: string } }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-[12px] text-[#6B7380]">
      <MarketCode code={m.code} />
      {m.name} · {m.currency}
    </span>
  );
}

export function MarketSwitcher({ options, value, onChange, phone }: { options: SwitcherMarket[]; value: string; onChange: (code: string) => void; phone: boolean }) {
  const [open, setOpen] = useState(false);
  const [shown, setShown] = useState(false);
  const [up, setUp] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const cur = options.find((o) => o.code === value);
  const total = options.reduce((n, o) => n + o.deals, 0);

  // Mount, then animate in; animate out, then unmount.
  useEffect(() => {
    if (open) {
      setShown(true);
      let b = 0;
      const a = requestAnimationFrame(() => (b = requestAnimationFrame(() => setUp(true))));
      return () => (cancelAnimationFrame(a), cancelAnimationFrame(b));
    }
    setUp(false);
    const t = setTimeout(() => setShown(false), 200);
    return () => clearTimeout(t);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => !phone && box.current && !box.current.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', away);
    window.addEventListener('keydown', esc);
    return () => (document.removeEventListener('mousedown', away), window.removeEventListener('keydown', esc));
  }, [open, phone]);

  const pick = (code: string) => {
    setOpen(false);
    if (code === value) return;
    onChange(code);
    fetch('/api/me/market', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ market: code }) }).catch(() => {});
  };

  const row = (code: string, name: string, sub: string, n: number, on: boolean) => (
    <button key={code} type="button" role="option" aria-selected={on} onClick={() => pick(code)} className={`w-full flex items-center gap-2.5 px-3 min-h-[48px] py-2 rounded-[10px] text-left transition-colors ${on ? 'bg-[#F3F8FE]' : 'hover:bg-[#FBFAF7]'}`}>
      <MarketCode code={code === ALL_MARKETS ? 'ALL' : code} dark={on} />
      <span className="min-w-0 flex-1">
        <span className="block text-[13.5px] font-semibold">{name}</span>
        <span className="block text-[11.5px] text-[#6B7380]">{sub}</span>
      </span>
      <span className="text-[12px] tabular-nums text-[#6B7380]">{n}</span>
      <span className={`w-4 text-[#2F78C8] ${on ? '' : 'invisible'}`} aria-hidden="true">✓</span>
    </button>
  );

  const list = (
    <div role="listbox" aria-label="Show deals for" className="p-1.5">
      <p className="px-3 pt-1.5 pb-1 text-[10.5px] font-semibold uppercase tracking-[.14em] text-[#8A919C]">Show deals for</p>
      {row(ALL_MARKETS, 'All markets', 'Each deal in its own currency', total, value === ALL_MARKETS)}
      {options.map((o) => row(o.code, o.name, `${o.currency}${o.live ? '' : ' · Reference only'}`, o.deals, value === o.code))}
      <p className="px-3 pt-2 pb-1.5 text-[11.5px] text-[#8A919C]">New deal creates the deal in the market you’re viewing.</p>
    </div>
  );

  return (
    <div ref={box} className={`relative ${phone ? 'w-full' : ''}`}>
      <button type="button" aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen((o) => !o)} className={`inline-flex items-center gap-2 h-10 px-3 rounded-[10px] border border-[#E4E0D6] bg-white text-[13px] font-semibold hover:bg-[#FBFAF7] ${phone ? 'w-full' : ''}`}>
        <MarketCode code={value === ALL_MARKETS ? 'ALL' : value} dark />
        <span className={`truncate ${phone ? 'flex-1 text-left' : ''}`}>{cur ? cur.name : 'All markets'}</span>
        {cur && <span className="text-[12px] font-normal text-[#6B7380]">{cur.currency}</span>}
        <svg className={`w-3 h-3 text-[#8A919C] transition-transform duration-200 motion-reduce:transition-none ${open ? 'rotate-180' : ''}`} viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path d="M5 7l5 6 5-6z" /></svg>
      </button>
      {shown && !phone && (
        <div className={`absolute right-0 top-[calc(100%+6px)] z-40 w-[320px] rounded-[14px] border border-[#ECE8DF] bg-white shadow-xl origin-top-right transition duration-200 motion-reduce:transition-none ${up ? 'opacity-100 scale-100' : 'opacity-0 scale-95'}`}>{list}</div>
      )}
      {shown && phone && (
        <div className="fixed inset-0 z-[60]" role="dialog" aria-modal="true" aria-label="Show deals for">
          <div className={`absolute inset-0 bg-[#1C1F24]/25 transition-opacity duration-200 motion-reduce:transition-none ${up ? 'opacity-100' : 'opacity-0'}`} onClick={() => setOpen(false)} />
          <div className={`absolute inset-x-0 bottom-0 rounded-t-[18px] bg-white pb-[max(12px,env(safe-area-inset-bottom))] shadow-2xl transition-transform duration-200 motion-reduce:transition-none ${up ? 'translate-y-0' : 'translate-y-full'}`}>
            <div className="mx-auto mt-2 h-1 w-10 rounded-full bg-[#DAD5CB]" aria-hidden="true" />
            {list}
          </div>
        </div>
      )}
    </div>
  );
}
