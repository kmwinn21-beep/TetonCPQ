'use client';

/**
 * Video and audio notes on proposal pages. The rep records one on any page (the page's bar, or the page panel) and,
 * if they like, one on the whole proposal. Notes belong to the page's id, so they carry across versions. The prospect
 * plays a page's note from a pill at the top of the page or from Contents: the page is outlined while it plays, and
 * the player names the page and offers "Comment on this page". The note on the whole proposal opens small in the
 * corner the first time they open the Proposal tab.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { clock, noteButton, pageTarget, type RoomVideo } from '@/lib/resources/roomVideo';
import { NoteBar, NoteRecorder, NoteTool, useVideoApi } from '@/components/resources/site/VideoEditor';
import { NoteDock, type NoteWhere, type SiteMedia } from '@/components/resources/site/VideoDock';
import { SideDrawer } from '@/components/resources/site/SiteEditor';
import { PersonPhoto } from '@/components/resources/Person';
import { useComments } from '@/components/proposal/Comments';
import { goToPage } from '@/components/share/ProspectContents';
import { Collapse } from '@/components/form/fields';

export const WHOLE = 'page:*';
type Mode = 'video' | 'audio' | 'upload';

export interface PageNotesValue {
  notes: RoomVideo[];
  playing: RoomVideo | null;
  play: (v: RoomVideo) => void;
  stop?: () => void;
  /** The rep's tools on a page: add or change its note, and its note's bar. */
  rep?: { record: (target: string, mode: Mode) => void; patch: (target: string, title: string) => void; remove: (target: string) => void } | null;
}
const Ctx = createContext<PageNotesValue | null>(null);
export const usePageNotes = () => useContext(Ctx);
export const noteOnPage = (pn: PageNotesValue | null, pageId: string) => pn?.notes.find((v) => v.target === pageTarget(pageId)) ?? null;

const pageNo = (id: string) => [...document.querySelectorAll<HTMLElement>('[data-bc-page]')].findIndex((el) => el.dataset.bcPage === id) + 1;
const pageTitle = (id: string) => document.querySelector<HTMLElement>(`[data-bc-page="${CSS.escape(id)}"]`)?.dataset.bcTitle ?? 'this page';

/** Where a page's note is "on", and its reply. */
function useWhere(): (v: RoomVideo) => NoteWhere {
  const comments = useComments();
  return (v) => {
    if (v.target === WHOLE)
      return { label: 'The whole proposal', reply: comments.enabled ? { label: 'Comment on the proposal', open: () => comments.open({ target: { page: null, block: null, label: 'Whole proposal' } }) } : null };
    const id = (v.target ?? '').slice(5);
    const title = pageTitle(id);
    const n = pageNo(id);
    return {
      label: `${title}${n ? ` · page ${n}` : ''}`,
      go: () => goToPage(id),
      reply: comments.enabled ? { label: 'Comment on this page', open: () => comments.open({ target: { page: id, block: null, label: title }, scope: true }) } : null,
    };
  };
}

function Dock({ v, src, track, onClose }: { v: RoomVideo | null; src: (v: RoomVideo) => string; track?: SiteMedia['track']; onClose: () => void }) {
  const where = useWhere();
  return <NoteDock v={v} src={src} track={track} where={where} onClose={onClose} />;
}

/** The outline on the page whose note is playing. */
function useOutline(playing: RoomVideo | null) {
  useEffect(() => {
    const id = playing?.target?.startsWith('page:') && playing.target !== WHOLE ? playing.target.slice(5) : null;
    if (!id) return;
    const el = document.querySelector<HTMLElement>(`[data-bc-page="${CSS.escape(id)}"]`);
    el?.classList.add('bc-note-on');
    return () => el?.classList.remove('bc-note-on');
  }, [playing]);
}

