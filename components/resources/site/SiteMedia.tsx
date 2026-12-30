'use client';

/**
 * Two website-room sections built from the deal's cards: a Carousel (one card at a time in a large viewer, with a
 * numbered list to jump between them) and a Layout (rows of one to three blocks: text, a card or a button). With
 * `edit`, both change in place: items drag (⠿) to reorder, blocks reset, rows add and move.
 */
import { useState } from 'react';
import { SegGroup } from '@/components/form/SegGroup';
import type { Resource } from '@/lib/resources/model';
import { emptyBlock, type LayoutBlock, type LayoutRow, type RoomPage, type RoomSection, type SectionBodies } from '@/lib/resources/site';
import { ResourceView, metaOf, type ViewCtx } from '../Viewers';
import type { SiteData, SiteEdit } from './SiteView';
import { PdfPages } from '../PdfPages';
import { DownloadIcon, ExpandIcon, popsUp } from './FilePop';
import { CardTile, Grow, MarkBtn, Pop, btnPri, btnSec, moveTo, paras, StarBtn, showsInline, useSort } from './parts';

const tool = 'w-8 h-8 grid place-items-center rounded-lg text-[13px] text-[#5A6270] hover:bg-[#F1EEE8] hover:text-teton-ink disabled:opacity-35 disabled:hover:bg-transparent transition-colors';
const note = 'text-[12px] leading-snug text-[#8A919C]';

// ------------------------------------------------------------------ carousel

