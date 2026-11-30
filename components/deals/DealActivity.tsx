'use client';

/**
 * Prospect activity on the Deals page: the data (loaded after the page, refreshed every 20 seconds while the tab is
 * visible; the stage, the costly part, every 3 minutes), the Stage / Shared / Last activity cells in each deal row,
 * and the right-hand panel with two views: Activity (the default) and Active rooms.
 */
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ActiveRoom, BadgeTone, DealPulse, FeedEvent, FeedKind, PulseData, SharedBadge } from '@/lib/data/dealPulse';
import { SegGroup } from '@/components/form/SegGroup';
import { OverlappingBadges, type BadgeItem } from './OverlappingBadges';

const FAST_MS = 20_000;
const STAGE_MS = 180_000;

/** The pulse for the page, kept fresh. */
export function useDealPulse(enabled = true) {
  const [data, setData] = useState<PulseData | null>(null);
  const lastStage = useRef(0);
  const load = useCallback(async () => {
    const full = Date.now() - lastStage.current > STAGE_MS;
    try {
      const r = await fetch(`/api/deals/pulse${full ? '' : '?stage=0'}`, { cache: 'no-store' });
      if (!r.ok) return;
      const next = (await r.json()) as PulseData;
      if (full) lastStage.current = Date.now();
      setData((prev) => {
        if (full || !prev) return next;
        // Keep the stages from the last full load.
        const stage = new Map(prev.deals.map((d) => [d.quoteId, d.stage]));
        return { ...next, deals: next.deals.map((d) => ({ ...d, stage: d.stage ?? stage.get(d.quoteId) ?? null })) };
      });
    } catch {
      /* offline: keep what we have */
    }
  }, []);
  useEffect(() => {
    if (!enabled) return;
    void load();
    const t = setInterval(() => document.visibilityState === 'visible' && void load(), FAST_MS);
    const vis = () => document.visibilityState === 'visible' && void load();
    document.addEventListener('visibilitychange', vis);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', vis);
    };
  }, [enabled, load]);
  const byQuote = useMemo(() => new Map((data?.deals ?? []).map((d) => [d.quoteId, d])), [data]);
  return { data, byQuote };
}

/**
 * A stored time → ms. Most are SQLite's "YYYY-MM-DD HH:MM:SS" (UTC, no zone); some come from elsewhere as ISO with a
 * zone ("…T14:05:00Z", "+00:00") or as a bare date. NaN when it can't be read (callers skip those, never throw).
 */
export const ms = (t: string | null | undefined): number => {
  const v = String(t ?? '').trim();
  if (!v) return NaN;
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return Date.parse(`${v}T00:00:00Z`);
  const iso = v.replace(' ', 'T');
  return Date.parse(/(Z|[+-]\d{2}:?\d{2})$/i.test(iso) ? iso : `${iso}Z`);
};
const day = (n: number) => (Number.isFinite(n) ? new Date(n).toISOString().slice(0, 10) : '');
/** "now", "4 min", "2 h", "Yesterday", "Mon", "Nov 12" — measured against the server's clock. */
export function ago(at: string, now: string, long = false) {
  const a = ms(at);
  const n = Number.isFinite(ms(now)) ? ms(now) : Date.now();
  if (!Number.isFinite(a)) return '';
  const sec = Math.max(0, (n - a) / 1000);
  if (sec < 60) return long ? 'Just now' : 'now';
  if (sec < 3600) return `${Math.floor(sec / 60)} min${long ? ' ago' : ''}`;
  if (sec < 86400) return `${Math.floor(sec / 3600)} h${long ? ' ago' : ''}`;
  const d = new Date(a);
  const days = Math.floor(sec / 86400);
  if (days < 2) return 'Yesterday';
  if (days < 7) return long ? `${days} days ago` : d.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' });
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
}

