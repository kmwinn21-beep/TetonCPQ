'use client';

/**
 * The prospect's Resources tab (beside the proposal): a panel of cards — Your Team first, then the team's decks,
 * documents, case studies, floor plans and recordings, grouped in sections — and the selected one on the right. New
 * cards (since their last visit on this device) get a dot. What they open and how long they spend is recorded (from
 * the email they signed in with), as are proposal pages, so the team can follow up.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { SegGroup } from '@/components/form/SegGroup';
import { ProspectMatrix } from '@/components/matrix/MatrixPages';
import { Collapse } from '@/components/form/fields';
import { useComments } from '@/components/proposal/Comments';
import { PersonPhoto } from '@/components/resources/Person';
import { ProspectDocReader, type DocReadCtx } from './ProspectDocReader';
import type { BcDoc } from '@/lib/proposal/layout';
import { bcPagesOf } from '@/lib/proposal/bcPages';
import { SiteView } from '@/components/resources/site/SiteView';
import { MarksContext } from '@/components/resources/site/parts';
import { BookmarksView, useBookmarks } from './ProspectBookmarks';
import type { SiteLive } from '@/components/resources/site/LiveSections';
import { EMPTY_FACTS, sectionCards } from '@/lib/resources/site';
import { FilePop, popsUp } from '@/components/resources/site/FilePop';
import { ResourceView, fileKind, metaOf, sizeOf, type ViewCtx } from '@/components/resources/Viewers';
import type { FloorPlanInfo, ProspectRoom, RoomPerson } from '@/lib/data/dealRooms';
import type { Resource } from '@/lib/resources/model';
import { NoveltyGroups, NoveltyPanel, ScrollPanel } from './ProspectNovelty';
import { SwipeSheet, usePhone } from '@/components/form/SwipeSheet';
import { cardLook } from '@/components/resources/CardIcon';
import type { AgreementState } from './ProspectAgreement';
import { useProspectCalcNotes } from '@/components/roiCalc/CalcNotes';
import { RoiCalcPage } from '@/components/roiCalc/RoiCalcPage';
import { useCalcNumbers } from '@/components/roiCalc/useCalcNumbers';
import { calcPage, times } from '@/lib/roiCalc/page';
import { glowMeasuring } from '@/components/resources/site/RoiSection';
import type { QuoteDraft } from '@/lib/quote/draft';
import { withCalcChoice } from '@/lib/proposal/roiProducts';
import type { StoredOutputs } from '@/lib/quote/outputs';

type Sel = 'team' | number;
type Target = { target: 'team' | 'proposal' | 'item'; resourceId?: number; detail?: string | null };

/** Batched engagement events: sent every 15 seconds, and when the page is hidden. */
function useEvents(token: string) {
  const queue = useRef<Array<Record<string, unknown>>>([]);
  const flush = useCallback(
    (beacon = false) => {
      if (!queue.current.length) return;
      const body = JSON.stringify({ events: queue.current.splice(0, 20) });
      if (beacon && navigator.sendBeacon) navigator.sendBeacon(`/api/share/${token}/events`, new Blob([body], { type: 'application/json' }));
      else void fetch(`/api/share/${token}/events`, { method: 'POST', headers: { 'content-type': 'application/json' }, body, keepalive: true }).catch(() => {});
    },
    [token],
  );
  useEffect(() => {
    const t = setInterval(() => flush(), 15000);
    const hide = () => document.visibilityState === 'hidden' && flush(true);
    document.addEventListener('visibilitychange', hide);
    window.addEventListener('pagehide', () => flush(true));
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', hide);
    };
  }, [flush]);
  return useCallback((e: Record<string, unknown>) => queue.current.push(e), []);
}

/** Time on what they're looking at: a heartbeat every 15 seconds while the page is visible. */
function useHeartbeat(push: (e: Record<string, unknown>) => void, target: Target | null) {
  const key = target ? `${target.target}:${target.resourceId ?? ''}:${target.detail ?? ''}` : '';
  const since = useRef(Date.now());
  const cur = useRef(target);
  cur.current = target;
  useEffect(() => {
    since.current = Date.now();
    const beat = () => {
      const t = cur.current;
      const sec = Math.min(60, Math.round((Date.now() - since.current) / 1000));
      since.current = Date.now();
      if (t && sec >= 2 && document.visibilityState === 'visible') push({ ...t, kind: 'time', value: sec });
    };
    const iv = setInterval(beat, 15000);
    const vis = () => (document.visibilityState === 'visible' ? (since.current = Date.now()) : beat());
    document.addEventListener('visibilitychange', vis);
    return () => {
      beat();
      clearInterval(iv);
      document.removeEventListener('visibilitychange', vis);
    };
  }, [key, push]);
}

export type ProspectTabId = 'proposal' | 'resources' | 'calc' | 'matrix' | 'agreement';
/** The cards behind the ROI calculator and decision matrix tabs (when the link shares them as tabs). */
export type TabItems = Partial<Record<'calc' | 'matrix', number>>;

