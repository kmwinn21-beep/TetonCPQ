'use client';
/* eslint-disable @next/next/no-img-element */
// Mock only: the deal room on a phone. (1) Sections with no note: the title shares a row with Save and Comment.
// (2) Every section starts collapsed; tapping its header opens it.
import { useState } from 'react';
import { Collapse } from '@/components/form/fields';
import { BubbleIcon } from '@/components/proposal/Comments';
import { BookmarkIcon } from '@/components/resources/site/parts';
import { PlayLogo } from '@/components/resources/site/VideoDock';

const Phone = ({ label, tone, children }: { label: string; tone: 'now' | 'new'; children: React.ReactNode }) => (
  <figure className="flex-none">
    <figcaption className={`mb-2 inline-flex rounded-full px-2.5 py-1 text-[12px] font-bold ${tone === 'now' ? 'bg-[#FDECEA] text-[#B4442C]' : 'bg-[#E4F5EA] text-[#2C7A50]'}`}>{label}</figcaption>
    <div className="w-[393px] max-w-[calc(100vw-32px)] overflow-hidden rounded-[34px] border-[6px] border-[#151517] bg-[#FBF8F3] shadow-xl">{children}</div>
  </figure>
);

const IconBtn = ({ children, on = false }: { children: React.ReactNode; on?: boolean }) => (
  <span className={`grid h-9 w-9 flex-none place-items-center rounded-[10px] border ${on ? 'border-transparent bg-[#EEF4FD] text-[#1F5FB5]' : 'border-[#E1DDD5] text-[#5A6270]'}`}>{children}</span>
);
const Save = ({ on = false }: { on?: boolean }) => (
  <IconBtn on={on}>
    <BookmarkIcon on={on} className="h-[15px] w-[15px]" />
  </IconBtn>
);
const Comment = () => (
  <IconBtn>
    <BubbleIcon className="h-[17px] w-[17px]" />
  </IconBtn>
);
const Watch = ({ t = '0:27', kind = 'Watch' }: { t?: string; kind?: string }) => (
  <span className="inline-flex h-9 flex-none items-center gap-2 rounded-full border border-[#66C995] bg-white pl-1 pr-3 text-[13px] font-semibold shadow-[0_0_0_3px_rgba(102,201,149,.18)]">
    <PlayLogo size={28} soft />
    <span>
      {kind} · <span className="tabular-nums">{t}</span>
    </span>
  </span>
);
const Card = ({ children }: { children: React.ReactNode }) => <div className="rounded-[22px] border border-[#E8E4DC] bg-white p-5">{children}</div>;

const tile = (t: string, k = 'Document · Image') => (
  <div key={t} className="flex items-start gap-3 rounded-[16px] border border-[#EFEBE4] bg-[#FDFCFA] p-4">
    <span className="grid h-11 w-11 flex-none place-items-center rounded-[12px] bg-[#EEEBFB] text-[#5B4BC4]">
      <svg viewBox="0 0 20 20" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.6">
        <rect x="3" y="4" width="14" height="12" rx="2" />
        <circle cx="8" cy="9" r="1.5" />
        <path d="M4 15l4-4 3 3 2-2 3 3" />
      </svg>
    </span>
    <span className="min-w-0 flex-1">
      <b className="block pr-8 text-[14.5px] leading-snug">{t}</b>
      <span className="mt-1.5 flex items-center justify-between text-[12px] font-semibold text-[#8A919C]">
        {k} <span>⤢</span>
      </span>
    </span>
  </div>
);

/* ---------- 1. Title in the same row ---------- */

const NowNoNote = ({ title }: { title: string }) => (
  <Card>
    <div className="mb-3 flex justify-end gap-2">
      <Save />
      <Comment />
    </div>
    <h2 className="text-[20px] font-bold tracking-[-.02em]">{title}</h2>
    <div className="mt-4 space-y-3">{tile('Accurate Care Assessments')}</div>
  </Card>
);
const NewNoNote = ({ title }: { title: string }) => (
  <Card>
    <div className="flex items-start gap-2">
      <h2 className="min-w-0 flex-1 pt-1 text-[20px] font-bold leading-tight tracking-[-.02em]">{title}</h2>
      <Save />
      <Comment />
    </div>
    <div className="mt-4 space-y-3">{tile('Accurate Care Assessments')}</div>
  </Card>
);
const WithNote = () => (
  <Card>
    <div className="mb-3 flex items-center gap-2">
      <Watch />
      <span className="flex-1" />
      <Save />
      <Comment />
    </div>
    <h2 className="text-[20px] font-bold tracking-[-.02em]">Implementation Plan</h2>
    <p className="mt-2 text-[14px] leading-snug text-[#4A515C]">Site survey in week one, installs over two weeks, then go-live.</p>
  </Card>
);

