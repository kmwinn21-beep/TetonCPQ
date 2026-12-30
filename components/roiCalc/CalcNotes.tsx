'use client';

/**
 * Video and audio notes on the ROI calculator. The rep records one on the whole calculator (a walkthrough, played from
 * under the page's title and the welcome card), on a section of the page (Annual Return, ROI scenarios) or on a line of
 * the Assumption Editor, from the calculator's Page tab; its Settings list them all with their button text, Play,
 * Re-record, Remove, whether the prospect sees each one, and who played it. The prospect plays them in a small player
 * docked bottom-left, so the Assumption Editor stays usable while it talks; what it's on is outlined while it plays.
 */
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { CALC_SECTIONS, CALC_WHOLE, calcTarget, calcWhere, clock, firstName, isCalcTarget, noteButton, type RoomVideo } from '@/lib/resources/roomVideo';
import type { LineId } from '@/lib/roiCalc/calc';
import { NoteBar, NoteRecorder, NoteTool, useVideoApi, type VideoApi } from '@/components/resources/site/VideoEditor';
import { NoteDock, type NoteWhere } from '@/components/resources/site/VideoDock';
import { SideDrawer } from '@/components/resources/site/SiteEditor';
import { NotePill } from '@/components/proposal/PageNotes';
import { SegGroup } from '@/components/form/SegGroup';
import type { CalcNoteSlots } from './RoiCalcPage';

type Mode = 'video' | 'audio' | 'upload';
const ORDER = ['*', 'measuring', 'scenarios', 'staff', 'fall', 'tech', 'care', 'move', 'los'];
const rank = (v: RoomVideo) => ORDER.indexOf((v.target ?? '').slice(5));
const keyOf = (t: string) => t.slice(5);