export function useResourcesTab(token: string, proposalPage: string | null, team = false, tabItems: TabItems = {}) {
  const [room, setRoom] = useState<ProspectRoom | null>(null);
  const [plans, setPlans] = useState<FloorPlanInfo[]>([]);
  // Documents in the room, by card id (as the shared version has them).
  const [docs, setDocs] = useState<Record<number, BcDoc>>({});
  const [tab, setTabState] = useState<ProspectTabId>('proposal');
  const [sel, setSel] = useState<Sel>('team');
  // Phones: the sections sheet.
  const [menu, setMenu] = useState(false);
  const [seen, setSeen] = useState<Record<string, string>>({});
  const send = useEvents(token);
  // Seconds of each uploaded video watched on this device (for "part-watched" in Novelty Mode).
  const [watched, setWatched] = useState<Record<string, number>>({});
  useEffect(() => {
    try {
      setWatched(JSON.parse(localStorage.getItem(`teton-watched-${token}`) ?? '{}') as Record<string, number>);
    } catch {
      /* private mode */
    }
  }, [token]);
  // The deal's own team looking at the link: nothing is recorded.
  const push = useCallback(
    (e: Record<string, unknown>) => {
      if (e.kind === 'video' && typeof e.resourceId === 'number' && Number(e.value) > 0) {
        setWatched((w) => {
          const next = { ...w, [String(e.resourceId)]: (w[String(e.resourceId)] ?? 0) + Number(e.value) };
          try {
            localStorage.setItem(`teton-watched-${token}`, JSON.stringify(next));
          } catch {
            /* private mode */
          }
          return next;
        });
      }
      return team ? 0 : send(e);
    },
    [team, send, token],
  );
  useEffect(() => {
    void fetch(`/api/share/${token}/resources`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { room: ProspectRoom | null; plans?: FloorPlanInfo[]; docs?: Record<number, BcDoc> } | null) => {
        if (!j?.room) return;
        setRoom(j.room);
        setPlans(j.plans ?? []);
        setDocs(j.docs ?? {});
        try {
          setSeen(JSON.parse(localStorage.getItem(`teton-seen-${token}`) ?? '{}') as Record<string, string>);
        } catch {
          /* private mode */
        }
        if (new URLSearchParams(window.location.search).get('tab') === 'resources') setTabState('resources');
      });
  }, [token]);
  const isNew = useCallback((r: Resource) => seen[r.id] !== r.updatedAt, [seen]);
  /** Opened at least once (any version) on this device. */
  const everSeen = useCallback((r: Resource) => seen[r.id] != null, [seen]);
  /** They've been here before (so a card they've never seen was added since). */
  const returning = Object.keys(seen).length > 0;
  const markSeen = useCallback(
    (r: Resource) =>
      setSeen((s) => {
        const next = { ...s, [r.id]: r.updatedAt };
        try {
          localStorage.setItem(`teton-seen-${token}`, JSON.stringify(next));
        } catch {
          /* private mode */
        }
        return next;
      }),
    [token],
  );
  const select = useCallback(
    (s: Sel) => {
      setSel(s);
      setMenu(false);
      push(s === 'team' ? { target: 'team', kind: 'open' } : { target: 'item', resourceId: s, kind: 'open' });
      if (s !== 'team') {
        const r = room?.resources.find((x) => x.id === s);
        if (r) markSeen(r);
      }
      document.querySelector('[data-res-main]')?.scrollTo({ top: 0 });
      window.scrollTo({ top: 0 });
    },
    [push, room, markSeen],
  );
  const setTab = useCallback(
    (t: ProspectTabId) => {
      setTabState(t);
      if (t === 'resources') push(sel === 'team' ? { target: 'team', kind: 'open' } : { target: 'item', resourceId: sel, kind: 'open' });
      if ((t === 'calc' || t === 'matrix') && tabItems[t]) push({ target: 'item', resourceId: tabItems[t], kind: 'open' });
      window.scrollTo({ top: 0 });
    },
    [push, sel, tabItems.calc, tabItems.matrix], // eslint-disable-line react-hooks/exhaustive-deps
  );
  // Proposal pages they move to (after a few seconds there), for "keeps coming back to pricing".
  const lastPage = useRef<string | null>(null);
  useEffect(() => {
    if (tab !== 'proposal' || !proposalPage || proposalPage === lastPage.current) return;
    const t = setTimeout(() => {
      lastPage.current = proposalPage;
      push({ target: 'proposal', kind: 'page', detail: proposalPage });
    }, 4000);
    return () => clearTimeout(t);
  }, [tab, proposalPage, push]);
  const tabItem = tab === 'calc' || tab === 'matrix' ? tabItems[tab] : undefined;
  useHeartbeat(push, tab === 'proposal' ? { target: 'proposal', detail: proposalPage } : tabItem ? { target: 'item', resourceId: tabItem } : sel === 'team' ? { target: 'team' } : { target: 'item', resourceId: sel });
  const newCount = room ? room.resources.filter(isNew).length : 0;
  // Website rooms: the prospect's bookmarks, and a section to show once the room tab opens (from the Bookmarks tab).
  const bm = useBookmarks(token, room);
  const [jump, setJump] = useState<number | null>(null);
  // The room's first page tab: their bookmarks in place of the page.
  const [bmOpen, setBmOpen] = useState(false);
  const goSection = useCallback((id: number) => {
    setSel('team');
    setBmOpen(false);
    setJump(id);
    setTabState('resources');
  }, []);
  const openBookmarks = useCallback(() => {
    setSel('team');
    setBmOpen(true);
    setTabState('resources');
    window.scrollTo({ top: 0 });
  }, []);
  return { room, plans, docs, tab, setTab, sel, select, markSeen, isNew, everSeen, returning, watched, newCount, push, menu, setMenu, bm, jump, setJump, goSection, bmOpen, setBmOpen, openBookmarks };
}
export type ResourcesTab = ReturnType<typeof useResourcesTab>;

/** Phones: opens the sections sheet. Looks like the proposal's Contents button beside the same switch. */
export function SectionsButton({ rt, label }: { rt: ResourcesTab; /** Shown beside the icon (else icon only). */ label?: string }) {
  // A website room has its own page tabs and "On this page".
  if (rt.room?.style === 'website') return null;
  return (
    <button
      type="button"
      aria-label="Sections"
      aria-expanded={rt.menu}
      onClick={() => rt.setMenu(true)}
      title="Sections"
      className={`inline-flex flex-shrink-0 h-10 items-center justify-center gap-1.5 rounded-[10px] border text-[13px] font-semibold transition-colors duration-200 ${label ? 'px-3' : 'w-10'} ${rt.menu ? 'bg-teton-ink border-teton-ink text-white' : 'bg-white border-[#D5D9DE] text-teton-ink hover:bg-teton-almost-white'}`}
    >
      <svg className="w-4 h-4" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" aria-hidden="true">
        <path d="M2.5 4h11M2.5 8h11M2.5 12h7" />
      </svg>
      {label}
    </button>
  );
}

