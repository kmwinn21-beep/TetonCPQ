'use client';

/**
 * Recommendations: the rep's picks, numbered, as a row of three (two on tablets, one on phones), under the room's
 * main contact. A pick is a card (it opens) or a whole section (it jumps there), each with a line on why it's worth
 * the prospect's time. Cards in it are starred (recommended), as in the classic room; ☆ on any section or card in the
 * editor adds it here. With `edit`: picks drag (⠿) to reorder, each note changes in place, and ★ takes one out.
 */
import type { Resource } from '@/lib/resources/model';
import { sectionCards, withPicks, type RoomSection, type SectionBodies } from '@/lib/resources/site';
import { cardLook } from '../CardIcon';
import { PersonPhoto } from '../Person';
import { metaOf } from '../Viewers';
import { SECTION_ICON } from './AddSection';
import type { SiteData, SiteEdit } from './SiteView';
import { moveTo, useSort } from './parts';

const inputCls = 'w-full rounded-[9px] border border-[#E8E4DC] bg-white px-2.5 py-1.5 text-[13.5px] leading-snug outline-none focus:border-[#3F8CEA] transition-colors';

type Item = { key: string; title: string; chip: string; desc: string | null; icon: React.ReactNode; bg: string; fg: string; open: () => void; section: boolean };

