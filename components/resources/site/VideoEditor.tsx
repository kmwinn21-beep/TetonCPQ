'use client';

/**
 * The rep's side of the room video and section notes: recording in the browser (camera, screen or microphone),
 * uploading a file or using a deal video, and the settings: the room video's title, buttons and where it shows; a
 * note's title, Play, Re-record and Remove, and who played each.
 */
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { isRoomVideo, walkthroughOf, ACTION_NAMES, DEFAULT_LABELS, MAX_BUTTONS, MAX_NOTE_SECONDS, MAX_ROOM_SECONDS, clock, playedWords, type RoomVideo, type VideoAction, type VideoButton, type VideoPlay, type VideoSettings } from '@/lib/resources/roomVideo';
import { uploadTo } from '@/lib/resources/upload';
import { SegGroup } from '@/components/form/SegGroup';
import type { Resource } from '@/lib/resources/model';
import type { RoomPage, RoomSection } from '@/lib/resources/site';
import { Pop } from './parts';
import { Collapse } from '@/components/form/fields';
import { AlsoSave, RecordingPicker, SaveFields, tagsOf, useRecordings, type SaveMeta } from './RecordingLibrary';

const btn = 'min-h-[40px] px-3.5 rounded-[10px] text-[13.5px] font-semibold inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50';
const pri = `${btn} bg-[#151517] text-white hover:bg-black`;
const sec = `${btn} border border-[#D5D9DE] bg-white text-teton-ink hover:bg-[#F7F5F1]`;
const lbl = 'block text-[11px] font-extrabold uppercase tracking-[1.3px] text-[#8A919C]';
const input = 'w-full rounded-[10px] border border-[#E3DED4] bg-white px-3 py-2 text-[14px] outline-none transition-colors focus:border-[#3F8CEA] focus:ring-2 focus:ring-[#3F8CEA]/20';

/** Which video: null the room video, a number a section's note, a string a target ('page:…', 'round:…'). */
export type VKey = number | string | null;
const keyBody = (k: VKey) => (typeof k === 'string' ? { sectionId: null, target: k } : { sectionId: k, target: null });
const keyQuery = (k: VKey) => (typeof k === 'string' ? `?target=${encodeURIComponent(k)}` : k == null ? '' : `?section=${k}`);
/** Does this video belong to that key? */
export const isKey = (v: RoomVideo, k: VKey) => (typeof k === 'string' ? v.target === k : v.target == null && v.sectionId === k);

export interface VideoApi {
  videos: RoomVideo[];
  /** Uploads a recording or file, then saves it as the room video (sectionId null) or that section's note. */
  attach: (key: VKey, f: File, seconds: number, extra?: { title?: string; settings?: VideoSettings; internal?: boolean }) => Promise<boolean>;
  /** A deal video (a card's file). */
  useFile: (key: VKey, fileId: number, extra?: { title?: string }) => Promise<boolean>;
  patch: (key: VKey, p: { title?: string; settings?: VideoSettings; internal?: boolean }) => void;
  /** Library › Recordings: may they save to it; save a note to it; put one of its recordings on a key. */
  canLibrary: boolean;
  toLibrary: (key: VKey, meta: SaveMeta) => Promise<boolean>;
  fromLibrary: (key: VKey, recordingId: number, extra?: { internal?: boolean }) => Promise<boolean>;
  remove: (key: VKey) => Promise<void>;
  fileUrl: (v: RoomVideo) => string;
  busy: string | null;
  /** The signed-in rep's name. */
  me: string | null;
}

/** What's being saved (the room video's drawer and each note show it). */
export const busyKey = (k: VKey) => (k == null ? 'room' : typeof k === 'string' ? k : `s${k}`);

/** The deal's videos, saved as they change. */
export function useVideoApi(quoteId: number, fail: (e: Error) => void): VideoApi {
  const base = `/api/quotes/${quoteId}/resources/videos`;
  const [videos, setVideos] = useState<RoomVideo[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [me, setMe] = useState<string | null>(null);
  const [canLibrary, setCanLibrary] = useState(false);
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const call = useCallback(
    async (method: 'PUT' | 'DELETE', body?: unknown, q = '') => {
      const r = await fetch(`${base}${q}`, { method, headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
      const j = (await r.json().catch(() => ({}))) as { videos?: RoomVideo[]; error?: string };
      if (!r.ok || !j.videos) throw new Error(j.error ?? 'Couldn’t save the video');
      setVideos(j.videos);
    },
    [base],
  );
  useEffect(() => {
    void fetch(base, { cache: 'no-store' })
      .then((r) => r.json())
      .then((j: { videos?: RoomVideo[]; me?: string | null; canLibrary?: boolean }) => (j.videos && setVideos(j.videos), setMe(j.me ?? null), setCanLibrary(!!j.canLibrary)))
      .catch(() => undefined);
  }, [base]);
  return {
    videos,
    busy,
    me,
    fileUrl: (v) => `/api/quotes/${quoteId}/resources/files/${v.fileId}`,
    canLibrary,
    toLibrary: async (key, meta) => {
      try {
        const r = await fetch(`${base}/library`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...keyBody(key), ...meta }) });
        const j = (await r.json().catch(() => ({}))) as { videos?: RoomVideo[]; error?: string };
        if (!r.ok || !j.videos) throw new Error(j.error ?? 'Couldn’t save it to the library');
        setVideos(j.videos);
        return true;
      } catch (e) {
        fail(e as Error);
        return false;
      }
    },
    fromLibrary: async (key, recordingId, extra = {}) => {
      setBusy(busyKey(key));
      try {
        await call('PUT', { ...keyBody(key), recordingId, ...extra });
        return true;
      } catch (e) {
        fail(e as Error);
        return false;
      } finally {
        setBusy(null);
      }
    },
    attach: async (key, f, seconds, extra = {}) => {
      setBusy(busyKey(key));
      try {
        const file = await uploadTo<{ id: number }>(`/api/quotes/${quoteId}/resources/media-upload`, f);
        await call('PUT', { ...keyBody(key), fileId: file.id, seconds, ...extra });
        return true;
      } catch (e) {
        fail(e as Error);
        return false;
      } finally {
        setBusy(null);
      }
    },
    useFile: async (key, fileId, extra = {}) => {
      try {
        await call('PUT', { ...keyBody(key), fileId, ...extra });
        return true;
      } catch (e) {
        fail(e as Error);
        return false;
      }
    },
    patch: (key, p) => {
      setVideos((vs) => vs.map((v) => (isKey(v, key) ? { ...v, ...p, settings: p.settings ?? v.settings } : v)));
      const k = String(key);
      clearTimeout(timers.current.get(k));
      timers.current.set(k, setTimeout(() => void call('PUT', { ...keyBody(key), ...p }).catch(fail), 600));
    },
    remove: async (key) => {
      try {
        await call('DELETE', undefined, keyQuery(key));
      } catch (e) {
        fail(e as Error);
      }
    },
  };
}