export function TabSwitch({ rt, tabs, className = '', agreementCount = 0 }: { rt: ResourcesTab; /** The tabs this person sees. */ tabs: ProspectTabId[]; className?: string; /** Agreement documents waiting for this person's review. */ agreementCount?: number }) {
  if (tabs.length < 2) return null;
  return (
    <SegGroup className={`relative inline-flex rounded-[10px] bg-[#F1EEE8] p-[3px] gap-0.5 ${className}`} thumbClass="bg-white shadow-sm rounded-[8px]" label="What to look at">
      {tabs.map((t) => (
        <button key={t} type="button" role="radio" aria-checked={rt.tab === t} onClick={() => rt.setTab(t)} className={`relative z-[1] flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 h-[30px] ${tabs.length > 3 ? 'px-1.5 sm:px-3 text-[12.5px] sm:text-[13px]' : 'px-3 text-[13px]'} rounded-[8px] font-semibold whitespace-nowrap transition-colors duration-200 ${rt.tab === t ? 'text-teton-ink' : 'text-[#6B7380]'}`}>
          {t === 'proposal' ? 'Proposal' : t === 'agreement' ? 'Agreement' : t === 'calc' ? (
            <>
              <span className={tabs.length > 3 ? 'sm:hidden' : 'hidden'}>ROI</span>
              <span className={tabs.length > 3 ? 'hidden sm:inline' : ''}>ROI calculator</span>
            </>
          ) : t === 'matrix' ? (
            <>
              <span className={tabs.length > 3 ? 'sm:hidden' : 'hidden'}>Matrix</span>
              <span className={tabs.length > 3 ? 'hidden sm:inline' : ''}>Decision matrix</span>
            </>
          ) : rt.room?.tabName ?? 'Resources'}
          {t === 'agreement' && agreementCount > 0 && <span className="min-w-[17px] h-[17px] px-1 rounded-full bg-[#E8664A] text-white text-[10px] font-bold grid place-items-center" aria-label={`${agreementCount} waiting for your review`}>{agreementCount}</span>}
          {t === 'resources' && rt.newCount > 0 && <span className="min-w-[17px] h-[17px] px-1 rounded-full bg-[#3F8CEA] text-white text-[10px] font-bold grid place-items-center">{rt.newCount}</span>}
        </button>
      ))}
    </SegGroup>
  );
}

const chip = 'inline-flex items-center h-[19px] px-[7px] rounded-full bg-[#F1EEE8] text-[#5A6270] text-[10.5px] font-semibold';

/** Messages on one card (comments made from it, and the team’s replies) for the people on this link. */
export interface ItemReplies {
  /** Comments and replies in its threads. */
  count: number;
  /** A team reply this browser hasn't seen (the card wasn't open since). */
  unread: boolean;
  /** The latest team reply: who (first name), what, when. */
  who: string;
  body: string | null;
  at: string | null;
}
type Thread = ReturnType<typeof useComments>['threads'][number];
/**
 * Per card: its conversation. A team reply counts as seen once the card has been open after it (remembered on this
 * device, like "new").
 */
export function useItemReplies(token: string, threads: Thread[], sel: Sel) {
  const key = `teton-replies-${token}`;
  const [seen, setSeen] = useState<Record<string, number>>({});
  useEffect(() => {
    try {
      setSeen(JSON.parse(localStorage.getItem(key) ?? '{}') as Record<string, number>);
    } catch {
      /* private mode */
    }
  }, [key]);
  const byItem = useMemo(() => {
    const m = new Map<number, { count: number; last: Thread['replies'][number] | null }>();
    for (const t of threads) {
      const id = /^res:(\d+)$/.exec(t.block ?? '')?.[1];
      if (!id) continue;
      const cur = m.get(Number(id)) ?? { count: 0, last: null };
      cur.count += 1 + t.replies.length;
      for (const c of t.replies) if (!c.prospect && (!cur.last || c.id > cur.last.id)) cur.last = c;
      m.set(Number(id), cur);
    }
    return m;
  }, [threads]);
  // Looking at a card marks its latest reply seen.
  useEffect(() => {
    if (sel === 'team') return;
    const last = byItem.get(sel)?.last;
    if (!last || (seen[sel] ?? 0) >= last.id) return;
    const next = { ...seen, [sel]: last.id };
    setSeen(next);
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      /* private mode */
    }
  }, [sel, byItem, seen, key]);
  return useCallback(
    (id: number): ItemReplies | null => {
      const x = byItem.get(id);
      if (!x) return null;
      return { count: x.count, unread: !!x.last && (seen[id] ?? 0) < x.last.id && sel !== id, who: x.last ? x.last.author.name.split(/\s+/)[0] : '', body: x.last?.body ?? null, at: x.last?.createdAt ?? null };
    },
    [byItem, seen, sel],
  );
}

