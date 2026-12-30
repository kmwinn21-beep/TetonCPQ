'use client';

/**
 * Mock (not wired up): deal room viewer changes.
 * 1. Note buttons use the Teton play logo instead of the rep's photo.
 * 2. Files (PDFs, images) open in a pop-up over the room, not a new page.
 * 3. Links open the link itself on the first click.
 * 4. Carousel: Expand (pop-up) and Download on the viewer bar; link slides open directly.
 * 5. List pricing: View Full Proposal beside Save; footer line and dashed box gone.
 * 6. Proposal summary: View Full Proposal beside Save; "From proposal vN…" line gone.
 */
import { useEffect, useState } from 'react';

const PLAY = '/Teton_Play_Logo.png';

function Frame({ n, title, note, children }: { n: number; title: string; note: string; children: React.ReactNode }) {
  return (
    <section className="rounded-[22px] border border-[#E8E4DC] bg-white p-6 sm:p-8">
      <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#C0392B]">Change {n}</p>
      <h2 className="mt-1 text-[22px] font-bold tracking-[-.02em]">{title}</h2>
      <p className="mt-1 max-w-[860px] text-[14px] leading-relaxed text-[#5A6270]">{note}</p>
      <div className="mt-6">{children}</div>
    </section>
  );
}
const Tag = ({ now }: { now?: boolean }) => (
  <span className={`mb-2 inline-block rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-[0.08em] ${now ? 'bg-[#E4F5EA] text-[#23774D]' : 'bg-[#F1EEE8] text-[#8A919C]'}`}>{now ? 'New' : 'Today'}</span>
);

/* ---------- 1. Note buttons ---------- */
function OldNote() {
  return (
    <span className="inline-flex h-9 items-center gap-2 rounded-full border border-[#66C995] bg-white pl-1 pr-3 text-[13px] font-semibold text-[#2E3440] shadow-[0_0_0_3px_rgba(102,201,149,0.18)]">
      <span className="relative">
        <span className="grid h-7 w-7 place-items-center rounded-full bg-[#C9D6E8] text-[11px] font-bold text-[#1F5FB5]">DL</span>
        <span className="absolute -bottom-0.5 -right-0.5 grid h-3.5 w-3.5 place-items-center rounded-full bg-[#151517] text-[7px] text-white">▶</span>
      </span>
      Watch · <span className="tabular-nums">0:27</span>
    </span>
  );
}
function Note({ state }: { state: 'watch' | 'playing' | 'listen' }) {
  const playing = state === 'playing';
  return (
    <span className={`inline-flex h-9 items-center gap-2 rounded-full border pl-1 pr-3 text-[13px] font-semibold ${playing ? 'border-[#151517] bg-[#151517] text-white' : 'border-[#66C995] bg-white text-[#2E3440] shadow-[0_0_0_3px_rgba(102,201,149,0.18)]'}`}>
      <span className={`grid h-7 w-7 place-items-center rounded-full ${playing ? 'bg-white' : 'bg-[#F4F1EB]'}`}>
        <img src={PLAY} alt="" className="h-[18px] w-[18px] object-contain" />
      </span>
      {playing ? 'Playing' : state === 'listen' ? 'Listen' : 'Watch'} · <span className="tabular-nums">{state === 'listen' ? '1:12' : '0:27'}</span>
    </span>
  );
}
function Dock({ logo }: { logo: boolean }) {
  return (
    <span className="inline-flex h-12 items-center gap-2.5 rounded-full bg-[#151517] pl-1.5 pr-4 text-white shadow-lg">
      {logo ? (
        <span className="grid h-9 w-9 place-items-center rounded-full bg-white"><img src={PLAY} alt="" className="h-[22px] w-[22px] object-contain" /></span>
      ) : (
        <span className="grid h-9 w-9 place-items-center rounded-full bg-[#C9D6E8] text-[12px] font-bold text-[#1F5FB5]">DL</span>
      )}
      <span className="leading-tight"><b className="block text-[13px]">Watch again</b><span className="text-[11px] text-[#C9CDD3]">Watched · 0:27</span></span>
    </span>
  );
}