/** A media file's length, read in the browser (0 when it won't say). */
export function mediaSeconds(f: File): Promise<number> {
  return new Promise((done) => {
    const el = document.createElement(f.type.startsWith('audio/') ? 'audio' : 'video');
    const url = URL.createObjectURL(f);
    const end = (n: number) => (URL.revokeObjectURL(url), done(Number.isFinite(n) && n > 0 ? n : 0));
    el.preload = 'metadata';
    el.onloadedmetadata = () => end(el.duration);
    el.onerror = () => end(0);
    setTimeout(() => end(0), 8000);
    el.src = url;
  });
}

const pickType = (audio: boolean) => {
  const all = audio ? ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'] : ['video/webm;codecs=vp8,opus', 'video/webm;codecs=vp9,opus', 'video/webm', 'video/mp4'];
  return typeof MediaRecorder === 'undefined' ? '' : all.find((t) => MediaRecorder.isTypeSupported(t)) ?? '';
};

/** What's in a SideDrawer can tuck it to the side (the recorder, so the rep can use the page while recording). */
export const DrawerTuck = createContext<{ tucked: boolean; tuck: (t: boolean) => void } | null>(null);

/** Calls `fn` ~30 times a second while `on`, also with the tab in the background (a worker's timer isn't throttled like the page's). */
function useTicker(on: boolean, fn: () => void) {
  const f = useRef(fn);
  f.current = fn;
  useEffect(() => {
    if (!on) return;
    let w: Worker | null = null;
    let iv: ReturnType<typeof setInterval> | null = null;
    let url = '';
    try {
      // Self-paced: the next tick is asked for only once this frame is drawn, so a slow page never builds a backlog.
      url = URL.createObjectURL(new Blob(['onmessage=function(){setTimeout(function(){postMessage(0)},33)}'], { type: 'text/javascript' }));
      const wk = new Worker(url);
      w = wk;
      wk.onmessage = () => {
        f.current();
        wk.postMessage(0);
      };
      wk.postMessage(0);
    } catch {
      iv = setInterval(() => f.current(), 33);
    }
    return () => {
      w?.terminate();
      if (url) URL.revokeObjectURL(url);
      if (iv) clearInterval(iv);
    };
  }, [on]);
}

const W = 1280;
const H = 720;
const CORNERS = ['bl', 'br', 'tr', 'tl'] as const;
/** Draws a video into a box, filling it (cover) or fitting it (contain). */
function drawVideo(ctx: CanvasRenderingContext2D, v: HTMLVideoElement, x: number, y: number, w: number, h: number, cover: boolean) {
  const vw = v.videoWidth;
  const vh = v.videoHeight;
  if (!vw || !vh) return;
  const s = cover ? Math.max(w / vw, h / vh) : Math.min(w / vw, h / vh);
  ctx.drawImage(v, x + (w - vw * s) / 2, y + (h - vh * s) / 2, vw * s, vh * s);
}
const live = (v: HTMLVideoElement | null): v is HTMLVideoElement => !!v && v.readyState >= 2 && v.videoWidth > 0;

/**
 * Records from the camera or the microphone, then lets you keep it or try again. With video, what's recorded is a
 * canvas mixing the camera and (once you share it, at any point, recording or not) your screen with your face in a
 * corner, so switching never stops the take. Pause and resume; tuck the drawer away to a slim bar on the right.
 */