const TONE: Record<BadgeTone, string> = {
  p: 'bg-[#E9F0FC] text-[#2F78C8]',
  rm: 'bg-[#EFEAFC] text-[#6E5BD0]',
  ag: 'bg-[#FDF1DC] text-[#93620A]',
  sg: 'bg-[#E3F4EA] text-[#23774A]',
};
const badges = (s: SharedBadge[]): BadgeItem[] => s.map((b) => ({ key: b.key, short: b.short, label: b.label, cls: TONE[b.tone] }));

const LiveDot = () => <span className="inline-block w-[7px] h-[7px] rounded-full bg-[#2F9E62] shadow-[0_0_0_3px_rgba(47,158,98,.18)] animate-pulse motion-reduce:animate-none" aria-hidden="true" />;

/** Five bars and the stage's words. */
export function StageCell({ p }: { p: DealPulse | undefined }) {
  if (!p?.stage) return <span className="text-[#B4B9C0]">{p ? '—' : ''}</span>;
  return (
    <span className="min-w-0">
      <span className="flex gap-[3px] mb-[3px]" aria-hidden="true">
        {[0, 1, 2, 3, 4].map((i) => (
          <i key={i} className={`block w-[15px] h-[5px] rounded-[3px] ${i <= p.stage!.index ? 'bg-teton-ink' : 'bg-[#E1E4E8]'}`} />
        ))}
      </span>
      <span className="block text-[11px] text-[#6B7380] truncate">{p.stage.label}</span>
    </span>
  );
}

export const SharedCell = ({ p }: { p: DealPulse | undefined }) => (p ? <OverlappingBadges items={badges(p.shared)} label="Shared" /> : <span />);

/** Live: who's where; else when, and who did what. */
export function LastActivityCell({ p, now }: { p: DealPulse | undefined; now: string | undefined }) {
  if (!p) return <span />;
  if (p.live)
    return (
      <span className="min-w-0">
        <span className="flex items-center gap-1.5 text-[12.5px] font-semibold text-[#23774A]"><LiveDot />Viewing now</span>
        <span className="block text-[11px] text-[#6B7380] truncate">{p.live.who} · {p.live.where}</span>
      </span>
    );
  if (!p.last || !now) return <span className="text-[#B4B9C0]">—</span>;
  return (
    <span className="min-w-0">
      <span className="block text-[12.5px]">{ago(p.last.at, now, true)}</span>
      <span className="block text-[11px] text-[#6B7380] truncate">{p.last.who} · {p.last.text}</span>
    </span>
  );
}

const FILTERS: Array<[FeedKind | 'all' | 'mine', string]> = [
  ['all', 'All'],
  ['visits', 'Visits'],
  ['clicks', 'Clicks'],
  ['comments', 'Comments'],
  ['agreement', 'Agreement'],
  ['signatures', 'Signatures'],
  ['mine', 'Mine only'],
];
const ICON: Record<FeedEvent['icon'], { cls: string; d: string }> = {
  visit: { cls: 'bg-[#E9F0FC] text-[#2F78C8]', d: 'M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12zm11 3a3 3 0 100-6 3 3 0 000 6z' },
  click: { cls: 'bg-[#EFEAFC] text-[#6E5BD0]', d: 'M7 17L17 7M9 7h8v8' },
  download: { cls: 'bg-[#EFEAFC] text-[#6E5BD0]', d: 'M12 4v11m0 0l-4-4m4 4l4-4M5 20h14' },
  comment: { cls: 'bg-[#FDF1DC] text-[#93620A]', d: 'M4 5h16v11H8l-4 4V5z' },
  request: { cls: 'bg-[#FDE9E5] text-[#C8452B]', d: 'M4 6h16v12H4zM4 7l8 6 8-6' },
  agreement: { cls: 'bg-[#FDF1DC] text-[#93620A]', d: 'M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h6' },
  sign: { cls: 'bg-[#E3F4EA] text-[#23774A]', d: 'M4 20c3-1 4-6 7-6s1 5 4 5 3-3 5-3M14 4l6 6-8 8H6v-6z' },
};

