'use client';
// Mock only: save video/audio recordings to the library and reuse them as notes in other deal rooms.
import { useState } from 'react';
import { SegGroup } from '@/components/form/SegGroup';

const sec = 'inline-flex items-center justify-center gap-1.5 rounded-[10px] border border-[#E1DDD5] bg-white px-3 min-h-[36px] text-[13px] font-semibold text-teton-ink hover:border-[#C9CDD3]';
const pri = 'inline-flex items-center justify-center gap-1.5 rounded-full bg-[#151517] px-4 min-h-[38px] text-[13px] font-semibold text-white';

type Rec = { id: number; title: string; kind: 'video' | 'audio'; t: string; by: string; tags: string[]; used: number; last: string; team: boolean; grad: string };
const RECS: Rec[] = [
  { id: 1, title: 'How the ROI calculator works', kind: 'video', t: '1:48', by: 'Dana Lee', tags: ['ROI', 'Walkthrough'], used: 12, last: 'Dec 18', team: true, grad: '#2F4A6E,#151517' },
  { id: 2, title: 'What installation week looks like', kind: 'video', t: '2:05', by: 'Maria Santos', tags: ['Implementation'], used: 7, last: 'Dec 12', team: true, grad: '#2C5E45,#151517' },
  { id: 3, title: 'Why we price per bed', kind: 'audio', t: '0:52', by: 'Dana Lee', tags: ['Pricing'], used: 9, last: 'Dec 20', team: true, grad: '' },
  { id: 4, title: 'Privacy and the sensors', kind: 'video', t: '1:12', by: 'Jordan Park', tags: ['Security'], used: 4, last: 'Nov 30', team: true, grad: '#5B4BC4,#151517' },
  { id: 5, title: 'Pilot criteria, in two minutes', kind: 'audio', t: '1:58', by: 'Dana Lee', tags: ['Pilot'], used: 2, last: 'Dec 2', team: false, grad: '' },
  { id: 6, title: 'Staff app tour (screen share)', kind: 'video', t: '3:20', by: 'Riley Chen', tags: ['Product', 'Walkthrough'], used: 15, last: 'Dec 21', team: true, grad: '#8A5A00,#151517' },
];

const Wave = () => (
  <span className="flex h-full items-center justify-center gap-[3px] px-3" aria-hidden="true">
    {[8, 18, 12, 26, 16, 30, 14, 22, 10, 24, 12, 18, 8].map((h, i) => <span key={i} className="w-[3px] rounded-full bg-white/70" style={{ height: h }} />)}
  </span>
);
const Thumb = ({ r, h = 'h-[92px]' }: { r: Rec; h?: string }) => (
  <span className={`relative block ${h} overflow-hidden rounded-[12px]`} style={{ background: r.kind === 'video' ? `linear-gradient(135deg,${r.grad})` : 'linear-gradient(135deg,#3FA672,#1F6B47)' }}>
    {r.kind === 'audio' ? <Wave /> : <span className="absolute inset-0 grid place-items-center"><span className="grid h-10 w-10 place-items-center rounded-full bg-white/90 text-[14px]">▶</span></span>}
    <span className="absolute bottom-1.5 right-1.5 rounded-md bg-black/60 px-1.5 py-0.5 text-[11px] font-semibold text-white tabular-nums">{r.t}</span>
    <span className="absolute left-1.5 top-1.5 rounded-md bg-black/50 px-1.5 py-0.5 text-[10.5px] font-bold uppercase tracking-wide text-white">{r.kind === 'video' ? '🎥 Video' : '🎙 Audio'}</span>
  </span>
);

const Toggle = ({ on, onClick, label }: { on: boolean; onClick: () => void; label: string }) => (
  <button type="button" role="switch" aria-checked={on} onClick={onClick} className="flex items-center gap-2.5 min-h-[36px] text-[13px] font-semibold text-[#2E3440]">
    <span className={`relative h-5 w-[34px] flex-none rounded-full transition-colors duration-200 ${on ? 'bg-[#3FA672]' : 'bg-[#C9CDD3]'}`}>
      <span className={`absolute left-0 top-[3px] h-[14px] w-[14px] rounded-full bg-white transition-transform duration-200 motion-reduce:transition-none ${on ? 'translate-x-[17px]' : 'translate-x-[3px]'}`} />
    </span>
    {label}
  </button>
);

