'use client';

/**
 * The rep's side of the room video and section notes: recording in the browser (camera, screen or microphone),
 * uploading a file or using a deal video, and the settings: the room video's title, buttons and where it shows; a
 * note's title, Play, Re-record and Remove, and who played each.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { isRoomVideo, ACTION_NAMES, DEFAULT_LABELS, MAX_BUTTONS, MAX_NOTE_SECONDS, MAX_ROOM_SECONDS, clock, playedWords, type RoomVideo, type VideoAction, type VideoButton, type VideoPlay, type VideoSettings } from '@/lib/resources/roomVideo';
import { uploadTo } from '@/lib/resources/upload';
import { SegGroup } from '@/components/form/SegGroup';
import type { Resource } from '@/lib/resources/model';
import type { RoomPage, RoomSection } from '@/lib/resources/site';
import { Pop } from './parts';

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
  remove: (key: VKey) => Promise<void>;
  fileUrl: (v: RoomVideo) => string;
  busy: string | null;
}

/** What's being saved (the room video's drawer and each note show it). */
export const busyKey = (k: VKey) => (k == null ? 'room' : typeof k === 'string' ? k : `s${k}`);

/** The deal's videos, saved as they change. */
export function useVideoApi(quoteId: number, fail: (e: Error) => void): VideoApi {
  const base = `/api/quotes/${quoteId}/resources/videos`;
  const [videos, setVideos] = useState<RoomVideo[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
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
      .then((j: { videos?: RoomVideo[] }) => j.videos && setVideos(j.videos))
      .catch(() => undefined);
  }, [base]);
  return {
    videos,
    busy,
    fileUrl: (v) => `/api/quotes/${quoteId}/resources/files/${v.fileId}`,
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
  const all = audio ? ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'] : ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'];
  return typeof MediaRecorder === 'undefined' ? '' : all.find((t) => MediaRecorder.isTypeSupported(t)) ?? '';
};