export function Picks({ s, body, data, onOpen, setPage, edit }: { s: RoomSection; body: SectionBodies['picks']; data: SiteData; onOpen: (id: number) => void; setPage: (id: string) => void; edit: SiteEdit | null }) {
  const goTo = (sec: RoomSection) => {
    if (edit) return edit.goTo(sec.id);
    setPage(sec.pageId);
    setTimeout(() => document.getElementById(`site-sec-${sec.id}`)?.scrollIntoView({ block: 'start', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }), 80);
  };
  const items = body.order.flatMap((key): Item[] => {
    const id = Number(key.slice(1));
    if (key[0] === 'c') {
      const r = data.resources.find((x) => x.id === id) as Resource | undefined;
      if (!r) return [];
      const look = cardLook(r);
      return [{ key, title: r.title, chip: metaOf(r).label, desc: r.description || null, icon: look.node, bg: look.bg, fg: look.fg, open: () => onOpen(id), section: false }];
    }
    const sec = data.sections.find((x) => x.id === id);
    if (!sec || sec.type === 'picks') return [];
    const n = sectionCards(sec).length;
    const [icon, bg] = SECTION_ICON[sec.type] ?? ['▤', '#F1EEE8'];
    return [{ key, title: sec.title, chip: n ? `Section · ${n} item${n === 1 ? '' : 's'}` : 'Section', desc: null, icon, bg, fg: '#2F5FA8', open: () => goTo(sec), section: true }];
  });
  const set = (b: SectionBodies['picks']) => edit?.patch(s.id, { body: b });
  const keys = items.map((x) => x.key);
  const { dragging, handle } = useSort(`picks-${s.id}`, keys, (from, to) => set(withPicks(body, moveTo(body.order, body.order.indexOf(from), body.order.indexOf(to)))));
  const noteKey = (k: string) => (k[0] === 'c' ? k.slice(1) : k);
  const setNote = (k: string, v: string) => {
    const n = { ...body.notes };
    if (v.trim()) n[noteKey(k)] = v;
    else delete n[noteKey(k)];
    set({ ...body, notes: n });
  };
  const c = data.contact;

  if (!items.length && !edit) return null;
  return (
    <div>
      {/* The rep's photo sits beside the section title (SiteView); their line goes under it, in line with the title. */}
      {(body.text || edit) && (
        <div className={`-mt-2 sm:-mt-3 mb-4 ${c ? 'pl-[52px]' : ''}`}>
          {edit ? (
            <input aria-label="A line under the title" value={body.text} maxLength={160} placeholder="A line on what these are, e.g. the things worth your time first" onChange={(e) => set({ ...body, text: e.target.value })} className={`${inputCls} !border-transparent !bg-[#FBF8F3] text-[13px] hover:!border-[#E8E4DC] focus:!border-[#3F8CEA] focus:!bg-white`} />
          ) : (
            <p className="text-[13.5px] text-[#6B7380]">{body.text}</p>
          )}
        </div>
      )}
      <ol aria-label="Recommended" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {items.map((x, i) => {
          const note = body.notes[noteKey(x.key)] ?? '';
          const top = (
            <span className="relative flex-none">
              <span className="grid h-[52px] w-[52px] place-items-center overflow-hidden rounded-[12px] text-[20px]" style={{ background: x.bg, color: x.fg }} aria-hidden="true">
                {x.icon}
              </span>
              <span className="absolute -left-1.5 -top-1.5 grid h-5 w-5 place-items-center rounded-full bg-[#5B4BC4] text-[11px] font-bold text-white" aria-hidden="true">
                {i + 1}
              </span>
            </span>
          );
          const chip = x.chip && <span className="min-w-0 truncate rounded-full border border-[#ECE8FB] bg-white px-2 py-0.5 text-[11px] font-semibold text-[#6B7380]">{x.chip}</span>;
          // The icon, and the title beside it.
          const head = (
            <span className="flex items-center gap-3">
              {top}
              <b className="min-w-0 text-[15px] font-semibold leading-snug break-words">{x.title}</b>
            </span>
          );
          return (
            <li key={x.key} data-sort={`picks-${s.id}`} data-key={x.key} className={`min-w-0 ${dragging === x.key ? 'opacity-60' : ''}`}>
              {edit ? (
                <div className={`flex h-full flex-col rounded-[18px] border border-[#E4DFFB] bg-[#FAF9FF] p-3.5 ${dragging === x.key ? 'ring-2 ring-[#3F8CEA]' : ''}`}>
                  {head}
                  <textarea aria-label={`Why ${x.title}`} value={note} maxLength={280} rows={3} placeholder="Why it’s worth their time (optional)" onChange={(e) => setNote(x.key, e.target.value)} className={`${inputCls} mt-3 flex-1 resize-none`} />
                  <span className="mt-2 flex items-center gap-1">
                    <span className="flex min-w-0 flex-1">{chip}</span>
                    <button type="button" onClick={x.open} aria-label={x.section ? `Go to ${x.title}` : `Edit ${x.title}`} title={x.section ? 'Go to this section' : 'Edit the card: its icon, title, file…'} className="grid h-9 w-9 flex-none place-items-center rounded-[9px] text-[#5A6270] hover:bg-white hover:text-teton-ink">
                      <svg viewBox="0 0 24 24" className="h-[15px] w-[15px]" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16v4Z" /><path d="m13.5 6.5 4 4" /></svg>
                    </button>
                    <button type="button" {...handle(x.key)} aria-label={`Move ${x.title} (drag, or use the arrow keys)`} title="Drag to reorder" className="grid h-9 w-8 flex-none cursor-grab place-items-center rounded-md text-[#8A919C] hover:text-teton-ink active:cursor-grabbing">
                      ⠿
                    </button>
                    <button type="button" onClick={() => edit.star(x.key[0] as 'c' | 's', Number(x.key.slice(1)))} aria-label={`Stop recommending ${x.title}`} title="Stop recommending (it stays in the room)" className="grid h-9 w-9 flex-none place-items-center rounded-[9px] text-[16px] text-[#8B5CF6] hover:bg-white">
                      ★
                    </button>
                  </span>
                </div>
              ) : (
                <button type="button" onClick={x.open} className="flex h-full w-full flex-col rounded-[18px] border border-[#E4DFFB] bg-[#FAF9FF] p-4 text-left transition-colors duration-200 motion-reduce:transition-none hover:bg-[#F4F2FF]">
                  {head}
                  <span className="mt-3 block flex-1 text-[13.5px] leading-snug text-[#3A4250] whitespace-pre-wrap">{note ? `“${note}”` : x.desc ? <span className="text-[#6B7380] line-clamp-3">{x.desc}</span> : null}</span>
                  <span className="mt-3 flex w-full items-center gap-2 border-t border-[#E4DFFB] pt-2.5">
                    <span className="flex-1 whitespace-nowrap text-[13px] font-semibold text-[#5B4BC4]">{x.section ? 'Go to the section ↓' : 'Open →'}</span>
                    {chip}
                  </span>
                </button>
              )}
            </li>
          );
        })}
        {edit && (
          <li>
            <button type="button" onClick={() => edit.pickCards(s)} className="h-full min-h-[120px] w-full rounded-[18px] border border-dashed border-[#CFC7F7] px-3 text-[13px] font-semibold text-[#5B4BC4] transition-colors hover:border-[#5B4BC4]">
              ☆ Recommend {items.length ? 'another card' : 'a card'}…
            </button>
          </li>
        )}
      </ol>
      {edit && <p className="mt-3 text-[12px] leading-snug text-[#8A919C]">Star ☆ any section or card in the room to add it here. Drag ⠿ to reorder; ✎ edits the card (icon, title, file). The note on each is what the prospect reads.</p>}
    </div>
  );
}
