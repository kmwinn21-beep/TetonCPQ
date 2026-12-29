'use client';

/**
 * Video and audio walkthroughs on agreement rounds. In "Notes on this round" the rep records one (🎥 / 🎙) beside the
 * text note: the prospect sees it once the round is sent, unless it's set to Teton only. The round shows a
 * "🎥 walkthrough · 1:48" tag in the list; the prospect plays it from the Prospect Review banner.
 */
import { createContext, useContext, useMemo, useState } from 'react';
import { clock, roundTarget, type RoomVideo } from '@/lib/resources/roomVideo';
import { NoteBar, NoteRecorder, useVideoApi } from '@/components/resources/site/VideoEditor';
import { NoteDock, type NoteWhere, type SiteMedia } from '@/components/resources/site/VideoDock';
import { SideDrawer } from '@/components/resources/site/SiteEditor';
import { SegGroup } from '@/components/form/SegGroup';

type Mode = 'video' | 'audio' | 'upload';
interface Value {
  notes: RoomVideo[];
  playing: RoomVideo | null;
  play: (v: RoomVideo) => void;
  record: (roundId: number, mode: Mode, label: string) => void;
  api: ReturnType<typeof useVideoApi>;
}
const Ctx = createContext<Value | null>(null);
const noteOn = (notes: RoomVideo[], roundId: number) => notes.find((v) => v.target === roundTarget(roundId)) ?? null;

/** The rep's agreement workspace: its rounds' notes, the recorder and the player. */
export function RepRoundNotes({ quoteId, label, children }: { quoteId: number; /** "Order Form · round 2" for a round id. */ label: (roundId: number) => string; children: React.ReactNode }) {
  const [err, setErr] = useState<string | null>(null);
  const api = useVideoApi(quoteId, (e) => setErr(e.message));
  const [playing, setPlaying] = useState<RoomVideo | null>(null);
  const [rec, setRec] = useState<{ roundId: number; mode: Mode; label: string } | null>(null);
  const notes = useMemo(() => api.videos.filter((v) => v.target?.startsWith('round:')), [api.videos]);
  const value = useMemo<Value>(() => ({ notes, playing, play: (v) => setPlaying((p) => (p?.id === v.id ? null : v)), record: (roundId, mode, l) => setRec({ roundId, mode, label: l }), api }), [notes, playing, api]);
  const where = (v: RoomVideo): NoteWhere => ({ label: label(Number(v.target!.slice(6))) });
  return (
    <Ctx.Provider value={value}>
      {children}
      {err && (
        <p role="alert" className="fixed bottom-4 left-1/2 z-[120] -translate-x-1/2 rounded-full bg-[#B4463B] px-4 py-2 text-[13px] font-semibold text-white" onClick={() => setErr(null)}>
          {err}
        </p>
      )}
      <NoteDock above v={playing} src={api.fileUrl} where={where} onClose={() => setPlaying(null)} />
      <SideDrawer open={!!rec} onClose={() => setRec(null)} label={rec ? `${rec.mode === 'audio' ? 'Audio' : 'Video'} walkthrough of ${rec.label}` : 'Walkthrough'}>
        {rec && <NoteRecorder key={`${rec.roundId}-${rec.mode}`} mode={rec.mode} api={api} sectionId={roundTarget(rec.roundId)} extra={{ internal: false }} onDone={() => setRec(null)} />}
      </SideDrawer>
    </Ctx.Provider>
  );
}

