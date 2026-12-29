'use client';

/**
 * Recommendations: the rep's picks of the deal's cards, numbered in order, each with a line on why it's worth the
 * prospect's time, under the room's main contact. The cards in it are starred (recommended), as in the classic room.
 * With `edit`: picks drag (⠿) to reorder, each note changes in place, ★ takes a pick out, and cards add from the deal.
 */
import type { Resource } from '@/lib/resources/model';
import type { RoomSection, SectionBodies } from '@/lib/resources/site';
import { cardLook } from '../CardIcon';
import { PersonPhoto } from '../Person';
import { metaOf } from '../Viewers';
import type { SiteData, SiteEdit } from './SiteView';
import { moveTo, useSort } from './parts';

const inputCls = 'w-full rounded-[9px] border border-[#E8E4DC] bg-white px-2.5 py-1.5 text-[13.5px] leading-snug outline-none focus:border-[#3F8CEA] transition-colors';

export function Picks({ s, body, data, onOpen, edit }: { s: RoomSection; body: SectionBodies['picks']; data: SiteData; onOpen: (id: number) => void; edit: SiteEdit | null }) {
  const list = body.resourceIds.map((id) => data.resources.find((x) => x.id === id)).filter((x): x is Resource => !!x);
  const ids = body.resourceIds;
  const setBody = (b: Partial<SectionBodies['picks']>) => edit?.patch(s.id, { body: { ...body, ...b } });
  const { dragging, handle } = useSort(
    `picks-${s.id}`,
    list.map((x) => String(x.id)),
    (from, to) => setBody({ resourceIds: moveTo(ids, ids.indexOf(Number(from)), ids.indexOf(Number(to))) }),
  );
  const setNote = (id: number, v: string) => {
    const n = { ...body.notes };
    if (v.trim()) n[id] = v;
    else delete n[id];
    setBody({ notes: n });
  };
  const c = data.contact;

  if (!list.length && !edit) return null;
  return (
    <div>
      {(c || body.text || edit) && (
        <div className="mb-4 flex items-center gap-3">
          {c && <PersonPhoto name={c.name} photoUrl={c.photoUrl} size={40} />}
          <div className="min-w-0 flex-1">
            {c && <b className="block text-[14px] font-semibold">{c.name}</b>}
            {edit ? (
              <input aria-label="A line under the name" value={body.text} maxLength={160} placeholder="A line on what these are, e.g. the things worth your time first" onChange={(e) => setBody({ text: e.target.value })} className={`${inputCls} mt-0.5 !bg-[#FBF8F3] !border-transparent hover:!border-[#E8E4DC] focus:!border-[#3F8CEA] focus:!bg-white text-[13px]`} />
            ) : (
              body.text && <p className="text-[13px] text-[#6B7380]">{body.text}</p>
            )}
          </div>
        </div>
      )}
      <ol aria-label="Recommended" className="grid gap-3">
        {list.map((x, i) => {
          const look = cardLook(x);
          const note = body.notes[x.id] ?? '';
          const meta = metaOf(x).label;
          const icon = (
            <span className="relative flex-none">
              <span className="grid h-[52px] w-[52px] place-items-center overflow-hidden rounded-[12px] text-[20px]" style={{ background: look.bg, color: look.fg }} aria-hidden="true">
                {look.node}
              </span>
              <span className="absolute -left-1.5 -top-1.5 grid h-5 w-5 place-items-center rounded-full bg-[#5B4BC4] text-[11px] font-bold text-white" aria-hidden="true">
                {i + 1}
              </span>
            </span>
          );
          return (
            <li key={x.id} data-sort={`picks-${s.id}`} data-key={x.id} className={dragging === String(x.id) ? 'opacity-60' : ''}>
              {edit ? (
                <div className={`flex items-start gap-2.5 rounded-[16px] border border-[#E4DFFB] bg-[#FAF9FF] p-3 sm:p-3.5 ${dragging === String(x.id) ? 'ring-2 ring-[#3F8CEA]' : ''}`}>
                  <button type="button" {...handle(String(x.id))} aria-label={`Move ${x.title} (drag, or use the arrow keys)`} title="Drag to reorder" className="mt-3 h-10 w-7 flex-none cursor-grab place-items-center rounded-md text-[#8A919C] hover:text-teton-ink active:cursor-grabbing grid">
                    ⠿
                  </button>
                  {icon}
                  <div className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-baseline gap-x-2">
                      <b className="text-[15px] font-semibold">{x.title}</b>
                      {meta && <span className="text-[12px] text-[#8A919C]">{meta}</span>}
                    </span>
                    <textarea aria-label={`Why ${x.title}`} value={note} maxLength={280} rows={2} placeholder="Why it’s worth their time (optional)" onChange={(e) => setNote(x.id, e.target.value)} className={`${inputCls} mt-1.5 resize-none`} />
                  </div>
                  <button type="button" onClick={() => setBody({ resourceIds: ids.filter((y) => y !== x.id) })} aria-label={`Stop recommending ${x.title}`} title="Stop recommending (the card stays in the room)" className="mt-1 h-10 w-10 flex-none grid place-items-center rounded-[9px] text-[16px] text-[#8B5CF6] hover:bg-white">
                    ★
                  </button>
                </div>
              ) : (
                <button type="button" onClick={() => onOpen(x.id)} className="group flex w-full items-start gap-3.5 rounded-[16px] border border-[#E4DFFB] bg-[#FAF9FF] p-3.5 sm:p-4 text-left transition-colors duration-200 motion-reduce:transition-none hover:bg-[#F4F2FF]">
                  {icon}
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                      <b className="text-[15px] font-semibold">{x.title}</b>
                      {meta && <span className="text-[12px] text-[#8A919C]">{meta}</span>}
                    </span>
                    {note ? <span className="mt-1 block text-[13.5px] leading-snug text-[#3A4250] whitespace-pre-wrap">“{note}”</span> : x.description && <span className="mt-1 block text-[13px] leading-snug text-[#6B7380] line-clamp-2">{x.description}</span>}
                  </span>
                  <span className="hidden sm:block flex-none self-center text-[13px] font-semibold text-[#5B4BC4]">Open →</span>
                </button>
              )}
            </li>
          );
        })}
      </ol>
      {edit && (
        <>
          <button type="button" onClick={() => edit.pickCards(s)} className="mt-3 w-full min-h-[48px] rounded-[12px] border border-dashed border-[#CFC7F7] px-3 text-[13px] font-semibold text-[#5B4BC4] hover:border-[#5B4BC4] transition-colors">
            ☆ Recommend {list.length ? 'another card' : 'a card'}…
          </button>
          <p className="mt-3 text-[12px] leading-snug text-[#8A919C]">Picks are starred (recommended) wherever their cards show. Drag ⠿ to reorder; the note under each is what the prospect reads.</p>
        </>
      )}
    </div>
  );
}
