'use client';

/**
 * Library › Recordings: video and audio notes saved from deal rooms (or recorded here), ready to use as a note in any
 * room. Each shows who made it, its tags, how many rooms use it and how it plays across them. Whoever saved one (or an
 * admin, for a shared one) can rename it, retag it, choose who can use it, replace it everywhere, or delete it.
 */
import { useEffect, useState } from 'react';
import { SegGroup } from '@/components/form/SegGroup';
import { Collapse } from '@/components/form/fields';
import { Recorder, UploadPick, mediaSeconds } from '@/components/resources/site/VideoEditor';
import { RecThumb, SaveFields, recordingUrl, tagsOf, useRecordings, type SaveMeta } from '@/components/resources/site/RecordingLibrary';
import { uploadTo } from '@/lib/resources/upload';
import { MAX_NOTE_SECONDS, clock, type LibraryRecording } from '@/lib/resources/roomVideo';
import { Modal, btn, dark } from './LibraryParts';

const day = (s: string) => new Date(`${s.replace(' ', 'T')}Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
async function call<T>(url: string, method: string, body?: unknown): Promise<T> {
  const r = await fetch(url, { method, headers: body ? { 'content-type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined });
  const j = (await r.json().catch(() => ({}))) as T & { error?: string };
  if (!r.ok) throw new Error(j.error ?? 'Something went wrong');
  return j;
}
/** Uploads a take or file to the library's store; its id. */
const upload = (f: File) => uploadTo<{ id: number }>('/api/library/recordings/upload', f).then((x) => x.id);
const pill = (on: boolean) => `relative z-[1] min-h-[34px] rounded-[8px] px-3 text-[12.5px] font-semibold capitalize transition-colors duration-200 ${on ? 'text-teton-ink' : 'text-[#5A6270]'}`;

export function Recordings() {
  const { list, setList, canAdd, me, error, reload } = useRecordings();
  const [q, setQ] = useState('');
  const [kind, setKind] = useState<'all' | 'video' | 'audio'>('all');
  const [who, setWho] = useState<'anyone' | 'mine'>('anyone');
  const [open, setOpen] = useState<number | null>(null);
  const [adding, setAdding] = useState(false);
  const shown = (list ?? []).filter((r) => (kind === 'all' || r.kind === kind) && (who === 'anyone' || (me != null && r.ownerId === me)) && (!q.trim() || [r.title, r.ownerName ?? '', ...r.tags].join(' ').toLowerCase().includes(q.trim().toLowerCase())));
  const cur = (list ?? []).find((r) => r.id === open) ?? null;
  const put = (r: LibraryRecording) => setList((l) => (l ?? []).map((x) => (x.id === r.id ? r : x)));
  return (
    <div>
      <h1 className="text-2xl font-semibold">
        Recordings {list && <span className="text-[14px] font-medium text-teton-ui-gray">· {list.length}</span>}
      </h1>
      <p className="mt-1 mb-4 text-sm text-teton-ui-gray">Video and audio notes saved from deal rooms. Put one on a section, page, agreement round or the calculator with “From library”; each room gets its own copy, and its plays count there.</p>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search recordings" aria-label="Search recordings" className="min-h-[40px] min-w-0 flex-1 basis-[220px] rounded-[10px] border border-[#E1DDD5] bg-white px-3 text-[13.5px] outline-none focus:border-[#3F8CEA]" />
        <SegGroup role="radiogroup" label="Kind" thumbClass="bg-white rounded-[8px] shadow-sm" className="relative inline-flex gap-0.5 rounded-[10px] bg-[#EEEAE2] p-0.5">
          {(['all', 'video', 'audio'] as const).map((k) => (
            <button key={k} type="button" role="radio" aria-checked={kind === k} onClick={() => setKind(k)} className={pill(kind === k)}>
              {k}
            </button>
          ))}
        </SegGroup>
        <SegGroup role="radiogroup" label="Whose" thumbClass="bg-white rounded-[8px] shadow-sm" className="relative inline-flex gap-0.5 rounded-[10px] bg-[#EEEAE2] p-0.5">
          {(['anyone', 'mine'] as const).map((k) => (
            <button key={k} type="button" role="radio" aria-checked={who === k} onClick={() => setWho(k)} className={pill(who === k)}>
              {k === 'anyone' ? 'Anyone' : 'Mine'}
            </button>
          ))}
        </SegGroup>
        {canAdd && (
          <button type="button" className={`${dark} min-h-[40px] gap-1.5`} onClick={() => setAdding(true)}>
            <span className="h-2.5 w-2.5 rounded-full bg-[#E2665A]" aria-hidden="true" /> Record new
          </button>
        )}
      </div>
      {error && (
        <p className="mb-3 text-[13px] text-[#B4442C]" role="alert">
          {error}
        </p>
      )}
      {!list ? (
        <p className="text-sm text-teton-ui-gray">Loading…</p>
      ) : !shown.length ? (
        <div className="rounded-2xl border border-[#E7E2D9] bg-white px-6 py-12 text-center">
          <p className="text-[15px] font-semibold">{list.length ? 'Nothing matches' : 'No recordings yet'}</p>
          <p className="mx-auto mt-1 max-w-[440px] text-[13px] text-teton-ui-gray">{list.length ? 'Try another search or filter.' : 'After recording a note in a deal room, turn on “Also save to the library”, or use “Save to library” on a note you already have. Or record one here.'}</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {shown.map((r) => (
            <button key={r.id} type="button" onClick={() => setOpen(r.id)} className="min-w-0 rounded-[16px] border border-[#EFEBE4] bg-white p-2.5 text-left transition-[border-color,box-shadow] duration-200 hover:border-[#C9CDD3] hover:shadow-sm">
              <RecThumb r={r} />
              <span className="block px-1 pt-2">
                <b className="block text-[14px] leading-snug">{r.title}</b>
                <span className="mt-0.5 block text-[12px] text-[#8A919C]">
                  {r.ownerName ?? 'Someone'} · {r.lastUsed ? `last used ${day(r.lastUsed)}` : `saved ${day(r.updatedAt)}`}
                </span>
                <span className="mt-2 flex flex-wrap items-center gap-1.5">
                  {r.tags.map((t) => (
                    <span key={t} className="rounded-full bg-[#F4F1EB] px-2 py-0.5 text-[11px] font-semibold text-[#4A515C]">
                      {t}
                    </span>
                  ))}
                  <span className="ml-auto text-[11.5px] font-semibold text-[#5B4BC4]">
                    in {r.rooms} {r.rooms === 1 ? 'room' : 'rooms'}
                  </span>
                </span>
                <span className="mt-2 flex items-center gap-3 border-t border-[#F3F0EA] pt-2 text-[11.5px] text-[#5A6270]">
                  <span>
                    ▶ {r.plays} {r.plays === 1 ? 'play' : 'plays'}
                  </span>
                  {r.watched != null && <span>{r.watched}% {r.kind === 'audio' ? 'listened' : 'watched'}</span>}
                  {!r.shared && <span className="ml-auto rounded-full bg-[#F4F1EB] px-2 py-0.5 font-semibold">Just you</span>}
                </span>
              </span>
            </button>
          ))}
        </div>
      )}
      <RecordingDialog r={cur} tags={tagsOf(list)} onClose={() => setOpen(null)} onSaved={put} onGone={(id) => (setOpen(null), setList((l) => (l ?? []).filter((x) => x.id !== id)))} />
      <NewRecording open={adding} tags={tagsOf(list)} onClose={() => setAdding(false)} onDone={() => (setAdding(false), void reload())} />
    </div>
  );
}

/** One recording: play it; its name, tags and who can use it; replace it everywhere; delete it. */
function RecordingDialog({ r, tags, onClose, onSaved, onGone }: { r: LibraryRecording | null; tags: string[]; onClose: () => void; onSaved: (r: LibraryRecording) => void; onGone: (id: number) => void }) {
  const [meta, setMeta] = useState<SaveMeta>({ title: '', tags: [], shared: true });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [step, setStep] = useState<null | 'replace' | 'delete'>(null);
  const [mode, setMode] = useState<'video' | 'audio' | 'upload'>('video');
  const id = r?.id ?? null;
  useEffect(() => {
    if (r) (setMeta({ title: r.title, tags: r.tags, shared: r.shared }), setStep(null), setErr(null), setMode(r.kind === 'audio' ? 'audio' : 'video'));
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!r) return <Modal open={false} onClose={onClose} label="Recording">{null}</Modal>;
  const changed = meta.title.trim() !== r.title || meta.shared !== r.shared || meta.tags.join('\n') !== r.tags.join('\n');
  const run = async (f: () => Promise<void>) => {
    setBusy(true);
    setErr(null);
    try {
      await f();
    } catch (e) {
      setErr((e as Error).message);
    }
    setBusy(false);
  };
  const save = () => run(async () => onSaved((await call<{ recording: LibraryRecording }>(`/api/library/recordings/${r.id}`, 'PATCH', { ...meta, title: meta.title.trim() })).recording));
  const replace = (f: File, seconds: number) => run(async () => (onSaved((await call<{ recording: LibraryRecording }>(`/api/library/recordings/${r.id}/file`, 'PUT', { fileId: await upload(f), seconds })).recording), setStep(null)));
  const remove = () => run(async () => (await call(`/api/library/recordings/${r.id}`, 'DELETE'), onGone(r.id)));
  const rooms = `${r.rooms} ${r.rooms === 1 ? 'room' : 'rooms'}`;
  return (
    <Modal open onClose={onClose} label={r.title}>
      <div className="flex items-start gap-3 border-b border-[#F0EDE7] px-5 pb-3 pt-5">
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-bold uppercase tracking-[.1em] text-[#8A919C]">
            {r.kind === 'audio' ? 'Audio' : 'Video'} · {clock(r.seconds)} · {r.ownerName ?? 'Someone'}
          </p>
          <h2 className="text-[17px] font-bold leading-snug">{r.title}</h2>
        </div>
        <button type="button" onClick={onClose} aria-label="Close" className="grid h-9 w-9 flex-none place-items-center rounded-full bg-[#F4F1EB] hover:bg-[#ECE8E0]">
          ✕
        </button>
      </div>
      <div className="flex-1 overflow-y-auto px-5 py-4">
        {r.kind === 'audio' ? (
          // eslint-disable-next-line jsx-a11y/media-has-caption
          <audio key={`${r.id}-${r.updatedAt}`} src={`${recordingUrl(r.id)}?v=${encodeURIComponent(r.updatedAt)}`} controls className="w-full" />
        ) : (
          // eslint-disable-next-line jsx-a11y/media-has-caption
          <video key={`${r.id}-${r.updatedAt}`} src={`${recordingUrl(r.id)}?v=${encodeURIComponent(r.updatedAt)}`} controls playsInline className="max-h-[280px] w-full rounded-[12px] bg-black" />
        )}
        <div className="mt-3 grid grid-cols-3 gap-2 text-center">
          {(
            [
              [rooms, 'use it'],
              [`${r.plays}`, r.plays === 1 ? 'play' : 'plays'],
              [r.watched == null ? '—' : `${r.watched}%`, r.kind === 'audio' ? 'listened' : 'watched'],
            ] as const
          ).map(([a, b]) => (
            <div key={b} className="rounded-[12px] bg-[#F7F5F1] px-2 py-2">
              <b className="block text-[15px]">{a}</b>
              <span className="text-[11.5px] text-[#6B7380]">{b}</span>
            </div>
          ))}
        </div>
        {r.canEdit ? (
          <>
            <div className="mt-4">
              <SaveFields meta={meta} onChange={setMeta} suggestions={tags} />
              {r.rooms > 0 && meta.title.trim() !== r.title && <p className="mt-2 text-[12px] text-[#5B6B82]">Renaming it renames the note in the {rooms} that use it (unless a room gave it its own name).</p>}
            </div>
            <div className="mt-4 flex flex-wrap gap-2 border-t border-[#F0EDE7] pt-3">
              <button type="button" className={btn} aria-expanded={step === 'replace'} onClick={() => setStep(step === 'replace' ? null : 'replace')}>
                Replace…
              </button>
              <button type="button" className={`${btn} !text-[#B4442C]`} aria-expanded={step === 'delete'} onClick={() => setStep(step === 'delete' ? null : 'delete')}>
                Delete…
              </button>
            </div>
            <Collapse open={step === 'replace'}>
              <div className="mt-3 space-y-3 rounded-[14px] border border-[#EFEBE4] bg-[#FDFCFA] p-3">
                <p className="text-[12.5px] text-[#4A515C]">{r.rooms ? `The new one replaces it in the ${rooms} that use it, and their plays start over.` : 'No room uses it yet.'}</p>
                <SegGroup label="How" thumbClass="bg-white rounded-[8px] shadow-sm" className="relative inline-flex gap-0.5 rounded-[10px] bg-[#F1EEE8] p-[3px]">
                  {(['video', 'audio', 'upload'] as const).map((m) => (
                    <button key={m} type="button" role="radio" aria-checked={mode === m} onClick={() => setMode(m)} className={pill(mode === m)}>
                      {m === 'video' ? 'Record video' : m === 'audio' ? 'Record audio' : 'Upload'}
                    </button>
                  ))}
                </SegGroup>
                {step === 'replace' && (mode === 'upload' ? <UploadPick audioToo busy={busy} onFile={(f) => void mediaSeconds(f).then((s) => replace(f, s))} /> : <Recorder key={mode} audio={mode === 'audio'} max={MAX_NOTE_SECONDS} busy={busy} onDone={(f, s) => void replace(f, s)} />)}
              </div>
            </Collapse>
            <Collapse open={step === 'delete'}>
              <div className="mt-3 rounded-[14px] border border-[#F3D6CF] bg-[#FDF5F3] p-3">
                <p className="text-[12.5px] text-[#4A515C]">It leaves the library{r.rooms ? `; the ${rooms} that use it keep their own copy` : ''}.</p>
                <button type="button" disabled={busy} onClick={() => void remove()} className="mt-2 min-h-[36px] rounded-[9px] bg-[#B4442C] px-3 text-[12.5px] font-semibold text-white disabled:opacity-50">
                  Delete it
                </button>
              </div>
            </Collapse>
          </>
        ) : (
          <p className="mt-4 text-[12.5px] text-teton-ui-gray">
            {r.tags.length ? `Tags: ${r.tags.join(', ')}. ` : ''}Only {r.ownerName ?? 'whoever saved it'} (or an admin) can change it.
          </p>
        )}
        {err && (
          <p role="alert" className="mt-3 text-[12.5px] text-[#B4442C]">
            {err}
          </p>
        )}
      </div>
      {r.canEdit && (
        <div className="flex justify-end gap-2 border-t border-[#F0EDE7] px-5 py-3.5 pb-[max(14px,env(safe-area-inset-bottom))]">
          <button type="button" className={btn} onClick={onClose}>
            Close
          </button>
          <button type="button" className={dark} disabled={busy || !changed || !meta.title.trim()} onClick={() => void save()}>
            {busy ? 'Saving…' : 'Save'}
          </button>
        </div>
      )}
    </Modal>
  );
}

