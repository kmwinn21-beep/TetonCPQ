'use client';

/**
 * The prospect's bookmarks in a website deal room: Save on a section, the bookmark on one item, the toast after
 * (View / Undo), and the Bookmarks tab that lists them. Private to that person (by their email, on any device).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Bookmark, BookmarkKind } from '@/lib/data/roomBookmarks';
import type { ProspectRoom } from '@/lib/data/dealRooms';
import type { Resource } from '@/lib/resources/model';
import { sectionCards, type RoomSection } from '@/lib/resources/site';
import { cardLook } from '@/components/resources/CardIcon';
import { metaOf } from '@/components/resources/Viewers';
import { SECTION_ICON } from '@/components/resources/site/AddSection';
import { BookmarkIcon, type SiteMarks } from '@/components/resources/site/parts';
import { ago } from '@/components/proposal/Comments';

export interface MarkToast {
  key: number;
  text: string;
  undo: () => void;
  /** "View": the Bookmarks tab (after saving). */
  view: boolean;
}

/** A bookmark with what it's on, as this person sees the room (left out: anything no longer shown to them). */
export interface ShownMark {
  m: Bookmark;
  section: RoomSection | null;
  card: Resource | null;
}

export function useBookmarks(token: string, room: ProspectRoom | null) {
  const on = room?.style === 'website';
  const [list, setList] = useState<Bookmark[]>([]);
  const [toast, setToast] = useState<MarkToast | null>(null);
  const tid = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (!on) return;
    void fetch(`/api/share/${token}/bookmarks`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { bookmarks?: Bookmark[] } | null) => j?.bookmarks && setList(j.bookmarks));
  }, [on, token]);
  const listRef = useRef(list);
  listRef.current = list;
  const say = useCallback((t: Omit<MarkToast, 'key'>) => {
    if (tid.current) clearTimeout(tid.current);
    setToast({ ...t, key: Date.now() });
    tid.current = setTimeout(() => setToast(null), 5000);
  }, []);
  const save = useCallback(
    async (kind: BookmarkKind, id: number, sectionId: number, want: boolean, quiet = false) => {
      const before = listRef.current;
      // At once on screen; put back if the server says no.
      setList(want ? [{ kind, id, sectionId, createdAt: new Date().toISOString().replace('T', ' ').slice(0, 19) }, ...before.filter((b) => !(b.kind === kind && b.id === id))] : before.filter((b) => !(b.kind === kind && b.id === id)));
      const r = await fetch(`/api/share/${token}/bookmarks`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ kind, id, sectionId, on: want }) }).catch(() => null);
      const j = r?.ok ? ((await r.json()) as { bookmarks: Bookmark[] }) : null;
      if (!j) {
        setList(before);
        if (!quiet) say({ text: 'Couldn’t save that. Try again.', undo: () => {}, view: false });
        return;
      }
      setList(j.bookmarks);
      if (!quiet) say(want ? { text: 'Saved to your Bookmarks', undo: () => void save(kind, id, sectionId, false, true), view: true } : { text: 'Removed from your Bookmarks', undo: () => void save(kind, id, sectionId, true, true), view: false });
    },
    [token, say],
  );
  const has = useCallback((kind: BookmarkKind, id: number) => list.some((b) => b.kind === kind && b.id === id), [list]);
  const marks: SiteMarks | null = useMemo(() => (on ? { has, toggle: (kind, id, sectionId) => void save(kind, id, sectionId, !has(kind, id)) } : null), [on, has, save]);
  // What they can still see, newest first.
  const shown: ShownMark[] = useMemo(() => {
    if (!room || !on) return [];
    return list.flatMap((m): ShownMark[] => {
      const section = room.roomSections.find((s) => s.id === (m.kind === 's' ? m.id : m.sectionId)) ?? null;
      if (m.kind === 's') return section ? [{ m, section, card: null }] : [];
      const card = room.resources.find((r) => r.id === m.id) ?? null;
      return card ? [{ m, section, card }] : [];
    });
  }, [list, room, on]);
  return { on, marks, shown, toast, dismiss: () => setToast(null), save };
}
export type Bookmarks = ReturnType<typeof useBookmarks>;