/* 1. After recording */
function AfterRecording() {
  const [save, setSave] = useState(true);
  const [who, setWho] = useState<'team' | 'me'>('team');
  return (
    <div className="w-full max-w-[460px] rounded-[20px] border border-[#E8E4DC] bg-white p-5 shadow-sm">
      <b className="text-[15px]">Record a video note</b>
      <p className="text-[12.5px] text-[#8A919C]">On “Implementation Plan”</p>
      <div className="mt-3 h-[200px] rounded-[14px] bg-gradient-to-br from-[#2C5E45] to-[#151517] grid place-items-center text-white/80 text-[13px]">Your take · 2:05</div>
      <div className="mt-3 rounded-[14px] border border-[#DCE7F8] bg-[#F4F8FE] p-3.5">
        <Toggle on={save} onClick={() => setSave(!save)} label="Also save to the library" />
        <div className={`grid transition-[grid-template-rows,opacity] duration-300 motion-reduce:transition-none ${save ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'}`}>
          <div className="min-h-0 overflow-hidden">
            <label className="mt-2 block text-[11.5px] font-bold uppercase tracking-[.08em] text-[#5B6B82]">Name in the library</label>
            <input defaultValue="What installation week looks like" className="mt-1 w-full rounded-[10px] border border-[#D5DDE8] bg-white px-3 py-2 text-[13.5px] outline-none focus:border-[#3F8CEA]" />
            <label className="mt-2.5 block text-[11.5px] font-bold uppercase tracking-[.08em] text-[#5B6B82]">Tags</label>
            <div className="mt-1 flex flex-wrap gap-1.5">
              {['Implementation', '+ Add'].map((t) => <span key={t} className={`rounded-full px-2.5 py-1 text-[12px] font-semibold ${t.startsWith('+') ? 'border border-dashed border-[#B9C6D8] text-[#5B6B82]' : 'bg-white text-[#1F5FB5] border border-[#CFE0F7]'}`}>{t}</span>)}
            </div>
            <div className="mt-2.5 flex items-center gap-2 text-[12.5px] font-semibold text-[#5B6B82]">
              Who can use it
              <SegGroup role="radiogroup" label="Who can use it" thumbClass="bg-white rounded-[8px] shadow-sm" className="relative inline-flex gap-0.5 rounded-[10px] bg-[#E6ECF5] p-0.5">
                {(['team', 'me'] as const).map((k) => <button key={k} type="button" role="radio" aria-checked={who === k} onClick={() => setWho(k)} className={`relative z-[1] min-h-[30px] rounded-[8px] px-3 text-[12.5px] ${who === k ? 'text-teton-ink' : 'text-[#5B6B82]'}`}>{k === 'team' ? 'My team' : 'Just me'}</button>)}
              </SegGroup>
            </div>
            <p className="mt-2.5 text-[12px] leading-snug text-[#5B6B82]">Tip: leave out the prospect’s name so it fits any deal. Plays are counted per deal room.</p>
          </div>
        </div>
      </div>
      <div className="mt-3 flex gap-2">
        <button type="button" className={pri}>Use this (2:05)</button>
        <button type="button" className={sec}>Record again</button>
      </div>
    </div>
  );
}