/** The rep's proposal: record, re-record, name and remove notes; play them to check. */
export function RepPageNotes({ quoteId, editable, children }: { quoteId: number; editable: boolean; children: React.ReactNode }) {
  const [err, setErr] = useState<string | null>(null);
  const api = useVideoApi(quoteId, (e) => setErr(e.message));
  const [playing, setPlaying] = useState<RoomVideo | null>(null);
  const [rec, setRec] = useState<{ target: string; mode: Mode } | null>(null);
  const notes = useMemo(() => api.videos.filter((v) => v.target?.startsWith('page:')), [api.videos]);
  useOutline(playing);
  const value = useMemo<PageNotesValue>(
    () => ({
      notes,
      playing,
      play: (v) => setPlaying((p) => (p?.id === v.id ? null : v)),
      rep: editable ? { record: (target, mode) => setRec({ target, mode }), patch: (target, title) => api.patch(target, { title }), remove: (target) => void api.remove(target).then(() => setPlaying(null)) } : null,
    }),
    [notes, playing, editable, api],
  );
  const what = rec?.target === WHOLE ? 'the whole proposal' : rec ? `“${pageTitle(rec.target.slice(5))}”` : '';
  return (
    <Ctx.Provider value={value}>
      {children}
      {err && (
        <p role="alert" className="fixed bottom-4 left-1/2 z-[120] -translate-x-1/2 rounded-full bg-[#B4463B] px-4 py-2 text-[13px] font-semibold text-white" onClick={() => setErr(null)}>
          {err}
        </p>
      )}
      <Dock v={playing} src={api.fileUrl} onClose={() => setPlaying(null)} />
      <SideDrawer open={!!rec} onClose={() => setRec(null)} label={rec ? `${rec.mode === 'audio' ? 'Audio' : rec.mode === 'video' ? 'Video' : 'A'} note on ${what}` : 'Note'}>
        {rec && <NoteRecorder key={`${rec.target}-${rec.mode}`} button mode={rec.mode} api={api} sectionId={rec.target} onDone={() => setRec(null)} />}
      </SideDrawer>
    </Ctx.Provider>
  );
}