function Card({ on, icon, bg, fg, title, sub, chips, fresh, onClick, rec = false, reply = null }: { on: boolean; icon: React.ReactNode; bg: string; fg?: string; title: string; sub: string | null; chips: string[]; fresh: boolean; onClick: () => void; rec?: boolean; reply?: ItemReplies | null }) {
  return (
    <button type="button" onClick={onClick} aria-current={on ? 'true' : undefined} className={`relative w-full flex gap-[11px] items-start text-left rounded-[13px] border bg-white px-3 py-[11px] mb-2 transition-[border-color,box-shadow] duration-200 motion-reduce:transition-none ${on ? 'border-teton-ink shadow-[0_0_0_1px_#1C2430,0_6px_16px_rgba(0,0,0,.07)]' : 'border-[#E8E4DC] hover:border-[#C9CDD3]'}`}>
      {on && <span className="hidden sm:block absolute -left-[15px] top-3 bottom-3 w-[3px] rounded bg-[#D9553F] [animation:fadeIn_.2s_ease-out]" aria-hidden="true" />}
      {fresh && <span className={`absolute top-2.5 w-2 h-2 rounded-full bg-[#3F8CEA] ${rec ? 'right-7' : 'right-2.5'}`} title="New" />}
      {rec && (
        <span className="absolute -top-2 -right-2 w-6 h-6 rounded-[7px] bg-[#8B5CF6] text-white text-[12px] grid place-items-center rotate-[14deg] shadow-[0_3px_6px_rgba(139,92,246,.35)]" title="Recommended" aria-hidden="true">
          ★
        </span>
      )}
      <span className="w-[38px] h-[38px] rounded-[10px] grid place-items-center flex-shrink-0 text-[16px] overflow-hidden" style={{ background: bg, color: fg }}>
        {icon}
      </span>
      <span className="min-w-0">
        <b className="block text-[13px] leading-snug pr-3">{title}</b>
        {sub && <small className="block text-[11.5px] leading-snug text-[#6B7380] mt-0.5 line-clamp-2">{sub}</small>}
        {(chips.length > 0 || rec || (reply && reply.count > 0)) && (
          <span className="flex flex-wrap gap-1.5 mt-1.5">
            {rec && <span className="inline-flex items-center gap-1 h-[19px] px-[7px] rounded-full bg-[#F1EFFF] text-[#5B4BC4] text-[10.5px] font-semibold">★ Recommended</span>}
            {chips.map((c) => <span key={c} className={chip}>{c}</span>)}
            {reply && reply.unread ? (
              <span className="inline-flex items-center gap-1 h-[19px] px-[7px] rounded-full bg-[#EAF2FD] text-[#1F5FB5] text-[10.5px] font-semibold"><span className="w-1.5 h-1.5 rounded-full bg-[#E5484D]" aria-hidden="true" />{reply.who} replied</span>
            ) : reply && reply.count > 0 ? (
              <span className={chip} title={`${reply.count} message${reply.count === 1 ? '' : 's'}`}>💬 {reply.count}</span>
            ) : null}
          </span>
        )}
      </span>
    </button>
  );
}

