'use client';

/**
 * Recordings in the library, on the rep's side: "Also save to the library" (a name, tags and who can use it), and the
 * "From library" picker that puts a saved recording on a section, page, round or the calculator.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { SegGroup } from '@/components/form/SegGroup';
import { Collapse } from '@/components/form/fields';
import { MAX_RECORDING_TAGS, clock, type LibraryRecording } from '@/lib/resources/roomVideo';

const btn = 'min-h-[40px] px-3.5 rounded-[10px] text-[13.5px] font-semibold inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50';
const pri = `${btn} bg-[#151517] text-white hover:bg-black`;
const sec = `${btn} border border-[#D5D9DE] bg-white text-teton-ink hover:bg-[#F7F5F1]`;
const input = 'w-full rounded-[10px] border border-[#D5DDE8] bg-white px-3 py-2 text-[14px] outline-none transition-colors focus:border-[#3F8CEA] focus:ring-2 focus:ring-[#3F8CEA]/20';
const lbl = 'block text-[11px] font-extrabold uppercase tracking-[1.1px] text-[#5B6B82]';

/** Where a recording plays from (the library's copy). */
export const recordingUrl = (id: number) => `/api/library/recordings/${id}/file`;

/** The recordings this rep can use, loaded once (and again with reload). */
export function useRecordings(on = true) {
  const [list, setList] = useState<LibraryRecording[] | null>(null);
  const [canAdd, setCanAdd] = useState(false);
  const [me, setMe] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const reload = useCallback(async () => {
    try {
      const r = await fetch('/api/library/recordings', { cache: 'no-store' });
      const j = (await r.json().catch(() => ({}))) as { recordings?: LibraryRecording[]; canAdd?: boolean; me?: number; error?: string };
      if (!r.ok || !j.recordings) throw new Error(j.error ?? 'Couldn’t load the recordings');
      setList(j.recordings);
      setCanAdd(!!j.canAdd);
      setMe(j.me ?? null);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);
  useEffect(() => {
    if (on) void reload();
  }, [on, reload]);
  return { list, setList, canAdd, me, error, reload };
}

/** Every tag in use, most used first (suggestions). */
export const tagsOf = (list: LibraryRecording[] | null) => {
  const n = new Map<string, number>();
  for (const r of list ?? []) for (const t of r.tags) n.set(t, (n.get(t) ?? 0) + 1);
  return [...n.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([t]) => t);
};

const GRADS = ['#2F4A6E,#151517', '#2C5E45,#151517', '#5B4BC4,#151517', '#8A5A00,#151517', '#7A2E3A,#151517'];
/** A recording's tile: a dark card with a play mark (video) or a wave (audio), its kind and length. */
export function RecThumb({ r, h = 'h-[92px]' }: { r: Pick<LibraryRecording, 'id' | 'kind' | 'seconds'>; h?: string }) {
  return (
    <span className={`relative block ${h} overflow-hidden rounded-[12px]`} style={{ background: r.kind === 'video' ? `linear-gradient(135deg,${GRADS[r.id % GRADS.length]})` : 'linear-gradient(135deg,#3FA672,#1F6B47)' }}>
      {r.kind === 'audio' ? (
        <span className="flex h-full items-center justify-center gap-[3px] px-3" aria-hidden="true">
          {[8, 18, 12, 26, 16, 30, 14, 22, 10, 24, 12, 18, 8].map((x, i) => (
            <span key={i} className="w-[3px] rounded-full bg-white/70" style={{ height: x }} />
          ))}
        </span>
      ) : (
        <span className="absolute inset-0 grid place-items-center" aria-hidden="true">
          <span className="grid h-10 w-10 place-items-center rounded-full bg-white/90">
            <svg viewBox="0 0 20 20" width="14" height="14" fill="#151517">
              <path d="M6 4l10 6-10 6z" />
            </svg>
          </span>
        </span>
      )}
      <span className="absolute bottom-1.5 right-1.5 rounded-md bg-black/60 px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-white">{clock(r.seconds)}</span>
      <span className="absolute left-1.5 top-1.5 rounded-md bg-black/50 px-1.5 py-0.5 text-[10.5px] font-bold uppercase tracking-wide text-white">{r.kind === 'video' ? '🎥 Video' : '🎙 Audio'}</span>
    </span>
  );
}

/** Tags as chips, with a box to add one (Enter or comma) and suggestions from the library. */
export function TagInput({ tags, onChange, suggestions = [] }: { tags: string[]; onChange: (t: string[]) => void; suggestions?: string[] }) {
  const [text, setText] = useState('');
  const add = (raw: string) => {
    const t = raw.replace(/\s+/g, ' ').trim().slice(0, 30);
    if (t && !tags.some((x) => x.toLowerCase() === t.toLowerCase()) && tags.length < MAX_RECORDING_TAGS) onChange([...tags, t]);
    setText('');
  };
  const more = suggestions.filter((s) => !tags.some((t) => t.toLowerCase() === s.toLowerCase())).slice(0, 6);
  return (
    <div>
      <div className="flex flex-wrap items-center gap-1.5">
        {tags.map((t) => (
          <span key={t} className="inline-flex items-center gap-1 rounded-full border border-[#CFE0F7] bg-white py-1 pl-2.5 pr-1 text-[12px] font-semibold text-[#1F5FB5]">
            {t}
            <button type="button" onClick={() => onChange(tags.filter((x) => x !== t))} aria-label={`Remove the tag ${t}`} className="grid h-5 w-5 place-items-center rounded-full hover:bg-[#EEF4FD]">
              ✕
            </button>
          </span>
        ))}
        {tags.length < MAX_RECORDING_TAGS && (
          <input
            value={text}
            onChange={(e) => (e.target.value.endsWith(',') ? add(e.target.value.slice(0, -1)) : setText(e.target.value))}
            onKeyDown={(e) => {
              if (e.key === 'Enter') (e.preventDefault(), add(text));
              else if (e.key === 'Backspace' && !text && tags.length) onChange(tags.slice(0, -1));
            }}
            onBlur={() => text.trim() && add(text)}
            placeholder={tags.length ? '+ Add' : 'Add a tag, then Enter'}
            aria-label="Add a tag"
            className="min-h-[30px] min-w-[120px] flex-1 rounded-full border border-dashed border-[#B9C6D8] bg-transparent px-2.5 text-[12.5px] outline-none focus:border-[#3F8CEA]"
          />
        )}
      </div>
      {!!more.length && tags.length < MAX_RECORDING_TAGS && (
        <div className="mt-1.5 flex flex-wrap items-center gap-1 text-[11.5px] text-[#5B6B82]">
          Used before:
          {more.map((s) => (
            <button key={s} type="button" onClick={() => add(s)} className="rounded-full bg-white/70 px-2 py-0.5 font-semibold hover:bg-white">
              {s}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export type SaveMeta = { title: string; tags: string[]; shared: boolean };

/** Who can use it: the whole team, or just whoever saved it. */
export function WhoCanUse({ shared, onChange }: { shared: boolean; onChange: (s: boolean) => void }) {
  return (
    <SegGroup role="radiogroup" label="Who can use it" thumbClass="bg-white rounded-[8px] shadow-sm" className="relative inline-flex gap-0.5 rounded-[10px] bg-[#E6ECF5] p-0.5">
      {([true, false] as const).map((k) => (
        <button key={String(k)} type="button" role="radio" aria-checked={shared === k} onClick={() => onChange(k)} className={`relative z-[1] min-h-[32px] rounded-[8px] px-3 text-[12.5px] font-semibold transition-colors duration-200 ${shared === k ? 'text-teton-ink' : 'text-[#5B6B82]'}`}>
          {k ? 'My team' : 'Just me'}
        </button>
      ))}
    </SegGroup>
  );
}

/** A recording's name, tags and who can use it. */
export function SaveFields({ meta, onChange, suggestions, placeholder = 'e.g. What installation week looks like' }: { meta: SaveMeta; onChange: (m: SaveMeta) => void; suggestions?: string[]; placeholder?: string }) {
  return (
    <div className="space-y-2.5">
      <label className="block">
        <span className={lbl}>Name in the library</span>
        <input value={meta.title} maxLength={80} onChange={(e) => onChange({ ...meta, title: e.target.value })} placeholder={placeholder} className={`${input} mt-1`} />
      </label>
      <div>
        <span className={`${lbl} mb-1`}>Tags</span>
        <TagInput tags={meta.tags} onChange={(tags) => onChange({ ...meta, tags })} suggestions={suggestions} />
      </div>
      <div className="flex flex-wrap items-center gap-2 text-[12.5px] font-semibold text-[#5B6B82]">
        Who can use it
        <WhoCanUse shared={meta.shared} onChange={(shared) => onChange({ ...meta, shared })} />
      </div>
    </div>
  );
}

/** A switch that slides. */
export function Switch({ on, onClick, label }: { on: boolean; onClick: () => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} onClick={onClick} className="flex min-h-[36px] items-center gap-2.5 text-left text-[13.5px] font-semibold text-[#2E3440]">
      <span className={`relative h-5 w-[34px] flex-none rounded-full transition-colors duration-200 ${on ? 'bg-[#3FA672]' : 'bg-[#C9CDD3]'}`}>
        <span className={`absolute left-0 top-[3px] h-[14px] w-[14px] rounded-full bg-white shadow-sm transition-transform duration-200 motion-reduce:transition-none ${on ? 'translate-x-[17px]' : 'translate-x-[3px]'}`} />
      </span>
      {label}
    </button>
  );
}

/** "Also save to the library" under a take: off by default; on, its name, tags and who can use it. */
export function AlsoSave({ value, onChange }: { value: SaveMeta & { on: boolean }; onChange: (v: SaveMeta & { on: boolean }) => void }) {
  const { list } = useRecordings(value.on);
  return (
    <div className="rounded-[14px] border border-[#DCE7F8] bg-[#F4F8FE] px-3.5 py-2.5 text-left">
      <Switch on={value.on} onClick={() => onChange({ ...value, on: !value.on })} label="Also save to the library" />
      <Collapse open={value.on}>
        <div className="pb-1.5 pt-1">
          <SaveFields meta={value} onChange={(m) => onChange({ ...value, ...m })} suggestions={tagsOf(list)} />
          <p className="mt-2.5 text-[12px] leading-snug text-[#5B6B82]">Tip: leave out the prospect’s name so it fits any deal. Plays are counted per deal room.</p>
        </div>
      </Collapse>
    </div>
  );
}

/** "From library": search, filter by kind and tag, preview, and use one. `videoOnly`: the room video (no audio). */
export function RecordingPicker({ onUse, busy, videoOnly = false, where }: { onUse: (r: LibraryRecording) => void; busy: boolean; videoOnly?: boolean; where?: string }) {
  const { list, error } = useRecordings();
  const [q, setQ] = useState('');
  const [kind, setKind] = useState<'all' | 'video' | 'audio'>(videoOnly ? 'video' : 'all');
  const [tag, setTag] = useState<string | null>(null);
  const [sel, setSel] = useState<number | null>(null);
  const [preview, setPreview] = useState(false);
  const media = useRef<HTMLMediaElement | null>(null);
  const tags = useMemo(() => tagsOf(list).slice(0, 10), [list]);
  const shown = (list ?? []).filter((r) => (kind === 'all' || r.kind === kind) && (!tag || r.tags.includes(tag)) && (!q.trim() || [r.title, r.ownerName ?? '', ...r.tags].join(' ').toLowerCase().includes(q.trim().toLowerCase())));
  const chosen = (list ?? []).find((r) => r.id === sel) ?? null;
  useEffect(() => setPreview(false), [sel]);
  return (
    <div className="flex flex-col gap-3">
      {where && <p className="text-[12.5px] text-[#8A919C]">{where}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name, tag or who recorded it" aria-label="Search recordings" className={`${input} min-w-0 flex-1 basis-[200px] border-[#E3DED4]`} />
        {!videoOnly && (
          <SegGroup role="radiogroup" label="Kind" thumbClass="bg-white rounded-[8px] shadow-sm" className="relative inline-flex gap-0.5 rounded-[10px] bg-[#EEEAE2] p-0.5">
            {(['all', 'video', 'audio'] as const).map((k) => (
              <button key={k} type="button" role="radio" aria-checked={kind === k} onClick={() => setKind(k)} className={`relative z-[1] min-h-[34px] rounded-[8px] px-3 text-[12.5px] font-semibold capitalize transition-colors duration-200 ${kind === k ? 'text-teton-ink' : 'text-[#5A6270]'}`}>
                {k}
              </button>
            ))}
          </SegGroup>
        )}
      </div>
      {!!tags.length && (
        <div className="flex flex-wrap gap-1.5">
          {tags.map((t) => (
            <button key={t} type="button" aria-pressed={tag === t} onClick={() => setTag(tag === t ? null : t)} className={`min-h-[30px] rounded-full border px-2.5 text-[12px] font-semibold transition-colors duration-200 ${tag === t ? 'border-[#151517] bg-[#151517] text-white' : 'border-[#E1DDD5] bg-white text-[#4A515C] hover:border-[#C9CDD3]'}`}>
              {t}
            </button>
          ))}
        </div>
      )}
      {error && <p role="alert" className="text-[12.5px] text-[#B4442C]">{error}</p>}
      {!list ? (
        <p className="text-[13px] text-[#8A919C]">Loading…</p>
      ) : !shown.length ? (
        <p className="rounded-[14px] border border-dashed border-[#C9CDD3] px-4 py-6 text-center text-[13.5px] text-[#5A6270]">
          {list.length ? 'Nothing matches.' : 'No recordings in the library yet. Turn on “Also save to the library” after a take, or use “Save to library” on a note.'}
        </p>
      ) : (
        <div className="grid grid-cols-1 gap-2.5 min-[480px]:grid-cols-2">
          {shown.map((r) => (
            <button key={r.id} type="button" aria-pressed={sel === r.id} onClick={() => setSel(r.id)} className={`min-w-0 rounded-[14px] border bg-white p-2 text-left transition-[border-color,box-shadow] duration-200 ${sel === r.id ? 'border-[#151517] ring-2 ring-[#151517]/10' : 'border-[#EFEBE4] hover:border-[#C9CDD3]'}`}>
              <RecThumb r={r} h="h-[84px]" />
              <b className="mt-2 block px-1 text-[13.5px] leading-snug">{r.title}</b>
              <span className="block px-1 pb-1 text-[11.5px] text-[#8A919C]">
                {r.ownerName ?? 'Someone'} · in {r.rooms} {r.rooms === 1 ? 'room' : 'rooms'}
                {!r.shared && ' · just you'}
              </span>
            </button>
          ))}
        </div>
      )}
      <div className="sticky bottom-3 mb-3 mt-1 rounded-[14px] border border-[#ECE8DF] bg-white px-3 py-2.5 shadow-[0_8px_24px_rgba(21,24,29,.10)]">
        <Collapse open={preview && !!chosen}>
          {chosen && (
            <div className="pb-3">
              {chosen.kind === 'audio' ? (
                // eslint-disable-next-line jsx-a11y/media-has-caption
                <audio key={chosen.id} ref={(e) => void (media.current = e)} src={recordingUrl(chosen.id)} controls autoPlay className="w-full" />
              ) : (
                // eslint-disable-next-line jsx-a11y/media-has-caption
                <video key={chosen.id} ref={(e) => void (media.current = e)} src={recordingUrl(chosen.id)} controls autoPlay playsInline className="max-h-[220px] w-full rounded-[12px] bg-black" />
              )}
            </div>
          )}
        </Collapse>
        <div className="flex items-center gap-2">
          <span className="min-w-0 flex-1 truncate text-[12.5px] text-[#5A6270]">{chosen ? <>Selected: <b className="text-teton-ink">{chosen.title}</b></> : 'Pick a recording'}</span>
          <button type="button" disabled={!chosen} onClick={() => (preview && media.current?.pause(), setPreview(!preview))} className={sec}>
            {preview ? 'Hide' : '▶ Preview'}
          </button>
          <button type="button" disabled={!chosen || busy} onClick={() => chosen && onUse(chosen)} className={pri}>
            {busy ? 'Adding…' : 'Use this'}
          </button>
        </div>
      </div>
    </div>
  );
}
