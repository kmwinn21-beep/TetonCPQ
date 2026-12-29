'use client';

/**
 * Library › Saved sections: deal room sections saved with their content. Whoever saved one (or an admin, for a shared
 * one) can rename it, choose who can use it, or retire it. Rooms that used it keep their own copy.
 */
import { useCallback, useEffect, useState } from 'react';
import { SegGroup } from '@/components/form/SegGroup';
import { SECTION_ICON } from '@/components/resources/site/AddSection';
import { sectionTypeName, type SavedSection } from '@/lib/resources/site';

async function api<T>(url: string, method = 'GET', body?: unknown): Promise<T> {
  const r = await fetch(url, { method, headers: body ? { 'content-type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined, cache: 'no-store' });
  const j = (await r.json().catch(() => ({}))) as T & { error?: string };
  if (!r.ok) throw new Error(j.error ?? 'Something went wrong');
  return j;
}
const day = (s: string) => new Date(`${s.replace(' ', 'T')}Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
const btn = 'min-h-[36px] px-3 rounded-[9px] border border-[#D5D9DE] bg-white text-[12.5px] font-semibold hover:border-teton-ink transition-colors disabled:opacity-50';

export function SavedSections() {
  const [archived, setArchived] = useState(false);
  const [list, setList] = useState<SavedSection[] | null>(null);
  const [q, setQ] = useState('');
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => api<{ saved: SavedSection[] }>(`/api/library/sections${archived ? '?archived=1' : ''}`).then((j) => setList(j.saved), (e: Error) => setError(e.message)), [archived]);
  useEffect(() => {
    setList(null);
    void load();
  }, [load]);
  const patch = async (s: SavedSection, p: { name?: string; shared?: boolean; archived?: boolean }) => {
    setError(null);
    try {
      const { saved } = await api<{ saved: SavedSection }>(`/api/library/sections/${s.id}`, 'PATCH', p);
      setList((x) => (x ?? []).flatMap((y) => (y.id !== s.id ? [y] : saved.archived !== archived ? [] : [saved])));
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const shown = (list ?? []).filter((s) => !q.trim() || [s.name, s.title, s.ownerName, sectionTypeName(s.type)].join(' ').toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <div>
      <h1 className="text-2xl font-semibold">
        {archived ? 'Retired sections' : 'Saved sections'} {list && <span className="text-[14px] font-medium text-teton-ui-gray">· {list.length}</span>}
      </h1>
      <p className="mt-1 mb-4 text-sm text-teton-ui-gray">
        Website deal room sections saved with their content. Add one from a room’s “Add a section” › Saved, and the room gets its own copy.{' '}
        <button type="button" className="font-semibold text-[#1F5FB5] hover:underline" onClick={() => setArchived(!archived)}>
          {archived ? '← Back to saved sections' : 'See retired'}
        </button>
      </p>
      {error && (
        <p className="mb-3 text-[13px] text-[#B4442C]" role="alert">
          {error}
        </p>
      )}
      {!list ? (
        <p className="text-sm text-teton-ui-gray">Loading…</p>
      ) : !list.length ? (
        <div className="rounded-2xl border border-[#E7E2D9] bg-white px-6 py-12 text-center">
          <div className="text-[30px]" aria-hidden="true">
            🔖
          </div>
          <h2 className="mt-2 text-[17px] font-semibold">{archived ? 'Nothing retired' : 'No saved sections yet'}</h2>
          {!archived && <p className="mt-1 mx-auto max-w-md text-[13.5px] text-teton-ui-gray">In a website deal room, click the bookmark on a section’s toolbar to save it here, with its cards, for any room.</p>}
        </div>
      ) : (
        <>
          <input value={q} onChange={(e) => setQ(e.target.value)} type="search" placeholder="Search saved sections" aria-label="Search saved sections" className="mb-3 w-full sm:w-[340px] h-10 rounded-[10px] border border-[#D5D9DE] bg-white px-3 text-[13.5px] outline-none focus:border-[#3F8CEA]" />
          <div className="grid gap-2">
            {shown.map((s) => (
              <Row key={s.id} s={s} patch={(p) => void patch(s, p)} />
            ))}
            {!shown.length && <p className="py-6 text-center text-[13.5px] text-teton-ui-gray">Nothing matches.</p>}
          </div>
        </>
      )}
    </div>
  );
}

function Row({ s, patch }: { s: SavedSection; patch: (p: { name?: string; shared?: boolean; archived?: boolean }) => void }) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(s.name);
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-[#E7E2D9] bg-white p-3">
      <span className="w-11 h-11 rounded-[11px] grid place-items-center text-[17px] flex-none" style={{ background: SECTION_ICON[s.type][1] }} aria-hidden="true">
        {SECTION_ICON[s.type][0]}
      </span>
      <div className="min-w-0 flex-1 basis-[200px]">
        {editing ? (
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (name.trim()) patch({ name });
              setEditing(false);
            }}
          >
            <input autoFocus value={name} onChange={(e) => setName(e.target.value)} maxLength={80} aria-label="Name" className="min-w-0 flex-1 h-9 rounded-[8px] border border-[#D5D9DE] px-2.5 text-[14px] outline-none focus:border-[#3F8CEA]" />
            <button type="submit" className={btn}>
              Save
            </button>
          </form>
        ) : (
          <b className="block truncate text-[14.5px]">{s.name}</b>
        )}
        <span className="mt-0.5 block text-[12px] text-teton-ui-gray">
          {[sectionTypeName(s.type), s.cards ? `${s.cards} ${s.cards === 1 ? 'card' : 'cards'}` : null, s.ownerName ? `saved by ${s.ownerName}` : null, s.used ? `used ${s.used} ${s.used === 1 ? 'time' : 'times'}` : 'not used yet', day(s.updatedAt)].filter(Boolean).join(' · ')}
        </span>
      </div>
      {s.canEdit ? (
        <div className="flex flex-wrap items-center gap-2">
          {!s.archived && (
            <SegGroup label={`Who can use “${s.name}”`} thumbClass="bg-white" className="inline-flex gap-0.5 rounded-[10px] bg-[#EEEAE2] p-[3px]">
              {(
                [
                  [false, 'Just me'],
                  [true, 'Everyone'],
                ] as const
              ).map(([v, l]) => (
                <button key={l} type="button" role="radio" aria-checked={s.shared === v} onClick={() => s.shared !== v && patch({ shared: v })} className={`min-h-[32px] rounded-md px-3 text-[12.5px] font-semibold transition-colors ${s.shared === v ? 'text-teton-ink' : 'text-[#5A6270]'}`}>
                  {l}
                </button>
              ))}
            </SegGroup>
          )}
          {!s.archived && !editing && (
            <button type="button" className={btn} onClick={() => (setName(s.name), setEditing(true))}>
              Rename
            </button>
          )}
          <button type="button" className={`${btn} ${s.archived ? '' : '!text-[#C2412D] !border-[#F3D3CC]'}`} onClick={() => patch({ archived: !s.archived })}>
            {s.archived ? 'Restore' : 'Retire'}
          </button>
        </div>
      ) : (
        <span className="text-[12px] text-teton-ui-gray">{s.shared ? 'Everyone can use it' : 'Just you'}</span>
      )}
    </div>
  );
}