export function ResourcesView({ rt, token, allowComments, agreement = null, docRead = null, calcData = null, proposal = true, agreementTab = false }: { rt: ResourcesTab; token: string; allowComments: boolean; /** The link has an Agreement tab (an agreement was shared with this person). */ agreementTab?: boolean; /** The link has a proposal tab (for a website room's "open the proposal" buttons). */ proposal?: boolean; agreement?: AgreementState | null; /** What documents need to be read (null: they can't be on this link). */ docRead?: DocReadCtx | null; /** The shared version's figures, for the ROI calculator (null: the proposal isn't shown here). */ calcData?: { draft: QuoteDraft; outputs: StoredOutputs } | null }) {
  const comments = useComments();
  const room = rt.room!;
  const replies = useItemReplies(token, comments.threads, rt.sel);
  const booking = room.showBooking ? room.contact?.schedulingUrl ?? null : null;
  const ctx: ViewCtx = useMemo(
    () => ({
      mode: 'prospect',
      fileUrl: (r, o) => `/api/share/${token}/resources/${r.id}/file?${o?.f ? `f=${o.f}&` : ''}${o?.dl ? 'dl=1' : ''}`,
      planUrl: (pid) => `/api/share/${token}/floorplans/${pid}`,
      goUrl: (r, b) => `/api/share/${token}/resources/${r.id}/go${b ? `?b=${encodeURIComponent(b)}` : ''}`,
      resources: room.resources,
      plans: rt.plans,
      booking,
      onSelect: (id) => rt.select(id),
      onOpenProposal: (pageId) => {
        rt.setTab('proposal');
        if (pageId) setTimeout(() => void import('./ProspectContents').then((m) => m.goToPage(pageId)), 80);
      },
      track: (e) => rt.sel !== 'team' && rt.push({ target: 'item', resourceId: rt.sel, ...e }),
    }),
    [token, room, rt, booking],
  );
  const people = [room.contact, ...room.team].filter((p): p is RoomPerson => !!p);
  const phone = usePhone('(max-width: 639px)');
  // Sections start collapsed on every visit; opening a card (from a related link, say) opens its section.
  const [openSecs, setOpenSecs] = useState<Set<string>>(() => new Set());
  const toggle = (id: string) => setOpenSecs((o) => { const n = new Set(o); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const selSection = rt.sel === 'team' ? null : room.resources.find((x) => x.id === rt.sel)?.sectionId ?? null;
  useEffect(() => {
    if (selSection) setOpenSecs((o) => (o.has(selSection) ? o : new Set([...o, selSection])));
  }, [selSection]);
  const allOpen = room.sections.every((x) => openSecs.has(x.id));
  // Phones: sections start open; the reader can fold any of them away.
  const [phoneShut, setPhoneShut] = useState<Set<string>>(() => new Set());
  const togglePhone = (id: string) => setPhoneShut((o) => { const n = new Set(o); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  useEffect(() => {
    if (selSection) setPhoneShut((o) => { if (!o.has(selSection)) return o; const n = new Set(o); n.delete(selSection); return n; });
  }, [selSection]);
  const r = rt.sel === 'team' ? null : room.resources.find((x) => x.id === rt.sel) ?? null;
  // Website rooms: the page they're on, and where they were when they opened a card (to go back to).
  const [sitePage, setSitePage] = useState(() => room.roomSections.find((x) => x.id === rt.jump)?.pageId ?? room.pages[0]?.id ?? '');
  const siteY = useRef(0);
  // From the Bookmarks tab: show that section.
  const { jump, setJump } = rt;
  useEffect(() => {
    if (jump == null) return;
    const sec = room.roomSections.find((x) => x.id === jump);
    setJump(null);
    if (!sec) return;
    setSitePage(sec.pageId);
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    setTimeout(() => document.getElementById(`site-sec-${sec.id}`)?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' }), 120);
  }, [jump, setJump, room.roomSections]);
  // Website rooms: PDFs and images open in a pop-up over the page (with the section's other ones, to move between);
  // links go straight to the page, in a new tab. Anything else opens on its own page, as before.
  const [pop, setPop] = useState<{ items: Resource[]; i: number } | null>(null);
  const openFromSite = (id: number) => {
    const x = room.resources.find((c) => c.id === id);
    if (x && room.style === 'website' && (popsUp(x) || (x.kind === 'link' && x.url))) {
      rt.push({ target: 'item', resourceId: id, kind: 'open' });
      rt.markSeen(x);
      if (x.kind === 'link') {
        window.open(ctx.goUrl(x), '_blank', 'noopener,noreferrer');
        return;
      }
      const sec = room.roomSections.find((s) => s.pageId === sitePage && sectionCards(s).includes(id)) ?? room.roomSections.find((s) => sectionCards(s).includes(id));
      const items = sec ? sectionCards(sec).map((c) => room.resources.find((y) => y.id === c)).filter((y): y is Resource => popsUp(y)) : [x];
      setPop({ items, i: Math.max(0, items.findIndex((y) => y.id === id)) });
      return;
    }
    siteY.current = window.scrollY;
    rt.select(id);
  };
  // The deal-aware sections: plan check-offs, questions, and which sections they've seen.
  const [checks, setChecks] = useState(room.facts?.checks ?? {});
  const seenQ = useRef<{ ids: Set<number>; sent: Set<number>; t: ReturnType<typeof setTimeout> | null }>({ ids: new Set(), sent: new Set(), t: null });
  const onSeen = useCallback(
    (id: number) => {
      const q = seenQ.current;
      if (q.sent.has(id)) return;
      q.sent.add(id);
      q.ids.add(id);
      if (q.t) return;
      q.t = setTimeout(() => {
        const ids = [...q.ids];
        q.ids.clear();
        q.t = null;
        void fetch(`/api/share/${token}/sections/seen`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ids }), keepalive: true }).catch(() => {});
      }, 2500);
    },
    [token],
  );
  const live: SiteLive = {
    facts: { ...(room.facts ?? EMPTY_FACTS), checks },
    booking,
    contactName: room.contact?.name ?? null,
    onProposal: proposal ? () => rt.setTab('proposal') : undefined,
    onAgreement: agreementTab ? () => rt.setTab('agreement') : undefined,
    check: async (sid, stepId, done) => {
      const r = await fetch(`/api/share/${token}/sections/${sid}/check`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ stepId, done }) });
      const j = (await r.json().catch(() => ({}))) as { checks?: Record<string, { by: string; at: string }>; error?: string };
      if (!r.ok || !j.checks) return;
      setChecks((c) => ({ ...Object.fromEntries(Object.entries(c).filter(([k]) => !k.startsWith(`${sid}:`))), ...j.checks }));
    },
    qa: {
      threads: comments.threads,
      canAsk: allowComments,
      ask: async (sec, body) => {
        const r = await fetch(`/api/share/${token}/comments`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ block: `qa:${sec.id}`, label: sec.title, body }) });
        const j = (await r.json().catch(() => ({}))) as { threads?: typeof comments.threads; error?: string };
        if (!r.ok) return j.error ?? 'Couldn’t send your question';
        if (j.threads) comments.setThreads?.(j.threads);
        return null;
      },
    },
  };
  const backToSite = () => {
    rt.select('team');
    requestAnimationFrame(() => window.scrollTo({ top: siteY.current }));
  };
  // The ROI calculator: this person's numbers (saved for them), and its card's chips ("5.6× Teton's case").
  const hasCalc = !!calcData && room.resources.some((x) => x.kind === 'calculator');
  const cn = useCalcNumbers(token, hasCalc);
  const calcNotes = useProspectCalcNotes(token, r?.kind === 'calculator', hasCalc);
  // The card's choice of communities and products on the shared figures.
  const calcCard = room.resources.find((x) => x.kind === 'calculator') ?? null;
  const cDraft = useMemo(() => (calcData ? withCalcChoice(calcData.draft, calcCard?.calc) : null), [calcData, calcCard?.calc]);
  const cOut = calcData?.outputs ?? null;
  const calcChips = useMemo(() => {
    if (!hasCalc || !cDraft || !cOut || !cn.ready) return [];
    const pg = calcPage(cDraft, cOut, cn.overrides);
    const x = times(pg.mine.total / (pg.cost || 1));
    const n = pg.changed + pg.prodChanges.length;
    return n ? [`${n} changed`, `${x} yours`] : [`${x} Teton’s case`];
  }, [hasCalc, cDraft, cOut, cn.ready, cn.overrides]);
  // The ROI snapshot sections: Teton's case and this person's numbers; the button opens the calculator (its own tab
  // when the link has one), where Measuring success glows for a moment.
  const roiBase = useMemo(() => (hasCalc && cDraft && cOut ? calcPage(cDraft, cOut, {}) : null), [hasCalc, cDraft, cOut]);
  const roiMine = useMemo(() => (hasCalc && cDraft && cOut && cn.ready && cn.canEdit ? calcPage(cDraft, cOut, cn.overrides) : null), [hasCalc, cDraft, cOut, cn.ready, cn.canEdit, cn.overrides]);
  live.roi = {
    base: roiBase,
    mine: roiMine,
    open: calcCard && hasCalc ? () => (openFromSite(calcCard.id), glowMeasuring()) : undefined,
    note: calcData ? null : 'The calculator isn’t available right now.',
  };
  const look = (x: Resource) => cardLook(x);
  const chipsOf = (x: Resource) => {
    const info = x.kind === 'floorplan' ? rt.plans.find((p) => p.planId === x.planId) : null;
    if (info) return [`${info.roomsTagged} rooms`];
    if (x.kind === 'calculator') return calcChips;
    if (x.kind === 'document') {
      const doc = rt.docs[x.id];
      const n = doc ? bcPagesOf(doc.layout).length : 0;
      return [n ? `${n} ${n === 1 ? 'page' : 'pages'}` : null, x.allowDownload ? '⤓ PDF' : null].filter((c): c is string => !!c);
    }
    return [fileKind(x), x.file && x.file.mime !== 'video/mp4' && !x.file.mime.startsWith('video/') ? sizeOf(x.file.size) : null, x.duration ? `${Math.round(x.duration / 60)} min` : null, x.kind === 'link' ? 'Link' : null, x.kind === 'embed' && metaOf(x).label === 'Deck' ? 'Deck' : null, x.file && x.allowDownload && x.kind === 'file' ? '⤓ Download' : null].filter((c): c is string => !!c);
  };
  // The sections list: in the side panel (wider screens, sections start closed) and in the phone's sections sheet (open).
  const standardList = (isOpen: Set<string> | ((id: string) => boolean), onToggle: (id: string) => void, expandAll: boolean) => {
    const opened = (id: string) => (typeof isOpen === 'function' ? isOpen(id) : isOpen.has(id));
    return (
      <>
        <div data-nv-sec>
          <p className="text-[10px] font-extrabold uppercase tracking-[1.6px] text-[#8A919C] mx-1.5 mb-2">Start here</p>
          <Card
            on={rt.sel === 'team'}
            icon="👋"
            bg="#FDF0EE"
            title="Your Team"
            sub={`Who’s working on your ${room.resources.length ? 'project' : 'proposal'}, and how to reach us`}
            chips={people.length ? [`${people.length} ${people.length === 1 ? 'person' : 'people'}`] : []}
            fresh={false}
            onClick={() => rt.select('team')}
          />
        </div>
        {expandAll && room.sections.length > 1 && (
          <div className="flex justify-end mx-1.5 mt-1">
            <button type="button" className="text-[11.5px] font-semibold text-[#1F5FB5] hover:underline" onClick={() => setOpenSecs(allOpen ? new Set() : new Set(room.sections.map((x) => x.id)))}>
              {allOpen ? 'Collapse all' : 'Expand all'}
            </button>
          </div>
        )}
        {room.sections.map((s) => {
          const list = room.resources.filter((x) => x.sectionId === s.id);
          if (!expandAll && !list.length) return null;
          const open = opened(s.id);
          const fresh = list.some((x) => rt.isNew(x));
          return (
            <div key={s.id} data-nv-sec className="mt-1">
              <button type="button" aria-expanded={open} onClick={() => onToggle(s.id)} className="w-full flex items-center gap-2 rounded-[11px] px-1.5 py-2.5 text-left hover:bg-white/70 transition-colors duration-150">
                <span className={`w-5 h-5 grid place-items-center text-[10px] text-[#6B7380] transition-transform duration-300 motion-reduce:transition-none ${open ? 'rotate-90' : ''}`} aria-hidden="true">▶</span>
                <span className="flex-1 min-w-0 truncate text-[10.5px] font-extrabold uppercase tracking-[1.4px] text-[#5A6270]">{s.name}</span>
                {!open && (
                  <span className="flex" aria-hidden="true">
                    {list.slice(0, 3).map((x, i) => (
                      <span key={x.id} className={`w-5 h-5 rounded-md overflow-hidden grid place-items-center text-[10px] border-[1.5px] border-[#F6F3EE] ${i ? '-ml-1.5' : ''}`} style={{ background: look(x).bg, color: look(x).fg }}>
                        {look(x).node}
                      </span>
                    ))}
                  </span>
                )}
                {fresh && <span className="w-2 h-2 rounded-full bg-[#3F8CEA]" title="Something new" />}
                <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-[#E9E5DE] text-[11px] font-bold text-[#5A6270] grid place-items-center">{list.length}</span>
              </button>
              <Collapse open={open}>
                <div className="pt-1 pb-1">
                  {list.map((x) => (
                    <Card key={x.id} on={rt.sel === x.id} icon={look(x).node} bg={look(x).bg} fg={look(x).fg} title={x.title} sub={x.description} chips={chipsOf(x)} fresh={rt.isNew(x)} rec={x.recommended} reply={replies(x.id)} onClick={() => rt.select(x.id)} />
                  ))}
                </div>
              </Collapse>
            </div>
          );
        })}
      </>
    );
  };
  // Phones: the sections open in a sheet from the header's menu button; picking anything closes it.
  useEffect(() => {
    if (agreement?.open) rt.setMenu(false);
  }, [agreement?.open]); // eslint-disable-line react-hooks/exhaustive-deps
  const newN = room.resources.filter((x) => rt.isNew(x)).length;
  // The card that's open (or Your Team): the same in both styles.
  const mainEl = (
    <>
      {r && r.kind === 'calculator' ? (
        <main data-res-main className="flex-1 min-w-0">
          {calcData && cn.ready ? (
            <RoiCalcPage key={r.id} draft={cDraft ?? calcData.draft} outputs={calcData.outputs} overrides={cn.canEdit ? cn.overrides : {}} onChange={cn.canEdit ? cn.change : undefined} standalone={!cn.canEdit} lockPerf={cn.lockPerf} title={r.title} welcome={cn.welcome} onWelcomeDone={cn.doneWelcome} person={cn.name} pdfFile={(o) => `/api/share/${encodeURIComponent(token)}/calculator/pdf?o=${encodeURIComponent(JSON.stringify(o))}`} onDownload={() => rt.push({ target: 'item', resourceId: r.id, kind: 'download' })} notes={calcNotes.slots} />
          ) : (

            <p className="px-8 pt-8 text-[14px] text-teton-ui-gray">{calcData ? 'Loading your numbers…' : 'The calculator isn’t available right now.'}</p>
          )}
          {calcNotes.ui}
        </main>
      ) : r && r.kind === 'matrix' ? (
        <main data-res-main className="flex-1 min-w-0">
          <ProspectMatrix key={r.id} token={token} />
        </main>
      ) : (
      <main data-res-main className="flex-1 min-w-0 px-4 sm:px-8 lg:px-11 pt-6 sm:pt-8 pb-28 sm:pb-16">
        <div className="max-w-[920px] mx-auto">
          {r && r.kind === 'document' ? (
            rt.docs[r.id] && docRead ? (
              <ProspectDocReader key={r.id} r={r} doc={rt.docs[r.id]} c={docRead} canComment={allowComments && r.comments} phone={phone} track={(e) => rt.push({ target: 'item', resourceId: r.id, ...e })} onClose={() => rt.select('team')} />
            ) : (
              <p className="text-[14px] text-teton-ui-gray">This document isn’t available right now.</p>
            )
          ) : r ? (
            <ResourceView
              key={r.id}
              r={r}
              ctx={ctx}
              actions={
                allowComments ? (
                  <button type="button" onClick={() => comments.open({ target: { page: null, block: `res:${r.id}`, label: r.title } })} className="h-[38px] px-4 rounded-[10px] border border-[#D5D9DE] bg-white text-[13px] font-semibold inline-flex items-center gap-1.5 hover:bg-teton-almost-white">
                    💬 Comment
                  </button>
                ) : null
              }
            />
          ) : (
            <TeamView room={room} onOpen={(id) => rt.select(id)} />
          )}
        </div>
      </main>
      )}
    </>
  );
  if (room.style === 'website')
    return (
      <div className="min-h-[calc(100dvh-61px)] bg-[#FBF8F3] [animation:fadeIn_.2s_ease-out] motion-reduce:[animation:none]">
        {r ? (
          <div key={r.id}>
            <div className="sticky top-[61px] z-20 border-b border-[#E8E4DC] bg-[#FBF8F3]/90 backdrop-blur px-3 sm:px-8 py-2 max-sm:static">
              <button type="button" onClick={backToSite} className="min-h-[40px] px-3 rounded-[10px] text-[14px] font-semibold text-teton-ink hover:bg-white inline-flex items-center gap-2 transition-colors">
                ← Back to {room.site.title}
              </button>
            </div>
            {mainEl}
          </div>
        ) : (
          <MarksContext.Provider value={rt.bm.marks}>
          <SiteView
            data={{ site: room.site, pages: room.pages, sections: room.roomSections, resources: room.resources, contact: room.contact, team: room.team, customer: room.customer, booking, logoUrl: room.logoAt ? `/api/share/${token}/logo?v=${room.logoAt}` : null }}
            page={sitePage}
            setPage={(id) => (setSitePage(id), window.scrollTo({ top: 0 }))}
            onOpen={openFromSite}
            onProposal={proposal ? () => rt.setTab('proposal') : undefined}
            ctx={ctx}
            live={live}
            onSeen={onSeen}
            bookmarks={rt.bm.on ? { saved: rt.bm.shown.length > 0, open: rt.bmOpen, setOpen: rt.setBmOpen, view: <BookmarksView b={rt.bm} room={room} goSection={rt.goSection} openCard={openFromSite} /> } : null}
            media={room.videos?.length ? { videos: room.videos, src: (v) => `/api/share/${token}/videos/${v.id}?v=${encodeURIComponent(v.updatedAt)}`, track: (v, e) => void fetch(`/api/share/${token}/videos/${v.id}/play`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(e), keepalive: true }).catch(() => {}), dismissKey: token } : null}
          />
          </MarksContext.Provider>
        )}
        <FilePop open={pop} ctx={ctx} onClose={() => setPop(null)} />
      </div>
    );
  return (
    <div className="sm:flex min-h-[calc(100dvh-61px)] bg-[#FBF8F3] [animation:fadeIn_.2s_ease-out] motion-reduce:[animation:none]" style={{ fontFamily: 'Inter, system-ui, sans-serif' }}>
      <aside className={`no-print max-sm:hidden flex-shrink-0 border-r border-[#ECE8DF] bg-[#F6F3EE] sticky top-[61px] h-[calc(100dvh-61px)] overflow-hidden overscroll-contain ${room.novelty ? 'sm:w-[348px]' : 'sm:w-[332px]'}`}>
        {room.novelty ? (
          <nav aria-label={room.tabName} className="h-full">
            <NoveltyPanel rt={rt} room={room} replies={replies} agreement={agreement} />
          </nav>
        ) : (
        <ScrollPanel names={['Start here', ...room.sections.map((s) => s.name)]}>
          <nav aria-label={room.tabName} className="pl-[18px] pr-7 py-[18px]">
            {standardList(openSecs, toggle, true)}
          </nav>
        </ScrollPanel>
        )}
      </aside>
      {phone && (
        <SwipeSheet open={rt.menu} onClose={() => rt.setMenu(false)} title={room.tabName} eyebrow={`${room.resources.length} item${room.resources.length === 1 ? '' : 's'}${newN ? ` · ${newN} new` : ''}`}>
          <nav aria-label={`${room.tabName} sections`} className={room.novelty ? '' : 'pt-1'}>
            {room.novelty ? <NoveltyGroups rt={rt} room={room} replies={replies} agreement={agreement} /> : standardList((id) => !phoneShut.has(id), togglePhone, false)}
          </nav>
        </SwipeSheet>
      )}
      {mainEl}
    </div>
  );
}