/** Records from the camera (or the screen, with the microphone) or the microphone alone, then lets you keep it or try again. */
export function Recorder({ audio, max, onDone, busy }: { audio: boolean; max: number; onDone: (f: File, seconds: number) => void; busy?: boolean }) {
  const live = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const rec = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const started = useRef(0);
  const [state, setState] = useState<'asking' | 'ready' | 'recording' | 'review' | 'error'>('asking');
  const [error, setError] = useState('');
  const [screen, setScreen] = useState(false);
  const [secs, setSecs] = useState(0);
  const [take, setTake] = useState<{ url: string; file: File; seconds: number } | null>(null);
  const stop = () => stream.current?.getTracks().forEach((t) => t.stop());
  const open = useCallback(
    async (useScreen: boolean) => {
      stop();
      setState('asking');
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error('This browser can’t record here. Upload a file instead.');
        const mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true }, video: audio || useScreen ? false : { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' } });
        let s = mic;
        if (useScreen) {
          const scr = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
          s = new MediaStream([...scr.getVideoTracks(), ...mic.getAudioTracks()]);
          // Stopping the share from the browser's bar ends the recording.
          scr.getVideoTracks()[0]?.addEventListener('ended', () => rec.current?.state === 'recording' && rec.current.stop());
        }
        stream.current = s;
        if (live.current && !audio) {
          live.current.srcObject = s;
          void live.current.play().catch(() => undefined);
        }
        setState('ready');
      } catch (e) {
        const m = (e as Error).name === 'NotAllowedError' ? `Allow the ${audio ? 'microphone' : useScreen ? 'screen and microphone' : 'camera and microphone'} in your browser to record, or upload a file instead.` : (e as Error).message || 'Couldn’t start recording';
        setError(m);
        setState('error');
      }
    },
    [audio],
  );
  useEffect(() => {
    void open(false);
    return () => {
      stop();
      if (rec.current?.state === 'recording') rec.current.stop();
    };
  }, [open]);
  useEffect(() => {
    if (state !== 'recording') return;
    const t = setInterval(() => {
      const n = (Date.now() - started.current) / 1000;
      setSecs(n);
      if (n >= max) rec.current?.stop();
    }, 250);
    return () => clearInterval(t);
  }, [state, max]);
  const start = () => {
    if (!stream.current) return;
    const type = pickType(audio);
    const r = new MediaRecorder(stream.current, type ? { mimeType: type } : undefined);
    chunks.current = [];
    r.ondataavailable = (e) => e.data.size && chunks.current.push(e.data);
    r.onstop = () => {
      const base = (r.mimeType || type || (audio ? 'audio/webm' : 'video/webm')).split(';')[0];
      const blob = new Blob(chunks.current, { type: base });
      const seconds = Math.min(max, (Date.now() - started.current) / 1000);
      const ext = base.endsWith('mp4') ? (audio ? 'm4a' : 'mp4') : 'webm';
      const file = new File([blob], `${audio ? 'audio' : 'video'}-note-${new Date().toISOString().slice(0, 10)}.${ext}`, { type: base });
      setTake({ url: URL.createObjectURL(blob), file, seconds });
      setState('review');
      stop();
    };
    rec.current = r;
    started.current = Date.now();
    setSecs(0);
    r.start(1000);
    setState('recording');
  };
  const again = () => {
    if (take) URL.revokeObjectURL(take.url);
    setTake(null);
    void open(screen);
  };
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
        ) : (
          <video ref={live} muted playsInline className={`aspect-video w-full bg-black object-cover ${screen ? 'object-contain' : '-scale-x-100'}`} />
        )}
        {state === 'recording' && (
          <span className="absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-full bg-[#E2665A] px-2.5 py-1 text-[12px] font-bold tabular-nums text-white">
            <i className="h-2 w-2 rounded-full bg-white motion-safe:animate-pulse" />
            REC {clock(secs)}
          </span>
        )}
        {state !== 'review' && <span className="absolute right-3 top-3 rounded-full bg-black/45 px-2.5 py-1 text-[11.5px] text-white">{clock(max)} max</span>}
        {(state === 'asking' || state === 'error') && (
          <p className="absolute inset-0 grid place-items-center p-5 text-center text-[13.5px] leading-snug text-white/85">{state === 'asking' ? `Asking for your ${audio ? 'microphone' : screen ? 'screen' : 'camera'}…` : error}</p>
        )}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {state === 'ready' && (
          <button type="button" onClick={start} className={`${btn} bg-[#E2665A] text-white hover:bg-[#D3584C]`}>
            <i className="h-2.5 w-2.5 rounded-full bg-white" /> Start recording
          </button>
        )}
        {state === 'recording' && (
          <button type="button" onClick={() => rec.current?.stop()} className={pri}>
            <i className="h-2.5 w-2.5 rounded-[2px] bg-white" /> Stop · {clock(secs)}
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
          <button type="button" onClick={() => void open(screen)} className={sec}>
            Try again
          </button>
        )}
        {!audio && (state === 'ready' || state === 'error') && typeof navigator !== 'undefined' && !!navigator.mediaDevices && 'getDisplayMedia' in navigator.mediaDevices && (
          <button type="button" onClick={() => (setScreen(!screen), void open(!screen))} className={`${sec} max-sm:hidden`} aria-pressed={screen}>
            {screen ? '🎥 Use the camera' : '🖥 Share your screen'}
          </button>
        )}
      </div>
      <p className="mt-2 text-[12px] leading-snug text-[#8A919C]">{audio ? 'Your microphone records until you stop.' : screen ? 'Your screen and voice: walk them through the room or the proposal.' : 'On a phone this uses the front camera.'} Nothing is kept until you choose “Use this”.</p>
    </div>
  );
}

