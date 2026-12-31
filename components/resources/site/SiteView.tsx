'use client';

/**
 * A website-style deal room: the header (title, subtitle, Status card), the page tabs and the sections on the page.
 * The same view is the prospect's page and the rep's editor: with `edit`, titles and text can be changed in place and
 * each section gets its toolbar. Cards open on their own page (onOpen); a Large embed shows its card right here.
 */
import { SwipeSheet } from '@/components/form/SwipeSheet';
import { NoteButton, NoteMark, VideoDock, type SiteMedia } from './VideoDock';
import type { RoomVideo } from '@/lib/resources/roomVideo';
import { useEffect, useRef, useState } from 'react';
import { SegGroup } from '@/components/form/SegGroup';
import type { RoomPerson } from '@/lib/data/dealRooms';
import { Picks } from './SitePicks';
import type { Resource } from '@/lib/resources/model';
import { sectionTypeName, type RoomPage, type RoomSection, type SiteHeader } from '@/lib/resources/site';
import { PersonPhoto } from '../Person';
import { ResourceView, type ViewCtx } from '../Viewers';
import { LiveBody, type SiteLive } from './LiveSections';
import { EMPTY_FACTS } from '@/lib/resources/site';
import { BookmarkIcon, CalcTileVideo, CardTile, Grow, MarkBtn, Pop, SaveSection, SectionComments, StarBtn, btnPri, btnSec, paras } from './parts';
import { Carousel, Layout } from './SiteMedia';

export interface SiteEdit {
  /** The calculator has no walkthrough yet: its tile offers one. */
  calcVideo?: (() => void) | null;
  setSite: (p: Partial<SiteHeader>) => void;
  setPages: (p: RoomPage[]) => void;
  /** Opens the add-a-section drawer for this spot (after: a section's id, 0 for the top). */
  addAt: (pageId: string, after: number) => void;
  patch: (id: number, p: { title?: string; hidden?: boolean; body?: unknown }) => void;
  remove: (s: RoomSection) => void;
  move: (s: RoomSection, by: -1 | 1) => void;
  moveToPage: (s: RoomSection, pageId: string) => void;
  /** Opens the card picker for a section's cards (or, with `one`, for one card: a layout block's). */
  pickCards: (s: RoomSection, one?: (id: number) => void) => void;
  /** A second copy just below (showing the same cards). */
  duplicate: (s: RoomSection) => void;
  /** Saves a copy to Library › Saved sections. */
  save: (s: RoomSection) => void;
  /** Who's editing: their own photo can change from the Welcome and Team sections. */
  me: number;
  /** The customer's logo (null: take it away). */
  setLogo: (f: File | null) => Promise<void>;
  /** Your profile photo (everywhere you show). */
  setPhoto: (f: File) => Promise<void>;
  /** Where a card or a section is in the room's Recommendations (1-based; 0: starred but in none; null: not starred). */
  starOf: (kind: 'c' | 's', id: number) => number | null;
  /** Stars a card or section (into the Recommendations, made if there are none), or takes its star off. */
  star: (kind: 'c' | 's', id: number) => void;
  /** Shows a section (switching page first). */
  goTo: (id: number) => void;
  /** A section's note: its button in the toolbar, and its bar under the title once there is one. */
  noteTool?: (s: RoomSection) => React.ReactNode;
  noteBar?: (s: RoomSection, play: () => void) => React.ReactNode;
}

export interface SiteData {
  site: SiteHeader;
  pages: RoomPage[];
  sections: RoomSection[];
  resources: Resource[];
  contact: RoomPerson | null;
  team: RoomPerson[];
  customer: string;
  /** The contact's booking page, when the room offers it. */
  booking: string | null;
  /** The customer's logo (null: their initials show). */
  logoUrl?: string | null;
}

const badge = (customer: string) => {
  const w = customer.trim().split(/\s+/).filter(Boolean);
  if (!w.length) return '·';
  return w[0].length <= 4 && w[0] === w[0].toUpperCase() ? w[0] : w.slice(0, 3).map((x) => x[0]!.toUpperCase()).join('');
};