/* ---------- Pop-up viewer (files and carousel Expand) ---------- */
type Doc = { title: string; kind: 'pdf' | 'image'; pages: number; tone: string };
const DOCS: Doc[] = [
  { title: 'Maple Grove · Case study', kind: 'pdf', pages: 11, tone: 'from-[#F3B3A3] to-[#E06A55]' },
  { title: 'Willow Haven · Case study', kind: 'pdf', pages: 8, tone: 'from-[#A9C7F0] to-[#3F7FD6]' },
  { title: 'Staff app · Alerts screen', kind: 'image', pages: 1, tone: 'from-[#D9DEE5] to-[#AEB6C2]' },
  { title: 'Insights dashboard', kind: 'image', pages: 1, tone: 'from-[#CFE9DA] to-[#6FBF94]' },
];

function DocPage({ d, zoom = 1, page = 1 }: { d: Doc; zoom?: number; page?: number }) {
  return (
    <div className="origin-top transition-transform duration-200 motion-reduce:transition-none" style={{ transform: `scale(${zoom})` }}>
      {d.kind === 'pdf' ? (
        <div className={`mx-auto aspect-[8.5/11] w-full max-w-[520px] rounded-[6px] bg-gradient-to-br ${d.tone} p-8 text-white shadow-md`}>
          <p className="text-[13px] font-bold opacity-90">⦿ Teton</p>
          <p className="mt-16 text-[38px] font-bold leading-[1.05]">{page === 1 ? d.title.split(' · ')[0] : `Page ${page}`}</p>
          <p className="mt-4 max-w-[300px] text-[12px] leading-relaxed opacity-90">Six months with discreet room sensors in assisted living and memory care: fewer falls, faster response, and calmer nights.</p>
          <div className="mt-10 grid h-28 w-28 place-items-center rounded-full bg-white text-[#C0392B]"><b className="text-[30px]">68%</b></div>
        </div>
      ) : (
        <div className={`mx-auto aspect-[16/10] w-full max-w-[720px] rounded-[10px] bg-gradient-to-br ${d.tone} p-5 shadow-md`}>
          <div className="h-full rounded-[8px] bg-white/80 p-4">
            <div className="h-3 w-40 rounded bg-[#151517]/70" />
            <div className="mt-4 grid grid-cols-3 gap-3">{[0, 1, 2].map((i) => <div key={i} className="h-16 rounded-[6px] bg-[#151517]/10" />)}</div>
            <div className="mt-4 space-y-2">{[0, 1, 2, 3].map((i) => <div key={i} className="h-3 rounded bg-[#151517]/10" style={{ width: `${90 - i * 12}%` }} />)}</div>
          </div>
        </div>
      )}
    </div>
  );
}