/** The toast after a bookmark: View (their Bookmarks tab) and Undo. */
export function BookmarkToast({ b, onView }: { b: Bookmarks; onView: () => void }) {
  const t = b.toast;
  if (!t) return null;
  return (
    <div key={t.key} role="status" className="no-print fixed bottom-5 left-1/2 z-[70] flex w-max max-w-[calc(100vw-24px)] -translate-x-1/2 items-center gap-3 rounded-xl bg-[#16181D] px-4 py-2.5 text-[13.5px] text-white shadow-lg [animation:fadeUp_.2s_ease-out] motion-reduce:[animation:none]" style={{ fontFamily: 'Inter, system-ui, sans-serif' }}>
      <BookmarkIcon on className="w-4 h-4 text-[#9CC3F5]" />
      <span>{t.text}</span>
      {t.view && (
        <button type="button" onClick={() => (b.dismiss(), onView())} className="min-h-[32px] font-semibold text-[#9CC3F5] hover:text-white">
          View
        </button>
      )}
      <button type="button" onClick={() => (b.dismiss(), t.undo())} className="min-h-[32px] font-semibold text-[#9CC3F5] hover:text-white">
        Undo
      </button>
    </div>
  );
}

/** The Bookmarks tab. */
export function BookmarksView({ b, room, goSection, openCard }: { b: Bookmarks; room: ProspectRoom; goSection: (id: number) => void; openCard: (id: number) => void }) {
  const pageName = (s: RoomSection | null) => (s ? room.pages.find((p) => p.id === s.pageId)?.name ?? null : null);
  return (
    <div className="min-h-[calc(100dvh-61px)] bg-[#FBF8F3] px-4 sm:px-[max(20px,5vw)] py-6 sm:py-10 [animation:fadeIn_.2s_ease-out] motion-reduce:[animation:none]" style={{ fontFamily: 'Inter, system-ui, sans-serif' }}>
      <section className="mx-auto max-w-[900px] rounded-[22px] border border-[#E8E4DC] bg-white p-5 sm:p-7">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <h1 className="text-[22px] font-bold tracking-[-.02em]">Your bookmarks</h1>
          <span className="text-[12.5px] text-[#8A919C]">Only you see these. They’re saved for your email, on any device.</span>
        </div>
        <p className="mt-1 mb-4 text-[13.5px] text-[#6B7380]">Sections and items you saved, newest first.</p>
        {!b.shown.length ? (
          <div className="rounded-[16px] border border-dashed border-[#D5D9DE] px-5 py-10 text-center text-[14px] text-[#5A6270]">
            <BookmarkIcon on={false} className="mx-auto mb-2 w-6 h-6 text-[#A9ADB4]" />
            Nothing saved yet. Tap <b>Save</b> on a section, or the bookmark beside an item, and it shows up here.
          </div>
        ) : (
          <ul className="grid grid-cols-[minmax(0,1fr)] gap-2.5">
            {b.shown.map(({ m, section, card }) => {
              const isSec = m.kind === 's';
              const [icon, bg] = isSec && section ? SECTION_ICON[section.type] ?? ['▤', '#F1EEE8'] : ['', ''];
              const look = card ? cardLook(card) : null;
              const n = section ? sectionCards(section).length : 0;
              const title = isSec ? section!.title : card!.title;
              const sub = isSec ? ['Section', n ? `${n} item${n === 1 ? '' : 's'}` : null, pageName(section)].filter(Boolean).join(' · ') : [metaOf(card!).label, section ? `in ${section.title}` : null].filter(Boolean).join(' · ');
              const go = () => (isSec ? goSection(m.id) : openCard(m.id));
              return (
                <li key={`${m.kind}${m.id}`} className="min-w-0 flex items-center gap-3 rounded-[16px] border border-[#EFEBE4] bg-[#FDFCFA] p-3 sm:p-3.5 [animation:fadeUp_.2s_ease-out] motion-reduce:[animation:none]">
                  <button type="button" onClick={go} className="min-w-0 flex-1 flex items-center gap-3 text-left">
                    <span className="w-11 h-11 flex-none rounded-[12px] grid place-items-center overflow-hidden text-[17px] font-bold" style={isSec ? { background: bg } : { background: look!.bg, color: look!.fg }} aria-hidden="true">
                      {isSec ? icon : look!.node}
                    </span>
                    <span className="min-w-0 flex-1">
                      <b className="block truncate text-[14.5px] font-semibold">{title || 'Untitled'}</b>
                      <span className="block truncate text-[12px] text-[#8A919C]">
                        {sub} · saved {ago(m.createdAt)}
                      </span>
                    </span>
                    <span className="hidden sm:inline flex-none px-2 text-[13px] font-semibold text-[#1F5FB5]">{isSec ? 'Go to the section ↓' : 'Open →'}</span>
                  </button>
                  <button type="button" onClick={() => void b.save(m.kind, m.id, m.sectionId ?? m.id, false)} aria-label={`Remove ${title} from your bookmarks`} title="Remove from your bookmarks" className="w-10 h-10 flex-none grid place-items-center rounded-[10px] text-[#1F5FB5] hover:bg-[#EEF4FD] transition-colors">
                    <BookmarkIcon on className="w-[17px] h-[17px]" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