export function SiteView({ data, page, setPage, onOpen, onProposal, ctx, edit = null, stickyTop: topIn = 61, seen = null, live = null, onSeen, bookmarks = null, media = null }: { data: SiteData; page: string; setPage: (id: string) => void; onOpen: (id: number) => void; onProposal?: () => void; ctx: ViewCtx; edit?: SiteEdit | null; stickyTop?: number; /** Rep: a section's "seen" line. */ seen?: ((s: RoomSection) => string | null) | null; /** The deal-aware sections' figures and actions. */ live?: SiteLive | null; /** The prospect had a section in view (for a moment). */ onSeen?: (id: number) => void; /** The prospect's bookmarks: the first page tab (an icon: filled once something's saved), and what shows when it's picked. */ bookmarks?: { saved: boolean; open: boolean; setOpen: (open: boolean) => void; view: React.ReactNode } | null; /** The rep's room video and section notes. */ media?: SiteMedia | null }) {
  const stickyTop = useHeaderHeight(topIn, !edit);
  const { site, pages } = data;
  const [note, setNote] = useState<RoomVideo | null>(null);
  const noteOf = (id: number) => media?.videos.find((v) => v.sectionId === id) ?? null;
  const cur = pages.find((p) => p.id === page) ?? pages[0];
  const secs = data.sections.filter((s) => s.pageId === cur?.id && (edit || !s.hidden));
  const [onSec, setOnSec] = useState<number | null>(null);
  // Section notes the prospect has played (kept per link), and the 8 s pulse each time they open a room page.
  const playedKey = media?.dismissKey ? `teton-notes-played-${media.dismissKey}` : null;
  const [played, setPlayed] = useState<number[]>([]);
  useEffect(() => {
    if (!playedKey) return;
    try {
      const a = JSON.parse(localStorage.getItem(playedKey) ?? '[]');
      if (Array.isArray(a)) setPlayed(a.filter((x) => typeof x === 'number'));
    } catch {}
  }, [playedKey]);
  const markPlayed = (id: number) =>
    setPlayed((p) => {
      if (p.includes(id)) return p;
      const n = [...p, id];
      try {
        if (playedKey) localStorage.setItem(playedKey, JSON.stringify(n));
      } catch {}
      return n;
    });
  const [pulse, setPulse] = useState(true);
  useEffect(() => {
    setPulse(true);
    const t = setTimeout(() => setPulse(false), 8000);
    return () => clearTimeout(t);
  }, [cur?.id, bookmarks?.open]);
  const who = data.contact ? data.contact.name.split(/\s+/)[0]! : 'your Teton team';
  // A page tab's marker: ▶ if any of its notes is a video; played once every one has been.
  const markCol = !edit && secs.some((s) => noteOf(s.id));
  const pageNotes = (pid: string) => (edit ? [] : data.sections.filter((s) => s.pageId === pid && !s.hidden).map((s) => noteOf(s.id)).filter((v): v is RoomVideo => !!v));
  // "On this page": the section in view.
  useEffect(() => {
    const els = secs.map((s) => document.getElementById(`site-sec-${s.id}`)).filter((x): x is HTMLElement => !!x);
    if (!els.length || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver((es) => {
      const vis = es.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
      if (vis) setOnSec(Number(vis.target.id.replace('site-sec-', '')));
    }, { rootMargin: '-30% 0px -60% 0px' });
    els.forEach((e) => io.observe(e));
    return () => io.disconnect();
  }, [secs.map((s) => s.id).join(',')]); // eslint-disable-line react-hooks/exhaustive-deps
  // A section counts as seen once a good part of it has been on screen for a moment.
  useEffect(() => {
    if (!onSeen || typeof IntersectionObserver === 'undefined') return;
    const timers = new Map<number, ReturnType<typeof setTimeout>>();
    const io = new IntersectionObserver(
      (es) =>
        es.forEach((e) => {
          const id = Number(e.target.id.replace('site-sec-', ''));
          if (e.isIntersecting && !timers.has(id)) timers.set(id, setTimeout(() => onSeen(id), 1500));
          else if (!e.isIntersecting) {
            clearTimeout(timers.get(id));
            timers.delete(id);
          }
        }),
      { threshold: [0.35] },
    );
    secs.forEach((s) => {
      const el = document.getElementById(`site-sec-${s.id}`);
      if (el) io.observe(el);
    });
    return () => (io.disconnect(), timers.forEach((t) => clearTimeout(t)));
  }, [secs.map((s) => s.id).join(','), !!onSeen]); // eslint-disable-line react-hooks/exhaustive-deps
  const reduce = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const go = (id: number) => document.getElementById(`site-sec-${id}`)?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
  const [goTo, setGoTo] = useState(false);
  // Prospect, on a phone: a section with a note (or View Full Proposal) puts its actions on their own row above the
  // title, so the buttons show their words; otherwise Save and Comment sit beside the title.
  const ownRow = (s: RoomSection) => !!noteOf(s.id) || s.type === 'proposal' || (s.type === 'pricing' && s.body.proposalLink);
  const goSection = (id: number) => {
    const s = data.sections.find((x) => x.id === id);
    if (bookmarks?.open) bookmarks.setOpen(false);
    if (s && s.pageId !== cur?.id) (setPage(s.pageId), setTimeout(() => go(id), 120));
    else go(id);
  };
  const st = site.status;
  const statusRows = [['Stage', st.stage, 'stage'], ['Next milestone', st.next, 'next'], ['Decision target', st.decision, 'decision']] as const;
  const showStatus = edit ? true : st.show && statusRows.some((r) => r[1]);

  return (
    <div className="min-w-0" style={{ fontFamily: 'Inter, system-ui, sans-serif' }}>
      {/* The header. */}
      <header className="relative overflow-hidden bg-[#151517] text-white px-5 sm:px-[max(20px,5vw)] pt-9 sm:pt-14 pb-8 sm:pb-10">
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 [background-image:radial-gradient(rgba(255,255,255,.07)_1px,transparent_1px)] [background-size:22px_22px] [mask-image:linear-gradient(180deg,#000_30%,transparent)]" />
        <div aria-hidden="true" className="pointer-events-none absolute -right-40 -top-44 w-[720px] h-[520px] bg-[radial-gradient(closest-side,rgba(102,201,149,.28),transparent)]" />
        <div className={`relative mx-auto max-w-[1180px] grid gap-6 ${showStatus ? 'lg:grid-cols-[minmax(0,1fr)_380px] lg:items-end' : ''}`}>
          <div className="min-w-0">
            <div className="flex items-center gap-2.5 mb-5 sm:mb-6">
              <span className="w-11 h-11 sm:w-[52px] sm:h-[52px] rounded-[14px] grid place-items-center bg-[#26272B] border border-[#3A3C41]" aria-hidden="true">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/TetonWhiteSymbol.png" alt="" className="w-6 sm:w-7" />
              </span>
              <span className="text-[#8A8F96] text-[15px]" aria-hidden="true">+</span>
              <CustomerLogo customer={data.customer} url={data.logoUrl ?? null} edit={edit} />
            </div>
            {edit ? (
              <>
                <HeroText label="Room title" value={site.title} max={120} onChange={(v) => edit.setSite({ title: v.replace(/\n/g, ' ') })} className="w-full text-[32px] sm:text-[clamp(34px,5vw,54px)] font-bold tracking-[-.03em] leading-[1.08] rounded-md outline outline-[1.5px] outline-dashed outline-transparent outline-offset-4 hover:outline-white/35 focus:outline-solid focus:outline-[#66C995] transition-[outline-color] duration-200" />
                <HeroText label="Room subtitle" value={site.subtitle} max={300} onChange={(v) => edit.setSite({ subtitle: v })} className="mt-3 w-full max-w-[56ch] text-[15px] sm:text-[17px] leading-relaxed text-[#C2C6CB] rounded-md outline outline-[1.5px] outline-dashed outline-transparent outline-offset-4 hover:outline-white/35 focus:outline-solid focus:outline-[#66C995] transition-[outline-color] duration-200" />
                <p className="mt-2 text-[12px] text-[#8A8F96]">Click the title or subtitle to change it. {'{customer}'} is the customer’s name.</p>
              </>
            ) : (
              <>
                <h1 className="text-[32px] sm:text-[clamp(34px,5vw,54px)] font-bold tracking-[-.03em] leading-[1.05] break-words">{site.title}</h1>
                {site.subtitle && <p className="mt-3.5 max-w-[56ch] text-[15px] sm:text-[17px] leading-relaxed text-[#C2C6CB] whitespace-pre-wrap">{site.subtitle}</p>}
              </>
            )}
          </div>
          {showStatus && (
            <div className={`rounded-[18px] border border-white/10 bg-white/5 p-4 sm:p-5 backdrop-blur ${edit && !st.show ? 'opacity-60' : ''}`}>
              <div className="flex items-center gap-2 mb-3">
                <h2 className="flex-1 text-[13px] font-semibold text-[#B4B8BD]">Status</h2>
                {edit && (
                  <button type="button" role="switch" aria-checked={st.show} aria-label="Show the Status card" onClick={() => edit.setSite({ status: { ...st, show: !st.show } })} className="flex items-center gap-2 text-[12px] text-[#B4B8BD] min-h-[32px]">
                    {st.show ? 'Shown' : 'Hidden'}
                    <span className={`relative w-[34px] h-5 rounded-full transition-colors duration-200 motion-reduce:transition-none ${st.show ? 'bg-[#66C995]' : 'bg-white/20'}`}>
                      <span className={`absolute left-0 top-[3px] h-[14px] w-[14px] rounded-full bg-white transition-transform duration-200 motion-reduce:transition-none ${st.show ? 'translate-x-[17px]' : 'translate-x-[3px]'}`} />
                    </span>
                  </button>
                )}
              </div>
              {statusRows
                .filter((r) => edit || r[1])
                .map(([label, v, k], i) => (
                  <div key={k} className={`flex items-baseline justify-between gap-3 py-2.5 text-[14px] ${i ? 'border-t border-white/[.08]' : 'pt-0'}`}>
                    <span className="text-[#B4B8BD] flex-none">{label}</span>
                    {edit ? (
                      <input aria-label={label} value={v} placeholder={k === 'stage' ? 'e.g. Pilot scoping' : k === 'next' ? 'e.g. Pilot sites confirmed · Jan 16' : 'e.g. Feb 27'} onChange={(e) => edit.setSite({ status: { ...st, [k]: e.target.value } })} className="min-w-0 flex-1 bg-transparent text-right font-semibold placeholder:font-normal placeholder:text-white/30 rounded outline-none focus:bg-white/5" />
                    ) : (
                      <b className="font-semibold text-right">{v}</b>
                    )}
                  </div>
                ))}
            </div>
          )}
        </div>
      </header>

      {/* The page tabs. */}
      {(pages.length > 1 || edit || bookmarks) && (
        <nav aria-label="Room pages" className="sticky z-20 border-b border-[#E8E4DC] bg-[#FBF8F3]/90 backdrop-blur px-5 sm:px-[max(20px,5vw)]" style={{ top: stickyTop }}>
          <div className="mx-auto max-w-[1180px] flex items-center gap-2">
            <div className="min-w-0 flex-1 overflow-x-auto [scrollbar-width:none] py-2">
              <SegGroup role="tablist" label="Room pages" className="relative inline-flex gap-0.5" thumbClass="bg-[#151517] rounded-[10px]">
                {bookmarks && (
                  <>
                    <button type="button" role="tab" aria-selected={bookmarks.open} onClick={() => bookmarks.setOpen(true)} aria-label={bookmarks.saved ? 'Your bookmarks' : 'Your bookmarks (nothing saved yet)'} title={bookmarks.saved ? 'Your bookmarks' : 'Your bookmarks: nothing saved yet'} className={`relative z-[1] flex-none w-10 h-10 grid place-items-center rounded-[10px] border transition-colors duration-200 motion-reduce:transition-none ${bookmarks.open ? 'border-transparent text-white' : bookmarks.saved ? 'border-[#BFD5F2] bg-[#EEF4FD] text-[#1F5FB5]' : 'border-[#D5D9DE] bg-white text-[#5A6270] hover:text-teton-ink'}`}>
                      <BookmarkIcon on={bookmarks.saved} className="w-[18px] h-[18px]" />
                    </button>
                    <span className="flex-none self-center mx-1.5 h-6 w-px bg-[#E1DDD5]" aria-hidden="true" />
                  </>
                )}
                {pages.map((p) => {
                  const on = !bookmarks?.open && p.id === cur?.id;
                  const ns = pageNotes(p.id);
                  return (
                    <button key={p.id} type="button" role="tab" aria-selected={on} onClick={() => (bookmarks?.setOpen(false), setPage(p.id))} className={`relative z-[1] inline-flex items-center gap-2 min-h-[40px] px-3.5 rounded-[10px] text-[14px] font-semibold whitespace-nowrap transition-colors duration-200 motion-reduce:transition-none ${on ? 'text-white' : 'text-[#5A6270] hover:text-teton-ink'}`}>
                      {p.name}
                      {ns.length > 0 && <NoteMark key={`${cur?.id}-${bookmarks?.open}`} audio={ns.every((v) => v.kind === 'audio')} played={ns.every((v) => played.includes(v.id))} pulse={pulse} dark={on} who={who} />}
                    </button>
                  );
                })}
              </SegGroup>
            </div>
            {edit && (
              <button type="button" onClick={() => { const id = `p${Date.now().toString(36)}`; edit.setPages([...pages, { id, name: 'New page' }]); setPage(id); }} disabled={pages.length >= 8} className="flex-none min-h-[40px] px-3 rounded-[10px] border border-[#D5D9DE] bg-white text-[13px] font-semibold disabled:opacity-40">
                + Page
              </button>
            )}
          </div>
        </nav>
      )}
      {edit && cur && <PageTools key={cur.id} page={cur} pages={pages} edit={edit} setPage={setPage} count={secs.length} />}

      {/* The sections. */}
      {/* Hero, tabs and sections share one frame: the same side padding, then the same width inside it. */}
      {bookmarks?.open ? (
        <div className="px-5 sm:px-[max(20px,5vw)]">
          <div key="bookmarks" className="mx-auto max-w-[1180px] pt-6 sm:pt-9 pb-24 [animation:fadeUp_.25s_ease-out] motion-reduce:[animation:none]">{bookmarks.view}</div>
        </div>
      ) : (
      <div className="px-5 sm:px-[max(20px,5vw)]">
      <div className="mx-auto max-w-[1180px] pt-6 sm:pt-9 pb-24 lg:grid lg:grid-cols-[190px_minmax(0,1fr)] lg:gap-10">
        <aside className="max-lg:hidden sticky self-start flex flex-col gap-0.5" style={{ top: stickyTop + 80 }} aria-label="On this page">
          <h2 className="mb-2 text-[12px] font-semibold text-[#8A919C]">On this page</h2>
          {secs.map((s) => (
            <button key={s.id} type="button" onClick={() => go(s.id)} className={`relative text-left rounded-lg pl-4 pr-3 py-1.5 text-[14px] leading-snug transition-colors duration-200 before:absolute before:left-0 before:top-1/2 before:-translate-y-1/2 before:w-1.5 before:h-1.5 before:rounded-full before:transition-colors ${onSec === s.id ? 'font-semibold text-teton-ink before:bg-[#66C995]' : 'text-[#5A6270] before:bg-transparent hover:bg-white'} ${s.hidden ? 'opacity-50' : ''}`}>
              {/* The note markers line up in one column at the right edge. */}
              <span className={markCol ? 'grid grid-cols-[minmax(0,1fr)_15px] items-center gap-2' : 'block'}>
                <span className="min-w-0">{s.title}</span>
                {markCol && (noteOf(s.id) ? <NoteMark key={cur?.id} audio={noteOf(s.id)!.kind === 'audio'} played={played.includes(noteOf(s.id)!.id)} pulse={pulse} who={who} /> : <span aria-hidden="true" />)}
              </span>
            </button>
          ))}
        </aside>
        <main key={cur?.id} className="min-w-0 flex flex-col gap-5 sm:gap-6 [animation:fadeUp_.25s_ease-out] motion-reduce:[animation:none]">
          {edit && cur && <AddHere onClick={() => edit.addAt(cur.id, 0)} first={!secs.length} />}
          {/* Prospect, on a phone: how many sections, and Go to (a menu of them, from the bottom). */}
          {!edit && secs.length > 1 && (
            <div className="sm:hidden -mb-2 -mt-1 flex items-center justify-between px-1">
              <span className="text-[12.5px] font-semibold text-[#8A919C]">{secs.length} sections</span>
              <button type="button" onClick={() => setGoTo(true)} aria-haspopup="dialog" className="min-h-[40px] inline-flex items-center gap-1 rounded-full px-3 text-[13.5px] font-semibold text-[#1F5FB5] hover:bg-[#EEF4FD] transition-colors">
                Go to
                <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 8l4 4 4-4" /></svg>
              </button>
            </div>
          )}
          {secs.map((s, i) => (
            <div key={s.id} className="flex flex-col gap-5 sm:gap-6">
              <section id={`site-sec-${s.id}`} data-bc-page={`sec:${s.id}`} data-bc-title={s.title} aria-labelledby={`site-h-${s.id}`} style={{ scrollMarginTop: stickyTop + 89 }} className={`rounded-[22px] border bg-white p-5 sm:p-7 shadow-[0_1px_2px_rgba(0,0,0,.03)] transition-[border-color,box-shadow] duration-300 motion-reduce:transition-none [animation:fadeUp_.25s_ease-out] motion-reduce:[animation:none] ${note?.sectionId === s.id ? 'border-[#3F8CEA] ring-4 ring-[#3F8CEA]/10' : 'border-[#E8E4DC]'} ${s.hidden ? 'opacity-70' : ''}`}>
                <div className={`flex flex-wrap items-center gap-x-3 gap-y-2 mb-4 sm:mb-5`}>
                  {/* Recommendations: the rep's photo, left of the title. */}
                  {s.type === 'picks' && data.contact && <PersonPhoto name={data.contact.name} photoUrl={data.contact.photoUrl} size={40} className="flex-none" />}
                  {/* List pricing: an eyebrow above the title. */}
                  {s.type === 'pricing' && (edit || s.body.eyebrow) && (
                    <span className="basis-full -mb-1.5 text-[11.5px] font-bold uppercase tracking-[0.12em] text-[#C0392B]">
                      {edit ? <input aria-label="Eyebrow above the title" value={s.body.eyebrow} placeholder="Eyebrow (optional)" maxLength={40} onChange={(e) => edit.patch(s.id, { body: { ...s.body, eyebrow: e.target.value } })} className="w-full max-w-[320px] bg-transparent uppercase outline-none placeholder:normal-case placeholder:tracking-normal placeholder:font-normal placeholder:text-[#B0B5BC] rounded px-1 -mx-1 hover:bg-[#F4F1EB] focus:bg-[#F4F1EB]" /> : s.body.eyebrow}
                    </span>
                  )}
                  {edit ? (
                    <input id={`site-h-${s.id}`} aria-label="Section title" value={s.title} onChange={(e) => edit.patch(s.id, { title: e.target.value })} maxLength={120} className="min-w-0 flex-1 basis-[220px] text-[20px] sm:text-[22px] font-bold tracking-[-.02em] rounded-md px-1 -mx-1 outline-none hover:bg-[#F4F1EB] focus:bg-[#F4F1EB] transition-colors" />
                  ) : (
                    <h2 id={`site-h-${s.id}`} className={`min-w-0 flex-1 ${ownRow(s) ? '' : 'max-sm:basis-0'} text-[20px] sm:text-[22px] font-bold tracking-[-.02em] break-words`}>{s.title}</h2>
                  )}
                  {edit && s.type !== 'picks' && edit.starOf('s', s.id) != null && (
                    <button type="button" onClick={() => { const p = data.sections.find((x) => x.type === 'picks' && x.body.order.includes(`s${s.id}`)); if (p) edit.goTo(p.id); }} title="Go to the Recommendations" className="rounded-full bg-[#5B4BC4] px-2.5 py-1 text-[11.5px] font-semibold text-white [animation:fadeIn_.2s_ease-out] motion-reduce:[animation:none]">
                      ★ Recommended · #{edit.starOf('s', s.id)}
                    </button>
                  )}
                  {edit && s.hidden && <span className="rounded-full bg-[#EEF0F2] px-2.5 py-1 text-[11.5px] font-semibold text-[#5A6270]">Hidden from the prospect</span>}
                  {seen?.(s) && <span className="text-[12px] text-[#8A919C] max-sm:order-last max-sm:w-full">{seen(s)}</span>}
                  {edit && <SectionTools s={s} i={i} n={secs.length} pages={pages} edit={edit} />}
                  {/* Prospect, on a phone: the actions get their own row above the title (the note button's words show in full). */}
                  <span className={`flex items-center gap-1.5 ${edit ? '' : ownRow(s) ? 'ml-auto max-sm:order-first max-sm:w-full max-sm:justify-end' : 'ml-auto max-sm:self-start'}`}>
                    {edit && <span className="mx-1 h-5 w-px bg-[#E8E4DC]" aria-hidden="true" />}
                    {edit?.noteTool?.(s)}
                    {!edit && noteOf(s.id) && <NoteButton v={noteOf(s.id)!} contact={data.contact} playing={note?.sectionId === s.id} pulse={pulse} onPlay={() => (markPlayed(noteOf(s.id)!.id), setNote(note?.sectionId === s.id ? null : noteOf(s.id)))} />}
                    <ProposalButton s={s} edit={edit} onProposal={live?.onProposal ?? onProposal} />
                    {!edit && <SaveSection id={s.id} title={s.title} />}
                    <SectionComments id={s.id} title={s.title} />
                  </span>
                </div>
                {edit?.noteBar?.(s, () => setNote(noteOf(s.id)))}
                <SectionBody s={s} data={data} ctx={ctx} onOpen={onOpen} onProposal={onProposal} edit={edit} setPage={setPage} live={live ?? { facts: EMPTY_FACTS, booking: data.booking, contactName: data.contact?.name ?? null, onProposal }} />
              </section>
              {edit && cur && <AddHere onClick={() => edit.addAt(cur.id, s.id)} />}
            </div>
          ))}
          {!secs.length && !edit && <p className="text-[14px] text-[#5A6270]">Nothing here yet.</p>}
        </main>
        {!edit && (
          <SwipeSheet open={goTo} onClose={() => setGoTo(false)} eyebrow={`${secs.length} sections`} title={cur?.name ? `Go to · ${cur.name}` : 'Go to'}>
            <ol className="px-3 pb-6">
              {secs.map((x, k) => (
                <li key={x.id}>
                  <button type="button" onClick={() => (setGoTo(false), window.setTimeout(() => go(x.id), 280))} className={`flex w-full min-h-[52px] items-center gap-3 rounded-[12px] px-3 py-2.5 text-left transition-colors ${onSec === x.id ? 'bg-[#F4F1EB]' : 'hover:bg-[#FAF8F4]'}`}>
                    <span className={`grid h-7 w-7 flex-none place-items-center rounded-full text-[12px] font-bold ${onSec === x.id ? 'bg-[#151517] text-white' : 'bg-[#EEEAE2] text-[#4A515C]'}`}>{k + 1}</span>
                    <span className="min-w-0 flex-1 text-[15px] font-semibold leading-snug">{x.title}</span>
                    {noteOf(x.id) && <NoteMark audio={noteOf(x.id)!.kind === 'audio'} played={played.includes(noteOf(x.id)!.id)} pulse={false} who={who} />}
                  </button>
                </li>
              ))}
            </ol>
          </SwipeSheet>
        )}
      </div>
      </div>
      )}
      {media && media.videos.length > 0 && <VideoDock media={media} ctx={{ contact: data.contact, booking: data.booking, sections: data.sections.filter((x) => edit || !x.hidden), onProposal, goSection }} page={cur?.id ?? ''} note={note} setNote={setNote} />}
    </div>
  );
}

/** The header's title and subtitle while editing: as tall as their text. */
function HeroText({ label, value, max, onChange, className }: { label: string; value: string; max: number; onChange: (v: string) => void; className: string }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => ((el.style.height = 'auto'), (el.style.height = `${el.scrollHeight}px`));
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [value]);
  return <textarea ref={ref} aria-label={label} value={value} maxLength={max} rows={1} onChange={(e) => onChange(e.target.value)} className={`block resize-none overflow-hidden bg-transparent ${className}`} />;
}

function AddHere({ onClick, first = false }: { onClick: () => void; first?: boolean }) {
  return (
    <div className={`flex items-center gap-3 text-[12.5px] font-semibold text-[#8A919C] before:flex-1 before:border-t before:border-dashed before:border-[#C9CDD3] after:flex-1 after:border-t after:border-dashed after:border-[#C9CDD3] ${first ? '' : '-my-2'}`}>
      <button type="button" onClick={onClick} className="min-h-[36px] px-3.5 rounded-full border border-[#C9CDD3] bg-white text-teton-ink hover:border-teton-ink transition-colors">
        ＋ {first ? 'Add the first section' : 'Add a section'}
      </button>
    </div>
  );
}

function PageTools({ page, pages, edit, setPage, count }: { page: RoomPage; pages: RoomPage[]; edit: SiteEdit; setPage: (id: string) => void; count: number }) {
  const i = pages.findIndex((p) => p.id === page.id);
  const swap = (by: -1 | 1) => {
    const next = [...pages];
    [next[i], next[i + by]] = [next[i + by], next[i]];
    edit.setPages(next);
  };
  const btn = 'min-h-[34px] min-w-[34px] px-2.5 rounded-lg border border-[#D5D9DE] bg-white text-[12.5px] font-semibold disabled:opacity-40';
  return (
    <div className="px-5 sm:px-[max(20px,5vw)]">
    <div className="mx-auto max-w-[1180px] pt-4 flex flex-wrap items-center gap-2 text-[12.5px]">
      <label className="flex items-center gap-2 min-w-0">
        <span className="text-[#8A919C] flex-none">Page name</span>
        <input value={page.name} maxLength={40} onChange={(e) => edit.setPages(pages.map((p) => (p.id === page.id ? { ...p, name: e.target.value } : p)))} onBlur={(e) => !e.target.value.trim() && edit.setPages(pages.map((p) => (p.id === page.id ? { ...p, name: 'Page' } : p)))} className="h-[34px] w-[180px] max-w-full rounded-lg border border-[#D5D9DE] bg-white px-2.5 font-semibold outline-none focus:border-[#3F8CEA]" />
      </label>
      <button type="button" className={btn} disabled={i === 0} onClick={() => swap(-1)} aria-label="Move the page left">←</button>
      <button type="button" className={btn} disabled={i === pages.length - 1} onClick={() => swap(1)} aria-label="Move the page right">→</button>
      <button
        type="button"
        className={`${btn} text-[#B4442C]`}
        disabled={pages.length <= 1}
        onClick={() => {
          if (count && !window.confirm(`Delete the “${page.name}” page and its ${count} ${count === 1 ? 'section' : 'sections'}? The cards stay in the room.`)) return;
          const next = pages.filter((p) => p.id !== page.id);
          edit.setPages(next);
          setPage(next[Math.max(0, i - 1)].id);
        }}
      >
        Delete page
      </button>
    </div>
    </div>
  );
}

function SectionTools({ s, i, n, pages, edit }: { s: RoomSection; i: number; n: number; pages: RoomPage[]; edit: SiteEdit }) {
  const btn = 'w-9 h-9 grid place-items-center rounded-lg text-[14px] text-[#5A6270] hover:bg-[#F4F1EB] hover:text-teton-ink disabled:opacity-30 transition-colors';
  return (
    <div className="flex items-center gap-0.5 ml-auto">
      <span className="mr-1 text-[11.5px] font-semibold text-[#8A919C] max-sm:hidden">{sectionTypeName(s.type)}</span>
      {s.type !== 'picks' && <StarBtn on={edit.starOf('s', s.id) != null} onClick={() => edit.star('s', s.id)} what="this section" className={btn} />}
      <button type="button" className={btn} disabled={i === 0} onClick={() => edit.move(s, -1)} aria-label="Move up" title="Move up">↑</button>
      <button type="button" className={btn} disabled={i === n - 1} onClick={() => edit.move(s, 1)} aria-label="Move down" title="Move down">↓</button>
      <button type="button" className={btn} onClick={() => edit.patch(s.id, { hidden: !s.hidden })} aria-label={s.hidden ? 'Show to the prospect' : 'Hide from the prospect'} title={s.hidden ? 'Show to the prospect' : 'Hide from the prospect'}>
        {s.hidden ? '◌' : '◉'}
      </button>
      {pages.length > 1 && (
        <span className={`${btn} relative`} title="Move to another page">
          <span aria-hidden="true">⇄</span>
          <select aria-label="Move to another page" value="" onChange={(e) => e.target.value && edit.moveToPage(s, e.target.value)} className="absolute inset-0 opacity-0 cursor-pointer">
            <option value="">Move to…</option>
            {pages.filter((p) => p.id !== s.pageId).map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </span>
      )}
      <button type="button" className={btn} onClick={() => edit.duplicate(s)} aria-label="Duplicate the section" title="Duplicate">
        ⧉
      </button>
      <button type="button" className={btn} onClick={() => edit.save(s)} aria-label="Save to the library" title="Save to the library">
        <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true">
          <path d="M6 3h12v18l-6-4-6 4Z" />
        </svg>
      </button>
      <button type="button" className={`${btn} hover:!text-[#B4442C]`} onClick={() => edit.remove(s)} aria-label="Delete the section" title="Delete">
        ✕
      </button>
    </div>
  );
}


function Person({ p, big = false, main = false, edit = null }: { p: RoomPerson; big?: boolean; main?: boolean; edit?: SiteEdit | null }) {
  return (
    <div className="flex gap-3.5 min-w-0">
      <EditablePhoto p={p} size={big ? 64 : 52} edit={edit} />
      <div className="min-w-0">
        <b className="block text-[15px]">{p.name}</b>
        <span className="block text-[13px] text-[#5A6270]">{[p.title, 'Teton'].filter(Boolean).join(' · ')}</span>
        {main && <span className="mt-1 inline-block rounded-full bg-[#E6F6EC] px-2 py-0.5 text-[11px] font-semibold text-[#1E7A46]">Main point of contact</span>}
        {p.line && <p className="mt-1 text-[13px] leading-snug text-[#5A6270]">{p.line}</p>}
        <a href={`mailto:${p.email}`} className="mt-1 block truncate text-[13px] font-medium text-[#1F5FB5] hover:underline">{p.email}</a>
        {edit && !p.photoUrl && p.userId !== edit.me && <p className="mt-1.5 text-[11.5px] leading-snug text-[#8A919C]">No photo yet: initials show. {p.name.split(/\s+/)[0]} adds one in their profile.</p>}
      </div>
    </div>
  );
}

/** A person's photo (or initials). In the editor, your own can change right here: it's your profile photo. */
function EditablePhoto({ p, size, edit, big = false }: { p: RoomPerson; size: number; edit: SiteEdit | null; big?: boolean }) {
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const mine = !!edit && p.userId === edit.me;
  if (!mine) return <PersonPhoto name={p.name} photoUrl={p.photoUrl} size={size} />;
  const pick = async (f: File | undefined) => {
    if (!f) return;
    setBusy(true);
    await edit.setPhoto(f).finally(() => setBusy(false));
  };
  return (
    <div className={big ? 'max-w-[220px]' : 'flex-none'}>
      <button type="button" onClick={() => ref.current?.click()} disabled={busy} aria-label="Change your photo" title="Change your photo" className="group relative block rounded-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#3F8CEA] focus-visible:outline-offset-2" style={{ width: size, height: size }}>
        <PersonPhoto name={p.name} photoUrl={p.photoUrl} size={size} className={busy ? 'opacity-50' : ''} />
        {big ? (
          <span className="absolute inset-0 rounded-full grid place-items-center bg-black/45 text-white text-[12px] font-semibold opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity duration-200 motion-reduce:transition-none [@media(hover:none)]:opacity-100 [@media(hover:none)]:bg-black/30">
            {busy ? 'Uploading…' : 'Change photo'}
          </span>
        ) : (
          <span className="absolute -right-1 -bottom-1 w-6 h-6 rounded-full grid place-items-center bg-white border border-[#D5D9DE] text-[11px] shadow-sm" aria-hidden="true">
            ✎
          </span>
        )}
      </button>
      <input ref={ref} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => (void pick(e.target.files?.[0]), (e.target.value = ''))} />
      {big && <p className="mt-2 text-[11.5px] leading-snug text-[#8A919C]">Your profile photo: changing it here updates it everywhere you’re the contact.</p>}
    </div>
  );
}

/** The customer's logo beside Teton's (or their initials). In the editor, click it to upload or take it away. */
function CustomerLogo({ customer, url, edit }: { customer: string; url: string | null; edit: SiteEdit | null }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLInputElement>(null);
  const box = 'min-w-11 h-11 sm:min-w-[52px] sm:h-[52px] rounded-[14px] grid place-items-center bg-white text-[#1E1E1E] font-extrabold text-[14px] tracking-[-.02em]';
  const face = (
    <span className="grid place-items-center overflow-hidden rounded-[14px]">
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt={edit ? '' : `${customer} logo`} className="block h-11 sm:h-[52px] w-auto max-w-[120px] sm:max-w-[150px] object-contain p-1" />
      ) : (
        <span className="px-2" aria-hidden={!!edit}>
          {badge(customer)}
        </span>
      )}
    </span>
  );
  if (!edit) return <span className={box}>{face}</span>;
  const run = async (f: File | null) => {
    setBusy(true);
    await edit.setLogo(f).finally(() => setBusy(false));
    setOpen(false);
  };
  return (
    <span className="relative">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} aria-label="Change the customer’s logo" title="Change the customer’s logo" className={`${box} relative ring-2 ring-[#3F8CEA] ring-offset-2 ring-offset-[#151517] ${busy ? 'opacity-60' : ''}`}>
        {face}
        <span className="absolute -right-2 -top-2 w-6 h-6 rounded-full grid place-items-center bg-[#3F8CEA] text-white text-[11px] shadow" aria-hidden="true">
          ✎
        </span>
      </button>
      <input ref={ref} type="file" accept="image/png,image/jpeg,image/svg+xml,image/webp" className="hidden" onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) void run(f);
        }} />
      <Pop open={open} onClose={() => setOpen(false)} label="Customer logo" className="left-0 top-[calc(100%+12px)] w-[min(300px,calc(100vw-40px))]">
        <b className="block text-[14px]">Customer logo</b>
        <p className="mt-1 text-[12.5px] leading-snug text-[#5A6270]">Shown beside Teton’s at the top of the room. PNG, SVG or JPG, square works best.</p>
        <div className="mt-3 flex flex-col gap-2">
          <button type="button" disabled={busy} onClick={() => ref.current?.click()} className={btnPri + ' justify-center'}>
            {busy ? 'Saving…' : 'Upload a logo…'}
          </button>
          {url && (
            <button type="button" disabled={busy} onClick={() => void run(null)} className={btnSec + ' justify-center'}>
              Remove: show initials ({badge(customer)})
            </button>
          )}
        </div>
      </Pop>
    </span>
  );
}