function Contact({ p, size = 13 }: { p: RoomPerson; size?: number }) {
  return (
    <p className="flex flex-wrap gap-x-4 gap-y-1 mt-2" style={{ fontSize: size }}>
      <a href={`mailto:${p.email}`} className="inline-flex gap-1.5 items-center hover:underline">
        <span className="text-[#8A919C]">✉</span>
        {p.email}
      </a>
      {p.phone && (
        <a href={`tel:${p.phone.replace(/[^\d+]/g, '')}`} className="inline-flex gap-1.5 items-center hover:underline">
          <span className="text-[#8A919C]">☏</span>
          {p.phone}
        </a>
      )}
      {p.linkedin && (
        <a href={p.linkedin} target="_blank" rel="noopener noreferrer" aria-label={`${p.name} on LinkedIn`} title={`${p.name} on LinkedIn`} className="inline-flex items-center rounded-[4px] transition-opacity hover:opacity-80">
          <svg viewBox="0 0 24 24" width={size + 5} height={size + 5} aria-hidden="true">
            <rect width="24" height="24" rx="4" fill="#0A66C2" />
            <path fill="#fff" d="M6.94 9.5H4.56V19h2.38V9.5ZM5.75 5.5a1.38 1.38 0 1 0 0 2.76 1.38 1.38 0 0 0 0-2.76ZM19.44 13.6c0-2.56-.55-4.3-3.52-4.3-1.43 0-2.39.78-2.78 1.53h-.04V9.5H10.8V19h2.37v-4.7c0-1.24.24-2.44 1.77-2.44 1.51 0 1.53 1.42 1.53 2.52V19h2.38v-5.4Z" />
          </svg>
        </a>
      )}
    </p>
  );
}