const barBtn = 'h-8 rounded-lg px-2 inline-flex items-center gap-1 text-[12.5px] font-semibold text-teton-ink hover:bg-teton-almost-white';
/** A carousel's PDF or image: its viewer, with Expand (the pop-up) and Download on the bar. */
function CarouselFile({ r, ctx, onExpand }: { r: Resource; ctx: ViewCtx; onExpand: () => void }) {
  const extra = (
    <>
      <span className="mx-0.5 h-5 w-px bg-[#E8E4DC]" aria-hidden="true" />
      <button type="button" onClick={onExpand} className={barBtn} title="Open larger">
        <ExpandIcon /> <span className="max-sm:sr-only">Expand</span>
      </button>
      {r.allowDownload && (
        <a href={ctx.fileUrl(r, { dl: true })} className={barBtn} title="Download">
          <DownloadIcon /> <span className="max-sm:sr-only">Download</span>
        </a>
      )}
    </>
  );
  if (r.file?.mime === 'application/pdf') return <PdfPages url={ctx.fileUrl(r)} label={r.title} extra={extra} />;
  return (
    <div className="relative rounded-2xl bg-[#EDEAE4]">
      <button type="button" onClick={onExpand} className="block w-full cursor-zoom-in" aria-label={`Open ${r.title} larger`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={ctx.fileUrl(r)} alt={r.description || r.title} className="mx-auto block max-h-[72vh] w-auto max-w-full" />
      </button>
      <div className="absolute right-3 top-3 flex items-center gap-0.5 rounded-[10px] bg-white p-[3px] shadow-[0_4px_14px_rgba(0,0,0,.15)]">{extra}</div>
    </div>
  );
}

export function Carousel({ s, body, data, ctx, onOpen, edit }: { s: RoomSection; body: SectionBodies['carousel']; data: SiteData; ctx: ViewCtx; onOpen: (id: number) => void; edit: SiteEdit | null }) {
  const list = body.resourceIds.map((id) => data.resources.find((x) => x.id === id)).filter((x): x is Resource => !!x);
  const [sel, setSel] = useState<number | null>(null);
  const [renaming, setRenaming] = useState<number | null>(null);
  const r = list.find((x) => x.id === sel) ?? list[0] ?? null;
  const i = r ? list.indexOf(r) : 0;
  const name = (x: Resource) => body.titles[x.id] || x.title;
  const setBody = (b: Partial<SectionBodies['carousel']>) => edit?.patch(s.id, { body: { ...body, ...b } });
  const ids = body.resourceIds;
  const { dragging, handle } = useSort(
    `car-${s.id}`,
    list.map((x) => String(x.id)),
    (from, to) => setBody({ resourceIds: moveTo(ids, ids.indexOf(Number(from)), ids.indexOf(Number(to))) }),
  );
  const go = (by: number) => list.length && setSel(list[(i + by + list.length) % list.length].id);
  const rename = (x: Resource, v: string) => {
    const t = { ...body.titles };
    if (v.trim() && v.trim() !== x.title) t[x.id] = v;
    else delete t[x.id];
    setBody({ titles: t });
  };

  if (!list.length && !edit) return <p className="text-[14px] text-[#5A6270]">Nothing here yet.</p>;
  return (
    <div>
      <div className={`grid gap-4 ${list.length ? 'lg:grid-cols-[minmax(0,1fr)_300px] lg:items-start' : ''}`}>
        {r && (
          <div className="min-w-0 self-start overflow-hidden rounded-[18px] border border-[#EFEBE4] bg-white">
            <div key={r.id} className="[animation:fadeUp_.25s_ease-out] motion-reduce:[animation:none]">
              {popsUp(r) && !edit ? (
                <CarouselFile r={r} ctx={ctx} onExpand={() => onOpen(r.id)} />
              ) : showsInline(r) ? (
                <ResourceView r={r} ctx={ctx} bare />
              ) : (
                <div className="p-4 sm:p-5">
                  <CardTile r={r} onOpen={onOpen} wide />
                </div>
              )}
            </div>
            <div className="flex items-center gap-2 border-t border-[#EFEBE4] bg-[#FDFCFA] pl-4 pr-2 py-1.5">
              <b className="min-w-0 flex-1 truncate text-[14.5px]">{name(r)}</b>
              <span className="flex-none text-[12.5px] font-semibold text-[#8A919C] tabular-nums" aria-live="polite">
                {i + 1} of {list.length}
              </span>
              <button type="button" onClick={() => go(-1)} disabled={list.length < 2} aria-label="Previous" className={`${tool} w-10 h-10`}>
                ←
              </button>
              <button type="button" onClick={() => go(1)} disabled={list.length < 2} aria-label="Next" className={`${tool} w-10 h-10`}>
                →
              </button>
            </div>
          </div>
        )}
        <div className="min-w-0">
          <ol aria-label="Items" className="flex gap-2 overflow-x-auto snap-x [scrollbar-width:thin] pb-1 lg:flex-col lg:gap-1.5 lg:overflow-visible lg:pb-0">
            {list.map((x, k) => {
              const on = x.id === r?.id;
              return (
                <li key={x.id} data-sort={`car-${s.id}`} data-key={x.id} className="flex-none w-[220px] snap-start lg:w-auto">
                  <div className={`flex items-center gap-1 rounded-[12px] border pl-1.5 pr-1 transition-colors duration-200 motion-reduce:transition-none ${on ? 'border-[#151517] bg-[#151517] text-white' : 'border-[#EFEBE4] bg-[#FDFCFA] hover:bg-white'} ${dragging === String(x.id) ? 'opacity-60 ring-2 ring-[#3F8CEA]' : ''}`}>
                    {edit && (
                      <button type="button" {...handle(String(x.id))} aria-label={`Move ${name(x)} (drag, or use the arrow keys)`} title="Drag to reorder" className={`w-7 h-10 flex-none grid place-items-center rounded-md cursor-grab active:cursor-grabbing ${on ? 'text-white/60 hover:text-white' : 'text-[#8A919C] hover:text-teton-ink'}`}>
                        ⠿
                      </button>
                    )}
                    {renaming === x.id ? (
                      <input
                        autoFocus
                        aria-label="Name in this carousel"
                        defaultValue={name(x)}
                        maxLength={80}
                        onBlur={(e) => (rename(x, e.target.value), setRenaming(null))}
                        onKeyDown={(e) => (e.key === 'Enter' ? e.currentTarget.blur() : e.key === 'Escape' && setRenaming(null))}
                        className="min-w-0 flex-1 my-1 h-9 rounded-[8px] border border-[#3F8CEA] bg-white px-2 text-[13.5px] text-teton-ink outline-none"
                      />
                    ) : (
                      <button type="button" onClick={() => setSel(x.id)} aria-current={on ? 'true' : undefined} className="min-w-0 flex-1 flex items-center gap-2.5 py-1.5 pl-1 text-left min-h-[48px]">
                        <span className={`w-6 h-6 flex-none rounded-full grid place-items-center text-[11.5px] font-bold ${on ? 'bg-white/15' : 'bg-[#EEEAE2] text-[#4A515C]'}`}>{k + 1}</span>
                        <span className="min-w-0 flex-1">
                          <b className="block truncate text-[13.5px] font-semibold">{name(x)}</b>
                          <span className={`block truncate text-[11.5px] ${on ? 'text-white/60' : 'text-[#8A919C]'}`}>{metaOf(x).label}</span>
                        </span>
                      </button>
                    )}
                    {!edit && <MarkBtn id={x.id} sectionId={s.id} what={name(x)} dark={on} className={`w-9 h-10 flex-none grid place-items-center rounded-md ${on ? 'text-white/50 hover:text-white' : 'text-[#B4B8BD] hover:text-[#1F5FB5]'}`} />}
                    {edit && renaming !== x.id && (
                      <>
                        <StarBtn on={edit.starOf('c', x.id) != null} onClick={() => edit.star('c', x.id)} what={name(x)} className={`w-8 h-9 flex-none grid place-items-center rounded-md ${on ? 'text-white/60 hover:text-white' : 'text-[#A9ADB4] hover:text-[#8B5CF6]'}`} />
                        <button type="button" onClick={() => setRenaming(x.id)} aria-label={`Rename ${name(x)} here`} title="Rename (in this carousel)" className={`w-8 h-9 flex-none grid place-items-center rounded-md text-[12px] ${on ? 'text-white/60 hover:text-white' : 'text-[#8A919C] hover:text-teton-ink'}`}>
                          ✎
                        </button>
                        <button type="button" onClick={() => setBody({ resourceIds: ids.filter((y) => y !== x.id) })} aria-label={`Take ${name(x)} out of the carousel`} title="Take it out (the card stays in the room)" className={`w-8 h-9 flex-none grid place-items-center rounded-md text-[12px] ${on ? 'text-white/60 hover:text-white' : 'text-[#8A919C] hover:text-[#B4442C]'}`}>
                          ✕
                        </button>
                      </>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
          {edit && (
            <button type="button" onClick={() => edit.pickCards(s)} className="mt-2 w-full min-h-[48px] rounded-[12px] border border-dashed border-[#C9CDD3] px-3 text-[13px] font-semibold text-[#5A6270] hover:border-teton-ink hover:text-teton-ink transition-colors">
              ⊕ Add a card from the deal, or upload
            </button>
          )}
        </div>
      </div>
      {edit && <p className={`mt-3 ${note}`}>Each item is one of the deal’s cards (image, PDF, video or link). Drag ⠿ to reorder. The prospect clicks an item or uses the arrows.</p>}
    </div>
  );
}

// ------------------------------------------------------------------ layout

const COLS = ['', 'md:grid-cols-1', 'md:grid-cols-2', 'md:grid-cols-3'];
const hasContent = (b: LayoutBlock) => b.kind !== 'empty';
const BUTTONS: Array<[LayoutBlock['action'], string, string]> = [
  ['link', 'A link', 'Learn more'],
  ['book', 'Book a time', 'Book a time'],
  ['page', 'Open a page', 'See more'],
  ['proposal', 'The proposal', 'View the proposal'],
];

export function Layout({ s, body, data, ctx, onOpen, onProposal, setPage, edit }: { s: RoomSection; body: SectionBodies['layout']; data: SiteData; ctx: ViewCtx; onOpen: (id: number) => void; onProposal?: () => void; setPage: (id: string) => void; edit: SiteEdit | null }) {
  const rows = body.rows;
  const setRows = (next: LayoutRow[]) => edit?.patch(s.id, { body: { rows: next } });
  const setBlock = (id: string, p: Partial<LayoutBlock>) => setRows(rows.map((r) => ({ ...r, blocks: r.blocks.map((b) => (b.id === id ? { ...b, ...p } : b)) })));
  const rowSort = useSort(
    `lr-${s.id}`,
    rows.map((r) => r.id),
    (from, to) => setRows(moveTo(rows, rows.findIndex((r) => r.id === from), rows.findIndex((r) => r.id === to))),
  );
  const at = (id: string): [number, number] => {
    for (let ri = 0; ri < rows.length; ri++) {
      const bi = rows[ri].blocks.findIndex((b) => b.id === id);
      if (bi >= 0) return [ri, bi];
    }
    return [-1, -1];
  };
  // A block dragged onto another trades places with it (in its row or another).
  const blockSort = useSort(
    `lb-${s.id}`,
    rows.flatMap((r) => r.blocks.map((b) => b.id)),
    (from, to) => {
      const [fr, fb] = at(from);
      const [tr, tb] = at(to);
      if (fr < 0 || tr < 0) return;
      const next = rows.map((r) => ({ ...r, blocks: [...r.blocks] }));
      [next[fr].blocks[fb], next[tr].blocks[tb]] = [next[tr].blocks[tb], next[fr].blocks[fb]];
      setRows(next);
    },
  );
  const cols = (ri: number, n: number) => {
    const r = rows[ri];
    if (n < r.blocks.length && r.blocks.slice(n).some(hasContent) && !window.confirm('Take out the last blocks of this row, with what’s in them?')) return;
    const blocks = n < r.blocks.length ? r.blocks.slice(0, n) : [...r.blocks, ...Array.from({ length: n - r.blocks.length }, () => emptyBlock())];
    setRows(rows.map((x, i) => (i === ri ? { ...x, blocks } : x)));
  };
  const swapRow = (ri: number, by: -1 | 1) => setRows(moveTo(rows, ri, ri + by));

  if (!edit)
    return (
      <div className="flex flex-col gap-4 sm:gap-5">
        {rows.map((r) => (
          <div key={r.id} className={`grid gap-4 sm:gap-5 ${COLS[r.blocks.length]}`}>
            {r.blocks.map((b) => (
              <Block key={b.id} b={b} data={data} ctx={ctx} onOpen={onOpen} onProposal={onProposal} setPage={setPage} />
            ))}
          </div>
        ))}
        {!rows.length && <p className="text-[14px] text-[#5A6270]">Nothing here yet.</p>}
      </div>
    );

  return (
    <div>
      <div className="flex flex-col gap-6">
        {rows.map((r, ri) => (
          <div key={r.id} data-sort={`lr-${s.id}`} data-key={r.id} className={`relative rounded-[18px] border border-dashed border-[#D5D9DE] p-2.5 pt-6 sm:p-3 sm:pt-6 transition-shadow ${rowSort.dragging === r.id ? 'ring-2 ring-[#3F8CEA]' : ''}`}>
            <div className="absolute -top-[17px] left-1/2 -translate-x-1/2 flex items-center gap-0.5 rounded-full border border-[#E3DFD7] bg-white px-1 shadow-sm">
              <button type="button" {...rowSort.handle(r.id)} aria-label={`Move row ${ri + 1} (drag, or use the arrow keys)`} title="Drag to move the row" className={`${tool} cursor-grab active:cursor-grabbing`}>
                ⠿
              </button>
              <ColsPicker n={r.blocks.length} onPick={(n) => cols(ri, n)} />
              <button type="button" className={tool} disabled={ri === 0} onClick={() => swapRow(ri, -1)} aria-label="Move the row up">
                ↑
              </button>
              <button type="button" className={tool} disabled={ri === rows.length - 1} onClick={() => swapRow(ri, 1)} aria-label="Move the row down">
                ↓
              </button>
              <button type="button" className={`${tool} hover:!text-[#B4442C]`} onClick={() => (!r.blocks.some(hasContent) || window.confirm('Delete this row and what’s in it?')) && setRows(rows.filter((x) => x.id !== r.id))} aria-label="Delete the row" title="Delete the row">
                🗑
              </button>
            </div>
            <div className={`grid gap-3 ${COLS[r.blocks.length]}`}>
              {r.blocks.map((b) => (
                <div key={b.id} data-sort={`lb-${s.id}`} data-key={b.id} className={`relative min-w-0 rounded-[14px] ${blockSort.dragging === b.id ? 'ring-2 ring-[#3F8CEA] opacity-80' : ''}`}>
                  {b.kind !== 'empty' && (
                    <div className="absolute right-1.5 top-1.5 z-[2] flex items-center gap-0.5 rounded-lg border border-[#E3DFD7] bg-white/95 shadow-sm">
                      <button type="button" {...blockSort.handle(b.id)} aria-label="Move this block (drag onto another, or use the arrow keys)" title="Drag onto another block to swap" className={`${tool} cursor-grab active:cursor-grabbing`}>
                        ⠿
                      </button>
                      <button type="button" onClick={() => setBlock(b.id, { ...emptyBlock(b.id) })} aria-label="Empty this block" title="Empty this block" className={`${tool} hover:!text-[#B4442C]`}>
                        ⌫
                      </button>
                    </div>
                  )}
                  <EditBlock b={b} s={s} data={data} ctx={ctx} onOpen={onOpen} edit={edit} pages={data.pages} set={(p) => setBlock(b.id, p)} />
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <span className="text-[12.5px] font-semibold text-[#5A6270]">Add row:</span>
        {[1, 2, 3].map((n) => (
          <button key={n} type="button" disabled={rows.length >= 12} onClick={() => setRows([...rows, { id: `r${Date.now().toString(36)}`, blocks: Array.from({ length: n }, () => emptyBlock()) }])} className="min-h-[38px] px-3 rounded-[10px] border border-[#D5D9DE] bg-white text-[13px] font-semibold hover:border-teton-ink disabled:opacity-40 transition-colors">
            {n === 1 ? '1 column' : `${n} columns`}
          </button>
        ))}
      </div>
      <p className={`mt-3 ${note}`}>Each block: text, one of the deal’s cards, or a button (a link, Book a time, or open a page). Rows stack into one column on phones.</p>
    </div>
  );
}

function ColsPicker({ n, onPick }: { n: number; onPick: (n: number) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <span className="relative">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="h-8 px-2 rounded-lg text-[12px] font-semibold text-[#4A515C] hover:bg-[#F1EEE8] whitespace-nowrap">
        {n} col ▾
      </button>
      <Pop open={open} onClose={() => setOpen(false)} label="Columns in this row" className="-left-2 top-[calc(100%+6px)] w-[180px] !p-1.5">
        {[1, 2, 3].map((k) => (
          <button key={k} type="button" onClick={() => (onPick(k), setOpen(false))} aria-pressed={k === n} className={`w-full min-h-[38px] px-2.5 rounded-[9px] text-left text-[13px] font-semibold flex items-center gap-2 hover:bg-[#F4F1EB] ${k === n ? 'text-[#1F5FB5]' : ''}`}>
            <span className="flex gap-0.5" aria-hidden="true">
              {Array.from({ length: k }, (_, j) => (
                <span key={j} className="w-2.5 h-3.5 rounded-[3px] bg-current opacity-60" />
              ))}
            </span>
            {k === 1 ? '1 column' : `${k} columns`}
          </button>
        ))}
      </Pop>
    </span>
  );
}

/** Where a button block goes (null: nowhere for this viewer, so no button). */
function target(b: LayoutBlock, data: SiteData, onProposal?: () => void, setPage?: (id: string) => void): { href: string } | { onClick: () => void } | null {
  if (b.action === 'book') return data.booking ? { href: data.booking } : null;
  if (b.action === 'link') return b.url ? { href: b.url } : null;
  if (b.action === 'proposal') return onProposal ? { onClick: onProposal } : null;
  const p = data.pages.find((x) => x.id === b.pageId);
  return p && setPage ? { onClick: () => (setPage(p.id), window.scrollTo({ top: 0, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })) } : null;
}

function CardBlock({ r, ctx, onOpen }: { r: Resource; ctx: ViewCtx; onOpen: (id: number) => void }) {
  return showsInline(r) ? (
    <div className="overflow-hidden rounded-[16px] border border-[#EFEBE4] bg-white">
      <ResourceView r={r} ctx={ctx} bare />
    </div>
  ) : (
    <CardTile r={r} onOpen={onOpen} wide />
  );
}

function Block({ b, data, ctx, onOpen, onProposal, setPage }: { b: LayoutBlock; data: SiteData; ctx: ViewCtx; onOpen: (id: number) => void; onProposal?: () => void; setPage: (id: string) => void }) {
  if (b.kind === 'text')
    return (
      <div className="min-w-0">
        {b.title && <h3 className="text-[17px] sm:text-[18px] font-bold tracking-[-.01em] break-words">{b.title}</h3>}
        <div className={`space-y-3 text-[15px] leading-relaxed text-[#2E3440] ${b.title ? 'mt-2' : ''}`}>{paras(b.text).map((p, i) => <p key={i} className="whitespace-pre-wrap break-words">{p}</p>)}</div>
      </div>
    );
  if (b.kind === 'card') {
    const r = data.resources.find((x) => x.id === b.resourceId);
    return r ? <CardBlock r={r} ctx={ctx} onOpen={onOpen} /> : null;
  }
  if (b.kind === 'button') {
    const t = target(b, data, onProposal, setPage);
    return (
      <div className="min-w-0 flex flex-col items-start gap-3 rounded-[16px] bg-[#F7F5F1] p-4 sm:p-5">
        {b.title && <p className="text-[15px] font-semibold leading-snug break-words">{b.title}</p>}
        {t && ('href' in t ? (
          <a href={t.href} target="_blank" rel="noopener noreferrer" className={btnPri}>
            {b.label}
          </a>
        ) : (
          <button type="button" onClick={t.onClick} className={btnPri}>
            {b.label}
          </button>
        ))}
      </div>
    );
  }
  return null;
}

const field = 'w-full rounded-[9px] border border-[#D5D9DE] bg-white px-2.5 text-[13.5px] outline-none focus:border-[#3F8CEA]';

function EditBlock({ b, s, data, ctx, onOpen, edit, pages, set }: { b: LayoutBlock; s: RoomSection; data: SiteData; ctx: ViewCtx; onOpen: (id: number) => void; edit: SiteEdit; pages: RoomPage[]; set: (p: Partial<LayoutBlock>) => void }) {
  const [menu, setMenu] = useState(false);
  const pick = () => edit.pickCards(s, (id) => set({ kind: 'card', resourceId: id }));
  const chip = 'min-h-[38px] px-3 rounded-full border border-[#D5D9DE] bg-white text-[13px] font-semibold hover:border-teton-ink transition-colors';
  if (b.kind === 'empty')
    return (
      <div className="min-h-[132px] h-full rounded-[14px] border border-dashed border-[#C9CDD3] bg-[#FDFCFA] p-3 flex flex-wrap items-center justify-center content-center gap-2">
        <button type="button" className={chip} onClick={() => set({ kind: 'text' })}>
          Text
        </button>
        <button type="button" className={chip} onClick={pick}>
          Content ▾
        </button>
        <span className="relative">
          <button type="button" className={chip} onClick={() => setMenu(!menu)} aria-expanded={menu}>
            Button ▾
          </button>
          <Pop open={menu} onClose={() => setMenu(false)} label="What the button does" className="right-0 top-[calc(100%+6px)] w-[200px] !p-1.5">
            {BUTTONS.map(([a, name, label]) => (
              <button key={a} type="button" onClick={() => (set({ kind: 'button', action: a, label, pageId: a === 'page' ? pages[0]?.id ?? null : null }), setMenu(false))} className="w-full min-h-[38px] px-2.5 rounded-[9px] text-left text-[13px] font-semibold hover:bg-[#F4F1EB]">
                {name}
              </button>
            ))}
          </Pop>
        </span>
      </div>
    );
  if (b.kind === 'text')
    return (
      <div className="rounded-[14px] border border-[#EFEBE4] bg-white p-2 pt-10">
        <input aria-label="Heading" value={b.title} maxLength={120} placeholder="Heading" onChange={(e) => set({ title: e.target.value })} className="w-full rounded-[8px] px-2 py-1 text-[17px] font-bold outline-none hover:bg-[#F4F1EB] focus:bg-[#F4F1EB]" />
        <div className="mt-1">
          <Grow label="Text" value={b.text} onChange={(v) => set({ text: v })} placeholder="A few lines…" />
        </div>
      </div>
    );
  if (b.kind === 'card') {
    const r = data.resources.find((x) => x.id === b.resourceId);
    return (
      <div className="min-w-0 rounded-[14px] border border-[#EFEBE4] bg-[#FDFCFA] p-2 pt-11">
        {r ? <CardBlock r={r} ctx={ctx} onOpen={onOpen} /> : <p className="rounded-[14px] border border-dashed border-[#C9CDD3] p-6 text-center text-[13px] text-[#5A6270]">That card is gone from the room.</p>}
        <button type="button" onClick={pick} className={`${btnSec} mt-2 !min-h-[36px] !text-[13px]`}>
          Change
        </button>
      </div>
    );
  }
  return (
    <div className="rounded-[14px] border border-[#EFEBE4] bg-[#F7F5F1] p-3 pt-11 flex flex-col gap-2">
      <input aria-label="Line above the button" value={b.title} maxLength={120} placeholder="A line above the button (optional)" onChange={(e) => set({ title: e.target.value })} className={`${field} h-10`} />
      <input aria-label="Button label" value={b.label} maxLength={40} placeholder="Button label" onChange={(e) => set({ label: e.target.value })} className={`${field} h-10 font-semibold`} />
      <SegGroup className="relative flex rounded-[10px] bg-[#ECE8E0] p-[3px] gap-0.5" thumbClass="bg-white shadow-sm rounded-[8px]" label="The button opens">
        {BUTTONS.map(([a, name]) => (
          <button key={a} type="button" role="radio" aria-checked={b.action === a} onClick={() => set({ action: a, pageId: a === 'page' ? b.pageId ?? pages[0]?.id ?? null : b.pageId })} className={`relative z-[1] flex-1 min-h-[32px] rounded-[8px] px-1 text-[11.5px] font-semibold leading-tight transition-colors duration-200 ${b.action === a ? 'text-teton-ink' : 'text-[#6B7380]'}`}>
            {a === 'link' ? 'Link' : a === 'book' ? 'Booking' : a === 'page' ? 'Page' : 'Proposal'}
            <span className="sr-only">: {name}</span>
          </button>
        ))}
      </SegGroup>
      {b.action === 'link' && <input aria-label="Button link" value={b.url ?? ''} placeholder="https://…" onChange={(e) => set({ url: e.target.value })} className={`${field} h-10`} />}
      {b.action === 'page' && (
        <select aria-label="Page it opens" value={b.pageId ?? ''} onChange={(e) => set({ pageId: e.target.value })} className={`${field} h-10`}>
          {pages.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      )}
      {b.action === 'book' && !data.booking && <p className="text-[11.5px] leading-snug text-[#A3650B]">The main contact has no booking link, or booking is off in Your Team: the button won’t show.</p>}
    </div>
  );
}
