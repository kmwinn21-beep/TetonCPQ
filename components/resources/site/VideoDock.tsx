'use client';

/**
 * The rep's videos in a website room, as the prospect sees them: the room video waits small in the bottom-right
 * corner (muted, looping) and opens bigger with its buttons; a section's note plays in a small player that names the
 * section, from a button beside the section's Save. On phones the opened room video is a sheet from the bottom.
 */
import { useEffect, useRef, useState } from 'react';
import { clock, isRoomVideo, type RoomVideo, type VideoButton } from '@/lib/resources/roomVideo';
import { PersonPhoto } from '@/components/resources/Person';
import type { RoomPerson } from '@/lib/data/dealRooms';
import type { RoomSection } from '@/lib/resources/site';
import { useComments } from '@/components/proposal/Comments';

export interface SiteMedia {
  videos: RoomVideo[];
  /** Where to play one from. */
  src: (v: RoomVideo) => string;
  /** The prospect played it, got this far, or tapped a button (not sent for the team). */
  track?: (v: RoomVideo, e: { start?: boolean; watched?: number; click?: string; label?: string; rate?: number }) => void;
  /** The editor: the bubble's ✎ opens the room video's settings. */
  editRoom?: () => void;
  /** Remembers, per link, that the room video was tucked away and how far they got. */
  dismissKey?: string;
}

/** A round button already showing in the bottom-right corner (asking for the agreement or a proposal; phones and
 * desktops each have their own), so the room video sits just above it. */
function useCornerTaken(): boolean {
  const [taken, setTaken] = useState(false);
  useEffect(() => {
    const check = () => setTaken([...document.querySelectorAll('[data-corner-fab]')].some((e) => e.getBoundingClientRect().width > 0));
    check();
    const t = setInterval(check, 1500);
    return () => clearInterval(t);
  }, []);
  return taken;
}
const LIFT = 'bottom-[calc(84px+env(safe-area-inset-bottom))] sm:bottom-[92px]';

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
      track?.(v, { watched: best.current, rate: ref.current?.playbackRate || 1 });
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