/** Pick a file from the computer or phone (videos, or audio for notes). */
function UploadPick({ audioToo, busy, onFile }: { audioToo: boolean; busy: boolean; onFile: (f: File) => void }) {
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
export function NoteTool({ s, title = s?.title ?? '', has, onPick, what = 'section', hint = 'The prospect plays it from a button beside Save.', more, size = 'h-9 w-9', align = 'right-0' }: { s?: RoomSection; title?: string; has: boolean; onPick: (m: 'video' | 'audio' | 'upload') => void; what?: string; hint?: string; more?: (close: () => void) => React.ReactNode; size?: string; align?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <span className="relative">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label={has ? `Change the note on ${title}` : `Add a video or audio note on ${title}`} title={has ? 'Change the note' : 'Add a video or audio note'} className={`grid ${size} place-items-center rounded-lg transition-colors ${open ? 'bg-[#151517] text-white' : has ? 'text-[#1F5FB5] hover:bg-[#EEF4FD]' : 'text-[#5A6270] hover:bg-[#F4F1EB] hover:text-teton-ink'}`}>
        <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="3" y="6" width="13" height="12" rx="2" />
          <path d="M16 10l5-3v10l-5-3" />
        </svg>
      </button>
      <Pop open={open} onClose={() => setOpen(false)} label={`Add a note on this ${what}`} className={`${align} top-[calc(100%+6px)] w-[300px] text-left text-teton-ink`}>
        <b className="block text-[13.5px]">{has ? 'Replace the note' : `Add a note on this ${what}`}</b>
        <p className="text-[12px] text-[#8A919C]">{hint}</p>
        <div className="mt-2.5 grid grid-cols-3 gap-2 text-center text-[12.5px] font-semibold">
          {(
            [
              ['video', '🎥', 'Record video'],
              ['audio', '🎙', 'Record audio'],
              ['upload', '⬆', 'Upload'],
            ] as const
          ).map(([m, i, t]) => (
            <button key={m} type="button" onClick={() => (setOpen(false), onPick(m))} className="rounded-[12px] border border-[#EFEBE4] bg-[#FDFCFA] px-1.5 py-3 transition-colors hover:border-[#C9CDD3]">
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
export function NoteBar({ v, play, onTitle, onRedo, onRemove, children, className = 'mb-4' }: { v: RoomVideo; play: () => void; onTitle: (t: string) => void; onRedo: () => void; onRemove: () => void; children?: React.ReactNode; className?: string }) {
  return (
    <div className={`${className} flex flex-wrap items-center gap-x-3 gap-y-2 rounded-[14px] border border-[#DCE7F8] bg-[#F4F8FE] px-3 py-2.5 text-left text-teton-ink [animation:fadeUp_.2s_ease-out] motion-reduce:[animation:none]`}>
      <span className="grid h-10 w-10 flex-none place-items-center rounded-full bg-white text-[16px]" aria-hidden="true">
        {v.kind === 'audio' ? '🎙' : '🎥'}
      </span>
      <span className="min-w-0 flex-1 basis-[200px]">
        <input aria-label="The note’s title" value={v.title} maxLength={80} onChange={(e) => onTitle(e.target.value)} placeholder={v.kind === 'audio' ? 'Name this audio note' : 'Name this video note'} className="w-full rounded-md bg-transparent px-1 -mx-1 text-[13.5px] font-semibold outline-none hover:bg-white focus:bg-white" />
        <span className="block text-[12px] text-[#5A6270]">
          {v.kind === 'audio' ? 'Audio' : 'Video'} note · {clock(v.seconds)} · recorded {recordedOn(v.updatedAt)}
        </span>
      </span>
      <span className="flex items-center gap-1.5">
        <button type="button" onClick={play} className={`${sec} min-h-[34px] px-2.5 text-[12.5px]`}>
          ▶ Play
        </button>
        <button type="button" onClick={onRedo} className={`${sec} min-h-[34px] px-2.5 text-[12.5px]`}>
          Re-record
        </button>
        <button type="button" onClick={onRemove} className={`${btn} min-h-[34px] px-2 text-[12.5px] text-[#B4463B] hover:bg-[#FDF0EE]`}>
          Remove
        </button>
      </span>
      {children}
      <span className="w-full">
        <PlaysLine plays={v.plays} seconds={v.seconds} />
      </span>
    </div>
  );
}

/** "Dec 18" (a SQLite UTC time). */
export const recordedOn = (at: string) => new Date(at.replace(' ', 'T') + (at.endsWith('Z') ? '' : 'Z')).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

/** Recording (or uploading) a section's note, in a drawer. */
export function NoteRecorder({ mode, api, sectionId, onDone, extra }: { mode: 'video' | 'audio' | 'upload'; api: VideoApi; sectionId: VKey; onDone: () => void; extra?: { internal?: boolean } }) {
  const busy = api.busy === busyKey(sectionId);
  const save = (f: File, s: number) => void api.attach(sectionId, f, s, extra).then((ok) => ok && onDone());
  return (
    <div className="space-y-4 p-5">
      {mode === 'upload' ? (
        <UploadPick audioToo busy={busy} onFile={(f) => void mediaSeconds(f).then((s) => save(f, s))} />
      ) : (
        <Recorder key={mode} audio={mode === 'audio'} max={MAX_NOTE_SECONDS} busy={busy} onDone={(f, s) => save(f, s)} />
      )}
    </div>
  );
}