const icon = 'grid h-9 w-9 place-items-center rounded-[9px] text-[15px] text-[#2E3440] hover:bg-[#F1EEE8] disabled:opacity-30';
/** The pop-up: title, page n of N (PDFs), zoom, Download, close. `inline` draws it in place (for the static mock). */
function Viewer({ d, onClose, inline = false, closing = false, list, onPick }: { d: Doc; onClose: () => void; inline?: boolean; closing?: boolean; list?: Doc[]; onPick?: (d: Doc) => void }) {
  const [zoom, setZoom] = useState(1);
  const [page, setPage] = useState(1);
  const i = list ? list.indexOf(d) : -1;
  const panel = (
    <div role="dialog" aria-modal={!inline} aria-label={d.title} className={`flex max-h-full w-full max-w-[1040px] flex-col overflow-hidden rounded-[20px] bg-[#FBF8F3] shadow-2xl ${inline ? '' : closing ? 'animate-[popOut_.18s_ease-in_forwards]' : 'animate-[popIn_.22s_ease-out]'} motion-reduce:animate-none`}>
      <div className="flex flex-wrap items-center gap-1 border-b border-[#ECE8DF] bg-white px-3 py-2 sm:px-4">
        <div className="min-w-0 flex-1 pl-1">
          <p className="truncate text-[14.5px] font-bold">{d.title}</p>
          <p className="text-[12px] text-[#8A919C]">{d.kind === 'pdf' ? `Document · ${d.pages} pages` : 'Image'}{list ? ` · ${i + 1} of ${list.length}` : ''}</p>
        </div>
        {d.kind === 'pdf' && (
          <span className="mr-1 flex items-center gap-0.5 text-[12.5px] font-semibold text-[#5A6270]">
            <button type="button" className={icon} aria-label="Previous page" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>‹</button>
            <span className="tabular-nums">{page} / {d.pages}</span>
            <button type="button" className={icon} aria-label="Next page" disabled={page >= d.pages} onClick={() => setPage((p) => p + 1)}>›</button>
          </span>
        )}
        <button type="button" className={icon} aria-label="Zoom out" disabled={zoom <= 0.75} onClick={() => setZoom((z) => z - 0.25)}>−</button>
        <span className="w-11 text-center text-[12px] font-semibold tabular-nums text-[#5A6270]">{Math.round(zoom * 100)}%</span>
        <button type="button" className={icon} aria-label="Zoom in" disabled={zoom >= 2} onClick={() => setZoom((z) => z + 0.25)}>+</button>
        <span className="mx-1 h-5 w-px bg-[#E8E4DC]" />
        <a href="#download" onClick={(e) => e.preventDefault()} className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[#D5D9DE] bg-white px-3.5 text-[13px] font-semibold hover:bg-[#F7F5F1]">
          <span aria-hidden="true">⤓</span> Download
        </a>
        <button type="button" className={`${icon} ml-1`} aria-label="Close" onClick={onClose}>✕</button>
      </div>
      <div className="relative min-h-0 flex-1 overflow-auto px-4 py-6 sm:px-10">
        <DocPage d={d} zoom={zoom} page={page} />
        {list && (
          <>
            <button type="button" aria-label="Previous" disabled={i <= 0} onClick={() => onPick?.(list[i - 1])} className="absolute left-3 top-1/2 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-full bg-white text-[18px] shadow disabled:opacity-30">←</button>
            <button type="button" aria-label="Next" disabled={i >= list.length - 1} onClick={() => onPick?.(list[i + 1])} className="absolute right-3 top-1/2 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-full bg-white text-[18px] shadow disabled:opacity-30">→</button>
          </>
        )}
      </div>
    </div>
  );
  if (inline) return <div className="grid place-items-center rounded-[18px] bg-[#151517]/70 p-6 sm:p-10">{panel}</div>;
  return (
    <div className={`fixed inset-0 z-[100] grid place-items-center bg-[#151517]/70 p-3 sm:p-8 ${closing ? 'animate-[fadeOut_.18s_ease-in_forwards]' : 'animate-[fadeIn_.2s_ease-out]'} motion-reduce:animate-none`} onClick={(e) => e.target === e.currentTarget && onClose()}>
      {panel}
    </div>
  );
}

/** Opens and closes the pop-up with an exit animation (keeps the last document while it leaves). */
function usePop() {
  const [d, setD] = useState<Doc | null>(null);
  const [closing, setClosing] = useState(false);
  const close = () => {
    setClosing(true);
    setTimeout(() => (setD(null), setClosing(false)), 180);
  };
  useEffect(() => {
    if (!d) return;
    const k = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [d]);
  return { d, setD, closing, close };
}

/* ---------- Cards ---------- */
function FileTile({ d, onOpen }: { d: Doc; onOpen: () => void }) {
  return (
    <button type="button" onClick={onOpen} className="flex items-center gap-3 rounded-[14px] border border-[#ECE8DF] bg-white p-3.5 text-left transition-colors hover:border-[#3F8CEA]">
      <span className={`grid h-11 w-11 flex-none place-items-center rounded-[10px] bg-gradient-to-br ${d.tone} text-[15px] text-white`}>{d.kind === 'pdf' ? '▤' : '▨'}</span>
      <span className="min-w-0 flex-1">
        <b className="block truncate text-[14px]">{d.title}</b>
        <span className="text-[12px] text-[#8A919C]">{d.kind === 'pdf' ? 'Document' : 'Image'} · opens here</span>
      </span>
      <span aria-hidden="true" className="text-[#8A919C]">⤢</span>
    </button>
  );
}
function LinkTile({ title, host, old = false }: { title: string; host: string; old?: boolean }) {
  return (
    <a href={old ? '#' : `https://${host}`} target={old ? undefined : '_blank'} rel="noreferrer" onClick={(e) => old && e.preventDefault()} className="flex items-center gap-3 rounded-[14px] border border-[#ECE8DF] bg-white p-3.5 transition-colors hover:border-[#3F8CEA]">
      <span className="grid h-11 w-11 flex-none place-items-center rounded-[10px] bg-[#FFF4D6] text-[16px]">↗</span>
      <span className="min-w-0 flex-1">
        <b className="block truncate text-[14px]">{title}</b>
        <span className="text-[12px] text-[#8A919C]">{old ? 'Link' : `${host} · opens in a new tab`}</span>
      </span>
      <span aria-hidden="true" className="text-[#8A919C]">{old ? '→' : '↗'}</span>
    </a>
  );
}

/* ---------- Carousel ---------- */
type Slide = { t: 'doc'; d: Doc } | { t: 'link'; title: string; host: string };
const SLIDES: Slide[] = [{ t: 'doc', d: DOCS[0] }, { t: 'doc', d: DOCS[1] }, { t: 'link', title: 'How Teton sees the room', host: 'teton.ai' }, { t: 'link', title: 'All Teton case studies', host: 'teton.ai' }];
const nameOf = (s: Slide) => (s.t === 'doc' ? s.d.title : s.title);

function Carousel({ start = 0, onExpand }: { start?: number; onExpand: (d: Doc) => void }) {
  const [i, setI] = useState(start);
  const s = SLIDES[i];
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
      <div className="overflow-hidden rounded-[16px] border border-[#ECE8DF] bg-[#F4F1EB]">
        <div className="relative h-[420px] overflow-hidden p-5">
          {s.t === 'doc' ? (
            <>
              <div className="absolute right-4 top-4 z-[1] flex items-center gap-0.5 rounded-[12px] bg-white px-1.5 py-1 shadow-sm">
                <span className="px-1.5 text-[12px] font-semibold tabular-nums text-[#5A6270]">1 / {s.d.pages}</span>
                <button type="button" className={icon} aria-label="Zoom out">−</button>
                <button type="button" className={icon} aria-label="Zoom in">+</button>
                <span className="mx-0.5 h-5 w-px bg-[#E8E4DC]" />
                <button type="button" onClick={() => onExpand(s.d)} className="inline-flex h-9 items-center gap-1 rounded-[9px] bg-[#151517] px-2.5 text-[12.5px] font-semibold text-white ring-4 ring-[#66C995]/30" title="Open larger">⤢ Expand</button>
                <a href="#download" onClick={(e) => e.preventDefault()} className="inline-flex h-9 items-center gap-1 rounded-[9px] px-2.5 text-[12.5px] font-semibold text-[#2E3440] ring-4 ring-[#66C995]/30 hover:bg-[#F1EEE8]" title="Download">⤓ Download</a>
              </div>
              <button type="button" onClick={() => onExpand(s.d)} className="block w-full cursor-zoom-in" aria-label={`Open ${s.d.title} larger`}>
                <div className="mx-auto w-[300px]"><DocPage d={s.d} /></div>
              </button>
            </>
          ) : (
            <div className="grid h-full place-items-center">
              <a href={`https://${s.host}`} target="_blank" rel="noreferrer" className="w-full max-w-[440px] rounded-[16px] border border-[#ECE8DF] bg-white p-6 text-center shadow-sm ring-4 ring-[#66C995]/30 hover:border-[#3F8CEA]">
                <span className="mx-auto grid h-12 w-12 place-items-center rounded-[12px] bg-[#FFF4D6] text-[20px]">↗</span>
                <b className="mt-3 block text-[16px]">{s.title}</b>
                <span className="mt-1 block text-[12.5px] text-[#8A919C]">{s.host} · opens in a new tab</span>
                <span className="mt-4 inline-flex h-10 items-center rounded-full bg-[#151517] px-5 text-[13.5px] font-semibold text-white">Open the page ↗</span>
              </a>
            </div>
          )}
        </div>
        <div className="flex items-center gap-3 border-t border-[#ECE8DF] bg-white px-4 py-3">
          <b className="min-w-0 flex-1 truncate text-[14px]">{nameOf(s)}</b>
          <span className="text-[12.5px] tabular-nums text-[#8A919C]">{i + 1} of {SLIDES.length}</span>
          <button type="button" className={icon} aria-label="Previous" disabled={i === 0} onClick={() => setI(i - 1)}>←</button>
          <button type="button" className={icon} aria-label="Next" disabled={i === SLIDES.length - 1} onClick={() => setI(i + 1)}>→</button>
        </div>
      </div>
      <ol className="flex flex-col gap-2">
        {SLIDES.map((x, j) => (
          <li key={j}>
            <button type="button" onClick={() => setI(j)} className={`flex w-full items-center gap-3 rounded-[12px] border px-3 py-2.5 text-left ${j === i ? 'border-[#151517] bg-[#151517] text-white' : 'border-[#ECE8DF] bg-white'}`}>
              <span className={`grid h-6 w-6 place-items-center rounded-full text-[11px] font-bold ${j === i ? 'bg-white/15' : 'bg-[#F1EEE8]'}`}>{j + 1}</span>
              <span className="min-w-0 flex-1"><b className="block truncate text-[13.5px]">{nameOf(x)}</b><span className={`text-[11.5px] ${j === i ? 'text-[#C9CDD3]' : 'text-[#8A919C]'}`}>{x.t === 'doc' ? 'Document' : 'Link · opens in a new tab'}</span></span>
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}

/* ---------- 5 & 6: header rows ---------- */
const save = <span className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-[#D5D9DE] bg-white px-3 text-[13px] font-semibold">▯ Save</span>;
const viewBtn = <span className="inline-flex h-9 items-center gap-1 rounded-full bg-[#151517] px-4 text-[13px] font-semibold text-white">View Full Proposal →</span>;
function Head({ eyebrow, title, now }: { eyebrow?: string; title: string; now: boolean }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <div className="min-w-0 flex-1 basis-[220px]">
        {eyebrow && <p className="text-[11.5px] font-bold uppercase tracking-[0.12em] text-[#C0392B]">{eyebrow}</p>}
        <h3 className="text-[20px] font-bold tracking-[-.02em]">{title}</h3>
      </div>
      <span className="flex items-center gap-2 max-sm:w-full max-sm:justify-between">
        {now && <span className="rounded-full ring-4 ring-[#66C995]/30">{viewBtn}</span>}
        {save}
      </span>
    </div>
  );
}
const PRICE = [
  { e: 'Subscription', n: 'Resident monitoring', p: '$99', u: 'bed / month', l: 'Per bed, billed monthly' },
  { e: 'One-time', n: 'Installation', p: '$400', u: 'bed', l: 'Per bed, one-time' },
  { e: 'One-time', n: 'Additional sensor', p: '$300', u: 'sensor', l: 'Per sensor, one-time' },
];
function PricingEl({ now }: { now: boolean }) {
  return (
    <div className="rounded-[20px] border border-[#E8E4DC] bg-white p-5 sm:p-6">
      <Head eyebrow="Pricing" title="Your pricing" now={now} />
      <p className="mt-3 text-[14.5px] text-[#2E3440]">Your rate for each part of the proposal, per unit, against our list price.</p>
      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        {PRICE.map((c) => (
          <div key={c.n} className="rounded-[16px] border border-[#E8E4DC] p-4">
            <p className="text-[10.5px] font-bold uppercase tracking-[0.1em] text-[#C0392B]">{c.e}</p>
            <b className="mt-1 block text-[15px]">{c.n}</b>
            <p className="mt-2"><b className="text-[28px]">{c.p}</b> <span className="text-[12.5px] font-semibold text-[#5A6270]">{c.u}</span></p>
            <p className="mt-1 text-[12px] text-[#8A919C]"><span className="mr-1.5 rounded-full bg-[#F1EEE8] px-2 py-0.5 font-semibold text-[#5A6270]">List price</span>{c.l}</p>
          </div>
        ))}
      </div>
      {!now && (
        <div className="mt-4 flex items-center gap-3 rounded-[14px] border border-dashed border-[#CFC8BA] px-4 py-3">
          <span className="flex-1 text-[13px] text-[#5A6270] line-through decoration-[#C0392B]">Your rates for this proposal, with the list price struck through where yours is lower. Your proposal has the totals.</span>
          <span className="opacity-50">{viewBtn}</span>
        </div>
      )}
    </div>
  );
}
function SummaryEl({ now }: { now: boolean }) {
  return (
    <div className="rounded-[20px] border border-[#E8E4DC] bg-white p-5 sm:p-6">
      <Head title="Proposal summary" now={now} />
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <div className="rounded-[16px] bg-[#151517] p-4 text-white"><p className="text-[12px] text-[#C9CDD3]">Total pilot costs</p><b className="text-[26px]">$0</b><p className="text-[12px] text-[#C9CDD3]">3-month pilot</p></div>
        <div className="rounded-[16px] border border-[#E8E4DC] p-4"><p className="text-[12px] text-[#5A6270]">Monthly recurring (post-pilot)</p><b className="text-[26px]">$4,752</b><p className="text-[12px] text-[#5A6270]">$57,024 annual recurring</p></div>
      </div>
      <table className="mt-4 w-full text-[13px]">
        <thead><tr className="text-left text-[11.5px] text-[#8A919C]"><th className="py-1.5 font-semibold">Product</th><th className="font-semibold">Qty</th><th className="font-semibold">Monthly</th><th className="text-right font-semibold">One-time</th></tr></thead>
        <tbody>
          {[['Resident monitoring', 48, '$4,752', '—'], ['Installation', 48, '—', '$19,200'], ['Additional sensor', 2, '—', '$600']].map((r) => (
            <tr key={String(r[0])} className="border-t border-[#F1EEE8]"><td className="py-2 font-semibold">{r[0]}</td><td>{r[1]}</td><td>{r[2]}</td><td className="text-right">{r[3]}</td></tr>
          ))}
        </tbody>
      </table>
      {!now && (
        <div className="mt-4 flex items-center gap-3">
          <span className="opacity-50">{viewBtn}</span>
          <span className="text-[12px] text-[#8A919C] line-through decoration-[#C0392B]">From proposal v10. It updates when the proposal does.</span>
        </div>
      )}
    </div>
  );
}

export default function Page() {
  const pop = usePop();
  const [list, setList] = useState<Doc[] | undefined>();
  const open = (d: Doc, l?: Doc[]) => (setList(l), pop.setD(d));
  return (
    <main className="min-h-screen bg-[#F7F5F1] px-4 py-8 text-teton-ink sm:px-8">
      <style>{`@keyframes popIn{from{opacity:0;transform:scale(.96) translateY(8px)}to{opacity:1;transform:none}}@keyframes popOut{to{opacity:0;transform:scale(.97) translateY(6px)}}@keyframes fadeOut{to{opacity:0}}`}</style>
      <div className="mx-auto flex max-w-[1180px] flex-col gap-6">
        <header>
          <p className="text-[12px] font-bold uppercase tracking-[0.14em] text-[#8A919C]">Mock · deal room</p>
          <h1 className="text-[28px] font-bold tracking-[-.02em]">Viewing files, links and notes in the room</h1>
          <p className="mt-1 text-[14.5px] text-[#5A6270]">Six changes, each shown as today → new. Green rings mark what’s new. Pop-ups are drawn open below so you can see them; in the room they open over the page and close with ✕, Esc or a click outside.</p>
        </header>

        <Frame n={1} title="Note buttons use the Teton play logo" note="Sections, cards and the floating “Watch again” button show the Teton play logo instead of the rep’s photo with a small ▶. Green until played, as today; dark while playing.">
          <div className="grid gap-6 sm:grid-cols-2">
            <div><Tag /><div className="flex flex-wrap items-center gap-3"><OldNote /><Dock logo={false} /></div></div>
            <div><Tag now /><div className="flex flex-wrap items-center gap-3"><Note state="watch" /><Note state="playing" /><Note state="listen" /><Dock logo /></div></div>
          </div>
        </Frame>

        <Frame n={2} title="PDFs and images open in a pop-up" note="Clicking a document or image in any section opens it over the room: page through a PDF, zoom, download, or use ← → to move between the section’s files. The prospect never leaves the page. (Try it: click a tile.)">
          <Tag now />
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{DOCS.map((d) => <FileTile key={d.title} d={d} onOpen={() => open(d, DOCS)} />)}</div>
          <p className="mb-2 mt-6 text-[12.5px] font-semibold text-[#5A6270]">The pop-up, open on a case study:</p>
          <Viewer d={DOCS[0]} inline onClose={() => {}} list={DOCS} />
        </Frame>

        <Frame n={3} title="Links go straight to the link" note="Today a link opens a page in the room with an “Open the page” button, so it takes two clicks. New: one click opens the link in a new tab, and the tile says where it goes.">
          <div className="grid gap-6 sm:grid-cols-2">
            <div><Tag /><LinkTile title="How Teton sees the room" host="teton.ai" old /><p className="mt-2 text-[12px] text-[#8A919C]">→ a page in the room → “Open the page” → the link</p></div>
            <div><Tag now /><LinkTile title="How Teton sees the room" host="teton.ai" /><p className="mt-2 text-[12px] text-[#8A919C]">→ the link, in a new tab</p></div>
          </div>
        </Frame>

        <Frame n={4} title="Carousel: Expand and Download on the viewer bar" note="The bar with the page count and zoom gets ⤢ Expand (the same pop-up as change 2, starting on this slide) and ⤓ Download. Clicking the page itself also expands it. Link slides open the link directly on the first click.">
          <Tag now />
          <Carousel onExpand={(d) => open(d, DOCS.slice(0, 2))} />
          <p className="mb-2 mt-6 text-[12.5px] font-semibold text-[#5A6270]">A link slide:</p>
          <Carousel start={2} onExpand={(d) => open(d, DOCS.slice(0, 2))} />
        </Frame>

        <Frame n={5} title="List pricing: View Full Proposal beside Save" note="The button moves up to the title row, next to Save. The line under the cards and its dashed box are removed. On phones the button and Save share a row under the title.">
          <div className="grid gap-6"><div><Tag /><PricingEl now={false} /></div><div><Tag now /><PricingEl now /></div></div>
        </Frame>

        <Frame n={6} title="Proposal summary: View Full Proposal beside Save" note="Same move. “From proposal v10. It updates when the proposal does.” is removed.">
          <div className="grid gap-6"><div><Tag /><SummaryEl now={false} /></div><div><Tag now /><SummaryEl now /></div></div>
        </Frame>
      </div>
      {pop.d && <Viewer key={pop.d.title} d={pop.d} closing={pop.closing} onClose={pop.close} list={list} onPick={(d) => pop.setD(d)} />}
    </main>
  );
}
