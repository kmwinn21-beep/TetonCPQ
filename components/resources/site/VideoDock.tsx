'use client';

/**
 * The rep's videos in a website room, as the prospect sees them: the room video waits small in the bottom-right
 * corner (muted, looping) and opens bigger with its buttons; a section's note plays in a small player that names the
 * section, from a button beside the section's Save. On phones the opened room video is a sheet from the bottom.
 */
import { useEffect, useRef, useState } from 'react';
import { clock, type RoomVideo, type VideoButton } from '@/lib/resources/roomVideo';
import { PersonPhoto } from '@/components/resources/Person';
import type { RoomPerson } from '@/lib/data/dealRooms';
import type { RoomSection } from '@/lib/resources/site';
import { useComments } from '@/components/proposal/Comments';

export interface SiteMedia {
  videos: RoomVideo[];
  /** Where to play one from. */
  src: (v: RoomVideo) => string;
  /** The prospect played it, got this far, or tapped a button (not sent for the team). */
  track?: (v: RoomVideo, e: { start?: boolean; watched?: number; click?: string }) => void;
  /** The editor: the bubble's ✎ opens the room video's settings. */
  editRoom?: () => void;
  /** Hides the room video for this visit once closed (per link). */
  dismissKey?: string;
}

const reduced = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const first = (name: string) => name.split(/\s+/)[0] ?? name;

/** Keeps the last value on screen while it animates out. */
function useLeaving<T>(v: T | null, ms = 180): { shown: T | null; leaving: boolean } {
  const [shown, setShown] = useState(v);
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    if (v) {
      setShown(v);
      setLeaving(false);
      return;
    }
    setLeaving(true);
    const t = setTimeout(() => (setShown(null), setLeaving(false)), ms);
    return () => clearTimeout(t);
  }, [v, ms]);
  return { shown: v ?? shown, leaving: !v && leaving };
}

/** Plays, tracks how far it got (every few seconds, on pause and at the end), and reads its time. */
/** `counts`: whether this playing is a real play (the corner's silent loop isn't). */
function usePlayer(v: RoomVideo, track: SiteMedia['track'], counts = true) {
  const live = useRef(counts);
  live.current = counts;
  const ref = useRef<HTMLVideoElement & HTMLAudioElement>(null);
  const [t, setT] = useState(0);
  const [dur, setDur] = useState(v.seconds);
  const [paused, setPaused] = useState(true);
  const best = useRef(0);
  const sent = useRef(0);
  const started = useRef(false);
  const flush = () => {
    if (best.current > sent.current + 0.5) {
      sent.current = best.current;
      track?.(v, { watched: best.current });
    }
  };
  useEffect(() => () => flush(), []); // eslint-disable-line react-hooks/exhaustive-deps
  const bind = {
    ref,
    playsInline: true,
    preload: 'metadata' as const,
    onPlay: () => {
      setPaused(false);
      if (live.current && !started.current) (started.current = true), track?.(v, { start: true });
    },
    onPause: () => (setPaused(true), flush()),
    onEnded: () => live.current && ((best.current = Math.max(best.current, dur || v.seconds)), flush()),
    onLoadedMetadata: (e: React.SyntheticEvent<HTMLMediaElement>) => Number.isFinite(e.currentTarget.duration) && e.currentTarget.duration > 0 && setDur(e.currentTarget.duration),
    onTimeUpdate: (e: React.SyntheticEvent<HTMLMediaElement>) => {
      const now = e.currentTarget.currentTime;
      setT(now);
      if (!live.current) return;
      best.current = Math.max(best.current, now);
      if (best.current - sent.current >= 5) flush();
    },
  };
  const toggle = () => {
    const el = ref.current;
    if (!el) return;
    if (el.paused) void el.play().catch(() => undefined);
    else el.pause();
  };
  return { ref, bind, t, dur: dur || v.seconds, paused, toggle };
}

function Bar({ t, dur, onSeek, light = true }: { t: number; dur: number; onSeek: (s: number) => void; light?: boolean }) {
  return (
    <button
      type="button"
      aria-label={`Position ${clock(t)} of ${clock(dur)}`}
      onClick={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        onSeek(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * dur);
      }}
      className="block h-4 w-full py-1.5"
    >
      <span className={`block h-1 w-full rounded-full ${light ? 'bg-white/25' : 'bg-[#E3DED4]'}`}>
        <span className={`block h-1 rounded-full ${light ? 'bg-white' : 'bg-[#151517]'}`} style={{ width: `${dur ? Math.min(100, (t / dur) * 100) : 0}%` }} />
      </span>
    </button>
  );
}

