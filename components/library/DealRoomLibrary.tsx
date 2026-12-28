'use client';

/**
 * The content library inside the deal room editor:
 * - "Add from the library": the library's search, category tabs and tag buttons, a preview with the deals that used
 *   the item, several at once, into a section (items already in this deal room are greyed out);
 * - "Save it to the Content Library too?": asked after a file, video or link is added straight to a deal room (never
 *   for floor plans, one pagers or anything added from the library), with "don't ask me again". When the same file or
 *   address is already in the library it offers to link to it instead.
 */
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { tagCounts, type LibraryCategory, type LibraryItem, type LibraryItemDetail, type LibraryProduct } from '@/lib/data/libraryModel';
import type { Resource, Section } from '@/lib/resources/model';
import { FilterBar, ItemFields, Modal, OutcomeBar, Thumb, api, btn, dark, field, kindLabel, sizeText, useFiltered, useFilters, useLibrary, type LibraryData } from './LibraryParts';

const SECTION_CATEGORY: Record<string, string> = { docs: 'Decks & documents', cases: 'Case studies', recordings: 'Videos' };
/** The library category that goes with a deal room section (same name, or the default sections' match). */
export function categoryForSection(categories: LibraryCategory[], section: Section | undefined): number | null {
  if (!section) return null;
  const byName = categories.find((c) => c.name.toLowerCase() === section.name.toLowerCase());
  if (byName) return byName.id;
  const mapped = SECTION_CATEGORY[section.id];
  return categories.find((c) => c.name === mapped)?.id ?? null;
}
const OUT: Record<string, string> = { won: 'text-[#1F6B3A]', lost: 'text-[#B23A26]', open: 'text-[#1F5FB5]', nd: 'text-teton-ui-gray' };
const OUT_WORD: Record<string, string> = { won: 'won', lost: 'lost', open: 'open', nd: 'no decision' };