function SectionBody({ s, data, ctx, onOpen, onProposal, edit, live, setPage }: { s: RoomSection; data: SiteData; ctx: ViewCtx; onOpen: (id: number) => void; onProposal?: () => void; edit: SiteEdit | null; live: SiteLive; setPage: (id: string) => void }) {
  const c = data.contact;
  const first = c?.name.split(/\s+/)[0];
  switch (s.type) {
    case 'welcome':
      return (
        <div className="grid gap-5 sm:grid-cols-[220px_minmax(0,1fr)] sm:gap-7">
          {c ? (
            <div>
              <EditablePhoto p={c} size={96} edit={edit} big />
              <b className="mt-3 block text-[15px]">{c.name}</b>
              <span className="block text-[13px] text-[#5A6270]">{c.title ?? 'Teton'}</span>
              <a href={`mailto:${c.email}`} className="block truncate text-[13px] text-[#1F5FB5] hover:underline">{c.email}</a>
              {edit && !c.photoUrl && c.userId !== edit.me && <p className="mt-2 text-[11.5px] leading-snug text-[#8A919C]">No photo yet: initials show. {first} adds one in their profile.</p>}
            </div>
          ) : (
            <span />
          )}
          <div className="min-w-0">
            {edit ? (
              <Grow label="Welcome message" value={s.body.message} onChange={(v) => edit.patch(s.id, { body: { message: v } })} placeholder="A note from you to the prospect’s team" />
            ) : (
              <div className="space-y-3 text-[15.5px] leading-relaxed text-[#2E3440]">{paras(s.body.message).map((p, i) => <p key={i} className="whitespace-pre-wrap">{p}</p>)}</div>
            )}
            {c && (
              <div className="mt-4 flex flex-wrap gap-2">
                {data.booking && (
                  <a href={data.booking} target="_blank" rel="noopener noreferrer" className={btnPri}>
                    Book time with {first}
                  </a>
                )}
                <a href={`mailto:${c.email}`} className={data.booking ? btnSec : btnPri}>
                  Email {first}
                </a>
              </div>
            )}
          </div>
        </div>
      );
    case 'text':
      return edit ? (
        <Grow label="Text" value={s.body.body} onChange={(v) => edit.patch(s.id, { body: { body: v } })} placeholder="Write anything here: context, an agenda, a recap of the last call." />
      ) : (
        <div className="space-y-3 text-[15.5px] leading-relaxed text-[#2E3440]">{paras(s.body.body).map((p, i) => <p key={i} className="whitespace-pre-wrap">{p}</p>)}</div>
      );
    case 'embed': {
      const r = s.body.resourceId ? data.resources.find((x) => x.id === s.body.resourceId) : null;
      return (
        <div>
          {r ? (
            r.kind === 'embed' || r.kind === 'video' || (r.kind === 'file' && (r.file?.mime === 'application/pdf' || r.file?.mime.startsWith('image/'))) ? (
              <ResourceView r={r} ctx={ctx} bare />
            ) : (
              <CardTile r={r} onOpen={onOpen} wide />
            )
          ) : (
            <p className="rounded-2xl border border-dashed border-[#C9CDD3] px-5 py-10 text-center text-[14px] text-[#5A6270]">{edit ? 'Pick what to show here: a deck, video, PDF or any site’s embed.' : 'Nothing to show here yet.'}</p>
          )}
          {r && !edit && (r.blocks.length > 0 || r.description) && (
            <button type="button" onClick={() => onOpen(r.id)} className="mt-3 text-[13.5px] font-semibold text-[#1F5FB5] hover:underline">
              More about {r.title} →
            </button>
          )}
          {edit && (
            <button type="button" onClick={() => edit.pickCards(s)} className={`${btnSec} mt-3`}>
              {r ? 'Change what’s shown' : 'Pick a deck, video or page'}
            </button>
          )}
        </div>
      );
    }
    case 'cards': {
      const list = s.body.resourceIds.map((id) => data.resources.find((x) => x.id === id)).filter((x): x is Resource => !!x);
      return (
        <div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {list.map((r) => (
              <div key={r.id} className="relative min-w-0">
                <CardTile r={r} onOpen={onOpen} foot={!!edit?.calcVideo && r.kind === 'calculator'} over={edit ? 64 : 28} />
                {edit?.calcVideo && r.kind === 'calculator' && <CalcTileVideo onGo={edit.calcVideo} />}
                {!edit && <MarkBtn id={r.id} sectionId={s.id} what={r.title} className="absolute top-2 right-2 w-9 h-9 grid place-items-center rounded-lg bg-white/90 text-[#A9ADB4] hover:text-[#1F5FB5] shadow-sm" />}
                {edit && <StarBtn on={edit.starOf('c', r.id) != null} n={edit.starOf('c', r.id)} onClick={() => edit.star('c', r.id)} what={r.title} className="absolute top-2 right-11 h-8 min-w-8 px-1.5 inline-flex items-center justify-center rounded-lg bg-white/90 text-[#8A919C] hover:text-[#8B5CF6] shadow-sm" />}
                {edit && (
                  <button type="button" onClick={() => edit.patch(s.id, { body: { ...s.body, resourceIds: s.body.resourceIds.filter((x) => x !== r.id) } })} aria-label={`Take ${r.title} out of this section`} title="Take it out of this section (the card stays in the room)" className="absolute top-2 right-2 w-8 h-8 grid place-items-center rounded-lg bg-white/90 text-[13px] text-[#5A6270] hover:text-[#B4442C] shadow-sm">
                    ✕
                  </button>
                )}
              </div>
            ))}
            {edit && (
              <button type="button" onClick={() => edit.pickCards(s)} className="min-h-[92px] rounded-[16px] border border-dashed border-[#C9CDD3] text-[14px] font-semibold text-[#5A6270] hover:border-teton-ink hover:text-teton-ink transition-colors">
                ＋ Add cards
              </button>
            )}
          </div>
          {!list.length && !edit && <p className="text-[14px] text-[#5A6270]">Nothing here yet.</p>}
        </div>
      );
    }
    case 'team': {
      const people = [c, ...data.team].filter((p): p is RoomPerson => !!p);
      return people.length ? (
        <div className="grid gap-4 sm:grid-cols-2">
          {people.map((p, i) => (
            <div key={p.userId} className="rounded-[16px] border border-[#EFEBE4] p-4">
              <Person p={p} main={i === 0 && !!c} edit={edit} />
            </div>
          ))}
        </div>
      ) : (
        <p className="text-[14px] text-[#5A6270]">{edit ? 'Pick the room’s main contact and team in the Your Team settings.' : 'Your Teton team will show here.'}</p>
      );
    }
    case 'cta': {
      const b = s.body;
      const href = b.action === 'book' ? data.booking : b.action === 'link' ? b.url : null;
      return (
        <div className="flex flex-col sm:flex-row sm:items-center gap-4">
          <div className="min-w-0 flex-1">
            {edit ? (
              <Grow label="Call to action text" value={b.text} onChange={(v) => edit.patch(s.id, { body: { ...b, text: v } })} placeholder="One line on the next step" />
            ) : (
              b.text && <p className="text-[15.5px] leading-relaxed text-[#2E3440] whitespace-pre-wrap">{b.text}</p>
            )}
          </div>
          {edit ? (
            <div className="flex flex-col gap-2 sm:w-[260px]">
              <input aria-label="Button label" value={b.label} maxLength={40} onChange={(e) => edit.patch(s.id, { body: { ...b, label: e.target.value } })} className="h-10 rounded-[10px] border border-[#D5D9DE] px-3 text-[14px] font-semibold outline-none focus:border-[#3F8CEA]" />
              <SegGroup className="relative flex rounded-[10px] bg-[#F1EEE8] p-[3px] gap-0.5" thumbClass="bg-white shadow-sm rounded-[8px]" label="The button opens">
                {(['book', 'proposal', 'link'] as const).map((a) => (
                  <button key={a} type="button" role="radio" aria-checked={b.action === a} onClick={() => edit.patch(s.id, { body: { ...b, action: a } })} className={`relative z-[1] flex-1 min-h-[32px] rounded-[8px] text-[12.5px] font-semibold transition-colors duration-200 ${b.action === a ? 'text-teton-ink' : 'text-[#6B7380]'}`}>
                    {a === 'book' ? 'Booking' : a === 'proposal' ? 'Proposal' : 'Link'}
                  </button>
                ))}
              </SegGroup>
              {b.action === 'link' && <input aria-label="Button link" value={b.url ?? ''} placeholder="https://…" onChange={(e) => edit.patch(s.id, { body: { ...b, url: e.target.value } })} className="h-10 rounded-[10px] border border-[#D5D9DE] px-3 text-[13px] outline-none focus:border-[#3F8CEA]" />}
              {b.action === 'book' && !data.booking && <p className="text-[11.5px] leading-snug text-[#A3650B]">The main contact has no booking link, or booking is off in Your Team: the button won’t show.</p>}
            </div>
          ) : b.action === 'proposal' && onProposal ? (
            <button type="button" onClick={onProposal} className={btnPri}>
              {b.label}
            </button>
          ) : href ? (
            <a href={href} target="_blank" rel="noopener noreferrer" className={btnPri}>
              {b.label}
            </a>
          ) : null}
        </div>
      );
    }
    case 'picks':
      return <Picks s={s} body={s.body} data={data} onOpen={onOpen} setPage={setPage} edit={edit} />;
    case 'carousel':
      return <Carousel s={s} body={s.body} data={data} ctx={ctx} onOpen={onOpen} edit={edit} />;
    case 'layout':
      return <Layout s={s} body={s.body} data={data} ctx={ctx} onOpen={onOpen} onProposal={onProposal} setPage={setPage} edit={edit} />;
    default:
      return <LiveBody s={s} live={live} edit={edit} />;
  }
}

