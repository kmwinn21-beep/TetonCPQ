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
import { initials, tint } from './tint';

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
  const [view, setViewState] = useState<'activity' | 'rooms'>('activity');
  // Until the person picks a view: Activity when there's any, else Active rooms (an empty feed says nothing).
  const picked = useRef(false);
  const setView = (v: 'activity' | 'rooms') => ((picked.current = true), setViewState(v));
  const hasFeed = !!data?.feed.length;
  useEffect(() => {
    if (data && !picked.current) setViewState(hasFeed ? 'activity' : 'rooms');
  }, [data, hasFeed]);
  const [filter, setFilter] = useState<FeedKind | 'all' | 'mine'>('all');
  const [roomFilter, setRoomFilter] = useState<RoomFilter>('all');
  const liveRooms = data?.rooms.filter((r) => r.live).length ?? 0;
  const rooms = (data?.rooms ?? []).filter((r) => (roomFilter === 'all' ? true : roomFilter === 'opened' ? r.people.some((p) => p.opened) : roomFilter === 'unopened' ? !r.people.some((p) => p.opened) : roomFilter === 'expiring' ? r.expiringSoon : mine.has(r.quoteId)));
  const unopened = (data?.rooms ?? []).filter((r) => !r.people.some((p) => p.opened)).length;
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
            'shared now'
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
        <div className="pb-1 [animation:fadeIn_.2s_ease-out] motion-reduce:[animation:none]">
          {data.rooms.length === 0 ? (
            <p className="px-4 py-6 text-[12.5px] text-[#8A919C]">No deal rooms are shared right now. Share a proposal or deal room from a deal and it shows here.</p>
          ) : (
            <>
              <p className="px-3.5 pt-2.5 text-[12px] text-[#6B7380]">
                <b className="text-teton-ink">{data.rooms.length} {data.rooms.length === 1 ? 'room' : 'rooms'} shared</b>
                {liveRooms ? ` · ${liveRooms} viewing now` : ''}
                {unopened ? ` · ${unopened} not opened yet` : ''}
              </p>
              <div className="flex flex-wrap gap-1.5 px-3.5 pt-2 pb-2.5 border-b border-[#F1EEE7]" role="group" aria-label="Filter rooms">
                {ROOM_FILTERS.map(([k, l]) => (
                  <button key={k} type="button" aria-pressed={roomFilter === k} onClick={() => setRoomFilter(k)} className={`h-[24px] px-2.5 rounded-full border text-[11px] font-semibold transition-colors duration-200 ${roomFilter === k ? 'bg-teton-ink border-teton-ink text-white' : 'border-[#ECE8DF] text-[#4A5058] hover:bg-[#FBFAF7]'}`}>
                    {l}
                  </button>
                ))}
              </div>
              {rooms.length ? rooms.map((r) => <RoomCard key={r.quoteId} r={r} now={data.now} />) : <p className="px-4 py-5 text-[12.5px] text-[#8A919C]">No rooms match.</p>}
            </>
          )}
        </div>
      )}
    </aside>
  );
}

type RoomFilter = 'all' | 'opened' | 'unopened' | 'expiring' | 'mine';
const ROOM_FILTERS: Array<[RoomFilter, string]> = [
  ['all', 'All'],
  ['opened', 'Opened'],
  ['unopened', 'Not opened'],
  ['expiring', 'Expiring soon'],
  ['mine', 'Mine only'],
];

