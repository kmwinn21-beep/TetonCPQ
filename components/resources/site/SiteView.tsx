'use client';

/**
 * A website-style deal room: the header (title, subtitle, Status card), the page tabs and the sections on the page.
 * The same view is the prospect's page and the rep's editor: with `edit`, titles and text can be changed in place and
 * each section gets its toolbar. Cards open on their own page (onOpen); a Large embed shows its card right here.
 */
import { useEffect, useRef, useState } from 'react';
import { SegGroup } from '@/components/form/SegGroup';
import type { RoomPerson } from '@/lib/data/dealRooms';
import type { Resource } from '@/lib/resources/model';
import { sectionTypeName, type RoomPage, type RoomSection, type SiteHeader } from '@/lib/resources/site';
import { PersonPhoto } from '../Person';
import { cardLook } from '../CardIcon';
import { ResourceView, fileKind, metaOf, type ViewCtx } from '../Viewers';
import { LiveBody, type SiteLive } from './LiveSections';
import { EMPTY_FACTS } from '@/lib/resources/site';

export interface SiteEdit {
  setSite: (p: Partial<SiteHeader>) => void;
  setPages: (p: RoomPage[]) => void;
  /** Opens the add-a-section drawer for this spot (after: a section's id, 0 for the top). */
  addAt: (pageId: string, after: number) => void;
  patch: (id: number, p: { title?: string; hidden?: boolean; body?: unknown }) => void;
  remove: (s: RoomSection) => void;
  move: (s: RoomSection, by: -1 | 1) => void;
  moveToPage: (s: RoomSection, pageId: string) => void;
  /** Opens the card picker for a Links and media or Large embed section. */
  pickCards: (s: RoomSection) => void;
  /** A second copy just below (showing the same cards). */
  duplicate: (s: RoomSection) => void;
  /** Saves a copy to Library › Saved sections. */
  save: (s: RoomSection) => void;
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
}

const badge = (customer: string) => {
  const w = customer.trim().split(/\s+/).filter(Boolean);
  if (!w.length) return '·';
  return w[0].length <= 4 && w[0] === w[0].toUpperCase() ? w[0] : w.slice(0, 3).map((x) => x[0]!.toUpperCase()).join('');
};
const paras = (t: string) => t.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);