function Bar({ t, dur, onSeek, light = true, big = false }: { t: number; dur: number; onSeek: (s: number) => void; light?: boolean; big?: boolean }) {
  if (big) {
    const pct = dur ? Math.min(100, (t / dur) * 100) : 0;
    return (
      <input
        type="range"
        min={0}
        max={dur || 0}
        step={0.1}
        value={Math.min(t, dur || 0)}
        onChange={(e) => onSeek(Number(e.target.value))}
        aria-label={`Position ${clock(t)} of ${clock(dur)}`}
        className="note-scrub block h-6 w-full cursor-pointer"
        style={{ background: `linear-gradient(to right, #fff ${pct}%, rgba(255,255,255,.25) ${pct}%) center / 100% 6px no-repeat` }}
      />
    );
  }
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
const DOWN = 'M6 9l6 6 6-6';

export interface DockCtx {
  contact: RoomPerson | null;
  booking: string | null;
  sections: RoomSection[];
  onProposal?: () => void;
  /** Shows a section (switching page first). */
  goSection: (id: number) => void;
}

/** How far the prospect got with the room video, kept in their browser. */
interface Seen {
  /** Where they stopped. */
  at: number;
  /** The furthest they got. */
  best: number;
  /** Played to the end. */
  done: boolean;
}

/** The room video: small in the corner, or opened. Opened, it plays from where they stopped. */
function RoomVideoBox({ v, media, ctx, open, setOpen, close, seen, onSeen }: { v: RoomVideo; media: SiteMedia; ctx: DockCtx; open: boolean; setOpen: (o: boolean) => void; close: () => void; seen: Seen; onSeen: (s: Seen) => void }) {
  const p = usePlayer(v, media.track, open);
  const lift = useCornerTaken();
  const [tucking, setTucking] = useState(false);
  const tuck = () => {
    if (reduced()) return close();
    setTucking(true);
    setTimeout(close, 220);
  };
  // Remembers where they are while it plays with sound.
  useEffect(() => {
    if (!open || p.t <= 0) return;
    const done = seen.done || p.t >= p.dur - 0.5;
    if (Math.abs(p.t - seen.at) >= 1 || done !== seen.done) onSeen({ at: p.t, best: Math.max(seen.best, p.t), done });
  }, [p.t, open]); // eslint-disable-line react-hooks/exhaustive-deps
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
      el.currentTime = seen.at > 0 && seen.at < (p.dur || v.seconds) - 1 ? seen.at : 0;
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
    media.track?.(v, { click: b.id, label: b.label });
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
      <div className={`fixed bottom-4 right-4 z-[70] w-[104px] origin-bottom-right transition-[transform,opacity] duration-200 ease-in sm:bottom-6 sm:right-6 sm:w-[168px] [animation:fadeScale_.2s_ease-out] motion-reduce:transition-none motion-reduce:[animation:none] ${lift ? LIFT : ''} ${tucking ? 'scale-[.4] opacity-0' : ''}`}>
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
        <button type="button" onClick={tuck} aria-label="Tuck the video away" className="group/tuck absolute -right-1.5 -top-1.5 z-10 grid h-7 w-7 place-items-center rounded-full bg-[#151517] text-white shadow ring-2 ring-white transition-colors hover:bg-[#2F7BEA] focus-visible:bg-[#2F7BEA]">
          <Icon d={X} className="h-3.5 w-3.5 group-hover/tuck:hidden group-focus-visible/tuck:hidden" />
          <Icon d={DOWN} className="hidden h-3.5 w-3.5 group-hover/tuck:block group-focus-visible/tuck:block" />
          <span className="pointer-events-none absolute bottom-full right-0 mb-2 hidden whitespace-nowrap rounded-[8px] bg-[#151517] px-2.5 py-1.5 text-[11.5px] font-semibold shadow-lg sm:group-hover/tuck:block sm:group-focus-visible/tuck:block">Tuck it away</span>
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

const SHRINK = 'M10 4v6H4M14 20v-6h6M10 10L3 3M14 14l7 7';

/** Where a note belongs ("On: …", which can take them there), and the reply it offers. */
export interface NoteWhere {
  label: string;
  go?: () => void;
  reply?: { label: string; open: () => void } | null;
}

/**
 * A note playing: small in the corner (a sheet's width on phones). A video note's ⤢ opens it centered over a dimmed
 * page, the size of the Internal Cost Analysis pop-up; ⤡, Esc or a click outside takes it back to small, still playing.
 */
export function NotePlayer({ v, src, track, contact, where, leaving, onClose, above = false, left = false }: { v: RoomVideo; src: string; track?: SiteMedia['track']; contact: RoomPerson | null; where: NoteWhere; leaving: boolean; onClose: () => void; /** Over a full-screen workspace (the agreement). */ above?: boolean; /** Docked bottom-left (the calculator: its panel stays usable on the right). */ left?: boolean }) {
  const p = usePlayer(v, track);
  const [big, setBig] = useState(false);
  const [muted, setMuted] = useState(false);
  const [rate, setRate] = useState(1);
  const name = contact?.name ?? 'Your Teton team';
  useEffect(() => {
    const el = p.ref.current;
    if (!el) return;
    el.currentTime = 0;
    void el.play().catch(() => undefined);
  }, [v.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (p.ref.current) p.ref.current.playbackRate = rate;
  }, [rate, p.ref]);
  useEffect(() => {
    if (!big) return;
    const k = (e: KeyboardEvent) => e.key === 'Escape' && (e.stopPropagation(), setBig(false));
    window.addEventListener('keydown', k, true);
    return () => window.removeEventListener('keydown', k, true);
  }, [big]);
  const audio = v.kind === 'audio';
  const large = big && !audio;
  const reply = where.reply;
  return (
    <div className={large ? `fixed inset-0 ${above ? 'z-[100]' : 'z-[90]'} flex items-center justify-center p-6` : `fixed bottom-3 ${above ? 'z-[96]' : 'z-[70]'} ${left ? 'left-3 max-sm:right-3 sm:bottom-6 sm:left-6' : 'right-3 max-sm:left-3 sm:bottom-6 sm:right-6'}`}>
      {large ? <button type="button" aria-label="Make it small" onClick={() => setBig(false)} className="absolute inset-0 cursor-default bg-[#15181d]/55 backdrop-blur-[2px] [animation:fadeIn_.2s_ease-out] motion-reduce:[animation:none]" /> : null}
      <div
        role="dialog"
        aria-label={`${name}’s note on ${where.label}`}
        className={`relative flex flex-col overflow-hidden bg-[#151517] text-white shadow-[0_30px_60px_-18px_rgba(21,21,23,.6)] ${large ? 'h-full max-h-[calc(100vh-48px)] w-full max-w-[1180px] rounded-[18px] [animation:fadeScale_.22s_ease-out]' : `rounded-[20px] sm:w-[320px] ${leaving ? 'translate-y-2 opacity-0 transition-[opacity,transform] duration-200' : '[animation:fadeScale_.2s_ease-out]'}`} motion-reduce:[animation:none] motion-reduce:transition-none`}
      >
        <div className={`flex items-center gap-2 ${large ? 'px-5 pt-4 text-[13px]' : 'px-3 pt-3 text-[12px]'}`}>
          {large && (
            <span className="mr-1 flex min-w-0 items-center gap-3">
              {contact ? <PersonPhoto name={contact.name} photoUrl={contact.photoUrl} size={38} /> : null}
              <span className="min-w-0">
                <b className="block truncate text-[16px]">{v.title || `${first(name)}’s note`}</b>
                <span className="text-[12.5px] text-white/60">
                  {name} · video note · recorded {new Date(v.updatedAt.replace(' ', 'T') + (v.updatedAt.endsWith('Z') ? '' : 'Z')).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                </span>
              </span>
            </span>
          )}
          <button type="button" disabled={!where.go} onClick={() => (setBig(false), where.go?.())} className="min-w-0 truncate rounded-full bg-white/10 px-2.5 py-1 font-semibold text-[#C9CDD3] enabled:hover:bg-white/15">
            On: {where.label}
            {where.go ? <span aria-hidden="true"> ↗</span> : null}
          </button>
          <span className="flex-1" />
          {!audio && (
            <button type="button" className={`grid place-items-center rounded-full bg-white/10 max-sm:hidden ${large ? 'h-10 w-10' : 'h-8 w-8'}`} onClick={() => setBig((b) => !b)} aria-label={large ? 'Make it small' : 'Make it big'}>
              <Icon d={large ? SHRINK : GROW} className="h-3.5 w-3.5" />
            </button>
          )}
          <button type="button" className={`grid place-items-center rounded-full bg-white/10 ${large ? 'h-10 w-10' : 'h-8 w-8'}`} onClick={onClose} aria-label="Close the note">
            <Icon d={X} className="h-3.5 w-3.5" />
          </button>
        </div>
        {audio ? (
          <div className="flex items-center gap-3 px-4 py-4">
            <button type="button" onClick={p.toggle} aria-label={p.paused ? 'Play' : 'Pause'} className="relative flex-none">
              {contact ? <PersonPhoto name={contact.name} photoUrl={contact.photoUrl} size={52} /> : <span className="grid h-[52px] w-[52px] place-items-center rounded-full bg-[#C9A88C]">🎙</span>}
              <span className="absolute -bottom-0.5 -right-0.5 grid h-5 w-5 place-items-center rounded-full bg-white text-[9px] text-[#151517]">{p.paused ? '▶' : '❚❚'}</span>
            </button>
            <div className="flex h-11 min-w-0 flex-1 items-center gap-[3px]" aria-hidden="true">
              {Array.from({ length: 28 }, (_, i) => (
                <i key={i} className={`w-[3px] flex-none rounded-full transition-colors duration-200 ${p.dur && i / 28 < p.t / p.dur ? 'bg-white' : 'bg-white/30'} ${!p.paused ? 'motion-safe:animate-pulse' : ''}`} style={{ height: `${22 + Math.abs(Math.sin(i * 1.7 + 0.4)) * 78}%` }} />
              ))}
            </div>
            {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
            <audio {...p.bind} src={src} />
          </div>
        ) : (
          <div className={`relative overflow-hidden bg-black ${large ? 'mx-5 mt-3 min-h-0 flex-1 rounded-[12px]' : 'mx-3 mt-2 aspect-video rounded-[14px]'}`}>
            {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
            <video {...p.bind} src={src} className={`absolute inset-0 h-full w-full ${large ? 'object-contain' : 'object-cover'}`} />
            <button type="button" onClick={p.toggle} aria-label={p.paused ? 'Play' : 'Pause'} className="absolute inset-0 grid place-items-center">
              {p.paused && <span className={`grid place-items-center rounded-full bg-black/40 ${large ? 'h-16 w-16 text-[24px]' : 'h-12 w-12 text-[18px]'}`}>▶</span>}
            </button>
          </div>
        )}
        <div className={large ? 'px-5 pt-3' : 'px-3'}>
          <Bar big={large} t={p.t} dur={p.dur} onSeek={(x) => p.ref.current && (p.ref.current.currentTime = x)} />
        </div>
        {!large && (
          <div className="px-4 pb-1">
            <b className="block truncate text-[14px]">{v.title || `${first(name)}’s note`}</b>
            <p className="text-[12px] tabular-nums text-[#8A8F96]">
              {name} · {audio ? 'audio' : 'video'} · {clock(p.t)} / {clock(p.dur)}
            </p>
          </div>
        )}
        <div className={`flex items-center gap-2 ${large ? 'px-5 pb-4 pt-1' : 'p-3'}`}>
          {large && (
            <>
              <button type="button" onClick={p.toggle} aria-label={p.paused ? 'Play' : 'Pause'} className="grid h-11 w-11 place-items-center rounded-full bg-white text-[14px] text-[#151517]">
                {p.paused ? '▶' : '❚❚'}
              </button>
              <button type="button" onClick={() => p.ref.current && ((p.ref.current.muted = !muted), setMuted(!muted))} aria-label={muted ? 'Sound on' : 'Sound off'} aria-pressed={muted} className="grid h-11 w-11 place-items-center rounded-full bg-white/10 hover:bg-white/15">
                <Icon d={muted ? MUTE : SOUND} />
              </button>
              <span className="mr-auto pl-1 text-[13.5px] tabular-nums text-white/75">
                {clock(p.t)} / {clock(p.dur)}
              </span>
            </>
          )}
          {reply && (
            <button
              type="button"
              onClick={() => {
                track?.(v, { click: 'reply', label: reply.label });
                p.ref.current?.pause();
                setBig(false);
                reply.open();
              }}
              className={`min-h-[40px] rounded-[10px] bg-white px-4 text-[13px] font-semibold text-[#151517] hover:bg-[#F1EEE8] ${large ? 'min-h-[44px] rounded-full px-5 text-[14px]' : 'flex-1'}`}
            >
              {reply.label}
            </button>
          )}
          <button type="button" onClick={() => setRate((r) => (r === 1 ? 1.5 : r === 1.5 ? 2 : 1))} aria-label={`Speed ${rate}×`} className={`min-h-[40px] rounded-[10px] border border-white/20 px-3 text-[13px] font-semibold tabular-nums ${reply || large ? '' : 'ml-auto'} ${large ? 'min-h-[44px] rounded-full' : ''}`}>
            {rate}×
          </button>
        </div>
      </div>
    </div>
  );
}

/** A note's recorder as the person shown in its player. */
export const byPerson = (v: RoomVideo): RoomPerson | null => (v.by ? { userId: 0, name: v.by.name, photoUrl: v.by.photoUrl, title: null, email: '', phone: null, linkedin: null, bio: null, schedulingUrl: null, line: null } : null);

/** A note playing in the corner (or null), sliding away when it stops; `where` says what it's on. */
export function NoteDock({ v, src, track, where, onClose, above = false, left = false }: { v: RoomVideo | null; src: (v: RoomVideo) => string; track?: SiteMedia['track']; where: (v: RoomVideo) => NoteWhere; onClose: () => void; above?: boolean; left?: boolean }) {
  const n = useLeaving(v);
  if (!n.shown) return null;
  return <NotePlayer key={n.shown.id} v={n.shown} src={src(n.shown)} track={track} contact={byPerson(n.shown)} where={where(n.shown)} leaving={n.leaving} onClose={onClose} above={above} left={left} />;
}

/** A section's note, playing. */
function NoteBox({ v, media, ctx, leaving, onClose }: { v: RoomVideo; media: SiteMedia; ctx: DockCtx; leaving: boolean; onClose: () => void }) {
  const comments = useComments();
  const s = ctx.sections.find((x) => x.id === v.sectionId);
  return (
    <NotePlayer
      v={v}
      src={media.src(v)}
      track={media.track}
      contact={ctx.contact}
      leaving={leaving}
      onClose={onClose}
      where={{
        label: s?.title ?? 'this section',
        go: s ? () => ctx.goSection(s.id) : undefined,
        reply: comments.enabled && s ? { label: 'Reply on this section', open: () => comments.open({ target: { page: `sec:${s.id}`, block: null, label: s.title }, scope: true }) } : null,
      }}
    />
  );
}

/** Beside a section's Save: its note, with the rep's photo, ▶ and its length. A Teton-green border makes it stand
 *  out, and it pulses for the first 8 seconds on a page (`pulse`). */
export function NoteButton({ v, contact, playing, onPlay, pulse = false }: { v: RoomVideo; contact: RoomPerson | null; playing: boolean; onPlay: () => void; pulse?: boolean }) {
  const audio = v.kind === 'audio';
  return (
    <button type="button" onClick={onPlay} aria-pressed={playing} aria-label={`${audio ? 'Listen to' : 'Watch'} ${contact ? first(contact.name) + '’s' : 'the'} note on this section (${clock(v.seconds)})`} title={v.title || undefined} className={`inline-flex h-9 flex-none items-center gap-2 whitespace-nowrap rounded-full border pl-1 pr-3 text-[13px] font-semibold transition-colors duration-200 motion-reduce:transition-none ${playing ? 'border-[#151517] bg-[#151517] text-white' : `border-[#66C995] bg-white text-[#2E3440] shadow-[0_0_0_3px_rgba(102,201,149,0.18)] hover:border-[#3FA672] ${pulse ? 'note-pulse' : ''}`}`}>
      <span className="relative flex-none">
        {contact ? <PersonPhoto name={contact.name} photoUrl={contact.photoUrl} size={28} /> : <span className="grid h-7 w-7 place-items-center rounded-full bg-[#EEF0F2] text-[12px]">{audio ? '🎙' : '🎥'}</span>}
        <span className={`absolute -bottom-0.5 -right-0.5 grid h-3.5 w-3.5 place-items-center rounded-full text-[7px] text-white ${playing ? 'bg-[#3FA672]' : 'bg-[#151517]'}`}>{playing ? '❚❚' : '▶'}</span>
      </span>
      <span className="max-sm:sr-only">{playing ? 'Playing' : audio ? 'Listen' : 'Watch'} · </span>
      <span className="tabular-nums max-sm:hidden">{clock(v.seconds)}</span>
    </button>
  );
}

/** On a page tab or in "On this page": there's a note here (▶ a video, a mic for audio). Green until it's played,
 *  then grey; green ones pulse with the note buttons. */
export function NoteMark({ audio, played, pulse, dark = false, who }: { audio: boolean; played: boolean; pulse: boolean; dark?: boolean; who: string }) {
  const c = played ? (dark ? '#C9CDD3' : '#8A919C') : '#fff';
  const tip = `${audio ? 'Audio' : 'Video'} note from ${who}${played ? ' · played' : ''}`;
  return (
    <span title={tip} className={`grid h-[15px] w-[15px] flex-none place-items-center rounded-full transition-colors duration-300 motion-reduce:transition-none ${played ? (dark ? 'bg-[#4A4F57]' : 'bg-[#E6E8EB]') : `bg-[#66C995] ${pulse ? 'note-pulse-mark' : ''}`}`}>
      <span className="sr-only">{tip}</span>
      {audio ? (
        <svg viewBox="0 0 10 10" className="h-[8px] w-[8px]" aria-hidden="true"><rect x="3.5" y="1" width="3" height="5" rx="1.5" fill={c} /><path d="M2.3 4.8a2.7 2.7 0 0 0 5.4 0M5 7.6V9" stroke={c} strokeWidth="1" fill="none" /></svg>
      ) : (
        <svg viewBox="0 0 10 10" className="ml-px h-[7px] w-[7px]" aria-hidden="true"><path d="M2.5 1.5v7l6-3.5z" fill={c} /></svg>
      )}
    </span>
  );
}

/** The room video tucked away: the rep's face, how far they got, and one click to bring it back. */
function TuckedVideo({ v, ctx, seen, fresh, onOpen }: { v: RoomVideo; ctx: DockCtx; seen: Seen; fresh: boolean; onOpen: () => void }) {
  const name = ctx.contact?.name ?? 'Your Teton team';
  const who = ctx.contact ? first(name) : 'your team';
  const dur = v.seconds || 0;
  const watched = seen.done && !fresh;
  const part = fresh ? 0 : dur ? Math.min(1, seen.best / dur) : 0;
  const left = Math.max(0, Math.round(dur - seen.at));
  const tip = fresh ? `New from ${who}` : watched ? `Watch ${who}’s hello again` : seen.at > 0 ? `Finish ${who}’s hello · ${clock(left)} left` : `Watch ${who}’s hello · ${clock(dur)}`;
  const C = 2 * Math.PI * 20.5;
  const lift = useCornerTaken();
  return (
    <div className={`group/tucked fixed bottom-4 right-4 z-[70] flex items-center gap-2 sm:bottom-6 sm:right-6 ${lift ? LIFT : ''} [animation:fadeScale_.2s_ease-out] motion-reduce:[animation:none]`}>
      <span aria-hidden="true" className="pointer-events-none hidden whitespace-nowrap rounded-[8px] bg-[#151517] px-2.5 py-1.5 text-[11.5px] font-semibold text-white shadow-lg sm:group-hover/tucked:block sm:group-focus-within/tucked:block">
        {tip}
      </span>
      <button type="button" onClick={onOpen} aria-label={tip} className="inline-flex h-[52px] items-center gap-2.5 rounded-full bg-[#151517] pl-1.5 pr-1.5 text-left text-white shadow-[0_14px_30px_-10px_rgba(21,21,23,.6)] ring-white transition-shadow duration-200 hover:ring-4 hover:ring-[#2F7BEA]/30 sm:pr-4">
        <span className="relative flex-none">
          {ctx.contact ? <PersonPhoto name={name} photoUrl={ctx.contact.photoUrl} size={40} /> : <span className="grid h-10 w-10 place-items-center rounded-full bg-[#2E3440] text-[15px]">▶</span>}
          {!watched && !fresh && (
            <svg viewBox="0 0 44 44" className="absolute -inset-[2px] h-[44px] w-[44px] -rotate-90" aria-hidden="true">
              <circle cx="22" cy="22" r="20.5" fill="none" stroke="rgba(255,255,255,.18)" strokeWidth="2.5" />
              {part > 0 && <circle cx="22" cy="22" r="20.5" fill="none" stroke="#3FA672" strokeWidth="2.5" strokeDasharray={C} strokeDashoffset={C * (1 - part)} strokeLinecap="round" />}
            </svg>
          )}
          <span className={`absolute -bottom-0.5 -right-0.5 grid h-[18px] w-[18px] place-items-center rounded-full ring-2 ring-[#151517] ${watched ? 'bg-[#3FA672] text-white' : 'bg-white text-[#151517]'}`} aria-hidden="true">
            {watched ? <Icon d="M5 12.5l4.5 4.5L19 7" className="h-2.5 w-2.5" /> : <svg viewBox="0 0 16 16" className="h-2 w-2" fill="currentColor"><path d="M4 2.5v11l9-5.5z" /></svg>}
          </span>
          {fresh && <span className="absolute -right-1 -top-1 h-3 w-3 rounded-full bg-[#E8664A] ring-2 ring-[#151517]" aria-hidden="true" />}
        </span>
        <span className="leading-tight max-sm:hidden">
          <span className="block max-w-[150px] truncate text-[12.5px] font-bold">{fresh ? `New from ${who}` : watched ? 'Watch again' : ctx.contact ? `${who}’s hello` : 'A quick hello'}</span>
          <span className="block text-[11px] tabular-nums text-white/60">{fresh || seen.at <= 0 ? clock(dur) : watched ? `Watched · ${clock(dur)}` : `${clock(seen.at)} of ${clock(dur)}`}</span>
        </span>
      </button>
    </div>
  );
}

const NO_SEEN: Seen = { at: 0, best: 0, done: false };

/** The corner: the room video (small, opened or tucked away; nothing on another page), or the note that's playing. */
export function VideoDock({ media, ctx, page, note, setNote }: { media: SiteMedia; ctx: DockCtx; page: string; note: RoomVideo | null; setNote: (v: RoomVideo | null) => void }) {
  const room = media.videos.find((v) => isRoomVideo(v) && v.kind === 'video') ?? null;
  const [open, setOpen] = useState(false);
  // Tucked away: the id of the room video they tucked away (a newer video gets a dot until they play it).
  const [tucked, setTucked] = useState<number | null>(null);
  const [seen, setSeenState] = useState<Seen>(NO_SEEN);
  const tuckKey = media.dismissKey ? `teton-video-tuck-${media.dismissKey}` : null;
  const seenKey = media.dismissKey && room ? `teton-video-seen-${media.dismissKey}-${room.id}` : null;
  const setSeen = (s: Seen) => {
    setSeenState(s);
    if (seenKey) localStorage.setItem(seenKey, JSON.stringify(s));
  };
  const setTuck = (id: number | null) => {
    setTucked(id);
    if (!tuckKey) return;
    if (id == null) localStorage.removeItem(tuckKey);
    else localStorage.setItem(tuckKey, String(id));
  };
  useEffect(() => {
    if (!room) return;
    const t = tuckKey ? Number(localStorage.getItem(tuckKey)) || null : null;
    setTucked(t);
    try {
      const raw = seenKey ? localStorage.getItem(seenKey) : null;
      setSeenState(raw ? { ...NO_SEEN, ...(JSON.parse(raw) as Partial<Seen>) } : NO_SEEN);
    } catch {
      setSeenState(NO_SEEN);
    }
    if (t != null) return;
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
  if (!room || (room.settings.pageId && room.settings.pageId !== page)) return null;
  if (tucked != null)
    return (
      <TuckedVideo
        v={room}
        ctx={ctx}
        seen={seen}
        fresh={tucked !== room.id}
        onOpen={() => {
          // Back in the corner, opened, from where they stopped; a new video counts as tucked once they've seen it.
          setTuck(null);
          setOpen(true);
        }}
      />
    );
  return (
    <RoomVideoBox
      key={room.id + room.updatedAt}
      v={room}
      media={media}
      ctx={ctx}
      open={open}
      setOpen={setOpen}
      seen={seen}
      onSeen={setSeen}
      close={() => setTuck(room.id)}
    />
  );
}