/** "Dec 19", or "in 2 days" when it's close. */
function expiry(r: ActiveRoom, now: string) {
  if (!r.expiresOn) return r.expiryDays ? `${r.expiryDays} days after first visit` : '—';
  const days = Math.round((Date.parse(`${r.expiresOn}T00:00:00Z`) - Date.parse(`${now.slice(0, 10)}T00:00:00Z`)) / 86400000);
  if (days <= 0) return 'today';
  if (days <= 3) return `in ${days} day${days === 1 ? '' : 's'}`;
  return new Date(`${r.expiresOn}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
}
/** ago() for inside a sentence: "2 h ago", "yesterday", but "Nov 22" keeps its capital. */
const agoIn = (at: string, now: string) => {
  const a = ago(at, now, true);
  return /^[A-Z][a-z]{2} \d/.test(a) ? a : a.toLowerCase();
};
const shortDate = (t: string) => (Number.isFinite(ms(t)) ? new Date(ms(t)).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }) : '');

/** One shared room: owner, status (viewing now / last visit / not opened), people, dates, actions. */
function RoomCard({ r, now }: { r: ActiveRoom; now: string }) {
  const [copied, setCopied] = useState(false);
  const opened = r.people.filter((p) => p.opened).length;
  const url = typeof window === 'undefined' ? `/p/${r.token}` : `${window.location.origin}/p/${r.token}`;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      window.prompt('Copy the link', url);
    }
  };
  // The third action fits the room: resend when nobody's opened it, extend when it's about to close.
  const third = !opened && r.sentAt ? { label: 'Resend', href: `/quotes/${r.quoteId}?share=1` } : r.expiringSoon ? { label: 'Extend', href: `/quotes/${r.quoteId}?share=1` } : { label: 'Preview room', href: url, blank: true };
  const btn = 'flex-1 h-[30px] inline-flex items-center justify-center rounded-[8px] border text-[11.5px] font-semibold transition-colors';
  const meta = 'text-[10px] font-bold uppercase tracking-[.12em] text-[#8A919C]';
  return (
    <div className="mx-3 my-2.5 rounded-[12px] border border-[#ECE8DF] px-3 py-2.5">
      <div className="flex items-start justify-between gap-2">
        <Link href={`/quotes/${r.quoteId}`} className="text-[13.5px] font-bold leading-snug hover:underline">{r.dealName}</Link>
        <span className="group/ro relative flex-shrink-0">
          <span className={`w-[26px] h-[26px] rounded-full grid place-items-center text-[9.5px] font-bold ${tint(r.ownerName ?? '?')}`} aria-label={`Owner: ${r.ownerName ?? 'nobody'}`}>{initials(r.ownerName)}</span>
          <span role="tooltip" className="pointer-events-none absolute right-0 bottom-full mb-1.5 z-20 whitespace-nowrap rounded-[7px] bg-teton-ink px-2.5 py-1.5 text-[11.5px] font-medium text-white opacity-0 transition-opacity duration-150 group-hover/ro:opacity-100">
            {r.ownerName ?? 'No owner'}
            <span className="block text-[10.5px] text-[#AEB4BD]">Owner</span>
          </span>
        </span>
      </div>
      <p className={`flex items-center gap-1.5 text-[11px] font-semibold mt-0.5 ${r.live ? 'text-[#23774A]' : opened ? 'text-[#8A919C]' : 'text-[#93620A]'}`}>
        {r.live ? <LiveDot /> : <span className={`w-[7px] h-[7px] rounded-full ${opened ? 'bg-[#C3C7CC]' : 'bg-[#E2A13B]'}`} aria-hidden="true" />}
        <span className="truncate">
          {r.live ? `Viewing now · ${r.live.who} on ${r.live.where}` : r.lastVisit ? `Last visit ${agoIn(r.lastVisit.at, now)} · ${r.lastVisit.who}` : r.sentAt ? `Not opened yet · sent ${agoIn(r.sentAt, now)}` : 'Not opened yet'}
        </span>
      </p>
      {r.people.length > 0 && (
        <div className="flex items-center gap-2 mt-2" title={r.people.map((p) => `${p.full}${p.opened ? '' : ' (not opened)'}`).join(', ')}>
          <span className="flex">
            {r.people.slice(0, 4).map((p, i) => (
              <span key={i} className={`w-6 h-6 rounded-full grid place-items-center text-[9.5px] font-bold ${i ? '-ml-1.5' : ''} ${p.opened ? 'bg-[#DFF1E7] text-[#23774A] ring-2 ring-white' : 'bg-[#F1F2F4] text-[#8A919C] border border-dashed border-[#C9CDD2]'}`}>{p.initials}</span>
            ))}
            {r.people.length > 4 && <span className="-ml-1.5 w-6 h-6 rounded-full grid place-items-center text-[9.5px] font-bold bg-[#EFEDE8] text-[#6B6458] ring-2 ring-white">+{r.people.length - 4}</span>}
          </span>
          <span className="text-[11.5px] text-[#6B7380]">
            {r.people.length} {r.people.length === 1 ? 'person' : 'people'} · {opened === r.people.length ? (r.people.length === 1 ? 'opened' : 'all opened') : opened ? `${opened} opened` : 'none opened'}
          </span>
        </div>
      )}
      <div className="grid grid-cols-2 gap-x-2.5 gap-y-0.5 mt-2.5 pt-2.5 border-t border-[#F1EEE7]">
        <span className={meta}>Shared</span>
        <span className={meta}>Expires</span>
        <b className="text-[12px] font-semibold">{shortDate(r.sharedAt)}{r.content === 'room' ? ' · deal room only' : ''}</b>
        <b className={`text-[12px] font-semibold ${r.expiringSoon ? 'text-[#B4442C]' : ''}`}>{expiry(r, now)}</b>
        <span className={`${meta} mt-1`}>Visits</span>
        <span className={`${meta} mt-1`}>Last visit</span>
        <b className="text-[12px] font-semibold">{r.visitsWeek ? `${r.visitsWeek} this week` : r.lastVisit ? '0 this week' : '—'}</b>
        <b className="text-[12px] font-semibold">{r.live ? 'Now' : r.lastVisit ? ago(r.lastVisit.at, now, true) : '—'}</b>
      </div>
      <div className="flex gap-1.5 mt-2.5">
        <Link href={`/quotes/${r.quoteId}`} className={`${btn} bg-teton-ink border-teton-ink text-white hover:opacity-90`}>Open deal</Link>
        {third.blank ? (
          <a href={third.href} target="_blank" rel="noreferrer" className={`${btn} border-[#ECE8DF] hover:bg-[#FBFAF7]`}>{third.label}</a>
        ) : (
          <Link href={third.href} className={`${btn} border-[#ECE8DF] hover:bg-[#FBFAF7]`}>{third.label}</Link>
        )}
        <button type="button" onClick={copy} className={`${btn} border-[#ECE8DF] hover:bg-[#FBFAF7]`}>{copied ? 'Copied ✓' : 'Copy link'}</button>
      </div>
    </div>
  );
}