const round = 'grid h-9 w-9 flex-none place-items-center rounded-full bg-black/40 text-white transition-colors hover:bg-black/60';

function Icon({ d, className = 'h-4 w-4' }: { d: string; className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}
const X = 'M6 6l12 12M18 6L6 18';
const SOUND = 'M11 5L6 9H3v6h3l5 4V5zM15.5 8.5a5 5 0 010 7M18.5 5.5a9 9 0 010 13';
const MUTE = 'M11 5L6 9H3v6h3l5 4V5zM22 9l-6 6M16 9l6 6';
const PEN = 'M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4';
const GROW = 'M4 14v6h6M20 10V4h-6M4 20l7-7M20 4l-7 7';

export interface DockCtx {
  contact: RoomPerson | null;
  booking: string | null;
  sections: RoomSection[];
  onProposal?: () => void;
  /** Shows a section (switching page first). */
  goSection: (id: number) => void;
}

/** The room video: small in the corner, or opened. */
function RoomVideoBox({ v, media, ctx, open, setOpen, close }: { v: RoomVideo; media: SiteMedia; ctx: DockCtx; open: boolean; setOpen: (o: boolean) => void; close: () => void }) {
  const p = usePlayer(v, media.track, open);
  const [muted, setMuted] = useState(false);
  const comments = useComments();
  const name = ctx.contact?.name ?? 'Your Teton team';
  // Small: a silent loop. Opened: from the start, with sound.
  useEffect(() => {
    const el = p.ref.current;
    if (!el) return;
    if (open) {
      el.muted = false;
      setMuted(false);
      el.loop = false;
      el.pause();
      el.currentTime = 0;
      void el.play().catch(() => undefined);
    } else {
      el.muted = true;
      el.loop = true;
      if (reduced()) el.pause();
      else void el.play().catch(() => undefined);
    }
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const buttons = v.settings.buttons.filter((b) => (b.action === 'book' ? !!ctx.booking : b.action === 'link' ? !!b.url : b.action === 'proposal' ? !!ctx.onProposal : b.action === 'comment' ? comments.enabled && ctx.sections.some((s) => s.id === b.sectionId) : ctx.sections.some((s) => s.id === b.sectionId)));
  const tap = (b: VideoButton) => {
    media.track?.(v, { click: b.id });
    if (b.action === 'book' && ctx.booking) window.open(ctx.booking, '_blank', 'noopener');
    else if (b.action === 'link' && b.url) window.open(b.url, '_blank', 'noopener');
    else if (b.action === 'proposal') ctx.onProposal?.();
    else if (b.sectionId != null) {
      const s = ctx.sections.find((x) => x.id === b.sectionId);
      if (b.action === 'comment' && s) comments.open({ target: { page: `sec:${s.id}`, block: null, label: s.title }, scope: true });
      else ctx.goSection(b.sectionId);
    }
    p.ref.current?.pause();
    setOpen(false);
  };
  const vid = <video {...p.bind} src={media.src(v)} muted className="absolute inset-0 h-full w-full object-cover" aria-label={v.title || `A video from ${name}`} />;
  if (!open)
    return (
      <div className="fixed bottom-4 right-4 z-[70] w-[104px] sm:bottom-6 sm:right-6 sm:w-[168px] [animation:fadeScale_.2s_ease-out] motion-reduce:[animation:none]">
        <span className="absolute -top-2.5 left-2.5 z-10 inline-flex max-w-[calc(100%-36px)] items-center gap-1.5 truncate rounded-full bg-[#151517] px-2.5 py-1 text-[11.5px] font-bold text-white shadow max-sm:hidden">
          <i className="h-1.5 w-1.5 flex-none rounded-full bg-[#3FA672]" />
          {first(name)}
        </span>
        <div className="overflow-hidden rounded-[16px] border-2 border-white bg-[#151517] shadow-[0_18px_40px_-12px_rgba(21,21,23,.5)] ring-1 ring-black/5 sm:rounded-[18px]">
          <button type="button" onClick={() => setOpen(true)} aria-label={`Play ${v.title || 'the video'} from ${name}`} className="relative block aspect-[3/4] w-full sm:aspect-[4/5]">
            {vid}
            <span className="absolute bottom-1.5 left-1.5 rounded-full bg-black/45 px-2 py-0.5 text-[11px] font-semibold text-white">▶ {clock(p.dur)}</span>
          </button>
          <span className="block px-2.5 py-2 text-center text-[12.5px] font-semibold leading-tight text-white max-sm:hidden">
            <span className="line-clamp-2">{v.title || 'A quick hello'}</span>
            <span className="block truncate font-normal text-[#B4B8BD]">{name}</span>
          </span>
        </div>
        <button type="button" onClick={close} aria-label="Close the video" className="absolute -right-1.5 -top-1.5 z-10 grid h-7 w-7 place-items-center rounded-full bg-[#151517] text-white shadow ring-2 ring-white">
          <Icon d={X} className="h-3.5 w-3.5" />
        </button>
        {media.editRoom && (
          <button type="button" onClick={media.editRoom} aria-label="Edit the room video" className="absolute -left-1.5 -top-1.5 z-10 grid h-7 w-7 place-items-center rounded-full bg-white text-teton-ink shadow ring-1 ring-black/10">
            <Icon d={PEN} className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
    );
  return (
    <>
      <button type="button" aria-label="Close the video" onClick={() => (p.ref.current?.pause(), setOpen(false))} className="fixed inset-0 z-[69] bg-black/40 sm:hidden [animation:fadeIn_.2s_ease-out] motion-reduce:[animation:none]" />
      <div role="dialog" aria-label={v.title || `A video from ${name}`} className="fixed z-[70] overflow-hidden bg-[#151517] text-white shadow-[0_30px_60px_-18px_rgba(21,21,23,.6)] max-sm:inset-x-0 max-sm:bottom-0 max-sm:rounded-t-[24px] max-sm:[animation:sheetUp_.25s_ease-out] sm:bottom-6 sm:right-6 sm:w-[340px] sm:rounded-[22px] sm:[animation:fadeScale_.2s_ease-out] motion-reduce:[animation:none]">
        <div className="mx-auto mt-2 h-1 w-10 rounded-full bg-white/30 sm:hidden" aria-hidden="true" />
        <div className="relative aspect-[4/5] max-h-[58dvh] w-full max-sm:mt-2 sm:max-h-[440px]">
          {vid}
          <button type="button" onClick={p.toggle} aria-label={p.paused ? 'Play' : 'Pause'} className="absolute inset-0 grid place-items-center">
            {p.paused && <span className="grid h-14 w-14 place-items-center rounded-full bg-black/40 text-[22px]">▶</span>}
          </button>
          <div className="absolute inset-x-3 top-2">
            <Bar t={p.t} dur={p.dur} onSeek={(s) => p.ref.current && (p.ref.current.currentTime = s)} />
            <div className="mt-1 flex items-center gap-2">
              {ctx.contact && <PersonPhoto name={ctx.contact.name} photoUrl={ctx.contact.photoUrl} size={32} className="flex-none ring-2 ring-white/20" />}
              <b className="min-w-0 flex-1 truncate text-[14.5px] [text-shadow:0_1px_6px_rgba(0,0,0,.5)]">{v.title || `A quick hello from ${first(name)}`}</b>
              <button type="button" className={round} onClick={() => p.ref.current && ((p.ref.current.muted = !muted), setMuted(!muted))} aria-label={muted ? 'Sound on' : 'Mute'}>
                <Icon d={muted ? MUTE : SOUND} />
              </button>
              <button type="button" className={round} onClick={() => (p.ref.current?.pause(), setOpen(false))} aria-label="Make it small">
                <Icon d={X} />
              </button>
            </div>
          </div>
          <span className="absolute bottom-2 right-3 rounded-full bg-black/45 px-2 py-0.5 text-[11.5px] font-semibold tabular-nums">
            {clock(p.t)} / {clock(p.dur)}
          </span>
        </div>
        {buttons.length > 0 && (
          <div className="grid gap-2 p-3 pb-[max(12px,env(safe-area-inset-bottom))]">
            {buttons.map((b, i) => (
              <button key={b.id} type="button" onClick={() => tap(b)} className={`min-h-[44px] rounded-[11px] px-3 text-[14px] font-semibold transition-colors ${i === 0 ? 'bg-white text-[#151517] hover:bg-[#F1EEE8]' : 'border border-white/20 bg-white/10 hover:bg-white/15'}`}>
                {b.label}
              </button>
            ))}
          </div>
        )}
      </div>
    </>
  );
}

/** A section's note, playing. */
function NoteBox({ v, media, ctx, leaving, onClose }: { v: RoomVideo; media: SiteMedia; ctx: DockCtx; leaving: boolean; onClose: () => void }) {
  const p = usePlayer(v, media.track);
  const [big, setBig] = useState(false);
  const [rate, setRate] = useState(1);
  const comments = useComments();
  const s = ctx.sections.find((x) => x.id === v.sectionId);
  const name = ctx.contact?.name ?? 'Your Teton team';
  useEffect(() => {
    const el = p.ref.current;
    if (!el) return;
    el.currentTime = 0;
    void el.play().catch(() => undefined);
  }, [v.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (p.ref.current) p.ref.current.playbackRate = rate;
  }, [rate, p.ref]);
  const audio = v.kind === 'audio';
  return (
    <div role="dialog" aria-label={`${name}’s note on ${s?.title ?? 'this section'}`} className={`fixed bottom-3 right-3 z-[70] max-sm:left-3 overflow-hidden rounded-[20px] bg-[#151517] text-white shadow-[0_30px_60px_-18px_rgba(21,21,23,.6)] transition-[width,opacity,transform] duration-200 motion-reduce:transition-none sm:bottom-6 sm:right-6 ${big ? 'sm:w-[460px]' : 'sm:w-[320px]'} ${leaving ? 'translate-y-2 opacity-0' : '[animation:fadeScale_.2s_ease-out] motion-reduce:[animation:none]'}`}>
      <div className="flex items-center gap-2 px-3 pt-3 text-[12px]">
        <button type="button" onClick={() => s && ctx.goSection(s.id)} className="min-w-0 truncate rounded-full bg-white/10 px-2.5 py-1 font-semibold text-[#C9CDD3] hover:bg-white/15">
          On: {s?.title ?? 'this section'}
        </button>
        <span className="flex-1" />
        {!audio && (
          <button type="button" className="grid h-8 w-8 place-items-center rounded-full bg-white/10 max-sm:hidden" onClick={() => setBig((b) => !b)} aria-label={big ? 'Smaller' : 'Bigger'}>
            <Icon d={GROW} className="h-3.5 w-3.5" />
          </button>
        )}
        <button type="button" className="grid h-8 w-8 place-items-center rounded-full bg-white/10" onClick={onClose} aria-label="Close the note">
          <Icon d={X} className="h-3.5 w-3.5" />
        </button>
      </div>
      {audio ? (
        <div className="flex items-center gap-3 px-4 py-4">
          <button type="button" onClick={p.toggle} aria-label={p.paused ? 'Play' : 'Pause'} className="relative flex-none">
            {ctx.contact ? <PersonPhoto name={ctx.contact.name} photoUrl={ctx.contact.photoUrl} size={52} /> : <span className="grid h-[52px] w-[52px] place-items-center rounded-full bg-[#C9A88C]">🎙</span>}
            <span className="absolute -bottom-0.5 -right-0.5 grid h-5 w-5 place-items-center rounded-full bg-white text-[9px] text-[#151517]">{p.paused ? '▶' : '❚❚'}</span>
          </button>
          <div className="flex h-11 min-w-0 flex-1 items-center gap-[3px]" aria-hidden="true">
            {Array.from({ length: 28 }, (_, i) => (
              <i key={i} className={`w-[3px] flex-none rounded-full transition-colors duration-200 ${p.dur && i / 28 < p.t / p.dur ? 'bg-white' : 'bg-white/30'} ${!p.paused ? 'motion-safe:animate-pulse' : ''}`} style={{ height: `${22 + Math.abs(Math.sin(i * 1.7 + 0.4)) * 78}%` }} />
            ))}
          </div>
          {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
          <audio {...p.bind} src={media.src(v)} />
        </div>
      ) : (
        <div className="relative mx-3 mt-2 aspect-video overflow-hidden rounded-[14px] bg-black">
          {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
          <video {...p.bind} src={media.src(v)} className="absolute inset-0 h-full w-full object-cover" />
          <button type="button" onClick={p.toggle} aria-label={p.paused ? 'Play' : 'Pause'} className="absolute inset-0 grid place-items-center">
            {p.paused && <span className="grid h-12 w-12 place-items-center rounded-full bg-black/40 text-[18px]">▶</span>}
          </button>
        </div>
      )}
      <div className="px-3">
        <Bar t={p.t} dur={p.dur} onSeek={(x) => p.ref.current && (p.ref.current.currentTime = x)} />
      </div>
      <div className="px-4 pb-1">
        <b className="block truncate text-[14px]">{v.title || `${first(name)}’s note`}</b>
        <p className="text-[12px] tabular-nums text-[#8A8F96]">
          {name} · {audio ? 'audio' : 'video'} · {clock(p.t)} / {clock(p.dur)}
        </p>
      </div>
      <div className="flex gap-2 p-3">
        {comments.enabled && s && (
          <button
            type="button"
            onClick={() => {
              media.track?.(v, { click: 'reply' });
              p.ref.current?.pause();
              comments.open({ target: { page: `sec:${s.id}`, block: null, label: s.title }, scope: true });
            }}
            className="min-h-[40px] flex-1 rounded-[10px] bg-white px-3 text-[13px] font-semibold text-[#151517] hover:bg-[#F1EEE8]"
          >
            Reply on this section
          </button>
        )}
        <button type="button" onClick={() => setRate((r) => (r === 1 ? 1.5 : r === 1.5 ? 2 : 1))} aria-label={`Speed ${rate}×`} className={`min-h-[40px] rounded-[10px] border border-white/20 px-3 text-[13px] font-semibold tabular-nums ${comments.enabled && s ? '' : 'ml-auto'}`}>
          {rate}×
        </button>
      </div>
    </div>
  );
}

/** Beside a section's Save: its note, with the rep's photo, ▶ and its length. */
export function NoteButton({ v, contact, playing, onPlay }: { v: RoomVideo; contact: RoomPerson | null; playing: boolean; onPlay: () => void }) {
  const audio = v.kind === 'audio';
  return (
    <button type="button" onClick={onPlay} aria-pressed={playing} aria-label={`${audio ? 'Listen to' : 'Watch'} ${contact ? first(contact.name) + '’s' : 'the'} note on this section (${clock(v.seconds)})`} title={v.title || undefined} className={`inline-flex h-9 flex-none items-center gap-2 whitespace-nowrap rounded-full pl-1 pr-3 text-[13px] font-semibold transition-colors duration-200 motion-reduce:transition-none ${playing ? 'bg-[#151517] text-white' : 'border border-[#D5D9DE] bg-white text-[#2E3440] hover:border-[#8A919C]'}`}>
      <span className="relative flex-none">
        {contact ? <PersonPhoto name={contact.name} photoUrl={contact.photoUrl} size={28} /> : <span className="grid h-7 w-7 place-items-center rounded-full bg-[#EEF0F2] text-[12px]">{audio ? '🎙' : '🎥'}</span>}
        <span className={`absolute -bottom-0.5 -right-0.5 grid h-3.5 w-3.5 place-items-center rounded-full text-[7px] text-white ${playing ? 'bg-[#3FA672]' : 'bg-[#151517]'}`}>{playing ? '❚❚' : '▶'}</span>
      </span>
      <span className="max-sm:sr-only">{playing ? 'Playing' : audio ? 'Listen' : 'Watch'} · </span>
      <span className="tabular-nums max-sm:hidden">{clock(v.seconds)}</span>
    </button>
  );
}

/** The corner: the room video (unless closed this visit, or another page), or the note that's playing. */
export function VideoDock({ media, ctx, page, note, setNote }: { media: SiteMedia; ctx: DockCtx; page: string; note: RoomVideo | null; setNote: (v: RoomVideo | null) => void }) {
  const room = media.videos.find((v) => v.sectionId == null && v.kind === 'video') ?? null;
  const [open, setOpen] = useState(false);
  const [gone, setGone] = useState(false);
  useEffect(() => {
    if (!room) return;
    const key = media.dismissKey ? `teton-video-${media.dismissKey}-${room.id}` : null;
    setGone(!!key && sessionStorage.getItem(key) === '1');
    if (room.settings.opens === 'open' && !media.editRoom) {
      const seenKey = media.dismissKey ? `teton-video-open-${media.dismissKey}-${room.id}` : null;
      if (!seenKey || !localStorage.getItem(seenKey)) {
        setOpen(true);
        if (seenKey) localStorage.setItem(seenKey, '1');
      }
    }
  }, [room?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const n = useLeaving(note);
  if (n.shown) return <NoteBox key={n.shown.id} v={n.shown} media={media} ctx={ctx} leaving={n.leaving} onClose={() => setNote(null)} />;
  if (!room || gone || (room.settings.pageId && room.settings.pageId !== page)) return null;
  return (
    <RoomVideoBox
      key={room.id + room.updatedAt}
      v={room}
      media={media}
      ctx={ctx}
      open={open}
      setOpen={setOpen}
      close={() => {
        setGone(true);
        if (media.dismissKey) sessionStorage.setItem(`teton-video-${media.dismissKey}-${room.id}`, '1');
      }}
    />
  );
}