/* ---------- 2. Collapsed by default ---------- */

type Sec = { id: string; title: string; meta: string; note?: { kind: string; t: string }; saved?: boolean; body: React.ReactNode };
const SECS: Sec[] = [
  { id: 'w', title: 'Welcome, Cedar Point', meta: 'A note from Dana', note: { kind: 'Watch', t: '0:42' }, body: <p className="text-[14px] leading-relaxed text-[#4A515C]">Hi Cedar Point team, this room keeps everything we’ve shared in one place, and it stays up to date as things move.</p> },
  { id: 'r', title: 'Dana Recommends', meta: '3 picks', body: <div className="space-y-2.5">{['ROI Estimates', 'Proposal Summary', 'Maple Grove case study'].map((t, i) => <div key={t} className="flex items-center gap-3 rounded-[14px] border border-[#E6E1F7] bg-[#F7F5FE] px-3 py-3 text-[14px] font-semibold"><span className="grid h-6 w-6 place-items-center rounded-full bg-[#5B4BC4] text-[11px] text-white">{i + 1}</span>{t}</div>)}</div> },
  { id: 's', title: 'System Screenshots', meta: '5 images', saved: true, body: <div className="space-y-3">{['Accurate Care Assessments', 'SamWise', 'ResidentSummary'].map((t) => tile(t))}</div> },
  { id: 'c', title: 'Case Studies', meta: '2 documents · 1 link', note: { kind: 'Listen', t: '1:05' }, body: <div className="space-y-3">{tile('Maple Grove · Case study', 'Document · PDF')}{tile('Willow Haven · Case study', 'Document · PDF')}</div> },
  { id: 'p', title: 'Your pricing, per unit', meta: '3 products', body: <div className="rounded-[16px] border border-[#EFEBE4] p-4"><p className="text-[11px] font-bold uppercase tracking-[.12em] text-[#C0392B]">Subscription</p><b className="mt-1 block text-[16px]">Teton subscription</b><p className="mt-1 text-[26px] font-bold">$27.90 <s className="text-[15px] font-semibold text-[#A3A9B2]">$70</s> <span className="text-[14px] font-semibold text-[#5A6270]">bed / month</span></p></div> },
];

function Collapsible({ s, open, onToggle }: { s: Sec; open: boolean; onToggle: () => void }) {
  return (
    <div className={`rounded-[22px] border bg-white transition-shadow duration-300 motion-reduce:transition-none ${open ? 'border-[#E8E4DC] shadow-[0_6px_20px_rgba(0,0,0,.05)]' : 'border-[#E8E4DC]'}`}>
      <div className="flex items-center gap-2 p-4 pl-5">
        <button type="button" aria-expanded={open} onClick={onToggle} className="flex min-w-0 flex-1 items-center gap-3 text-left">
          <span className="min-w-0 flex-1">
            <b className="block text-[17px] leading-snug tracking-[-.01em]">{s.title}</b>
            <span className="mt-0.5 flex items-center gap-1.5 text-[12.5px] font-semibold text-[#8A919C]">
              {s.note && !open && <span className="h-2 w-2 flex-none rounded-full bg-[#3FA672]" aria-hidden="true" />}
              {s.note && !open ? `${s.meta} · ${s.note.kind.toLowerCase()} ${s.note.t}` : s.meta}
            </span>
          </span>
          <span className={`grid h-9 w-9 flex-none place-items-center rounded-full bg-[#F4F1EB] text-[#4A515C] transition-transform duration-300 motion-reduce:transition-none ${open ? 'rotate-180' : ''}`} aria-hidden="true">
            <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M5 8l5 5 5-5" />
            </svg>
          </span>
        </button>
      </div>
      <Collapse open={open}>
        <div className="border-t border-[#F1EEE8] px-5 pb-5 pt-4">
          <div className="mb-4 flex items-center gap-2">
            {s.note && <Watch kind={s.note.kind} t={s.note.t} />}
            <span className="flex-1" />
            <Save on={s.saved} />
            <Comment />
          </div>
          {s.body}
        </div>
      </Collapse>
    </div>
  );
}