/** The section or line a note is on, outlined while it plays (and where "On: …" takes them). */
function useOutline(playing: RoomVideo | null) {
  useEffect(() => {
    const k = playing?.target && playing.target !== CALC_WHOLE ? keyOf(playing.target) : null;
    if (!k) return;
    const els = [...document.querySelectorAll<HTMLElement>(`[data-calc-note="${k}"]`)];
    els.forEach((el) => el.classList.add('calc-note-on'));
    return () => els.forEach((el) => el.classList.remove('calc-note-on'));
  }, [playing]);
}
const goTo = (k: string) => () =>
  document.querySelector<HTMLElement>(`[data-calc-note="${k}"]`)?.scrollIntoView({ block: 'center', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
const whereOf = (v: RoomVideo): NoteWhere => {
  const w = calcWhere(v.target ?? CALC_WHOLE);
  return { label: w.kind === 'whole' ? 'The ROI calculator' : w.name, go: w.kind === 'whole' ? undefined : goTo(keyOf(v.target!)) };
};

const addCls = 'inline-flex min-h-[32px] items-center gap-1.5 rounded-full border border-dashed border-[#2F7BEA] bg-[#EEF5FE] px-3 text-[12.5px] font-bold text-[#1F5FB5] transition-colors hover:bg-[#E2EEFD]';
const hint = 'The prospect plays it from here. Share your screen while you record to walk through the numbers.';

// ---------------------------------------------------------------- the rep

interface RepNotes {
  api: VideoApi;
  notes: RoomVideo[];
  playing: RoomVideo | null;
  play: (v: RoomVideo) => void;
  record: (target: string, m: Mode) => void;
  /** The player, the recorder's drawer and errors. */
  ui: ReactNode;
}

/** The rep's notes on the calculator: recording, playing to check, renaming, hiding and removing. */
export function useRepCalcNotes(quoteId: number, o: { above?: boolean } = {}): RepNotes {
  const [err, setErr] = useState<string | null>(null);
  const api = useVideoApi(quoteId, (e) => setErr(e.message));
  const [playing, setPlaying] = useState<RoomVideo | null>(null);
  const [rec, setRec] = useState<{ target: string; mode: Mode } | null>(null);
  const notes = useMemo(() => api.videos.filter((v) => isCalcTarget(v.target)).sort((a, b) => rank(a) - rank(b)), [api.videos]);
  useOutline(playing);
  const w = rec ? calcWhere(rec.target) : null;
  const ui = (
    <>
      {err && (
        <p role="alert" className="fixed bottom-4 left-1/2 z-[120] -translate-x-1/2 rounded-full bg-[#B4463B] px-4 py-2 text-[13px] font-semibold text-white" onClick={() => setErr(null)}>
          {err}
        </p>
      )}
      <NoteDock v={playing} src={api.fileUrl} where={whereOf} onClose={() => setPlaying(null)} left above={o.above} />
      <SideDrawer open={!!rec} onClose={() => setRec(null)} label={rec && w ? `${rec.mode === 'audio' ? 'Audio' : rec.mode === 'video' ? 'Video' : 'A'} note on ${w.kind === 'whole' ? 'the whole calculator' : `“${w.name}”`}` : 'Note'}>
        {rec && <NoteRecorder key={`${rec.target}-${rec.mode}`} button mode={rec.mode} api={api} sectionId={rec.target} onDone={() => setRec(null)} />}
      </SideDrawer>
    </>
  );
  return { api, notes, playing, play: (v) => setPlaying((p) => (p?.id === v.id ? null : { ...v, title: noteButton(v) })), record: (target, mode) => setRec({ target, mode }), ui };
}

/** A note the rep has: play it, or change it (the menu), with "Hidden" when the prospect doesn't see it. */
function RepHas({ r, v, small = false, label }: { r: RepNotes; v: RoomVideo; small?: boolean; label: string }) {
  const on = r.playing?.id === v.id;
  return (
    <span className="inline-flex items-center gap-1">
      {small ? <LinePlay v={v} on={on} onPlay={() => r.play(v)} /> : <NotePill v={v} on={on} onPlay={() => r.play(v)} label={`on ${label}`} />}
      {v.internal && <span className="rounded-full bg-[#F1EFEA] px-2 py-0.5 text-[10.5px] font-bold text-[#5A616C]">Hidden</span>}
      {!small && <NoteTool title={label} has what="part of the calculator" hint={hint} size="h-8 w-8" onPick={(m) => r.record(v.target!, m)} />}
    </span>
  );
}

/** The rep's slots on the Page tab: add a note anywhere, or play the one there. */
export function repSlots(r: RepNotes, editable: boolean): CalcNoteSlots {
  const at = (k: string) => r.notes.find((v) => v.target === calcTarget(k)) ?? null;
  const add = (k: string, name: string, label: ReactNode, cls = addCls, align = 'right-0') =>
    editable ? <NoteTool title={name} has={false} what="part of the calculator" hint={hint} label={label} labelCls={cls} align={align} onPick={(m) => r.record(calcTarget(k), m)} /> : null;
  const whole = at('*');
  return {
    top: whole ? (
      <span data-calc-whole className="inline-flex rounded-full">
        <RepHas r={r} v={whole} label="the whole calculator" />
      </span>
    ) : editable ? (
      <>
        <span data-calc-whole className="inline-flex rounded-full">
          {add('*', 'the whole calculator', <>🎥 Walk them through the whole calculator</>, `${addCls} min-h-[36px]`, 'left-0')}
        </span>
        <span className="text-[12px] text-[#6B7380]">or add a note on a section or a line</span>
      </>
    ) : null,
    section: (id) => {
      const v = at(id);
      return v ? <RepHas r={r} v={v} label={CALC_SECTIONS[id]} /> : add(id, CALC_SECTIONS[id], <>🎥 Add a note</>);
    },
    line: (id, label) => {
      const v = at(id);
      if (v) return <RepHas r={r} v={v} small label={label} />;
      return add(id, label, <span aria-hidden="true">🎙 ＋</span>, 'inline-flex h-6 items-center rounded-full border border-dashed border-[#2F7BEA] bg-[#EEF5FE] px-1.5 text-[10.5px] font-bold text-[#1F5FB5] hover:bg-[#E2EEFD]');
    },
  };
}

/** The calculator's Settings: every note on it, its button text, Play, Re-record, Remove, shown or hidden, and plays. */
export function CalcNotesBox({ quoteId, edit, lineName }: { quoteId: number; edit: boolean; lineName?: (id: string) => string | undefined }) {
  const r = useRepCalcNotes(quoteId);
  const whole = r.notes.find((v) => v.target === CALC_WHOLE) ?? null;
  return (
    <div className="mt-3.5 rounded-[15px] border border-[#E8E4DC] bg-white px-[18px] py-4">
      <p className="mb-1 text-[10.5px] font-extrabold uppercase tracking-[1.6px] text-[#8A919C]">Walkthroughs</p>
      <p className="mb-2 text-[12px] leading-snug text-[#6B7380]">Video or audio on the whole calculator, a section or a line. Add one on a section or a line from the Page tab.</p>
      <div className="space-y-2.5">
        {r.notes.map((v) => {
          const w = calcWhere(v.target!, lineName);
          return (
            <div key={v.id}>
              <p className="mb-1 text-[10.5px] font-extrabold uppercase tracking-[1.1px] text-[#8A919C]">{w.kind === 'whole' ? 'The whole calculator · top of the page' : w.label}</p>
              <NoteBar className="" button v={v} play={() => r.play(v)} onTitle={(t) => r.api.patch(v.target!, { title: t })} onRedo={() => r.record(v.target!, v.kind)} onRemove={() => void r.api.remove(v.target!)}>
                {edit && (
                  <SegGroup label="Who sees it" thumbClass="bg-teton-ink" className="inline-flex rounded-[9px] bg-white p-0.5 text-[12px] font-semibold ring-1 ring-[#E2DED6]">
                    {([false, true] as const).map((hid) => (
                      <button key={String(hid)} type="button" role="radio" aria-checked={v.internal === hid} onClick={() => r.api.patch(v.target!, { internal: hid })} className={`relative z-[1] rounded-[7px] px-2.5 py-1 transition-colors duration-200 ${v.internal === hid ? 'text-white' : 'text-[#6B7380]'}`}>
                        {hid ? 'Hidden' : 'Prospect sees'}
                      </button>
                    ))}
                  </SegGroup>
                )}
              </NoteBar>
            </div>
          );
        })}
      </div>
      {!r.notes.length && <p className="rounded-[10px] bg-[#F7F5F1] px-3 py-2.5 text-[12.5px] text-[#6B7380]">No walkthroughs yet.</p>}
      {edit && !whole && (
        <div className="mt-3 flex flex-wrap items-center gap-2 text-[12.5px] font-semibold">
          {(
            [
              ['video', '🎥 Record video'],
              ['audio', '🎙 Record audio'],
              ['upload', '⬆ Upload'],
            ] as const
          ).map(([m, t]) => (
            <button key={m} type="button" onClick={() => r.record(CALC_WHOLE, m)} className="min-h-[34px] rounded-[9px] border border-[#D5D9DE] bg-white px-3 hover:border-[#8A919C]">
              {t}
            </button>
          ))}
          <span className="text-[#6B7380]">on the whole calculator</span>
        </div>
      )}
      {r.ui}
    </div>
  );
}

/** The Share dialog's calculator settings: the walkthrough on the whole calculator, or record one before sending. */
export function CalcWalkthroughRow({ quoteId, edit, row }: { quoteId: number; edit: boolean; row: string }) {
  const r = useRepCalcNotes(quoteId, { above: true });
  const whole = r.notes.find((v) => v.target === CALC_WHOLE) ?? null;
  const others = r.notes.filter((v) => v !== whole && !v.internal).length;
  const chip = 'inline-flex min-h-[30px] items-center rounded-full border border-[#D5D9DE] bg-white px-2.5 text-[12px] font-semibold hover:border-[#8A919C]';
  return (
    <>
      <div className={row}>
        <span className="min-w-0">
          Walkthrough
          <small className="block text-[11.5px] text-teton-ui-gray">
            {whole ? `Plays from the top of their calculator${whole.internal ? ' · hidden from them' : ''}` : 'None yet: record one before you send the link.'}
            {others ? ` · + ${others} note${others === 1 ? '' : 's'} on sections and lines` : ''}
          </small>
        </span>
        {whole ? (
          <RepHas r={r} v={whole} label="the whole calculator" />
        ) : edit ? (
          <span className="flex flex-none gap-1.5">
            <button type="button" onClick={() => r.record(CALC_WHOLE, 'video')} className={chip}>
              🎥 Record
            </button>
            <button type="button" onClick={() => r.record(CALC_WHOLE, 'audio')} className={chip}>
              🎙 Audio
            </button>
          </span>
        ) : null}
      </div>
      {r.ui}
    </>
  );
}

// ---------------------------------------------------------------- the prospect

/** A line's note in the Assumption Editor: a small dark ▶ with its length. */
function LinePlay({ v, on, onPlay }: { v: RoomVideo; on: boolean; onPlay: () => void }) {
  return (
    <button type="button" onClick={onPlay} aria-pressed={on} title={noteButton(v)} aria-label={`${v.kind === 'audio' ? 'Listen to' : 'Watch'} ${noteButton(v)} (${clock(v.seconds)})`} className={`inline-flex h-6 items-center gap-1 rounded-full pl-0.5 pr-2 text-[10.5px] font-bold tabular-nums text-white transition-colors duration-200 motion-reduce:transition-none ${on ? 'bg-[#3FA672]' : 'bg-[#1B2430] hover:bg-[#2E3744]'}`}>
      <span className="grid h-5 w-5 place-items-center rounded-full bg-white text-[8px] text-[#1B2430]">{on ? '❚❚' : '▶'}</span>
      {clock(v.seconds)}
    </button>
  );
}

/** The prospect's notes on the calculator: their play buttons, and the player (docked bottom-left). */
export function useProspectCalcNotes(token: string, active = true, enabled = true): { slots: CalcNoteSlots | undefined; ui: ReactNode } {
  const [notes, setNotes] = useState<RoomVideo[]>([]);
  const [playing, setPlaying] = useState<RoomVideo | null>(null);
  useEffect(() => {
    if (!enabled) return;
    void fetch(`/api/share/${token}/calc-notes`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : { notes: [] }))
      .then((j: { notes?: RoomVideo[] }) => setNotes(j.notes ?? []))
      .catch(() => undefined);
  }, [token, enabled]);
  useEffect(() => {
    if (!active) setPlaying(null);
  }, [active]);
  useOutline(playing);
  const track = useCallback(
    (v: RoomVideo, e: { start?: boolean; watched?: number; click?: string; label?: string; rate?: number }) =>
      void fetch(`/api/share/${token}/videos/${v.id}/play`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(e), keepalive: true }).catch(() => undefined),
    [token],
  );
  const slots = useMemo<CalcNoteSlots | undefined>(() => {
    if (!notes.length) return undefined;
    const at = (k: string) => notes.find((v) => v.target === calcTarget(k)) ?? null;
    const play = (v: RoomVideo) => setPlaying((p) => (p?.id === v.id ? null : { ...v, title: noteButton(v) }));
    const whole = at('*');
    const who = firstName(whole?.by?.name) || 'your Teton team';
    return {
      top: whole ? (
        <>
          <NotePill v={whole} on={playing?.id === whole.id} onPlay={() => play(whole)} label="on the whole calculator" />
          <span className="text-[12.5px] text-[#6B7380]">How your return is worked out, in {who === 'your Teton team' ? 'your Teton team’s' : `${who}’s`} words</span>
        </>
      ) : undefined,
      section: (id) => {
        const v = at(id);
        return v ? <NotePill v={v} on={playing?.id === v.id} onPlay={() => play(v)} label={`on ${CALC_SECTIONS[id]}`} /> : null;
      },
      line: (id: LineId) => {
        const v = at(id);
        return v ? <LinePlay v={v} on={playing?.id === v.id} onPlay={() => play(v)} /> : null;
      },
      welcome: whole ? (
        <button type="button" onClick={() => play(whole)} className="inline-flex h-7 items-center gap-1.5 rounded-lg bg-[#1B2430] pl-1 pr-2.5 text-[12px] font-semibold text-white">
          <span className="grid h-5 w-5 place-items-center rounded-full bg-white text-[8px] text-[#1B2430]">▶</span>
          Watch {firstName(whole.by?.name) || 'this'} first · {clock(whole.seconds)}
        </button>
      ) : undefined,
    };
  }, [notes, playing]);
  const ui = active ? <NoteDock v={playing} src={(v) => `/api/share/${token}/videos/${v.id}?v=${encodeURIComponent(v.updatedAt)}`} track={track} where={whereOf} onClose={() => setPlaying(null)} left /> : null;
  return { slots, ui };
}