/** The day heading for a feed item. */
function dayOf(at: string, now: string) {
  const t = ms(at);
  const nowMs = Number.isFinite(ms(now)) ? ms(now) : Date.now();
  if (!Number.isFinite(t)) return 'Earlier';
  if (day(t) === day(nowMs)) return 'Today';
  if (day(t) === day(nowMs - 86400000)) return 'Yesterday';
  return new Date(t).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric', timeZone: 'UTC' });
}

/** The right panel: Activity (default) and Active rooms, switched with a sliding toggle. */
export function ActivityPanel({ data, mine, className = '' }: { data: PulseData | null; /** Quote ids the person owns or collaborates on. */ mine: Set<number>; className?: string }) {
  const [view, setView] = useState<'activity' | 'rooms'>('activity');
  const [filter, setFilter] = useState<FeedKind | 'all' | 'mine'>('all');
  const liveRooms = data?.rooms.filter((r) => r.live).length ?? 0;
  const feed = (data?.feed ?? []).filter((e) => (filter === 'all' ? true : filter === 'mine' ? mine.has(e.quoteId) : e.kind === filter));
  let lastDay = '';
  return (
    <aside className={`rounded-[14px] border border-[#ECE8DF] bg-white overflow-hidden ${className}`} aria-label="Prospect activity">
      <div className="flex items-center justify-between gap-2 h-[42px] pl-2.5 pr-3.5 bg-[#FBFAF7] border-b border-[#ECE8DF]">
        <SegGroup className="relative inline-flex rounded-[9px] bg-[#EFEDE8] p-[3px]" thumbClass="bg-white shadow-sm rounded-[7px]" label="Activity view">
          {(
            [
              ['activity', 'Activity'],
              ['rooms', 'Active rooms'],
            ] as const
          ).map(([v, l]) => (
            <button key={v} type="button" role="radio" aria-checked={view === v} onClick={() => setView(v)} className={`relative z-[1] h-[26px] px-2.5 rounded-[7px] text-[12px] font-semibold transition-colors duration-200 ${view === v ? 'text-teton-ink' : 'text-[#6B7380]'}`}>
              {l}
              {v === 'rooms' && liveRooms > 0 && <b className="ml-1 text-[#2F9E62]">{liveRooms}</b>}
            </button>
          ))}
        </SegGroup>
        <span className="flex items-center gap-1.5 text-[11px] text-[#8A919C]">
          {view === 'activity' ? (
            <>
              <LiveDot />
              live
            </>
          ) : (
            'last 7 days'
          )}
        </span>
      </div>
      {!data ? (
        <p className="px-4 py-6 text-[12.5px] text-[#8A919C]">Loading…</p>
      ) : view === 'activity' ? (
        <div className="[animation:fadeIn_.2s_ease-out] motion-reduce:[animation:none]">
          <div className="flex flex-wrap gap-1.5 px-3.5 py-2.5 border-b border-[#F1EEE7]" role="group" aria-label="Filter activity">
            {FILTERS.map(([k, l]) => (
              <button key={k} type="button" aria-pressed={filter === k} onClick={() => setFilter(k)} className={`h-[24px] px-2.5 rounded-full border text-[11px] font-semibold transition-colors duration-200 ${filter === k ? 'bg-teton-ink border-teton-ink text-white' : 'border-[#ECE8DF] text-[#4A5058] hover:bg-[#FBFAF7]'}`}>
                {l}
              </button>
            ))}
          </div>
          {feed.length === 0 ? (
            <p className="px-4 py-6 text-[12.5px] text-[#8A919C]">{data.feed.length ? 'Nothing of this kind in the last 30 days.' : 'No prospect activity yet. It shows here once you share a proposal or deal room.'}</p>
          ) : (
            <ul className="pb-2">
              {feed.map((e) => {
                const day = e.live ? 'Now' : dayOf(e.at, data.now);
                const head = day !== lastDay ? ((lastDay = day), day) : null;
                const ic = ICON[e.icon];
                return (
                  <li key={e.id}>
                    {head && <p className="px-3.5 pt-3 pb-1 text-[10px] font-bold uppercase tracking-[.14em] text-[#8A919C]">{head}</p>}
                    <div className="grid grid-cols-[28px_minmax(0,1fr)_auto] gap-2.5 items-start px-3.5 py-2">
                      <span className={`w-7 h-7 rounded-[8px] grid place-items-center ${ic.cls}`} aria-hidden="true">
                        <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d={ic.d} /></svg>
                      </span>
                      <div className="min-w-0 text-[12.5px] leading-snug">
                        <p>
                          <b className="font-semibold">{e.who}</b> {e.text}
                        </p>
                        <p className="text-[11px] text-[#6B7380] truncate">
                          <Link href={`/quotes/${e.quoteId}`} className="hover:underline">{e.dealName}</Link>
                          {e.detail ? ` · ${e.detail}` : ''}
                        </p>
                        {e.action && (
                          <Link href={e.action.href} className="inline-block mt-0.5 text-[11px] font-bold text-[#2F78C8] hover:underline">
                            {e.action.label} →
                          </Link>
                        )}
                      </div>
                      <time className="text-[11px] text-[#8A919C] whitespace-nowrap">{e.live ? <span className="text-[#23774A] font-semibold">now</span> : ago(e.at, data.now)}</time>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      ) : (
        <div className="py-1 [animation:fadeIn_.2s_ease-out] motion-reduce:[animation:none]">
          {data.rooms.length === 0 ? (
            <p className="px-4 py-6 text-[12.5px] text-[#8A919C]">No prospect has opened a proposal or deal room in the last 7 days.</p>
          ) : (
            data.rooms.map((r) => <RoomCard key={r.quoteId} r={r} now={data.now} />)
          )}
        </div>
      )}
    </aside>
  );
}

function RoomCard({ r, now }: { r: ActiveRoom; now: string }) {
  const FACES = ['bg-[#DFE6F3] text-[#2F4F86]', 'bg-[#DFF1E7] text-[#23774A]', 'bg-[#FBEEDD] text-[#9A650C]'];
  return (
    <Link href={`/quotes/${r.quoteId}`} className="block mx-3 my-2 rounded-[12px] border border-[#ECE8DF] px-3 py-2.5 hover:bg-[#FBFAF7] transition-colors">
      <p className={`flex items-center gap-1.5 text-[11px] font-semibold ${r.live ? 'text-[#23774A]' : 'text-[#8A919C]'}`}>
        {r.live ? <LiveDot /> : <span className="w-[7px] h-[7px] rounded-full bg-[#C3C7CC]" aria-hidden="true" />}
        {r.live ? 'Viewing now' : ago(r.lastAt, now, true)}
      </p>
      <p className="text-[13.5px] font-bold mt-0.5">{r.dealName}</p>
      <p className="text-[11.5px] text-[#6B7380]">{[r.shared.map((b) => b.label).join(' + '), r.stage].filter(Boolean).join(' · ') || 'Shared'}</p>
      <span className="flex items-center gap-2 mt-1.5">
        <span className="flex">
          {r.people.map((p, i) => (
            <span key={i} title={p.name} className={`w-6 h-6 rounded-full grid place-items-center text-[9.5px] font-bold ring-2 ring-white ${i ? '-ml-1.5' : ''} ${FACES[i % FACES.length]}`}>{p.initials}</span>
          ))}
        </span>
        <span className="text-[11px] text-[#6B7380]">{r.visitsWeek} visit{r.visitsWeek === 1 ? '' : 's'} this week</span>
      </span>
      <p className="text-[11.5px] mt-1 truncate">{r.where}</p>
    </Link>
  );
}