export function LibraryPicker({
  open,
  quoteId,
  customer,
  sections,
  sectionId,
  inRoom,
  onClose,
  onAdded,
  onUploadHere,
}: {
  open: boolean;
  quoteId: number;
  customer: string;
  sections: Section[];
  /** The section it was opened from (null: the header button). */
  sectionId: string | null;
  /** Library items already in this deal room. */
  inRoom: Set<number>;
  onClose: () => void;
  onAdded: (resources: Resource[], added: number[]) => void;
  onUploadHere: () => void;
}) {
  const { data, load } = useLibrary();
  const { f, set } = useFilters();
  const [picked, setPicked] = useState<number[]>([]);
  const [focus, setFocus] = useState<number | null>(null);
  const [detail, setDetail] = useState<LibraryItemDetail | null>(null);
  const [section, setSection] = useState<string>(sectionId ?? sections[0]?.id ?? 'docs');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (!open) return;
    void load();
    setPicked([]);
    setFocus(null);
    setErr(null);
    setSection(sectionId ?? sections.find((s) => s.id === 'docs')?.id ?? sections[0]?.id ?? 'docs');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  // Opens on the section's category.
  useEffect(() => {
    if (open && data) set({ categoryId: sectionId ? categoryForSection(data.categories, sections.find((s) => s.id === sectionId)) : null, q: '', tags: [], product: null });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, !!data]);
  useEffect(() => {
    if (focus == null) return setDetail(null);
    let live = true;
    void api<{ item: LibraryItemDetail }>(`/api/library/${focus}`).then((j) => live && setDetail(j.item), () => {});
    return () => {
      live = false;
    };
  }, [focus]);
  const items = useFiltered(data?.items ?? [], f);
  const add = async () => {
    setBusy(true);
    setErr(null);
    try {
      const j = await api<{ resources: Resource[]; added: number[] }>(`/api/quotes/${quoteId}/resources/library`, 'POST', { action: 'add', ids: picked, sectionId: section });
      onAdded(j.resources, j.added);
    } catch (e) {
      setErr((e as Error).message);
    }
    setBusy(false);
  };
  const toggle = (id: number) => (setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id])), setFocus(id));
  return (
    <Modal open={open} onClose={onClose} label="Add from the library" wide>
      <div className="flex items-center gap-3 px-4 sm:px-5 pt-4 pb-3 border-b border-[#F0EDE7]" data-res-modal>
        <div className="min-w-0 flex-1">
          <h2 className="text-[17px] font-bold">Add from the library</h2>
          <p className="text-[12.5px] text-teton-ui-gray truncate">to {customer}’s deal room</p>
        </div>
        <button type="button" className="w-9 h-9 rounded-lg border border-[#E3E6EA] text-teton-ui-gray hover:bg-teton-almost-white" onClick={onClose} aria-label="Close">
          ✕
        </button>
      </div>
      {!data ? (
        <p className="p-10 text-center text-sm text-teton-ui-gray">Loading…</p>
      ) : !data.items.length ? (
        <div className="px-6 py-12 text-center">
          <div className="text-[34px]" aria-hidden="true">📚</div>
          <h3 className="mt-2 text-[16px] font-semibold">The library is empty</h3>
          <p className="mt-1 text-[13px] text-teton-ui-gray max-w-sm mx-auto">Upload content to the library, or save something when you add it to a deal room; it’ll show up here for everyone.</p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            <Link href="/library" target="_blank" className={btn}>
              ⤒ Upload to the library ↗
            </Link>
            <button type="button" className={dark} onClick={onUploadHere}>
              Upload to this deal room
            </button>
          </div>
        </div>
      ) : (
        <div className="flex-1 min-h-0 grid md:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
          <div className="min-h-0 overflow-y-auto overscroll-contain px-4 sm:px-5 py-3">
            <FilterBar items={data.items} categories={data.categories} f={f} set={set} compact />
            <ul className="mt-2 divide-y divide-[#F1EEE7]">
              {items.map((it) => {
                const here = inRoom.has(it.id);
                const on = picked.includes(it.id);
                return (
                  <li key={it.id}>
                    <button type="button" disabled={here} onClick={() => toggle(it.id)} onMouseEnter={() => !here && setFocus(it.id)} aria-pressed={on} className={`w-full flex items-center gap-3 py-2.5 px-1.5 rounded-lg text-left transition-colors duration-200 ${here ? 'opacity-50 cursor-not-allowed' : on ? 'bg-[#F7F4EE]' : 'hover:bg-[#FBFAF7]'}`}>
                      <span className={`w-5 h-5 flex-shrink-0 rounded-md border-[1.5px] grid place-items-center text-[12px] transition-colors duration-200 ${on ? 'bg-teton-ink border-teton-ink text-white' : 'border-[#C5CAD1] text-transparent'}`} aria-hidden="true">
                        {here ? '–' : '✓'}
                      </span>
                      <Thumb it={it} className="w-10 h-10 text-[16px]" />
                      <span className="min-w-0 flex-1">
                        <b className="block text-[13.5px] leading-snug">{it.title}</b>
                        <span className="block text-[11.5px] text-teton-ui-gray truncate">
                          {here ? (
                            'Already in this deal room'
                          ) : (
                            <>
                              {[it.categoryName, kindLabel(it)].filter(Boolean).join(' · ')} · {it.added.rooms ? <>{it.added.rooms} deal room{it.added.rooms === 1 ? '' : 's'} · <span className="font-semibold text-[#1F6B3A]">{it.added.won} won</span> · {it.added.lost} lost</> : 'not in any deal room yet'}
                            </>
                          )}
                        </span>
                        {f.q && it.match && it.match !== 'Title' && <span className="block text-[11px] text-[#1F5FB5] truncate">{it.match}</span>}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
            {!items.length && <p className="py-8 text-center text-[13px] text-teton-ui-gray">Nothing matches. Try fewer tags or another category.</p>}
          </div>
          <div className="hidden md:block min-h-0 overflow-y-auto border-l border-[#EFECE6] bg-[#F7F4EE] px-4 py-4">
            {detail ? (
              <div className="[animation:fadeIn_.2s_ease-out] motion-reduce:[animation:none]">
                <Thumb it={detail} className="h-[120px] text-[30px]" />
                <b className="mt-3 block text-[15px] leading-snug">{detail.title}</b>
                <span className="block text-[12px] text-teton-ui-gray">{[detail.categoryName, kindLabel(detail), detail.file && sizeText(detail.file.size), detail.createdBy && `added by ${detail.createdBy}`].filter(Boolean).join(' · ')}</span>
                {detail.tags.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1">
                    {detail.tags.map((t) => (
                      <span key={t} className="rounded-full bg-white px-2 py-0.5 text-[11px] font-semibold">
                        {t}
                      </span>
                    ))}
                  </div>
                )}
                <OutcomeBar t={detail.added} />
                {detail.uses.length > 0 && (
                  <p className="mt-3 text-[12px] leading-relaxed text-[#3A3F47]">
                    Used in:{' '}
                    {detail.uses.slice(0, 6).map((u, i) => (
                      <span key={u.dealId}>
                        {i ? ', ' : ''}
                        {u.dealName} (<span className={`font-semibold ${OUT[u.outcome]}`}>{OUT_WORD[u.outcome]}</span>)
                      </span>
                    ))}
                    {detail.uses.length > 6 ? `, and ${detail.uses.length - 6} more` : ''}
                  </p>
                )}
                <a href={detail.file ? `/api/library/${detail.id}/file` : detail.url ?? '#'} target="_blank" rel="noreferrer" className={`${btn} mt-3`}>
                  Open preview ↗
                </a>
              </div>
            ) : (
              <p className="pt-16 text-center text-[12.5px] text-teton-ui-gray">Point at an item to preview it, and see the deals that used it.</p>
            )}
          </div>
        </div>
      )}
      {data && data.items.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 px-4 sm:px-5 py-3 border-t border-[#F0EDE7] pb-[max(12px,env(safe-area-inset-bottom))]">
          <label className="flex items-center gap-2 text-[12.5px] text-teton-ui-gray">
            Add to section
            <select className={`${field} w-auto h-9`} value={section} onChange={(e) => setSection(e.target.value)}>
              {sections
                .filter((s) => s.id !== 'plans')
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
            </select>
          </label>
          {err && <span role="alert" className="text-[12.5px] text-[#B4442C]">{err}</span>}
          <span className="flex-1" />
          <button type="button" className={btn} onClick={onClose}>
            Cancel
          </button>
          <button type="button" className={dark} disabled={busy || !picked.length} onClick={() => void add()}>
            {busy ? 'Adding…' : picked.length ? `Add ${picked.length} to the deal room` : 'Pick something to add'}
          </button>
        </div>
      )}
    </Modal>
  );
}

// ---------------------------------------------------------------- "Save it to the library too?"

type Meta = { title: string; categoryId: number | null; product: LibraryProduct | null; tags: string[] };

export function SaveToLibraryDialog({ open, quoteId, customer, resource, sections, data, fromMenu = false, onClose, onSaved, onPromptOff }: { open: boolean; quoteId: number; customer: string; resource: Resource | null; sections: Section[]; data: LibraryData | null; /** Picked from the card's ⋯ menu (not the prompt after adding it). */ fromMenu?: boolean; onClose: () => void; onSaved: (resources: Resource[]) => void; onPromptOff: () => void }) {
  const [v, setV] = useState<Meta>({ title: '', categoryId: null, product: null, tags: [] });
  const [dup, setDup] = useState<LibraryItem | null | undefined>(undefined);
  const [never, setNever] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (!open || !resource || !data) return;
    const isVideo = resource.kind === 'video' || (resource.kind === 'embed' && !['canva', 'gslides', 'pitch', 'web'].includes(resource.embed?.provider ?? ''));
    const byKind = data.categories.find((c) => c.name === (resource.kind === 'link' ? 'Links' : isVideo ? 'Videos' : ''))?.id;
    setV({ title: resource.title, categoryId: categoryForSection(data.categories, sections.find((s) => s.id === resource.sectionId)) ?? byKind ?? data.categories[0]?.id ?? null, product: null, tags: [] });
    setNever(false);
    setErr(null);
    setDup(undefined);
    void api<{ duplicate: LibraryItem | null }>(`/api/quotes/${quoteId}/resources/library?resource=${resource.id}`).then((j) => setDup(j.duplicate), () => setDup(null));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, resource?.id, !!data]);
  const finish = () => {
    if (never) {
      void api('/api/library/prompt', 'PUT', { on: false });
      onPromptOff();
    }
    onClose();
  };
  const post = async (body: Record<string, unknown>) => {
    if (!resource) return;
    setBusy(true);
    setErr(null);
    try {
      const j = await api<{ resources: Resource[] }>(`/api/quotes/${quoteId}/resources/library`, 'POST', { ...body, resourceId: resource.id });
      onSaved(j.resources);
      finish();
    } catch (e) {
      setErr((e as Error).message);
    }
    setBusy(false);
  };
  return (
    <Modal open={open} onClose={finish} label="Save it to the Content Library too?">
      <div className="px-5 pt-5 pb-1" data-res-modal>
        <p className="text-[10.5px] font-extrabold uppercase tracking-[1.6px] text-[#1F5FB5]">{fromMenu ? `From ${customer}’s deal room` : `✓ Added to ${customer}`}</p>
        <h2 className="mt-1.5 text-[18px] font-bold leading-snug">{dup ? 'This is already in the library' : fromMenu ? `Add “${resource?.title ?? ''}” to the Content Library` : 'Save it to the Content Library too?'}</h2>
        <p className="mt-1 text-[12.5px] leading-snug text-teton-ui-gray">
          {dup ? (
            <>
              “<b className="text-teton-ink">{dup.title}</b>” has the same {resource?.file ? 'file' : 'address'}. Link this card to it, so this deal counts toward that item.
            </>
          ) : (
            'Anyone on the team can then add it to their deal rooms, and we’ll see how deals that used it turned out.'
          )}
        </p>
      </div>
      <div className="flex-1 overflow-y-auto px-5 pb-2">
        {dup === undefined ? (
          <p className="py-6 text-center text-[12.5px] text-teton-ui-gray">Checking the library…</p>
        ) : dup ? (
          <div className="mt-3 flex items-center gap-3 rounded-xl border border-[#E7E2D9] p-2.5">
            <Thumb it={dup} className="w-11 h-11 text-[16px]" />
            <span className="min-w-0 flex-1">
              <b className="block text-[13.5px]">{dup.title}</b>
              <span className="block text-[11.5px] text-teton-ui-gray">
                {[dup.categoryName, kindLabel(dup)].filter(Boolean).join(' · ')} · {dup.added.rooms} deal room{dup.added.rooms === 1 ? '' : 's'}
              </span>
            </span>
          </div>
        ) : data ? (
          <ItemFields v={v} set={(p) => setV({ ...v, ...p })} categories={data.categories} tagsKnown={tagCounts(data.items).map((x) => x.tag)} />
        ) : null}
        {err && <p role="alert" className="mt-2 text-[12.5px] text-[#B4442C]">{err}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-2 px-5 py-3.5 border-t border-[#F0EDE7] pb-[max(14px,env(safe-area-inset-bottom))]">
        {!fromMenu && (
          <label className="flex items-center gap-2 min-h-[40px] text-[12.5px] text-teton-ui-gray cursor-pointer">
            <input type="checkbox" className="w-4 h-4 accent-[#1C2430]" checked={never} onChange={(e) => setNever(e.target.checked)} />
            Don’t ask me again
          </label>
        )}
        <span className="flex-1" />
        <button type="button" className={btn} onClick={finish}>
          {fromMenu ? 'Cancel' : 'Just this deal room'}
        </button>
        {dup ? (
          <button type="button" className={dark} disabled={busy} onClick={() => void post({ action: 'link', itemId: dup.id })}>
            Link to it
          </button>
        ) : (
          <button type="button" className={dark} disabled={busy || dup === undefined || !v.title.trim()} onClick={() => void post({ action: 'save', ...v })}>
            {busy ? 'Saving…' : fromMenu ? 'Add to library' : 'Save to library'}
          </button>
        )}
      </div>
    </Modal>
  );
}