function TeamView({ room, onOpen }: { room: ProspectRoom; onOpen?: (id: number) => void }) {
  const c = room.contact;
  const first = c?.name.split(/\s+/)[0];
  return (
    <div className="[animation:fadeUp_.25s_ease-out] motion-reduce:[animation:none]">
      <p className="text-[11px] font-extrabold uppercase tracking-[3px] text-[#D9553F]">Your Teton team</p>
      <h1 className="mt-1.5 text-[26px] sm:text-[30px] font-semibold leading-tight tracking-[-.5px]">{room.heading}</h1>
      <p className="mt-2 text-[14px] leading-relaxed text-[#5A6270] max-w-[620px]">The people working with you. Reach any of us directly{first ? `; ${first} is your main point of contact` : ''}.</p>
      {c && (
        <div className="mt-5 rounded-[18px] border border-[#E8E4DC] bg-white p-4 sm:p-5 shadow-[0_1px_2px_rgba(0,0,0,.03)]">
          <div className="grid sm:grid-cols-[150px_1fr] gap-4 sm:gap-[22px]">
            <PersonPhoto name={c.name} photoUrl={c.photoUrl} size={150} square className="max-sm:!w-24 max-sm:!h-24" />
            <div className="min-w-0">
              {/* The pill and the ways to reach them share a row (same height). */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-block rounded-full bg-[#FDF0EE] p-2 text-[11px] leading-[14px] font-semibold text-[#B4442C]">Your main point of contact</span>
                <div className="flex flex-wrap gap-1.5">
                  <a href={`mailto:${c.email}`} className="h-[30px] px-3 rounded-[9px] bg-teton-ink text-white text-[12.5px] font-semibold inline-flex items-center hover:opacity-90 transition-opacity">
                    Email {first}
                  </a>
                  {room.showBooking && c.schedulingUrl && (
                    <a href={c.schedulingUrl} target="_blank" rel="noopener noreferrer" className="h-[30px] px-3 rounded-[9px] border border-[#D5D9DE] bg-white text-[12.5px] font-semibold inline-flex items-center hover:bg-teton-almost-white transition-colors">
                      Book a meeting
                    </a>
                  )}
                  {c.phone && (
                    <a href={`tel:${c.phone.replace(/[^\d+]/g, '')}`} className="h-[30px] px-3 rounded-[9px] border border-[#D5D9DE] bg-white text-[12.5px] font-semibold inline-flex items-center hover:bg-teton-almost-white transition-colors">
                      Call
                    </a>
                  )}
                </div>
              </div>
              <h2 className="mt-2 text-[22px] font-semibold tracking-[-.3px]">{c.name}</h2>
              <p className="text-[13.5px] text-[#5A6270]">{c.title ? `${c.title} · ` : ''}Teton</p>
              <Contact p={c} />
              {c.bio && <p className="mt-2 text-[12.5px] leading-relaxed text-[#5A6270]">{c.bio}</p>}
            </div>
          </div>
          {/* The note runs the card's width, under the photo, lined up with its left edge. */}
          {room.note && <p className="mt-4 rounded-r-[10px] border-l-[3px] border-[#D9553F] bg-[#FBF8F3] px-3 py-2.5 text-[12.5px] leading-relaxed text-[#3A4250] whitespace-pre-wrap">{room.note}</p>}
        </div>
      )}
      {room.resources.some((x) => x.recommended) && (
        <>
          <p className="mt-6 mb-2.5 text-[10.5px] font-extrabold uppercase tracking-[1.6px] text-[#7C6FF0]">★ {first ? `${first} recommends` : 'Recommended'}</p>
          <div className="grid gap-2.5 md:grid-cols-2">
            {room.resources
              .filter((x) => x.recommended)
              .map((x) => (
                <button key={x.id} type="button" onClick={() => onOpen?.(x.id)} className="flex items-center gap-3 rounded-[14px] border border-[#E4DFFB] bg-[#FAF9FF] px-3.5 py-3 text-left transition-colors duration-150 hover:border-[#C7C0FF]">
                  <span className="w-[38px] h-[38px] rounded-[10px] grid place-items-center flex-shrink-0 text-[16px] overflow-hidden" style={{ background: cardLook(x).bg, color: cardLook(x).fg }} aria-hidden="true">
                    {cardLook(x).node}
                  </span>
                  <span className="min-w-0 flex-1">
                    <b className="block truncate text-[13.5px] font-semibold">{x.title}</b>
                    {x.description && <span className="block truncate text-[12px] text-[#6B7380]">{x.description}</span>}
                  </span>
                  <span className="flex-shrink-0 text-[12px] font-semibold text-[#5B4BC4]">Open →</span>
                </button>
              ))}
          </div>
        </>
      )}
      {room.team.length > 0 && (
        <>
          <p className="mt-7 mb-2.5 text-[10.5px] font-extrabold uppercase tracking-[1.6px] text-[#8A919C]">Also on your team</p>
          <div className="grid gap-3 md:grid-cols-2">
            {room.team.map((m) => (
              <div key={m.userId} className="flex gap-3.5 rounded-[15px] border border-[#E8E4DC] bg-white p-3.5">
                <PersonPhoto name={m.name} photoUrl={m.photoUrl} size={54} />
                <div className="min-w-0">
                  <b className="block text-[14px]">{m.name}</b>
                  {m.title && <p className="text-[12px] text-[#5A6270]">{m.title}</p>}
                  {m.line && <p className="mt-1.5 text-[12px] leading-snug text-[#5A6270]">{m.line}</p>}
                  <Contact p={m} size={12} />
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