export function SiteView({ data, page, setPage, onOpen, onProposal, ctx, edit = null, stickyTop = 61, seen = null, live = null, onSeen }: { data: SiteData; page: string; setPage: (id: string) => void; onOpen: (id: number) => void; onProposal?: () => void; ctx: ViewCtx; edit?: SiteEdit | null; stickyTop?: number; /** Rep: a section's "seen" line. */ seen?: ((s: RoomSection) => string | null) | null; /** The deal-aware sections' figures and actions. */ live?: SiteLive | null; /** The prospect had a section in view (for a moment). */ onSeen?: (id: number) => void }) {
  const { site, pages } = data;
  const cur = pages.find((p) => p.id === page) ?? pages[0];
  const secs = data.sections.filter((s) => s.pageId === cur?.id && (edit || !s.hidden));
  const [onSec, setOnSec] = useState<number | null>(null);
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
  const st = site.status;
  const statusRows = [['Stage', st.stage, 'stage'], ['Next milestone', st.next, 'next'], ['Decision target', st.decision, 'decision']] as const;
  const showStatus = edit ? true : st.show && statusRows.some((r) => r[1]);

  return (
    <div className="min-w-0" style={{ fontFamily: 'Inter, system-ui, sans-serif' }}>
      {/* The header. */}
      <header className="relative overflow-hidden bg-[#151517] text-white px-5 sm:px-[max(20px,5vw)] pt-9 sm:pt-14 pb-8 sm:pb-10">
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 [background-image:radial-gradient(rgba(255,255,255,.07)_1px,transparent_1px)] [background-size:22px_22px] [mask-image:linear-gradient(180deg,#000_30%,transparent)]" />
        <div aria-hidden="true" className="pointer-events-none absolute -right-40 -top-44 w-[720px] h-[520px] bg-[radial-gradient(closest-side,rgba(102,201,149,.28),transparent)]" />
        <div className={`relative mx-auto max-w-[1180px] grid gap-6 ${showStatus ? 'lg:grid-cols-[minmax(0,1fr)_360px] lg:items-end' : ''}`}>
          <div className="min-w-0">
            <div className="flex items-center gap-2.5 mb-5 sm:mb-6" aria-hidden="true">
              <span className="w-11 h-11 sm:w-[52px] sm:h-[52px] rounded-[14px] grid place-items-center bg-[#26272B] border border-[#3A3C41]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/TetonWhiteSymbol.png" alt="" className="w-6 sm:w-7" />
              </span>
              <span className="text-[#8A8F96] text-[15px]">+</span>
              <span className="min-w-11 h-11 sm:min-w-[52px] sm:h-[52px] px-2 rounded-[14px] grid place-items-center bg-white text-[#1E1E1E] font-extrabold text-[14px] tracking-[-.02em]">{badge(data.customer)}</span>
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
      {(pages.length > 1 || edit) && (
        <nav aria-label="Room pages" className="sticky z-20 border-b border-[#E8E4DC] bg-[#FBF8F3]/90 backdrop-blur" style={{ top: stickyTop }}>
          <div className="mx-auto max-w-[1180px] px-3 sm:px-[max(20px,5vw)] flex items-center gap-2">
            <div className="min-w-0 flex-1 overflow-x-auto [scrollbar-width:none] py-2">
              <SegGroup role="tablist" label="Room pages" className="relative inline-flex gap-0.5" thumbClass="bg-[#151517] rounded-[10px]">
                {pages.map((p) => (
                  <button key={p.id} type="button" role="tab" aria-selected={p.id === cur?.id} onClick={() => setPage(p.id)} className={`relative z-[1] min-h-[40px] px-3.5 rounded-[10px] text-[14px] font-semibold whitespace-nowrap transition-colors duration-200 motion-reduce:transition-none ${p.id === cur?.id ? 'text-white' : 'text-[#5A6270] hover:text-teton-ink'}`}>
                    {p.name}
                  </button>
                ))}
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
      <div className="mx-auto max-w-[1180px] px-4 sm:px-[max(20px,5vw)] pt-6 sm:pt-9 pb-24 lg:grid lg:grid-cols-[200px_minmax(0,1fr)] lg:gap-10">
        <aside className="max-lg:hidden sticky self-start flex flex-col gap-0.5" style={{ top: stickyTop + 80 }} aria-label="On this page">
          <h2 className="mb-2 ml-3 text-[12px] font-semibold text-[#8A919C]">On this page</h2>
          {secs.map((s) => (
            <button key={s.id} type="button" onClick={() => go(s.id)} className={`relative text-left rounded-lg pl-5 pr-3 py-1.5 text-[14px] leading-snug transition-colors duration-200 before:absolute before:left-2 before:top-1/2 before:-translate-y-1/2 before:w-1.5 before:h-1.5 before:rounded-full before:transition-colors ${onSec === s.id ? 'font-semibold text-teton-ink before:bg-[#66C995]' : 'text-[#5A6270] before:bg-transparent hover:bg-white'} ${s.hidden ? 'opacity-50' : ''}`}>
              {s.title}
            </button>
          ))}
        </aside>
        <main key={cur?.id} className="min-w-0 flex flex-col gap-5 sm:gap-6 [animation:fadeUp_.25s_ease-out] motion-reduce:[animation:none]">
          {edit && cur && <AddHere onClick={() => edit.addAt(cur.id, 0)} first={!secs.length} />}
          {secs.map((s, i) => (
            <div key={s.id} className="flex flex-col gap-5 sm:gap-6">
              <section id={`site-sec-${s.id}`} aria-labelledby={`site-h-${s.id}`} className={`scroll-mt-[150px] rounded-[22px] border border-[#E8E4DC] bg-white p-5 sm:p-7 shadow-[0_1px_2px_rgba(0,0,0,.03)] [animation:fadeUp_.25s_ease-out] motion-reduce:[animation:none] ${s.hidden ? 'opacity-70' : ''}`}>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2 mb-4 sm:mb-5">
                  {edit ? (
                    <input id={`site-h-${s.id}`} aria-label="Section title" value={s.title} onChange={(e) => edit.patch(s.id, { title: e.target.value })} maxLength={120} className="min-w-0 flex-1 basis-[220px] text-[20px] sm:text-[22px] font-bold tracking-[-.02em] rounded-md px-1 -mx-1 outline-none hover:bg-[#F4F1EB] focus:bg-[#F4F1EB] transition-colors" />
                  ) : (
                    <h2 id={`site-h-${s.id}`} className="min-w-0 flex-1 text-[20px] sm:text-[22px] font-bold tracking-[-.02em] break-words">{s.title}</h2>
                  )}
                  {edit && s.hidden && <span className="rounded-full bg-[#EEF0F2] px-2.5 py-1 text-[11.5px] font-semibold text-[#5A6270]">Hidden from the prospect</span>}
                  {seen?.(s) && <span className="text-[12px] text-[#8A919C] max-sm:order-last max-sm:w-full">{seen(s)}</span>}
                  {edit && <SectionTools s={s} i={i} n={secs.length} pages={pages} edit={edit} />}
                </div>
                <SectionBody s={s} data={data} ctx={ctx} onOpen={onOpen} onProposal={onProposal} edit={edit} live={live ?? { facts: EMPTY_FACTS, booking: data.booking, contactName: data.contact?.name ?? null, onProposal }} />
              </section>
              {edit && cur && <AddHere onClick={() => edit.addAt(cur.id, s.id)} />}
            </div>
          ))}
          {!secs.length && !edit && <p className="text-[14px] text-[#5A6270]">Nothing here yet.</p>}
        </main>
      </div>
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
    <div className="mx-auto max-w-[1180px] px-4 sm:px-[max(20px,5vw)] pt-4 flex flex-wrap items-center gap-2 text-[12.5px]">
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
  );
}

function SectionTools({ s, i, n, pages, edit }: { s: RoomSection; i: number; n: number; pages: RoomPage[]; edit: SiteEdit }) {
  const btn = 'w-9 h-9 grid place-items-center rounded-lg text-[14px] text-[#5A6270] hover:bg-[#F4F1EB] hover:text-teton-ink disabled:opacity-30 transition-colors';
  return (
    <div className="flex items-center gap-0.5 ml-auto">
      <span className="mr-1 text-[11.5px] font-semibold text-[#8A919C] max-sm:hidden">{sectionTypeName(s.type)}</span>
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

function Grow({ value, onChange, label, className = '', placeholder }: { value: string; onChange: (v: string) => void; label: string; className?: string; placeholder?: string }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (el) (el.style.height = 'auto'), (el.style.height = `${el.scrollHeight + 2}px`);
  }, [value]);
  return <textarea ref={ref} aria-label={label} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} rows={3} className={`w-full resize-none rounded-[10px] border border-transparent bg-[#FBF8F3] px-3 py-2.5 text-[15px] leading-relaxed outline-none hover:border-[#E8E4DC] focus:border-[#3F8CEA] focus:bg-white transition-colors ${className}`} />;
}

function Person({ p, big = false, main = false }: { p: RoomPerson; big?: boolean; main?: boolean }) {
  return (
    <div className="flex gap-3.5 min-w-0">
      <PersonPhoto name={p.name} photoUrl={p.photoUrl} size={big ? 64 : 52} />
      <div className="min-w-0">
        <b className="block text-[15px]">{p.name}</b>
        <span className="block text-[13px] text-[#5A6270]">{[p.title, 'Teton'].filter(Boolean).join(' · ')}</span>
        {main && <span className="mt-1 inline-block rounded-full bg-[#E6F6EC] px-2 py-0.5 text-[11px] font-semibold text-[#1E7A46]">Main point of contact</span>}
        {p.line && <p className="mt-1 text-[13px] leading-snug text-[#5A6270]">{p.line}</p>}
        <a href={`mailto:${p.email}`} className="mt-1 block truncate text-[13px] font-medium text-[#1F5FB5] hover:underline">{p.email}</a>
      </div>
    </div>
  );
}

const btnPri = 'min-h-[42px] px-4 rounded-[11px] bg-[#151517] text-white text-[14px] font-semibold inline-flex items-center gap-2 hover:bg-black transition-colors';
const btnSec = 'min-h-[42px] px-4 rounded-[11px] border border-[#D5D9DE] bg-white text-[14px] font-semibold inline-flex items-center gap-2 hover:bg-[#F7F5F1] transition-colors';

function SectionBody({ s, data, ctx, onOpen, onProposal, edit, live }: { s: RoomSection; data: SiteData; ctx: ViewCtx; onOpen: (id: number) => void; onProposal?: () => void; edit: SiteEdit | null; live: SiteLive }) {
  const c = data.contact;
  const first = c?.name.split(/\s+/)[0];
  switch (s.type) {
    case 'welcome':
      return (
        <div className="grid gap-5 sm:grid-cols-[220px_minmax(0,1fr)] sm:gap-7">
          {c ? (
            <div>
              <PersonPhoto name={c.name} photoUrl={c.photoUrl} size={96} />
              <b className="mt-3 block text-[15px]">{c.name}</b>
              <span className="block text-[13px] text-[#5A6270]">{c.title ?? 'Teton'}</span>
              <a href={`mailto:${c.email}`} className="block truncate text-[13px] text-[#1F5FB5] hover:underline">{c.email}</a>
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
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {list.map((r) => (
              <div key={r.id} className="relative">
                <CardTile r={r} onOpen={onOpen} />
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
              <Person p={p} main={i === 0 && !!c} />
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
    default:
      return <LiveBody s={s} live={live} edit={edit} />;
  }
}

function CardTile({ r, onOpen, wide = false }: { r: Resource; onOpen: (id: number) => void; wide?: boolean }) {
  const look = cardLook(r);
  const sub = [metaOf(r).label, fileKind(r)].filter((x, i, a) => x && a.indexOf(x) === i).join(' · ');
  return (
    <button type="button" onClick={() => onOpen(r.id)} className={`group w-full h-full flex items-start gap-3.5 rounded-[16px] border border-[#EFEBE4] bg-[#FDFCFA] p-4 text-left hover:border-[#C9CDD3] hover:bg-white transition-colors ${wide ? 'sm:p-5' : ''}`}>
      <span className="w-11 h-11 rounded-[12px] grid place-items-center flex-none overflow-hidden text-[17px]" style={{ background: look.bg, color: look.fg }} aria-hidden="true">
        {look.node}
      </span>
      <span className="min-w-0 flex-1 pr-6">
        <b className="block text-[14.5px] leading-snug break-words">{r.title}</b>
        {r.description && <span className="mt-0.5 block text-[13px] leading-snug text-[#5A6270] line-clamp-2">{r.description}</span>}
        <span className="mt-1.5 block text-[12px] font-semibold text-[#8A919C]">{sub}</span>
      </span>
      <span className="self-center text-[16px] text-[#8A919C] group-hover:text-teton-ink group-hover:translate-x-0.5 transition-transform" aria-hidden="true">→</span>
    </button>
  );
}