export function Recorder({ audio, max, onDone, busy, review }: { audio: boolean; max: number; onDone: (f: File, seconds: number) => void; busy?: boolean; /** Shown above "Use this" once there's a take. */ review?: React.ReactNode }) {
  const camEl = useRef<HTMLVideoElement>(null);
  const scrEl = useRef<HTMLVideoElement>(null);
  const railEl = useRef<HTMLVideoElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const cam = useRef<MediaStream | null>(null);
  const scr = useRef<MediaStream | null>(null);
  const rec = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const time = useRef({ start: 0, pausedAt: 0, paused: 0 });
  const [state, setState] = useState<'asking' | 'ready' | 'recording' | 'paused' | 'review' | 'error'>('asking');
  const [error, setError] = useState('');
  const [noCam, setNoCam] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [face, setFace] = useState(true);
  const [corner, setCorner] = useState(0);
  const [secs, setSecs] = useState(0);
  const [take, setTake] = useState<{ url: string; file: File; seconds: number } | null>(null);
  const tuck = useContext(DrawerTuck);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const compose = !audio && typeof HTMLCanvasElement !== 'undefined' && 'captureStream' in HTMLCanvasElement.prototype;
  const canShare = compose && typeof navigator !== 'undefined' && !!navigator.mediaDevices && 'getDisplayMedia' in navigator.mediaDevices;
  const going = state === 'recording' || state === 'paused';
  const elapsed = () => {
    const t = time.current;
    return Math.max(0, ((t.pausedAt || Date.now()) - t.start - t.paused) / 1000);
  };

  const unshare = () => {
    scr.current?.getTracks().forEach((t) => t.stop());
    scr.current = null;
    if (scrEl.current) scrEl.current.srcObject = null;
    setSharing(false);
  };
  const stopAll = () => {
    cam.current?.getTracks().forEach((t) => t.stop());
    cam.current = null;
    unshare();
  };
  const open = useCallback(async () => {
    stopAll();
    setState('asking');
    setNoCam(false);
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('This browser can’t record here. Upload a file instead.');
      const mic = { echoCancellation: true, noiseSuppression: true };
      let s: MediaStream;
      try {
        s = await navigator.mediaDevices.getUserMedia({ audio: mic, video: audio ? false : { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' } });
      } catch (e) {
        // No camera (or it's busy): record your voice, and share your screen to show something.
        if (audio || !compose || (e as Error).name === 'NotAllowedError') throw e;
        s = await navigator.mediaDevices.getUserMedia({ audio: mic });
        setNoCam(true);
      }
      cam.current = s;
      if (camEl.current && !audio) {
        camEl.current.srcObject = s;
        void camEl.current.play().catch(() => undefined);
      }
      setState('ready');
    } catch (e) {
      setError((e as Error).name === 'NotAllowedError' ? `Allow the ${audio ? 'microphone' : 'camera and microphone'} in your browser to record, or upload a file instead.` : (e as Error).message || 'Couldn’t start recording');
      setState('error');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [audio, compose]);
  useEffect(() => {
    void open();
    return () => {
      if (rec.current && rec.current.state !== 'inactive') rec.current.stop();
      stopAll();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // The mix: the screen (fitted) with your face in a corner bubble, or the camera filling the frame.
  const draw = () => {
    const c = canvas.current;
    const ctx = c?.getContext('2d');
    if (!c || !ctx) return;
    ctx.fillStyle = '#151517';
    ctx.fillRect(0, 0, W, H);
    const cv = noCam ? null : camEl.current;
    if (sharing && live(scrEl.current)) {
      drawVideo(ctx, scrEl.current, 0, 0, W, H, false);
      if (face && live(cv)) {
        const d = 220;
        const m = 28;
        const k = CORNERS[corner];
        const x = k.includes('l') ? m : W - m - d;
        const y = k.includes('t') ? m : H - m - d;
        ctx.save();
        ctx.beginPath();
        ctx.arc(x + d / 2, y + d / 2, d / 2, 0, Math.PI * 2);
        ctx.clip();
        drawVideo(ctx, cv, x, y, d, d, true);
        ctx.restore();
        ctx.lineWidth = 6;
        ctx.strokeStyle = '#fff';
        ctx.beginPath();
        ctx.arc(x + d / 2, y + d / 2, d / 2, 0, Math.PI * 2);
        ctx.stroke();
      }
    } else if (live(cv)) {
      drawVideo(ctx, cv, 0, 0, W, H, true);
    } else if (noCam) {
      ctx.fillStyle = 'rgba(255,255,255,.75)';
      ctx.font = '600 32px Inter, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('No camera found: your voice records.', W / 2, H / 2 - 10);
      ctx.fillText('Share your screen to show something.', W / 2, H / 2 + 34);
    }
  };
  useTicker(compose && state !== 'review' && state !== 'error', draw);

  useEffect(() => {
    if (state !== 'recording') return;
    const t = setInterval(() => {
      const n = elapsed();
      setSecs(n);
      if (n >= max) rec.current?.stop();
    }, 250);
    return () => clearInterval(t);
  }, [state, max]);

  const start = () => {
    const s = cam.current;
    if (!s) return;
    const rs = compose && canvas.current ? new MediaStream([...canvas.current.captureStream(30).getVideoTracks(), ...s.getAudioTracks()]) : s;
    const type = pickType(audio);
    const r = new MediaRecorder(rs, type ? { mimeType: type } : undefined);
    chunks.current = [];
    r.ondataavailable = (e) => e.data.size && chunks.current.push(e.data);
    r.onstop = () => {
      const base = (r.mimeType || type || (audio ? 'audio/webm' : 'video/webm')).split(';')[0];
      const blob = new Blob(chunks.current, { type: base });
      const seconds = Math.min(max, elapsed());
      const ext = base.endsWith('mp4') ? (audio ? 'm4a' : 'mp4') : 'webm';
      const file = new File([blob], `${audio ? 'audio' : 'video'}-note-${new Date().toISOString().slice(0, 10)}.${ext}`, { type: base });
      setTake({ url: URL.createObjectURL(blob), file, seconds });
      setState('review');
      rs.getTracks().forEach((t) => t.stop());
      stopAll();
    };
    rec.current = r;
    time.current = { start: Date.now(), pausedAt: 0, paused: 0 };
    setSecs(0);
    r.start(1000);
    setState('recording');
  };
  const pause = () => {
    if (rec.current?.state !== 'recording') return;
    rec.current.pause();
    time.current.pausedAt = Date.now();
    setSecs(elapsed());
    setState('paused');
  };
  const resume = () => {
    if (rec.current?.state !== 'paused') return;
    time.current.paused += Date.now() - time.current.pausedAt;
    time.current.pausedAt = 0;
    rec.current.resume();
    setState('recording');
  };
  const stop = () => rec.current && rec.current.state !== 'inactive' && rec.current.stop();
  const share = async () => {
    try {
      const d = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
      scr.current?.getTracks().forEach((t) => t.stop());
      scr.current = d;
      if (scrEl.current) {
        scrEl.current.srcObject = d;
        void scrEl.current.play().catch(() => undefined);
      }
      // Stopping the share from the browser's bar goes back to the camera; the take goes on.
      d.getVideoTracks()[0]?.addEventListener('ended', () => scr.current === d && unshare());
      setSharing(true);
    } catch {
      /* they cancelled the picker */
    }
  };
  const again = () => {
    if (take) URL.revokeObjectURL(take.url);
    setTake(null);
    void open();
  };

  // A take to review brings the drawer back.
  useEffect(() => {
    if (state === 'review' && tuck?.tucked) tuck.tuck(false);
  }, [state, tuck]);
  // The bar's little preview: your face, or the screen when that's all that records.
  useEffect(() => {
    const el = railEl.current;
    if (!el) return;
    el.srcObject = sharing && (!face || noCam) ? scr.current : noCam ? null : cam.current;
    void el.play().catch(() => undefined);
  }, [tuck?.tucked, sharing, face, noCam, state]);

  const tucked = !!tuck?.tucked && state !== 'review';
  const shareBtn = canShare && (state === 'ready' || going) && (
    <button type="button" onClick={() => (sharing ? unshare() : void share())} className={`${sec} max-sm:hidden`} aria-pressed={sharing}>
      {sharing ? '🎥 Back to camera' : '🖥 Share screen'}
    </button>
  );
  const railBtn = 'grid h-11 w-11 place-items-center rounded-[11px] border border-[#D5D9DE] bg-white text-[14px] transition-colors hover:bg-[#F7F5F1]';
  return (
    <div>
      <div className="relative overflow-hidden rounded-[16px] bg-[#151517]">
        {state === 'review' && take ? (
          audio ? (
            <div className="grid place-items-center px-4 py-8">
              {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
              <audio src={take.url} controls className="w-full" />
            </div>
          ) : (
            // eslint-disable-next-line jsx-a11y/media-has-caption
            <video src={take.url} controls playsInline className="aspect-video w-full bg-black object-contain" />
          )
        ) : audio ? (
          <div className="grid h-[150px] place-items-center text-white">
            <span className={`grid h-16 w-16 place-items-center rounded-full text-[26px] ${state === 'recording' ? 'bg-[#E2665A] motion-safe:animate-pulse' : 'bg-white/10'}`}>🎙</span>
          </div>
        ) : compose ? (
          // What records, mirrored like a mirror only while it's just your face (the recording isn't).
          <canvas ref={canvas} width={W} height={H} className={`block aspect-video w-full bg-black ${sharing ? '' : '-scale-x-100'}`} />
        ) : null}
        {!audio && <video ref={camEl} muted playsInline className={compose ? 'pointer-events-none absolute left-0 top-0 h-px w-px opacity-0' : `aspect-video w-full bg-black object-cover -scale-x-100 ${state === 'review' ? 'hidden' : ''}`} />}
        {!audio && <video ref={scrEl} muted playsInline className="pointer-events-none absolute left-0 top-0 h-px w-px opacity-0" />}
        {going && (
          <span className={`absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-bold tabular-nums text-white ${state === 'paused' ? 'bg-[#5A6270]' : 'bg-[#E2665A]'}`}>
            <i className={`h-2 w-2 rounded-full bg-white ${state === 'recording' ? 'motion-safe:animate-pulse' : ''}`} />
            {state === 'paused' ? 'PAUSED' : 'REC'} {clock(secs)}
          </span>
        )}
        {state !== 'review' && <span className="absolute right-3 top-3 rounded-full bg-black/45 px-2.5 py-1 text-[11.5px] text-white">{sharing ? '🖥 Sharing your screen' : `${clock(max)} max`}</span>}
        {(state === 'asking' || state === 'error') && (
          <p className="absolute inset-0 grid place-items-center p-5 text-center text-[13.5px] leading-snug text-white/85">{state === 'asking' ? `Asking for your ${audio ? 'microphone' : 'camera'}…` : error}</p>
        )}
      </div>
      {state === 'review' && take && review && <div className="mt-4">{review}</div>}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {state === 'ready' && (
          <button type="button" onClick={start} className={`${btn} bg-[#E2665A] text-white hover:bg-[#D3584C]`}>
            <i className="h-2.5 w-2.5 rounded-full bg-white" /> Start recording
          </button>
        )}
        {going && (
          <>
            <button type="button" onClick={stop} className={pri}>
              <i className="h-2.5 w-2.5 rounded-[2px] bg-white" /> Stop · {clock(secs)}
            </button>
            <button type="button" onClick={state === 'paused' ? resume : pause} className={sec}>
              {state === 'paused' ? '● Resume' : '❚❚ Pause'}
            </button>
          </>
        )}
        {shareBtn}
        {tuck && (state === 'ready' || going) && (
          <button type="button" onClick={() => tuck.tuck(true)} className={sec} title="Tuck the recorder to the side and keep recording" aria-label="Tuck the recorder to the side">
            » Tuck away
          </button>
        )}
        {state === 'review' && take && (
          <>
            <button type="button" disabled={busy} onClick={() => onDone(take.file, take.seconds)} className={pri}>
              {busy ? 'Saving…' : `Use this (${clock(take.seconds)})`}
            </button>
            <button type="button" disabled={busy} onClick={again} className={sec}>
              Record again
            </button>
          </>
        )}
        {state === 'error' && (
          <button type="button" onClick={() => void open()} className={sec}>
            Try again
          </button>
        )}
      </div>
      {sharing && !noCam && (state === 'ready' || going) && (
        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          <SegGroup label="What records while you share" className="inline-flex rounded-[10px] bg-[#F1EEE8] p-[3px]" thumbClass="bg-white rounded-[8px] shadow-sm">
            {([true, false] as const).map((x) => (
              <button key={String(x)} type="button" role="radio" aria-checked={face === x} onClick={() => setFace(x)} className={`relative z-[1] h-8 rounded-[8px] px-2.5 text-[12.5px] font-semibold transition-colors duration-200 ${face === x ? 'text-teton-ink' : 'text-[#6B7380]'}`}>
                {x ? 'Face in the corner' : 'Screen only'}
              </button>
            ))}
          </SegGroup>
          {face && (
            <button type="button" onClick={() => setCorner((c) => (c + 1) % CORNERS.length)} className={`${sec} min-h-[34px] px-2.5 text-[12.5px]`}>
              ↻ Move my face
            </button>
          )}
        </div>
      )}
      <p className="mt-2 text-[12px] leading-snug text-[#8A919C]">
        {audio
          ? 'Your microphone records until you stop. Pause any time.'
          : sharing
            ? 'Your screen and voice record now. Tuck the recorder away so it isn’t in what you share.'
            : canShare
              ? 'Share your screen any time, before or while you record: it’s all one take.'
              : 'On a phone this uses the front camera.'}{' '}
        Nothing is kept until you choose “Use this”.
      </p>
      {mounted &&
        tucked &&
        createPortal(
          <div role="region" aria-label="Recording" className="rec-rail fixed inset-y-0 right-0 z-[115] flex w-[76px] flex-col items-center gap-3 border-l border-[#E8E4DC] bg-white py-4 text-teton-ink shadow-[-8px_0_24px_rgba(0,0,0,.08)]" style={{ fontFamily: 'Inter, system-ui, sans-serif' }}>
            <button type="button" onClick={() => tuck?.tuck(false)} aria-label="Open the recorder" title="Open the recorder" className={railBtn}>
              «
            </button>
            <span className={`grid h-[52px] w-[52px] place-items-center overflow-hidden rounded-full bg-[#151517] text-[20px] ring-2 ${state === 'recording' ? 'ring-[#E2665A]' : 'ring-[#D5D9DE]'}`}>
              {audio || (noCam && !sharing) ? <span aria-hidden="true">{audio ? '🎙' : '🖥'}</span> : <video ref={railEl} muted playsInline className={`h-full w-full object-cover ${sharing && (!face || noCam) ? '' : '-scale-x-100'}`} />}
            </span>
            <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums text-white ${state === 'recording' ? 'bg-[#E2665A]' : 'bg-[#5A6270]'}`}>
              {state === 'recording' && <i className="h-1.5 w-1.5 rounded-full bg-white motion-safe:animate-pulse" />}
              {going ? clock(secs) : 'Ready'}
            </span>
            <div className="mt-1 flex flex-col gap-2">
              {state === 'ready' && (
                <button type="button" onClick={start} aria-label="Start recording" title="Start recording" className="grid h-11 w-11 place-items-center rounded-[11px] bg-[#E2665A]">
                  <i className="h-3 w-3 rounded-full bg-white" />
                </button>
              )}
              {going && (
                <button type="button" onClick={state === 'paused' ? resume : pause} aria-label={state === 'paused' ? 'Resume' : 'Pause'} title={state === 'paused' ? 'Resume' : 'Pause'} className={railBtn}>
                  {state === 'paused' ? '●' : '❚❚'}
                </button>
              )}
              {canShare && (
                <button type="button" onClick={() => (sharing ? unshare() : void share())} aria-label={sharing ? 'Back to the camera' : 'Share your screen'} title={sharing ? 'Back to the camera' : 'Share your screen'} aria-pressed={sharing} className={railBtn}>
                  {sharing ? '🎥' : '🖥'}
                </button>
              )}
              {going && (
                <button type="button" onClick={stop} aria-label="Stop recording" title="Stop recording" className="grid h-11 w-11 place-items-center rounded-[11px] bg-[#151517]">
                  <i className="h-3 w-3 rounded-[2px] bg-white" />
                </button>
              )}
            </div>
            <span className="mt-auto text-[10px] font-semibold uppercase tracking-[1px] text-[#8A919C] [writing-mode:vertical-rl]">{state === 'paused' ? 'Paused' : going ? 'Recording' : 'Recorder'}</span>
          </div>,
          document.body,
        )}
    </div>
  );
}

/** Pick a file from the computer or phone (videos, or audio for notes). */
export function UploadPick({ audioToo, busy, onFile }: { audioToo: boolean; busy: boolean; onFile: (f: File) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <div className="rounded-[16px] border border-dashed border-[#C9CDD3] bg-[#FDFCFA] px-5 py-8 text-center">
      <p className="text-[14px] font-semibold">{audioToo ? 'A video or audio file' : 'A video file'}</p>
      <p className="mt-1 text-[12.5px] text-[#8A919C]">MP4, MOV or WebM{audioToo ? ', or M4A, MP3' : ''}</p>
      <button type="button" disabled={busy} onClick={() => ref.current?.click()} className={`${pri} mt-3`}>
        {busy ? 'Uploading…' : 'Choose a file'}
      </button>
      <input ref={ref} type="file" accept={audioToo ? 'video/*,audio/*' : 'video/*'} className="hidden" onChange={(e) => (e.target.files?.[0] && onFile(e.target.files[0]), (e.target.value = ''))} />
    </div>
  );
}

function Seg<V extends string>({ value, options, onChange, label }: { value: V; options: Array<[V, string]>; onChange: (v: V) => void; label: string }) {
  return (
    <SegGroup label={label} className="inline-flex flex-wrap rounded-[10px] bg-[#F1EEE8] p-[3px]" thumbClass="bg-white rounded-[8px] shadow-sm">
      {options.map(([v, l]) => (
        <button key={v} type="button" role="radio" aria-checked={value === v} onClick={() => onChange(v)} className={`relative z-[1] h-9 rounded-[8px] px-3 text-[13px] font-semibold whitespace-nowrap transition-colors duration-200 ${value === v ? 'text-teton-ink' : 'text-[#6B7380]'}`}>
          {l}
        </button>
      ))}
    </SegGroup>
  );
}

/** "Played by Maria (all of it), Jordan (0:20 of 0:54) · Book a meeting ×1". */
export function PlaysLine({ plays, seconds, buttons = [] }: { plays: VideoPlay[] | undefined; seconds: number; buttons?: VideoButton[] }) {
  if (!plays?.length) return <span className="text-[12px] text-[#8A919C]">Nobody has played it yet.</span>;
  const who = plays.map((p) => `${p.name?.split(/\s+/)[0] || p.email} (${playedWords(p, seconds)})`);
  const taps = new Map<string, number>();
  for (const p of plays) for (const [k, n] of Object.entries(p.clicks)) taps.set(k, (taps.get(k) ?? 0) + n);
  const tapWords = [...taps].map(([k, n]) => `${k === 'reply' ? 'Reply' : buttons.find((b) => b.id === k)?.label ?? 'a button'} ×${n}`);
  return (
    <span className="text-[12px] leading-snug text-[#5A6270]">
      Played by <b className="font-semibold text-teton-ink">{who.join(', ')}</b>
      {tapWords.length > 0 && ` · tapped ${tapWords.join(', ')}`}
    </span>
  );
}

/** The room video's drawer: record, upload or pick one; then its title, buttons and where it shows. */
export function RoomVideoPanel({ api, resources, sections, pages, booking, contactName }: { api: VideoApi; resources: Resource[]; sections: RoomSection[]; pages: RoomPage[]; booking: boolean; contactName: string }) {
  const v = api.videos.find((x) => isRoomVideo(x)) ?? null;
  const [replacing, setReplacing] = useState(false);
  const [src, setSrc] = useState<'record' | 'upload' | 'cards'>('record');
  const vids = resources.filter((r) => r.kind === 'video' && r.file);
  const busy = api.busy === 'room';
  const defaults: VideoSettings = { buttons: [{ id: 'b1', label: DEFAULT_LABELS[booking ? 'book' : 'proposal'], action: booking ? 'book' : 'proposal', url: null, sectionId: null }], opens: 'small', pageId: null };
  const title = `A quick hello from ${contactName.split(/\s+/)[0] || 'us'}`;
  const done = (ok: boolean) => ok && setReplacing(false);
  const set = (p: Partial<VideoSettings>) => v && api.patch(null, { settings: { ...v.settings, ...p } });
  const setBtn = (id: string, p: Partial<VideoButton>) => v && set({ buttons: v.settings.buttons.map((b) => (b.id === id ? { ...b, ...p } : b)) });
  const pick = (
    <div>
      <Seg
        label="Where the video comes from"
        value={src}
        onChange={setSrc}
        options={[
          ['record', '● Record'],
          ['upload', 'Upload a file'],
          ['cards', 'From this deal'],
        ]}
      />
      <div className="mt-4">
        {src === 'record' ? (
          <Recorder audio={false} max={MAX_ROOM_SECONDS} busy={busy} onDone={(f, s) => void api.attach(null, f, s, v ? {} : { title, settings: defaults }).then(done)} />
        ) : src === 'upload' ? (
          <UploadPick audioToo={false} busy={busy} onFile={(f) => void mediaSeconds(f).then((s) => api.attach(null, f, s, v ? {} : { title, settings: defaults })).then(done)} />
        ) : vids.length ? (
          <div className="grid gap-2">
            {vids.map((r) => (
              <button key={r.id} type="button" onClick={() => void api.useFile(null, r.file!.id, v ? {} : { title: r.title }).then(done)} className="flex items-center gap-3 rounded-[12px] border border-[#EFEBE4] px-3 py-2.5 text-left hover:border-[#C9CDD3]">
                <span className="grid h-10 w-10 flex-none place-items-center rounded-[10px] bg-[#EAF2FE]">▶</span>
                <span className="min-w-0 flex-1 truncate text-[14px] font-semibold">{r.title}</span>
              </button>
            ))}
          </div>
        ) : (
          <p className="rounded-[14px] border border-dashed border-[#C9CDD3] px-4 py-6 text-center text-[13.5px] text-[#5A6270]">No videos on this deal’s cards yet. Record one, or upload a file.</p>
        )}
      </div>
    </div>
  );
  if (!v || replacing)
    return (
      <div className="space-y-4 p-5">
        <p className="text-[13.5px] leading-relaxed text-[#5A6270]">A short video from you that waits in the corner of the room. It’s muted until they tap it, and your buttons show under it.</p>
        {pick}
        {v && (
          <button type="button" onClick={() => setReplacing(false)} className={sec}>
            Keep the current video
          </button>
        )}
      </div>
    );
  return (
    <div className="space-y-5 p-5">
      <div className="overflow-hidden rounded-[16px] bg-black">
        {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
        <video key={v.fileId} src={api.fileUrl(v)} controls playsInline preload="metadata" className="aspect-video w-full object-contain" />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => setReplacing(true)} className={sec}>
          Replace the video
        </button>
        <button type="button" onClick={() => void api.remove(null)} className={`${btn} text-[#B4463B] hover:bg-[#FDF0EE]`}>
          Remove
        </button>
        <span className="ml-auto text-[12px] tabular-nums text-[#8A919C]">{clock(v.seconds)}</span>
      </div>
      <PlaysLine plays={v.plays} seconds={v.seconds} buttons={v.settings.buttons} />
      <label className="block">
        <span className={lbl}>Title</span>
        <input value={v.title} maxLength={80} onChange={(e) => api.patch(null, { title: e.target.value })} placeholder={title} className={`${input} mt-1`} />
      </label>
      <div>
        <span className={lbl}>Buttons under the video</span>
        <div className="mt-2 space-y-2">
          {v.settings.buttons.map((b, i) => (
            <div key={b.id} className="rounded-[12px] border border-[#EFEBE4] p-2.5">
              <div className="flex items-center gap-1.5">
                <select aria-label="What the button does" value={b.action} onChange={(e) => setBtn(b.id, { action: e.target.value as VideoAction, label: DEFAULT_LABELS[e.target.value as VideoAction], url: null, sectionId: e.target.value === 'section' || e.target.value === 'comment' ? sections[0]?.id ?? null : null })} className={`${input} min-w-0 flex-1 py-1.5`}>
                  {(Object.keys(ACTION_NAMES) as VideoAction[]).map((a) => (
                    <option key={a} value={a} disabled={a === 'book' && !booking}>
                      {ACTION_NAMES[a]}
                      {a === 'book' && !booking ? ' (no booking page)' : ''}
                    </option>
                  ))}
                </select>
                <button type="button" aria-label="Move up" disabled={i === 0} onClick={() => set({ buttons: swap(v.settings.buttons, i, i - 1) })} className="grid h-9 w-9 place-items-center rounded-lg text-[#6B7380] hover:bg-[#F4F1EB] disabled:opacity-30">↑</button>
                <button type="button" aria-label="Remove this button" onClick={() => set({ buttons: v.settings.buttons.filter((x) => x.id !== b.id) })} className="grid h-9 w-9 place-items-center rounded-lg text-[#6B7380] hover:bg-[#F4F1EB]">✕</button>
              </div>
              <input aria-label="Button text" value={b.label} maxLength={40} onChange={(e) => setBtn(b.id, { label: e.target.value })} className={`${input} mt-1.5 py-1.5`} />
              {b.action === 'link' && <input aria-label="Link" value={b.url ?? ''} onChange={(e) => setBtn(b.id, { url: e.target.value })} placeholder="https://" className={`${input} mt-1.5 py-1.5`} />}
              {(b.action === 'section' || b.action === 'comment') && (
                <select aria-label="Which section" value={b.sectionId ?? ''} onChange={(e) => setBtn(b.id, { sectionId: Number(e.target.value) || null })} className={`${input} mt-1.5 py-1.5`}>
                  {sections.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.title}
                    </option>
                  ))}
                </select>
              )}
              {b.action === 'comment' && <p className="mt-1 text-[11.5px] text-[#8A919C]">Shows only when the link allows comments.</p>}
            </div>
          ))}
          {v.settings.buttons.length < MAX_BUTTONS && (
            <button type="button" onClick={() => set({ buttons: [...v.settings.buttons, { id: `b${Date.now().toString(36)}`, label: DEFAULT_LABELS.link, action: 'link', url: null, sectionId: null }] })} className="inline-flex h-9 items-center rounded-full border border-dashed border-[#BFC5CD] px-3 text-[13px] font-semibold text-[#5A6270] hover:text-teton-ink">
              + Add a button
            </button>
          )}
        </div>
      </div>
      <div>
        <span className={lbl}>On their first visit</span>
        <div className="mt-2">
          <Seg
            label="On their first visit"
            value={v.settings.opens}
            onChange={(opens) => set({ opens })}
            options={[
              ['small', 'Small, in the corner'],
              ['open', 'Already open'],
            ]}
          />
        </div>
        <p className="mt-1.5 text-[12px] text-[#8A919C]">It never plays with sound until they tap it.</p>
      </div>
      <label className="block">
        <span className={lbl}>Shows on</span>
        <select value={v.settings.pageId ?? ''} onChange={(e) => set({ pageId: e.target.value || null })} className={`${input} mt-1`}>
          <option value="">Every page</option>
          {pages.map((p) => (
            <option key={p.id} value={p.id}>
              Only {p.name}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}
const swap = <T,>(a: T[], i: number, j: number) => {
  const n = [...a];
  [n[i], n[j]] = [n[j], n[i]];
  return n;
};

/** A section's 🎥 in its toolbar: record a video or audio note, or upload one. */
export function NoteTool({ s, title = s?.title ?? '', has, onPick, what = 'section', hint = 'The prospect plays it from a button beside Save.', more, size = 'h-9 w-9', align = 'right-0', label, labelCls }: { s?: RoomSection; title?: string; has: boolean; onPick: (m: NoteMode) => void; what?: string; hint?: string; more?: (close: () => void) => React.ReactNode; size?: string; align?: string; /** A worded button instead of the camera icon. */ label?: React.ReactNode; labelCls?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <span className="relative">
      {label ? (
        <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label={has ? `Change the note on ${title}` : `Add a video or audio note on ${title}`} className={labelCls}>
          {label}
        </button>
      ) : (
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label={has ? `Change the note on ${title}` : `Add a video or audio note on ${title}`} title={has ? 'Change the note' : 'Add a video or audio note'} className={`grid ${size} place-items-center rounded-lg transition-colors ${open ? 'bg-[#151517] text-white' : has ? 'text-[#1F5FB5] hover:bg-[#EEF4FD]' : 'text-[#5A6270] hover:bg-[#F4F1EB] hover:text-teton-ink'}`}>
        <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="3" y="6" width="13" height="12" rx="2" />
          <path d="M16 10l5-3v10l-5-3" />
        </svg>
      </button>
      )}
      <Pop open={open} onClose={() => setOpen(false)} label={`Add a note on this ${what}`} className={`${align} top-[calc(100%+6px)] w-[300px] text-left text-teton-ink`}>
        <b className="block text-[13.5px]">{has ? 'Replace the note' : `Add a note on this ${what}`}</b>
        <p className="text-[12px] text-[#8A919C]">{hint}</p>
        <div className="mt-2.5 grid grid-cols-4 gap-1.5 text-center text-[12px] font-semibold leading-tight">
          {NOTE_MODES.map(([m, i, t]) => (
            <button key={m} type="button" onClick={() => (setOpen(false), onPick(m))} className={`rounded-[12px] border px-1 py-3 transition-colors ${m === 'library' ? 'border-[#DCD5F5] bg-[#F7F5FE] text-[#5B4BC4] hover:border-[#B9ADEB]' : 'border-[#EFEBE4] bg-[#FDFCFA] hover:border-[#C9CDD3]'}`}>
              <span className="block text-[18px]" aria-hidden="true">
                {i}
              </span>
              {t}
            </button>
          ))}
        </div>
        <p className="mt-2.5 rounded-[10px] bg-[#F4F8FE] px-2.5 py-2 text-[12px] leading-snug text-[#2F4A6E]">Tip: share your screen while you record, and they see you walk through it.</p>
        {more?.(() => setOpen(false))}
      </Pop>
    </span>
  );
}

/** Under a section's title once it has a note: its title, Play, Re-record, Remove, and who played it. */
export function NoteBar({ v, play, onTitle, onRedo, onRemove, children, className = 'mb-4', button = false, lib }: { v: RoomVideo; play: () => void; onTitle: (t: string) => void; onRedo: () => void; onRemove: () => void; children?: React.ReactNode; className?: string; /** The title is the prospect's button text (page and agreement notes). */ button?: boolean; /** Library › Recordings: save this note to it, or swap it for another of its recordings. */ lib?: { api: VideoApi; vkey: VKey; onSwap: () => void } }) {
  const [saving, setSaving] = useState(false);
  const [meta, setMeta] = useState<SaveMeta>({ title: '', tags: [], shared: true });
  const [busy, setBusy] = useState(false);
  const { list } = useRecordings(saving);
  const fromLib = !!lib && v.libraryId != null;
  const openSave = () => (setMeta({ title: v.title, tags: [], shared: true }), setSaving(!saving));
  const save = () => {
    if (!lib) return;
    setBusy(true);
    void lib.api.toLibrary(lib.vkey, { ...meta, title: meta.title.trim() || v.title || (v.kind === 'audio' ? 'Audio note' : 'Video note') }).then((ok) => (setBusy(false), ok && setSaving(false)));
  };
  return (
    <div className={`${className} flex flex-wrap items-center gap-x-3 gap-y-2 rounded-[14px] border border-[#DCE7F8] bg-[#F4F8FE] px-3 py-2.5 text-left text-teton-ink [animation:fadeUp_.2s_ease-out] motion-reduce:[animation:none]`}>
      <span className="grid h-10 w-10 flex-none place-items-center rounded-full bg-white text-[16px]" aria-hidden="true">
        {v.kind === 'audio' ? '🎙' : '🎥'}
      </span>
      <span className="min-w-0 flex-1 basis-[200px]">
        {button && <span className="block text-[10.5px] font-extrabold uppercase tracking-[1.1px] text-[#5B6B82]">What the button says</span>}
        <input aria-label={button ? 'What the prospect’s button says' : 'The note’s title'} value={v.title} maxLength={80} onChange={(e) => onTitle(e.target.value)} placeholder={button ? walkthroughOf(v.by?.name) : v.kind === 'audio' ? 'Name this audio note' : 'Name this video note'} className={`w-full rounded-md px-1 -mx-1 text-[13.5px] font-semibold outline-none focus:bg-white ${button ? 'bg-white/70 ring-1 ring-[#C9D6EA] focus:ring-[#3F8CEA]' : 'bg-transparent hover:bg-white'}`} />
        <span className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[12px] text-[#5A6270]">
          {v.kind === 'audio' ? 'Audio' : 'Video'} note · {clock(v.seconds)}
          {fromLib ? (
            <span className="rounded-full bg-[#EEEBFB] px-2 py-0.5 text-[11px] font-bold text-[#5B4BC4]">
              📚 From the library · in {v.libraryRooms ?? 1} {v.libraryRooms === 1 ? 'room' : 'rooms'}
            </span>
          ) : (
            <> · recorded {recordedOn(v.updatedAt)}</>
          )}
        </span>
      </span>
      <span className="flex flex-wrap items-center gap-1.5">
        <button type="button" onClick={play} className={`${sec} min-h-[34px] px-2.5 text-[12.5px]`}>
          ▶ Play
        </button>
        {fromLib ? (
          <button type="button" onClick={lib!.onSwap} className={`${sec} min-h-[34px] px-2.5 text-[12.5px]`} title="Use a different recording from the library">
            Swap
          </button>
        ) : (
          lib?.api.canLibrary && (
            <button type="button" onClick={openSave} aria-expanded={saving} className={`${sec} min-h-[34px] px-2.5 text-[12.5px] ${saving ? '!border-[#5B4BC4] !bg-[#F7F5FE]' : '!border-[#D5CCF3]'} !text-[#5B4BC4]`}>
              📚 Save to library
            </button>
          )
        )}
        <button type="button" onClick={onRedo} className={`${sec} min-h-[34px] px-2.5 text-[12.5px]`} title={fromLib ? 'Record your own for this room (the library’s stays as it is)' : undefined}>
          {fromLib ? 'Record my own' : 'Re-record'}
        </button>
        <button type="button" onClick={onRemove} className={`${btn} min-h-[34px] px-2 text-[12.5px] text-[#B4463B] hover:bg-[#FDF0EE]`}>
          Remove
        </button>
      </span>
      {children}
      {lib && !fromLib && (
        <Collapse open={saving} className="w-full">
          <div className="mt-1 rounded-[12px] bg-white/70 p-3">
            <SaveFields meta={meta} onChange={setMeta} suggestions={tagsOf(list)} placeholder={v.title || 'e.g. What installation week looks like'} />
            <p className="mt-2 text-[12px] leading-snug text-[#5B6B82]">Saves a copy to Library › Recordings, ready to use in any deal room. This note stays as it is.</p>
            <div className="mt-2.5 flex gap-2">
              <button type="button" disabled={busy} onClick={save} className={`${pri} min-h-[36px] text-[13px]`}>
                {busy ? 'Saving…' : 'Save to library'}
              </button>
              <button type="button" onClick={() => setSaving(false)} className={`${sec} min-h-[36px] text-[13px]`}>
                Cancel
              </button>
            </div>
          </div>
        </Collapse>
      )}
      <span className="w-full">
        <PlaysLine plays={v.plays} seconds={v.seconds} />
      </span>
    </div>
  );
}

/** How a note starts: recorded (video or audio), uploaded, or a recording from the library. */
export type NoteMode = 'video' | 'audio' | 'upload' | 'library';
export const NOTE_MODES: ReadonlyArray<readonly [NoteMode, string, string]> = [
  ['video', '🎥', 'Record video'],
  ['audio', '🎙', 'Record audio'],
  ['upload', '⬆', 'Upload'],
  ['library', '📚', 'From library'],
];
/** A drawer's name for a note being made: "Video note", "Audio note", "A note from the library", "A note". */
export const noteDrawerWord = (m: NoteMode) => (m === 'audio' ? 'Audio note' : m === 'video' ? 'Video note' : m === 'library' ? 'A note from the library' : 'A note');

/** "Dec 18" (a SQLite UTC time). */
export const recordedOn = (at: string) => new Date(at.replace(' ', 'T') + (at.endsWith('Z') ? '' : 'Z')).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

/** Recording (or uploading) a note, in a drawer. With `button`, the rep also writes the prospect's button text. */
export function NoteRecorder({ mode, api, sectionId, onDone, extra, button = false }: { mode: NoteMode; api: VideoApi; sectionId: VKey; onDone: () => void; extra?: { internal?: boolean }; button?: boolean }) {
  const cur = api.videos.find((v) => isKey(v, sectionId)) ?? null;
  const [title, setTitle] = useState(cur?.title ?? '');
  const [lib, setLib] = useState<SaveMeta & { on: boolean }>({ on: false, title: '', tags: [], shared: true });
  const busy = api.busy === busyKey(sectionId);
  // Then, with "Also save to the library" on, a copy goes to Library › Recordings (named, else after the note).
  const toLib = (ok: boolean) => (ok && lib.on ? api.toLibrary(sectionId, { ...lib, title: lib.title.trim() || title.trim() || `${mode === 'audio' ? 'Audio' : 'Video'} note · ${recordedOn(new Date().toISOString())}` }) : ok);
  const save = (f: File, s: number) => void api.attach(sectionId, f, s, { ...extra, ...(button ? { title: title.trim() } : {}) }).then(toLib).then((ok) => ok && onDone());
  if (mode === 'library')
    return (
      <div className="p-5 pb-0">
        <RecordingPicker videoOnly={sectionId == null} busy={busy} onUse={(r) => void api.fromLibrary(sectionId, r.id, extra).then((ok) => ok && onDone())} where={button ? 'Its name becomes the prospect’s button text; change it after.' : undefined} />
      </div>
    );
  const also = api.canLibrary && <AlsoSave value={lib} onChange={setLib} />;
  const fallback = walkthroughOf(api.me ?? cur?.by?.name);
  const initials = (api.me ?? cur?.by?.name ?? 'T')
    .split(/\s+/)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
  const field = button && (
    <div className="space-y-3">
      <label className="block">
        <span className="block text-[13px] font-semibold">What the button says</span>
        <input value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} placeholder={fallback} className={`${input} mt-1`} />
        <span className="mt-1 block text-[12px] text-[#8A919C]">Optional. Left empty: “{fallback}”.</span>
      </label>
      <div className="rounded-[12px] bg-white p-3 ring-1 ring-[#EFEBE4]">
        <span className={lbl}>The prospect sees</span>
        <span className="mt-1.5 inline-flex min-h-[40px] max-w-full items-center gap-2 rounded-full border border-[#D5D9DE] bg-white py-1 pl-1 pr-3.5 text-[13px] font-semibold text-[#2E3440] shadow-sm">
          <span className="grid h-[30px] w-[30px] flex-none place-items-center rounded-full bg-[#DCE7F7] text-[11px] font-bold text-[#2F5E9E]">{initials}</span>
          <span className="truncate">
            {mode === 'audio' ? 'Listen' : 'Watch'} · {title.trim() || fallback}
          </span>
        </span>
      </div>
    </div>
  );
  return (
    <div className="space-y-4 p-5">
      {mode === 'upload' ? (
        <>
          {field}
          {also}
          <UploadPick audioToo busy={busy} onFile={(f) => void mediaSeconds(f).then((s) => save(f, s))} />
        </>
      ) : (
        <Recorder key={mode} audio={mode === 'audio'} max={MAX_NOTE_SECONDS} busy={busy} onDone={(f, s) => save(f, s)} review={field || also ? <div className="space-y-3">{field}{also}</div> : undefined} />
      )}
    </div>
  );
}