// ---------------------------------------------------------------- the room editor's way in

/** How many notes the calculator has, and whether one is on the whole calculator (refreshed when `stamp` changes). */
export function useCalcVideos(quoteId: number, on: boolean, stamp: unknown): { count: number; whole: boolean } | null {
  const [got, setGot] = useState<{ count: number; whole: boolean } | null>(null);
  useEffect(() => {
    if (!on) return setGot(null);
    let live = true;
    void fetch(`/api/quotes/${quoteId}/resources/videos`, { cache: 'no-store' })
      .then((r) => r.json())
      .then((j: { videos?: RoomVideo[] }) => {
        const calc = (j.videos ?? []).filter((v) => isCalcTarget(v.target));
        if (live) setGot({ count: calc.length, whole: calc.some((v) => v.target === CALC_WHOLE) });
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [quoteId, on, stamp]);
  return got;
}

const Cam = () => (
  <svg viewBox="0 0 20 20" className="h-4 w-4 flex-none" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" aria-hidden="true">
    <rect x="2.5" y="5" width="10.5" height="10" rx="2" />
    <path d="M13 8.5l4.5-2.5v8L13 11.5z" />
  </svg>
);

/** The editor strip's way to the room video (its drawer): a prompt until there is one, then a quiet button. */
export function RoomVideoChip({ has, onGo }: { has: boolean; onGo: () => void }) {
  return (
    <button
      type="button"
      onClick={onGo}
      className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-full px-3 text-[12.5px] font-bold transition-colors duration-200 motion-reduce:transition-none ${has ? 'border border-[#D5D9DE] bg-white text-[#2E3440] hover:border-[#8A919C]' : 'border border-dashed border-[#3FA672] bg-[#EEF8F2] text-[#23774D] hover:bg-[#E1F3E8]'}`}
    >
      <Cam />
      {has ? (
        <span>Deal room video</span>
      ) : (
        <>
          <span className="max-sm:hidden">Add a deal room video</span>
          <span className="sm:hidden">Add a room video</span>
        </>
      )}
    </button>
  );
}

/** The editor strip's way to the calculator's notes: a prompt until there's a walkthrough, then a quiet count. */
export function CalcVideoChip({ videos, onGo }: { videos: { count: number; whole: boolean } | null; onGo: () => void }) {
  if (!videos) return null;
  const quiet = videos.whole;
  return (
    <button
      type="button"
      onClick={onGo}
      className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-full px-3 text-[12.5px] font-bold transition-colors duration-200 motion-reduce:transition-none ${quiet ? 'border border-[#D5D9DE] bg-white text-[#2E3440] hover:border-[#8A919C]' : 'border border-dashed border-[#2F7BEA] bg-[#EEF5FE] text-[#1F5FB5] hover:bg-[#E2EEFD]'}`}
    >
      <Cam />
      {quiet ? (
        <>
          <span className="max-sm:hidden">Videos on your ROI calculator</span>
          <span className="sm:hidden">Calculator videos</span> · {videos.count}
        </>
      ) : (
        <>
          <span className="max-sm:hidden">Add a video to your ROI calculator</span>
          <span className="sm:hidden">Add a calculator video</span>
        </>
      )}
    </button>
  );
}