/* 2. A note that's already on a section */
const NoteBar = ({ fromLib }: { fromLib: boolean }) => (
  <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-[14px] border border-[#DCE7F8] bg-[#F4F8FE] px-3 py-2.5">
    <span className="grid h-10 w-10 flex-none place-items-center rounded-full bg-white text-[16px]">🎥</span>
    <span className="min-w-0 flex-1 basis-[200px]">
      <b className="block text-[14px]">{fromLib ? 'How the ROI calculator works' : 'Why this return'}</b>
      <span className="flex flex-wrap items-center gap-1.5 text-[12px] text-[#5A6270]">
        Video note · {fromLib ? '1:48' : '0:20'}
        {fromLib ? (
          <span className="rounded-full bg-[#EEEBFB] px-2 py-0.5 text-[11px] font-bold text-[#5B4BC4]">📚 From the library · in 12 rooms</span>
        ) : (
          <> · recorded Dec 18</>
        )}
      </span>
    </span>
    <span className="flex flex-wrap items-center gap-1.5">
      <button type="button" className={`${sec} min-h-[34px] px-2.5 text-[12.5px]`}>▶ Play</button>
      {fromLib ? <button type="button" className={`${sec} min-h-[34px] px-2.5 text-[12.5px]`}>Swap</button> : <button type="button" className={`${sec} min-h-[34px] px-2.5 text-[12.5px] !border-[#C9BEF2] !text-[#5B4BC4]`}>📚 Save to library</button>}
      <button type="button" className={`${sec} min-h-[34px] px-2.5 text-[12.5px]`}>{fromLib ? 'Record my own' : 'Re-record'}</button>
      <button type="button" className="min-h-[34px] rounded-[10px] px-2 text-[12.5px] font-semibold text-[#B4463B] hover:bg-[#FDF0EE]">Remove</button>
    </span>
  </div>
);

/* 3. Adding a note: From library + the picker */
function AddNote() {
  const [picker, setPicker] = useState(true);
  const [kind, setKind] = useState<'all' | 'video' | 'audio'>('all');
  const [sel, setSel] = useState(1);
  const list = RECS.filter((r) => kind === 'all' || r.kind === kind);
  return (
    <div className="flex flex-wrap items-start gap-6">
      <div className="w-[340px] rounded-[16px] border border-[#E8E4DC] bg-white p-4 shadow-[0_14px_36px_rgba(21,24,29,.12)]">
        <b className="block text-[13.5px]">Add a note on this section</b>
        <p className="text-[12px] text-[#8A919C]">The prospect plays it from a button beside Save.</p>
        <div className="mt-2.5 grid grid-cols-4 gap-2 text-center text-[12px] font-semibold">
          {[['🎥', 'Record video'], ['🎙', 'Record audio'], ['⬆', 'Upload'], ['📚', 'From library']].map(([i, t]) => (
            <button key={t} type="button" onClick={() => t === 'From library' && setPicker(true)} className={`rounded-[12px] border px-1 py-3 transition-colors ${t === 'From library' ? 'border-[#C9BEF2] bg-[#F7F5FE] text-[#5B4BC4]' : 'border-[#EFEBE4] bg-[#FDFCFA] hover:border-[#C9CDD3]'}`}>
              <span className="block text-[18px]">{i}</span>
              {t}
            </button>
          ))}
        </div>
      </div>
      <div className={`w-full max-w-[560px] overflow-hidden rounded-[20px] border border-[#E8E4DC] bg-[#FBF8F3] shadow-xl transition-[opacity,transform] duration-300 motion-reduce:transition-none ${picker ? 'opacity-100 translate-x-0' : 'pointer-events-none opacity-0 translate-x-4'}`}>
        <div className="flex items-center gap-3 border-b border-[#ECE8DF] bg-white px-5 py-4">
          <span className="min-w-0 flex-1">
            <p className="text-[11px] font-bold uppercase tracking-[.1em] text-[#8A919C]">Note on “Your return on Teton”</p>
            <b className="text-[16px]">Pick a recording from the library</b>
          </span>
          <button type="button" onClick={() => setPicker(false)} aria-label="Close" className="grid h-9 w-9 place-items-center rounded-full bg-[#F4F1EB]">✕</button>
        </div>
        <div className="flex flex-wrap items-center gap-2 px-5 pt-4">
          <input placeholder="Search by name, tag or who recorded it" className="min-w-0 flex-1 basis-[220px] rounded-[10px] border border-[#E1DDD5] bg-white px-3 py-2 text-[13.5px] outline-none focus:border-[#3F8CEA]" />
          <SegGroup role="radiogroup" label="Kind" thumbClass="bg-white rounded-[8px] shadow-sm" className="relative inline-flex gap-0.5 rounded-[10px] bg-[#EEEAE2] p-0.5">
            {(['all', 'video', 'audio'] as const).map((k) => <button key={k} type="button" role="radio" aria-checked={kind === k} onClick={() => setKind(k)} className={`relative z-[1] min-h-[32px] rounded-[8px] px-3 text-[12.5px] font-semibold capitalize ${kind === k ? 'text-teton-ink' : 'text-[#5A6270]'}`}>{k}</button>)}
          </SegGroup>
        </div>
        <div className="flex flex-wrap gap-1.5 px-5 pt-2.5">
          {['ROI', 'Pricing', 'Implementation', 'Walkthrough', 'Security'].map((t) => <span key={t} className="rounded-full border border-[#E1DDD5] bg-white px-2.5 py-1 text-[12px] font-semibold text-[#4A515C]">{t}</span>)}
        </div>
        <div className="grid max-h-[360px] grid-cols-1 gap-2.5 overflow-y-auto p-5 sm:grid-cols-2">
          {list.map((r) => (
            <button key={r.id} type="button" onClick={() => setSel(r.id)} className={`rounded-[14px] border bg-white p-2 text-left transition-colors ${sel === r.id ? 'border-[#151517] ring-2 ring-[#151517]/10' : 'border-[#EFEBE4] hover:border-[#C9CDD3]'}`}>
              <Thumb r={r} h="h-[84px]" />
              <b className="mt-2 block px-1 text-[13.5px] leading-snug">{r.title}</b>
              <span className="block px-1 pb-1 text-[11.5px] text-[#8A919C]">{r.by} · in {r.used} rooms{!r.team && ' · just you'}</span>
            </button>
          ))}
        </div>
        <div className="flex items-center gap-3 border-t border-[#ECE8DF] bg-white px-5 py-3">
          <span className="min-w-0 flex-1 truncate text-[12.5px] text-[#5A6270]">Selected: <b className="text-teton-ink">{RECS.find((r) => r.id === sel)?.title}</b></span>
          <button type="button" className={sec}>▶ Preview</button>
          <button type="button" className={pri}>Use this</button>
        </div>
      </div>
    </div>
  );
}

/* 4. Library page */
function LibraryTab() {
  const [view, setView] = useState<'content' | 'sections' | 'recordings'>('recordings');
  return (
    <div className="w-full max-w-[1000px]">
      <SegGroup role="tablist" label="Library" thumbClass="bg-white" className="mb-4 inline-flex gap-0.5 rounded-[11px] bg-[#EEEAE2] p-1">
        {([['content', 'Content'], ['sections', 'Saved sections'], ['recordings', 'Recordings']] as const).map(([k, l]) => (
          <button key={k} type="button" role="tab" aria-selected={view === k} onClick={() => setView(k)} className={`min-h-[38px] rounded-md px-4 text-[13.5px] font-semibold transition-colors ${view === k ? 'text-teton-ink' : 'text-[#5A6270] hover:text-teton-ink'}`}>
            {l}
            {k === 'recordings' && <span className="ml-1.5 rounded-full bg-[#EEEBFB] px-1.5 text-[11px] text-[#5B4BC4]">New</span>}
          </button>
        ))}
      </SegGroup>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <input placeholder="Search recordings" className="min-w-0 flex-1 basis-[240px] rounded-[10px] border border-[#E1DDD5] bg-white px-3 py-2 text-[13.5px] outline-none" />
        <span className="rounded-full border border-[#E1DDD5] bg-white px-3 py-1.5 text-[12.5px] font-semibold">All kinds ▾</span>
        <span className="rounded-full border border-[#E1DDD5] bg-white px-3 py-1.5 text-[12.5px] font-semibold">Anyone ▾</span>
        <button type="button" className={pri}>● Record new</button>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {RECS.map((r) => (
          <div key={r.id} className="rounded-[16px] border border-[#EFEBE4] bg-white p-2.5">
            <Thumb r={r} />
            <div className="px-1 pt-2">
              <b className="block text-[14px] leading-snug">{r.title}</b>
              <span className="mt-0.5 block text-[12px] text-[#8A919C]">{r.by} · last used {r.last}</span>
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                {r.tags.map((t) => <span key={t} className="rounded-full bg-[#F4F1EB] px-2 py-0.5 text-[11px] font-semibold text-[#4A515C]">{t}</span>)}
                <span className="ml-auto text-[11.5px] font-semibold text-[#5B4BC4]">in {r.used} rooms</span>
              </div>
              <div className="mt-2 flex items-center gap-3 border-t border-[#F3F0EA] pt-2 text-[11.5px] text-[#5A6270]">
                <span>▶ {r.used * 9} plays</span>
                <span>{60 + r.id * 4}% watched</span>
                {!r.team && <span className="ml-auto rounded-full bg-[#F4F1EB] px-2 py-0.5 font-semibold">Just you</span>}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

const Note = ({ n, title, children }: { n: number; title: string; children: React.ReactNode }) => (
  <div className="mb-5 max-w-[820px]">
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
      <h1 className="mt-1 text-[28px] font-bold tracking-[-.02em]">Recordings in the library</h1>
      <p className="mt-1 max-w-[820px] text-[14px] text-[#4A515C]">Save a video or audio note to the library once, then drop it onto a section, page, agreement round or the calculator in any deal room.</p>

      <section className="mt-8">
        <Note n={1} title="Save it while you record">
          <p>Once there&rsquo;s a take, &ldquo;Also save to the library&rdquo; sits above Use this. Turn it on to name it, tag it and pick who can use it (your team, or just you). It&rsquo;s still used on this section as normal.</p>
        </Note>
        <AfterRecording />
      </section>

      <section className="mt-12">
        <Note n={2} title="Save a note that's already on a section">
          <p>A note you recorded earlier gets &ldquo;📚 Save to library&rdquo; on its bar (opening the same name, tags and who-can-use-it step). A note picked from the library says so, with how many rooms use it. Swap picks a different one, and Record my own replaces it for this room only.</p>
        </Note>
        <div className="max-w-[760px] space-y-3">
          <NoteBar fromLib={false} />
          <NoteBar fromLib />
        </div>
      </section>

      <section className="mt-12">
        <Note n={3} title="Reuse it: From library">
          <p>Adding a note gets a fourth choice, From library. It opens a picker you can search and filter by kind and tag. Preview plays it here; Use this puts it on the section.</p>
          <p>The prospect sees it like any other note. Plays, watch time and button clicks are counted per deal room, and the library card adds them up.</p>
        </Note>
        <AddNote />
      </section>

      <section className="mt-12">
        <Note n={4} title="The library gets a Recordings tab">
          <p>Each recording shows who made it, its tags, how many rooms use it and how it plays overall. You can also record one straight into the library. Renaming or replacing it there updates every room that uses it (you&rsquo;re asked first). Deleting it asks too, and rooms that use it keep their own copy.</p>
        </Note>
        <LibraryTab />
      </section>
    </main>
  );
}
