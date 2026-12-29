'use client';

/** Insights → Deal rooms: what prospects bookmark across the deal rooms, and whether those deals move on. */
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { SegGroup } from '@/components/form/SegGroup';
import { ROOM_PERIODS, type RoomInsights, type RoomPeriod } from '@/lib/insights/rooms';
import { fmtDur } from '@/components/resources/ActivityView';
import { ago } from '@/components/proposal/Comments';
import { useInsightsNav } from './InsightsShell';
import { Kpi, Section, pct } from './ui';

const TYPE: Record<string, string> = { section: 'Section', file: 'File', link: 'Link', video: 'Video', embed: 'Embed', document: 'Document', calculator: 'ROI calculator', matrix: 'Decision matrix', floorplan: 'Floor plans', page: 'Page' };
const Mark = ({ className }: { className: string }) => (
  <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true">
    <path d="M6 3h12v18l-6-4-6 4Z" />
  </svg>
);

export function RoomsTab({ r, period, markets, market }: { r: RoomInsights; period: RoomPeriod; markets: Array<{ code: string; name: string }>; market: string | null }) {
  const nav = useInsightsNav();
  const pathname = usePathname();
  const params = useSearchParams();
  const [shown, setShown] = useState(period);
  useEffect(() => setShown(period), [period]);
  const go = (key: string, value: string | null) => {
    const q = new URLSearchParams(params.toString());
    if (value) q.set(key, value);
    else q.delete(key);
    nav?.(`${pathname}?${q.toString()}`);
  };
  const max = Math.max(1, ...r.top.map((t) => t.count));
  const ratio = r.time.withMark && r.time.without ? r.time.withMark / r.time.without : null;
  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2.5">
        <SegGroup label="Period" thumbClass="bg-teton-ink" className="inline-flex rounded-xl bg-[#EEEBE4] p-1 gap-0.5">
          {ROOM_PERIODS.map((p) => (
            <button key={p.key} type="button" role="radio" aria-checked={shown === p.key} onClick={() => (setShown(p.key), go('range', p.key === '90' ? null : p.key))} className={`min-h-[36px] px-3 sm:px-3.5 rounded-lg text-[12.5px] font-semibold whitespace-nowrap transition-colors duration-200 ${shown === p.key ? 'text-white' : 'text-teton-ui-gray hover:text-teton-ink'}`}>
              {p.label}
            </button>
          ))}
        </SegGroup>
        {markets.length > 1 && (
          <select className="input-field !w-auto min-h-[40px] text-[13px]" aria-label="Market" value={market ?? ''} onChange={(e) => go('market', e.target.value || null)}>
            <option value="">All markets</option>
            {markets.map((x) => (
              <option key={x.code} value={x.code}>
                {x.name}
              </option>
            ))}
          </select>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
        <Kpi title="Bookmarks" value={r.bookmarks.toLocaleString()} sub={`across ${r.rooms} deal room${r.rooms === 1 ? '' : 's'}`} note={`${r.people} ${r.people === 1 ? 'person' : 'people'} on the links`} />
        <Kpi title="Moved on after a bookmark" value={r.movedOn.of ? pct(r.movedOn.n / r.movedOn.of) : '—'} unit={r.movedOn.of ? 'of deals' : undefined} sub={`${r.movedOn.n} of ${r.movedOn.of}`} note="Reached a new stage after their first bookmark" />
        <Kpi title="Time in the room" value={ratio ? `${ratio.toFixed(1)}×` : r.time.withMark ? fmtDur(r.time.withMark) : '—'} unit={ratio ? 'more' : undefined} sub={r.time.withMark ? `${fmtDur(r.time.withMark)} average with a bookmark` : undefined} note={r.time.without ? `${fmtDur(r.time.without)} in visited rooms without one` : 'Rooms with a bookmark, against visited rooms without'} />
      </div>

      {!r.bookmarks ? (
        <p className="mt-4 rounded-2xl border border-dashed border-[#D5D9DE] bg-white px-5 py-10 text-center text-[14px] text-teton-ui-gray">No bookmarks in this period. Prospects save sections and items from a website deal room’s Save and bookmark buttons.</p>
      ) : (
        <div className="mt-4 grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_400px] gap-4 items-start">
          <Section title="Most bookmarked" sub="the same library item counts once across deals">
            <ol className="mt-3 grid gap-3">
              {r.top.map((t, i) => (
                <li key={`${t.type}|${t.title}|${i}`} className="flex items-start gap-3">
                  <span className="w-5 pt-0.5 text-right text-[12px] font-bold text-teton-ui-gray">{i + 1}</span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline justify-between gap-2">
                      <b className="truncate text-[13.5px] font-semibold">{t.title}</b>
                      <span className="flex flex-none items-center gap-1 text-[12px] tabular-nums text-teton-ui-gray">
                        <Mark className="w-3 h-3 text-[#257de0]" />
                        {t.count} · {t.deals} deal{t.deals === 1 ? '' : 's'}
                      </span>
                    </span>
                    <span className="mt-1 block h-2 rounded-full bg-[#F1EEE8]">
                      <span className="block h-2 rounded-full bg-[#257de0] transition-[width] duration-300 motion-reduce:transition-none" style={{ width: `${(t.count / max) * 100}%` }} />
                    </span>
                    <span className="mt-0.5 block text-[11.5px] text-teton-ui-gray">
                      {TYPE[t.type] ?? 'Card'}
                      {t.library ? ' · from the library' : ''}
                    </span>
                  </span>
                </li>
              ))}
            </ol>
          </Section>
          <Section title="Latest bookmarks">
            <ul className="mt-2 divide-y divide-[#F1EEE7]">
              {r.latest.map((x, i) => (
                <li key={i} className="py-2.5">
                  <Link href={`/quotes/${x.quoteId}?room=activity`} className="block rounded-lg -mx-1.5 px-1.5 py-0.5 hover:bg-[#FAF8F4]">
                    <span className="block text-[13px] leading-snug">
                      <b>{x.who}</b> bookmarked <b>{x.title}</b>
                      {x.where ? <span className="text-teton-ui-gray"> in {x.where}</span> : null}
                    </span>
                    <span className="block text-[11.5px] text-teton-ui-gray">
                      {x.deal} · {ago(x.at)}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </Section>
        </div>
      )}
    </div>
  );
}