/** The prospect's proposal: the notes on pages they can see (the player is ProspectNoteDock, on the Proposal tab). */
export function ProspectPageNotes({ token, children }: { token: string; children: React.ReactNode }) {
  const [notes, setNotes] = useState<RoomVideo[]>([]);
  const [playing, setPlaying] = useState<RoomVideo | null>(null);
  useEffect(() => {
    void fetch(`/api/share/${token}/page-notes`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : { notes: [] }))
      .then((j: { notes?: RoomVideo[] }) => setNotes(j.notes ?? []))
      .catch(() => undefined);
  }, [token]);
  useOutline(playing);
  const value = useMemo<PageNotesValue>(() => ({ notes, playing, play: (v) => setPlaying((p) => (p?.id === v.id ? null : v)), stop: () => setPlaying(null) }), [notes, playing]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** The player on the prospect's Proposal tab; the note on the whole proposal opens in it the first time they're there. */
export function ProspectNoteDock({ token, active }: { token: string; active: boolean }) {
  const pn = usePageNotes();
  const whole = pn?.notes.find((v) => v.target === WHOLE) ?? null;
  useEffect(() => {
    if (!active || !whole || !pn) return;
    const key = `teton-pnote-${token}-${whole.id}-${whole.updatedAt}`;
    if (localStorage.getItem(key)) return;
    localStorage.setItem(key, '1');
    pn.play(whole);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, whole?.id, token]);
  useEffect(() => {
    if (!active) pn?.stop?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);
  const track = useCallback(
    (v: RoomVideo, e: { start?: boolean; watched?: number; click?: string; label?: string; rate?: number }) =>
      void fetch(`/api/share/${token}/videos/${v.id}/play`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(e), keepalive: true }).catch(() => undefined),
    [token],
  );
  if (!pn || !active) return null;
  return <Dock v={pn.playing} src={(v) => `/api/share/${token}/videos/${v.id}?v=${encodeURIComponent(v.updatedAt)}`} track={track} onClose={() => pn.stop?.()} />;
}

/** At the top of a page (rep and prospect): its note — the rep's bar, or the prospect's Watch / Listen pill. */
export function PageNoteSlot({ id, title, editable }: { id: string; title: string; editable: boolean }) {
  const pn = usePageNotes();
  const v = noteOnPage(pn, id);
  if (!pn || !v) return null;
  const target = pageTarget(id);
  if (editable && pn.rep) {
    return (
      <div data-edit-ui className="no-print mx-auto max-w-[8.5in] px-1">
        <NoteBar className="mb-2" button v={v} play={() => pn.play(v)} onTitle={(t) => pn.rep!.patch(target, t)} onRedo={() => pn.rep!.record(target, v.kind)} onRemove={() => pn.rep!.remove(target)} />
      </div>
    );
  }
  return (
    <div data-edit-ui className="no-print mx-auto mb-2 flex max-w-[8.5in] px-1">
      <NotePill v={v} on={pn.playing?.id === v.id} onPlay={() => pn.play(v)} label={`on ${title}`} />
    </div>
  );
}

/** "▶ Watch · How the pilot pays for itself · 0:59": the rep's button text, else "Dana’s walkthrough". */
export function NotePill({ v, on, onPlay, label, lead }: { v: RoomVideo; on: boolean; onPlay: () => void; label: string; lead?: string }) {
  const audio = v.kind === 'audio';
  const who = v.by?.name.split(/\s+/)[0] ?? 'Your Teton team';
  return (
    <button type="button" onClick={onPlay} aria-pressed={on} aria-label={`${audio ? 'Listen to' : 'Watch'} ${who}’s note ${label} (${clock(v.seconds)})`} className={`inline-flex min-h-[40px] max-w-full items-center gap-2 rounded-full py-1 pl-1 pr-3.5 text-[13px] font-semibold shadow-sm transition-colors duration-200 motion-reduce:transition-none ${on ? 'bg-[#151517] text-white' : 'border border-[#D5D9DE] bg-white text-[#2E3440] hover:border-[#8A919C]'}`}>
      <span className="relative flex-none">
        {v.by ? <PersonPhoto name={v.by.name} photoUrl={v.by.photoUrl} size={30} /> : <span className="grid h-[30px] w-[30px] place-items-center rounded-full bg-[#EEF0F2] text-[12px]">{audio ? '🎙' : '🎥'}</span>}
        <span className={`absolute -bottom-0.5 -right-0.5 grid h-3.5 w-3.5 place-items-center rounded-full text-[7px] text-white ${on ? 'bg-[#3FA672]' : 'bg-[#151517]'}`}>{on ? '❚❚' : '▶'}</span>
      </span>
      <span className="truncate">
        {on ? 'Playing' : audio ? 'Listen' : 'Watch'} · {lead ?? noteButton(v)}
      </span>
      <span className="tabular-nums opacity-70">{clock(v.seconds)}</span>
    </button>
  );
}

/** The rep's 🎥 on a page's bar: record a note on the page (or on the whole proposal). */
export function PageNoteTool({ id, title, dark = true }: { id: string; title: string; dark?: boolean }) {
  const pn = usePageNotes();
  const whole = pn?.notes.find((v) => v.target === WHOLE) ?? null;
  if (!pn?.rep) return null;
  const rep = pn.rep;
  return (
    <NoteTool
      title={title}
      has={!!noteOnPage(pn, id)}
      what="page"
      hint="The prospect plays it from the top of this page or from Contents. It stays on this page in later versions."
      size={dark ? 'h-[26px] w-[30px] !text-white hover:!bg-white/15' : 'h-8 w-9'}
      align="right-0"
      onPick={(m) => rep.record(pageTarget(id), m)}
      more={(close) => (
        <div className="mt-2.5 border-t border-[#EFEBE4] pt-2.5 text-[12.5px]">
          <b className="block">A note on the whole proposal</b>
          <span className="block text-[12px] text-[#8A919C]">Plays small in the corner the first time they open the proposal.</span>
          <span className="mt-1.5 flex flex-wrap gap-1.5">
            {whole ? (
              <>
                <button type="button" onClick={() => (close(), pn.play(whole))} className="rounded-full border border-[#D5D9DE] px-2.5 py-1 font-semibold hover:border-[#8A919C]">
                  ▶ Play ({clock(whole.seconds)})
                </button>
                <button type="button" onClick={() => (close(), rep.record(WHOLE, whole.kind))} className="rounded-full border border-[#D5D9DE] px-2.5 py-1 font-semibold hover:border-[#8A919C]">
                  Re-record
                </button>
                <button type="button" onClick={() => (close(), rep.remove(WHOLE))} className="rounded-full px-2.5 py-1 font-semibold text-[#B4463B] hover:bg-[#FDF0EE]">
                  Remove
                </button>
              </>
            ) : (
              (['video', 'audio'] as const).map((m) => (
                <button key={m} type="button" onClick={() => (close(), rep.record(WHOLE, m))} className="rounded-full border border-[#D5D9DE] px-2.5 py-1 font-semibold hover:border-[#8A919C]">
                  {m === 'video' ? '🎥 Record video' : '🎙 Record audio'}
                </button>
              ))
            )}
          </span>
        </div>
      )}
    />
  );
}

/** The page panel's "Video or audio note": its choices open in the panel itself (a popover would be cut off there). */
export function PageNoteInline({ id }: { id: string }) {
  const pn = usePageNotes();
  const [open, setOpen] = useState(false);
  if (!pn?.rep) return null;
  const rep = pn.rep;
  const has = !!noteOnPage(pn, id);
  const whole = pn.notes.find((v) => v.target === WHOLE) ?? null;
  const pick = (target: string, m: Mode) => (setOpen(false), rep.record(target, m));
  const chip = 'inline-flex min-h-[32px] items-center rounded-full border border-[#D5D9DE] bg-white px-2.5 text-[12px] font-semibold hover:border-[#8A919C]';
  return (
    <div className="text-[13px]">
      <div className="flex min-h-[34px] items-center justify-between gap-3">
        <span className="min-w-0">
          Video or audio note
          <small className="block text-[11px] text-teton-ui-gray">{has ? 'This page has a note (see the bar above the page)' : 'The prospect plays it from this page or Contents'}</small>
        </span>
        <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className={`inline-flex h-8 flex-shrink-0 items-center gap-1 rounded-lg border px-2.5 text-[12px] font-semibold transition-colors duration-200 ${open ? 'border-teton-ink bg-teton-ink text-white' : 'border-[#D5D9DE] bg-white hover:border-[#8A919C]'}`}>
          🎥 {has ? 'Replace' : 'Add'}
        </button>
      </div>
      <Collapse open={open}>
        <div className="mt-1.5 rounded-[12px] border border-[#EFEBE4] bg-[#FDFCFA] p-2.5">
          <div className="grid grid-cols-3 gap-1.5 text-center text-[12px] font-semibold">
            {(
              [
                ['video', '🎥', 'Record video'],
                ['audio', '🎙', 'Record audio'],
                ['upload', '⬆', 'Upload'],
              ] as const
            ).map(([m, i, t]) => (
              <button key={m} type="button" onClick={() => pick(pageTarget(id), m)} className="rounded-[10px] border border-[#EFEBE4] bg-white px-1 py-2.5 transition-colors hover:border-[#C9CDD3]">
                <span className="block text-[16px]" aria-hidden="true">
                  {i}
                </span>
                {t}
              </button>
            ))}
          </div>
          <p className="mt-2 rounded-[8px] bg-[#F4F8FE] px-2 py-1.5 text-[11.5px] leading-snug text-[#2F4A6E]">Tip: share your screen while you record, and they see you walk through it. It stays on this page in later versions.</p>
          <div className="mt-2 border-t border-[#EFEBE4] pt-2">
            <b className="block text-[12.5px]">A note on the whole proposal</b>
            <span className="block text-[11.5px] text-[#8A919C]">Plays small in the corner the first time they open the proposal.</span>
            <span className="mt-1.5 flex flex-wrap gap-1.5">
              {whole ? (
                <>
                  <button type="button" onClick={() => (setOpen(false), pn.play(whole))} className={chip}>
                    ▶ Play ({clock(whole.seconds)})
                  </button>
                  <button type="button" onClick={() => pick(WHOLE, whole.kind)} className={chip}>
                    Re-record
                  </button>
                  <button type="button" onClick={() => (setOpen(false), rep.remove(WHOLE))} className={`${chip} border-transparent text-[#B4463B] hover:bg-[#FDF0EE]`}>
                    Remove
                  </button>
                </>
              ) : (
                <>
                  <button type="button" onClick={() => pick(WHOLE, 'video')} className={chip}>
                    🎥 Record video
                  </button>
                  <button type="button" onClick={() => pick(WHOLE, 'audio')} className={chip}>
                    🎙 Record audio
                  </button>
                </>
              )}
            </span>
          </div>
        </div>
      </Collapse>
    </div>
  );
}