/** In "Notes on this round": the walkthrough's bar (with who sees it), or 🎥 / 🎙 to record one. */
export function RoundNoteControls({ roundId, label, canRecord }: { roundId: number; label: string; canRecord: boolean }) {
  const c = useContext(Ctx);
  if (!c) return null;
  const v = noteOn(c.notes, roundId);
  const target = roundTarget(roundId);
  if (v) {
    if (!canRecord) return <RoundNotePill v={v} on={c.playing?.id === v.id} onPlay={() => c.play(v)} label={label} />;
    return (
      <NoteBar className="" v={v} play={() => c.play(v)} onTitle={(title) => c.api.patch(target, { title })} onRedo={() => c.record(roundId, v.kind, label)} onRemove={() => void c.api.remove(target)}>
        <SegGroup thumbClass="bg-teton-ink" className="inline-flex rounded-lg bg-white p-0.5 gap-0.5" label="Who sees the walkthrough">
          {([false, true] as const).map((x) => (
            <button key={String(x)} type="button" role="radio" aria-checked={v.internal === x} onClick={() => c.api.patch(target, { internal: x })} className={`h-7 px-2.5 rounded-md text-[11.5px] font-semibold transition-colors duration-200 ${v.internal === x ? 'text-white' : 'text-teton-ui-gray'}`}>
              {x ? '🔒 Teton only' : 'Prospect sees'}
            </button>
          ))}
        </SegGroup>
      </NoteBar>
    );
  }
  if (!canRecord) return null;
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="text-[11.5px] font-semibold text-teton-ui-gray">Walk them through it:</span>
      {(['video', 'audio'] as const).map((m) => (
        <button key={m} type="button" onClick={() => c.record(roundId, m, label)} className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#E2DDD3] bg-white px-2.5 text-[12px] font-semibold text-teton-dark-gray transition-colors hover:border-[#8A919C]" aria-label={m === 'video' ? `Record a video walkthrough of ${label}` : `Record an audio walkthrough of ${label}`}>
          {m === 'video' ? '🎥 Video' : '🎙 Audio'}
        </button>
      ))}
    </div>
  );
}

/** The round's tag in the list: "🎥 walkthrough · 1:48". */
export function RoundNoteTag({ roundId }: { roundId: number }) {
  const c = useContext(Ctx);
  const v = c ? noteOn(c.notes, roundId) : null;
  if (!v) return null;
  return (
    <small className="mt-1 inline-flex items-center gap-1 rounded-full bg-[#EEF4FD] px-2 py-0.5 text-[10.5px] font-semibold text-[#1F5FB5]">
      {v.kind === 'audio' ? '🎙' : '🎥'} walkthrough · {clock(v.seconds)}
      {v.internal ? ' · 🔒' : ''}
    </small>
  );
}

/** "▶ Dana walks through round 2 · 1:48" */
export function RoundNotePill({ v, on, onPlay, label, dark = false }: { v: RoomVideo; on: boolean; onPlay: () => void; label: string; dark?: boolean }) {
  const who = v.by?.name.split(/\s+/)[0] ?? 'Teton';
  return (
    <button type="button" onClick={onPlay} aria-pressed={on} className={`inline-flex min-h-[36px] max-w-full items-center gap-2 rounded-full py-1 pl-1.5 pr-3 text-[12.5px] font-semibold transition-colors duration-200 motion-reduce:transition-none ${on ? 'bg-[#151517] text-white' : dark ? 'bg-white/15 text-white hover:bg-white/25' : 'border border-[#D5D9DE] bg-white text-[#2E3440] hover:border-[#8A919C]'}`}>
      <span className={`grid h-6 w-6 flex-none place-items-center rounded-full text-[9px] ${on ? 'bg-[#3FA672] text-white' : 'bg-[#151517] text-white'}`} aria-hidden="true">
        {on ? '❚❚' : '▶'}
      </span>
      <span className="truncate">
        {who} walks through {label}
      </span>
      <span className="tabular-nums opacity-70">{clock(v.seconds)}</span>
    </button>
  );
}

/** The prospect's Agreement tab: the shared walkthroughs on sent rounds, and their player. */
export function useProspectRoundNotes(token: string, videos: RoomVideo[] | undefined) {
  const [playing, setPlaying] = useState<RoomVideo | null>(null);
  const notes = videos ?? [];
  const track: SiteMedia['track'] = (v, e) => void fetch(`/api/share/${token}/videos/${v.id}/play`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(e), keepalive: true }).catch(() => undefined);
  return {
    noteOn: (roundId: number) => noteOn(notes, roundId),
    playing,
    play: (v: RoomVideo) => setPlaying((p) => (p?.id === v.id ? null : v)),
    stop: () => setPlaying(null),
    dock: (where: (v: RoomVideo) => NoteWhere) => <NoteDock v={playing} src={(v) => `/api/share/${token}/videos/${v.id}?v=${encodeURIComponent(v.updatedAt)}`} track={track} where={where} onClose={() => setPlaying(null)} />,
  };
}