function CollapsedRoom() {
  const [open, setOpen] = useState<Set<string>>(new Set());
  const all = open.size === SECS.length;
  const toggle = (id: string) => setOpen((o) => { const n = new Set(o); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  return (
    <div>
      <div className="border-b border-[#ECE8DF] bg-white px-4 py-3">
        <img src="/TetonLogoWordmark.png" alt="Teton" className="h-[22px]" />
      </div>
      <div className="flex items-center gap-1 border-b border-[#E8E4DC] px-4 py-2 text-[13.5px] font-semibold text-[#4A515C]">
        <span className="flex h-10 items-center gap-1.5 rounded-[10px] bg-[#151517] px-3.5 text-white">Overview</span>
        <span className="px-3">Implementation</span>
        <span className="px-3">Pricing</span>
      </div>
      <div className="space-y-3 p-4">
        <div className="flex items-center justify-between px-1">
          <span className="text-[12.5px] font-semibold text-[#8A919C]">{SECS.length} sections</span>
          <button type="button" onClick={() => setOpen(all ? new Set() : new Set(SECS.map((s) => s.id)))} className="min-h-[36px] rounded-full px-3 text-[13px] font-semibold text-[#1F5FB5] hover:bg-[#EEF4FD]">
            {all ? 'Collapse all' : 'Expand all'}
          </button>
        </div>
        {SECS.map((s) => (
          <Collapsible key={s.id} s={s} open={open.has(s.id)} onToggle={() => toggle(s.id)} />
        ))}
      </div>
    </div>
  );
}

const Note = ({ n, title, children }: { n: number; title: string; children: React.ReactNode }) => (
  <div className="mb-5 max-w-[760px]">
    <h2 className="text-[19px] font-bold tracking-[-.01em]">
      <span className="mr-2 inline-grid h-7 w-7 place-items-center rounded-full bg-[#151517] text-[13px] text-white">{n}</span>
      {title}
    </h2>
    <div className="mt-1.5 space-y-1.5 text-[14px] leading-relaxed text-[#4A515C]">{children}</div>
  </div>
);

export default function Page() {
  return (
    <main className="min-h-screen bg-[#ECE9E3] px-4 py-8 sm:px-10" style={{ fontFamily: 'Inter, system-ui, sans-serif' }}>
      <p className="text-[12px] font-bold uppercase tracking-[.08em] text-[#8A919C]">Mock · not built</p>
      <h1 className="mt-1 text-[28px] font-bold tracking-[-.02em]">Deal room on a phone: section headers</h1>

      <section className="mt-8">
        <Note n={1} title="No note? The title shares a row with Save and Comment">
          <p>Sections without a Watch/Listen button put the title on the left and Save and Comment on the right, in one row. A long title wraps, and the buttons stay at the top. Sections with a note keep the actions row above the title, so the note button can show its full words.</p>
        </Note>
        <div className="flex flex-wrap gap-8">
          <Phone label="Now" tone="now">
            <div className="space-y-4 p-4">
              <NowNoNote title="System Screenshots" />
            </div>
          </Phone>
          <Phone label="Proposed" tone="new">
            <div className="space-y-4 p-4">
              <NewNoNote title="System Screenshots" />
              <NewNoNote title="Security & Compliance for your communities" />
              <WithNote />
            </div>
          </Phone>
        </div>
      </section>

      <section className="mt-12">
        <Note n={2} title="Option: every section starts collapsed (tap to try it)">
          <p>On a phone, each section shows as a header card: its title, a one-line summary (&ldquo;5 images&rdquo;, &ldquo;3 picks&rdquo;) and a chevron. Tapping it opens the section with the usual animation. Save, Comment and Watch/Listen sit at the top of the open section.</p>
          <p>A section with a note shows a green dot and its length while closed (&ldquo;· watch 0:42&rdquo;), so the prospect can tell. Expand all / Collapse all sits at the top of each page.</p>
          <p>Going to a section from Recommendations, a bookmark or a link opens it on arrival. Desktop would stay as it is.</p>
        </Note>
        <div className="flex flex-wrap gap-8">
          <Phone label="Proposed · collapsed by default" tone="new">
            <CollapsedRoom />
          </Phone>
        </div>
      </section>
    </main>
  );
}