/** Proposal summary and List pricing: "View Full Proposal" in the title row, beside Save. In the editor it shows
 *  where it'll be (List pricing's words are typed over there; its Proposal link switch turns it off). */
function ProposalButton({ s, edit, onProposal }: { s: RoomSection; edit: SiteEdit | null; onProposal?: () => void }) {
  if (s.type !== 'proposal' && !(s.type === 'pricing' && s.body.proposalLink)) return null;
  const label = s.type === 'pricing' ? s.body.button || 'View Full Proposal' : 'View Full Proposal';
  const cls = 'inline-flex h-9 flex-none items-center gap-1 whitespace-nowrap rounded-full bg-[#151517] px-4 text-[13px] font-semibold text-white';
  if (edit)
    return s.type === 'pricing' ? (
      <span className={cls}>
        <input aria-label="The button’s words" size={Math.max(8, s.body.button.length)} value={s.body.button} maxLength={40} placeholder="View Full Proposal" onChange={(e) => edit.patch(s.id, { body: { ...s.body, button: e.target.value } })} className="min-w-0 bg-transparent text-white outline-none placeholder:text-white/50 border-b border-dotted border-white/40 focus:border-white" />
        <span aria-hidden="true">→</span>
      </span>
    ) : (
      <span className={`${cls} opacity-70`} title="Opens the proposal for the prospect">View Full Proposal →</span>
    );
  if (!onProposal) return null;
  return (
    <button type="button" onClick={onProposal} className={`${cls} hover:bg-black transition-colors`}>
      {label} <span aria-hidden="true">→</span>
    </button>
  );
}

/** The prospect's top header can be taller than the desktop's 61 px (two rows on a phone): the page tabs stick
 *  right under it at its real height. */
function useHeaderHeight(fallback: number, on: boolean) {
  const [h, setH] = useState(fallback);
  useEffect(() => {
    const el = on ? document.querySelector<HTMLElement>('[data-room-header]') : null;
    if (!el) return setH(fallback);
    const set = () => setH(Math.round(el.getBoundingClientRect().height) || fallback);
    set();
    const ro = new ResizeObserver(set);
    ro.observe(el);
    return () => ro.disconnect();
  }, [fallback, on]);
  return h;
}