/** Record (or upload) one straight into the library. */
function NewRecording({ open, tags, onClose, onDone }: { open: boolean; tags: string[]; onClose: () => void; onDone: () => void }) {
  const [mode, setMode] = useState<'video' | 'audio' | 'upload'>('video');
  const [meta, setMeta] = useState<SaveMeta>({ title: '', tags: [], shared: true });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (open) (setMeta({ title: '', tags: [], shared: true }), setErr(null), setBusy(false));
  }, [open]);
  const save = async (f: File, seconds: number) => {
    if (!meta.title.trim()) return setErr('Give it a name first.');
    setBusy(true);
    setErr(null);
    try {
      await call('/api/library/recordings', 'POST', { fileId: await upload(f), seconds, ...meta, title: meta.title.trim() });
      onDone();
    } catch (e) {
      setErr((e as Error).message);
    }
    setBusy(false);
  };
  return (
    <Modal open={open} onClose={onClose} label="Record a new recording">
      <div className="flex items-start gap-3 border-b border-[#F0EDE7] px-5 pb-3 pt-5">
        <div className="min-w-0 flex-1">
          <h2 className="text-[17px] font-bold">Record for the library</h2>
          <p className="text-[12.5px] text-teton-ui-gray">Ready to use as a note in any deal room. Up to {Math.round(MAX_NOTE_SECONDS / 60)} minutes.</p>
        </div>
        <button type="button" onClick={onClose} aria-label="Close" className="grid h-9 w-9 flex-none place-items-center rounded-full bg-[#F4F1EB] hover:bg-[#ECE8E0]">
          ✕
        </button>
      </div>
      <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
        <div className="rounded-[14px] border border-[#DCE7F8] bg-[#F4F8FE] p-3">
          <SaveFields meta={meta} onChange={setMeta} suggestions={tags} />
        </div>
        <SegGroup label="How" thumbClass="bg-white rounded-[8px] shadow-sm" className="relative inline-flex gap-0.5 rounded-[10px] bg-[#F1EEE8] p-[3px]">
          {(['video', 'audio', 'upload'] as const).map((m) => (
            <button key={m} type="button" role="radio" aria-checked={mode === m} onClick={() => setMode(m)} className={pill(mode === m)}>
              {m === 'video' ? 'Record video' : m === 'audio' ? 'Record audio' : 'Upload'}
            </button>
          ))}
        </SegGroup>
        {open && (mode === 'upload' ? <UploadPick audioToo busy={busy} onFile={(f) => void mediaSeconds(f).then((s) => save(f, s))} /> : <Recorder key={mode} audio={mode === 'audio'} max={MAX_NOTE_SECONDS} busy={busy} onDone={(f, s) => void save(f, s)} />)}
        {err && (
          <p role="alert" className="text-[12.5px] text-[#B4442C]">
            {err}
          </p>
        )}
      </div>
    </Modal>
  );
}
