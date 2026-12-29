'use client';

/**
 * Templates → Deal rooms: the ready-made rooms reps start new deals from. The list (name, contents, owner, sharing,
 * use) and an editor for a template's details and contents: name, sharing, sections, card order, titles and removal,
 * and the Your Team wording. A template's files and pages come from a deal room (⋯ → Save as template / Update).
 */
import { useCallback, useEffect, useState } from 'react';
import { Collapse } from '@/components/form/fields';
import { SegGroup } from '@/components/form/SegGroup';
import type { RoomTemplate, TemplateCard } from '@/lib/data/roomTemplates';
import type { Section } from '@/lib/resources/model';

async function call<T>(url: string, method = 'GET', body?: unknown): Promise<T> {
  const r = await fetch(url, { method, cache: 'no-store', headers: body === undefined ? undefined : { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
  const j = (await r.json().catch(() => ({}))) as T & { error?: string };
  if (!r.ok) throw new Error(j.error ?? 'Something went wrong. Try again.');
  return j;
}

const KIND_WORD: Record<string, string> = { file: 'File', video: 'Video', embed: 'Embed', link: 'Link', onepager: 'One pager', floorplan: 'Floor plan', document: 'Document' };
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const initials = (s: string | null) => (s ?? '?').split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
const when = (iso: string) => {
  const d = new Date(iso.includes('T') ? iso : `${iso.replace(' ', 'T')}Z`);
  if (Number.isNaN(d.getTime())) return '';
  return d.toDateString() === new Date().toDateString() ? 'Today' : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
};

type List = { templates: RoomTemplate[]; me: number; admin: boolean };

export function RoomTemplates() {
  const [data, setData] = useState<List | null>(null);
  const [retired, setRetired] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [edit, setEdit] = useState<RoomTemplate | null>(null);
  const load = useCallback(() => call<List>(`/api/room-templates${retired ? '?archived=1' : ''}`).then(setData, (e: Error) => setError(e.message)), [retired]);
  useEffect(() => void load(), [load]);

  const setArchived = async (t: RoomTemplate, archived: boolean) => {
    try {
      await call(`/api/room-templates/${t.id}`, 'PATCH', { archived });
      await load();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-semibold">Deal room templates</h1>
          <p className="text-sm text-teton-ui-gray">Ready-made rooms reps start new deals from. Changes reach new rooms only. To make one, open a deal room and choose ⋯ → Save as template.</p>
        </div>
        <SegGroup label="Which templates" className="inline-flex rounded-lg bg-[#F1EEE8] p-1" thumbClass="bg-white shadow-sm">
          {[false, true].map((x) => (
            <button key={String(x)} type="button" role="radio" aria-checked={retired === x} onClick={() => setRetired(x)} className="relative z-10 px-3 min-h-[32px] text-[12.5px] font-semibold">
              {x ? 'Retired' : 'In use'}
            </button>
          ))}
        </SegGroup>
      </div>
      {error && (
        <p role="alert" className="mb-3 rounded-lg bg-[#FDECEA] px-3 py-2 text-[13px] text-[#9A2E1C]">
          {error}
        </p>
      )}
      {!data ? (
        <p className="py-10 text-center text-sm text-teton-ui-gray">Loading…</p>
      ) : !data.templates.length ? (
        <p className="rounded-xl border border-dashed border-[#D9D4CA] bg-white px-5 py-10 text-center text-sm text-teton-ui-gray">{retired ? 'No retired templates.' : 'No deal room templates yet. Open a deal room and choose ⋯ → Save as template.'}</p>
      ) : (
        <div className="overflow-hidden rounded-xl border border-teton-off-white bg-white shadow-sm">
          <div className="hidden md:grid grid-cols-[minmax(0,2.4fr)_minmax(0,1.1fr)_minmax(0,1.2fr)_90px_90px_80px_120px] gap-3 border-b border-[#F1EEE8] px-4 py-2.5 text-[10.5px] font-extrabold uppercase tracking-[1.4px] text-[#8A919C]">
            <span>Template</span>
            <span>Contents</span>
            <span>Owner</span>
            <span>Shared</span>
            <span>Used</span>
            <span>Updated</span>
            <span />
          </div>
          <ul>
            {data.templates.map((t) => {
              const slots = t.cards.filter((c) => c.slot).length;
              return (
                <li key={t.id} className="grid grid-cols-[1fr_auto] md:grid-cols-[minmax(0,2.4fr)_minmax(0,1.1fr)_minmax(0,1.2fr)_90px_90px_80px_120px] items-center gap-x-3 gap-y-1.5 border-b border-[#F6F3EE] px-4 py-3 last:border-0">
                  <span className="min-w-0">
                    <b className="block text-[14px] truncate">{t.name}</b>
                    {t.description && <small className="block text-[12px] leading-snug text-[#6B7380] line-clamp-2">{t.description}</small>}
                  </span>
                  <span className="col-start-1 md:col-start-auto flex flex-wrap gap-1.5 text-[11px] font-semibold">
                    <span className={`rounded-full px-2 py-0.5 ${t.room.style === 'website' ? 'bg-[#E6F4EC] text-[#2F7A52]' : 'bg-[#F6F3EE] text-[#4A515C]'}`}>{t.room.style === 'website' ? 'Website' : 'Classic'}</span>
                    <span className="rounded-full bg-[#F6F3EE] px-2 py-0.5 text-[#4A515C]">{plural(t.cards.length, 'card')}</span>
                    {slots > 0 && <span className="rounded-full bg-[#EAF2FD] px-2 py-0.5 text-[#2563B8]">{plural(slots, 'slot')}</span>}
                  </span>
                  <span className="col-start-1 md:col-start-auto flex min-w-0 items-center gap-2 text-[12.5px]">
                    <i className="grid h-6 w-6 flex-none place-items-center rounded-full bg-[#E5EEFB] text-[10px] font-bold not-italic text-[#2563B8]">{initials(t.ownerName)}</i>
                    <span className="truncate">{t.ownerId === data.me ? 'You' : (t.ownerName ?? '—')}</span>
                    <span className="md:hidden text-[#8A919C]">· {t.shared ? 'Everyone' : 'Just me'} · {plural(t.used, 'room')}</span>
                  </span>
                  <span className="hidden md:block text-[12.5px]">{t.shared ? 'Everyone' : 'Just me'}</span>
                  <span className="hidden md:block text-[12.5px]">{plural(t.used, 'room')}</span>
                  <span className="hidden md:block text-[12.5px] text-[#6B7380]">{when(t.updatedAt)}</span>
                  <span className="col-start-2 row-start-1 md:col-start-auto md:row-start-auto flex justify-end gap-1.5">
                    {t.canEdit && !retired && (
                      <button type="button" onClick={() => setEdit(t)} className="h-9 px-3 rounded-lg border border-[#D5D9DE] bg-white text-[12.5px] font-semibold hover:bg-[#FAF8F4]">
                        Edit
                      </button>
                    )}
                    {t.canEdit && (
                      <button type="button" onClick={() => void setArchived(t, !retired)} className="h-9 px-3 rounded-lg text-[12.5px] font-semibold text-[#6B7380] hover:bg-[#F6F3EE]">
                        {retired ? 'Restore' : 'Retire'}
                      </button>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      )}
      {edit && <TemplateDrawer t={edit} onClose={() => setEdit(null)} onSaved={() => void load()} />}
    </div>
  );
}

/** The editor: details on top, then the Your Team wording, sections and cards. */
function TemplateDrawer({ t, onClose, onSaved }: { t: RoomTemplate; onClose: () => void; onSaved: () => void }) {
  const [out, setOut] = useState(false);
  const close = () => (setOut(true), setTimeout(onClose, 200));
  const [name, setName] = useState(t.name);
  const [description, setDescription] = useState(t.description ?? '');
  const [shared, setShared] = useState(t.shared);
  const [heading, setHeading] = useState(t.room.heading);
  const [note, setNote] = useState(t.room.note ?? '');
  const [novelty, setNovelty] = useState(t.room.novelty);
  const [sections, setSections] = useState<Section[]>(t.room.sections);
  const [cards, setCards] = useState<TemplateCard[]>(t.cards);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const move = (i: number, by: number) => setCards((cs) => {
    const j = i + by;
    if (j < 0 || j >= cs.length) return cs;
    const n = [...cs];
    [n[i], n[j]] = [n[j], n[i]];
    return n;
  });
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await call(`/api/room-templates/${t.id}`, 'PATCH', { name, description, shared, heading, note, novelty, sections, cards: cards.map((c) => ({ ref: c.ref, title: c.title, sectionId: c.sectionId })) });
      onSaved();
      close();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const field = 'mt-1 w-full rounded-lg border border-[#D5D9DE] bg-white px-3 py-2 text-[13.5px] focus:outline-none focus:border-[#3F8CEA] focus:shadow-[0_0_0_3px_rgba(63,140,234,.15)]';
  const label = 'block text-[10.5px] font-extrabold uppercase tracking-[1.4px] text-[#8A919C]';

  return (
    <div className="fixed inset-0 z-[60]" role="dialog" aria-modal="true" aria-label={`Edit ${t.name}`}>
      <div className={`absolute inset-0 bg-[#1C1F24]/20 transition-opacity duration-200 motion-reduce:transition-none ${out ? 'opacity-0' : 'opacity-100'}`} onClick={close} />
      <div className={`absolute right-0 top-0 flex h-full w-[560px] max-w-full flex-col border-l border-[#ECE8DF] bg-white shadow-xl ${out ? 'drawer-out' : 'drawer-in'}`}>
        <div className="flex items-start gap-3 border-b border-[#F1EEE7] px-5 pt-4 pb-3">
          <div className="min-w-0">
            <p className="text-[10.5px] font-extrabold uppercase tracking-[1.8px] text-[#8A919C]">Deal room template</p>
            <h2 className="mt-0.5 truncate text-[19px] font-semibold">{t.name}</h2>
          </div>
          <button type="button" aria-label="Close" onClick={close} className="ml-auto h-9 w-9 flex-none rounded-lg text-[18px] text-[#8A919C] hover:bg-[#F6F3EE]">
            ✕
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4 space-y-5">
          <p className="rounded-lg bg-[#F6F9FE] px-3 py-2 text-[12.5px] leading-snug text-[#2A4A75]">Rooms already built from it keep their own copy. To change its files or pages, build a room from it, change the room, then ⋯ → Update “{t.name}”.</p>
          <div className="space-y-3">
            <label className="block">
              <span className={label}>Name</span>
              <input className={field} value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
            </label>
            <label className="block">
              <span className={label}>When to use it</span>
              <input className={field} value={description} maxLength={200} onChange={(e) => setDescription(e.target.value)} />
            </label>
            <div>
              <span className={label}>Who can use it</span>
              <SegGroup label="Who can use it" className="mt-1 inline-flex rounded-lg bg-[#F1EEE8] p-1" thumbClass="bg-white shadow-sm">
                {[true, false].map((x) => (
                  <button key={String(x)} type="button" role="radio" aria-checked={shared === x} onClick={() => setShared(x)} className="relative z-10 px-3 min-h-[32px] text-[12.5px] font-semibold">
                    {x ? 'Everyone' : 'Just me'}
                  </button>
                ))}
              </SegGroup>
            </div>
          </div>

          <div className="space-y-3">
            <p className="text-[14px] font-semibold">Your Team page</p>
            <label className="block">
              <span className={label}>Heading</span>
              <input className={field} value={heading} maxLength={120} onChange={(e) => setHeading(e.target.value)} />
            </label>
            <label className="block">
              <span className={label}>Note to the prospect</span>
              <textarea className={`${field} min-h-[84px]`} value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} />
              <small className="mt-1 block text-[11.5px] text-[#6B7380]">{'{customer}'} becomes the deal’s name.</small>
            </label>
            <label className="flex cursor-pointer items-center gap-3">
              <button type="button" role="switch" aria-checked={novelty} onClick={() => setNovelty((v) => !v)} className={`relative h-6 w-11 flex-none rounded-full transition-colors duration-200 motion-reduce:transition-none ${novelty ? 'bg-[#3F8CEA]' : 'bg-[#CBD0D6]'}`}>
                <span className={`absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform duration-200 motion-reduce:transition-none ${novelty ? 'translate-x-5' : ''}`} />
              </button>
              <span className="text-[13px]">Teton Novelty Mode</span>
            </label>
          </div>

          <div>
            <p className="text-[14px] font-semibold">Sections</p>
            <ul className="mt-2 space-y-1.5">
              {sections.map((s, i) => (
                <li key={s.id} className="flex items-center gap-2">
                  <input className={`${field} mt-0`} aria-label="Section name" value={s.name} maxLength={40} onChange={(e) => setSections((x) => x.map((y, j) => (j === i ? { ...y, name: e.target.value } : y)))} />
                  <button type="button" aria-label={`Remove ${s.name}`} disabled={sections.length < 2} onClick={() => setSections((x) => x.filter((_, j) => j !== i))} className="h-9 w-9 flex-none rounded-lg text-[#8A919C] hover:bg-[#F6F3EE] disabled:opacity-30">
                    ✕
                  </button>
                </li>
              ))}
            </ul>
            <button type="button" onClick={() => setSections((x) => [...x, { id: `s${Date.now().toString(36)}`, name: 'New section' }])} className="mt-2 h-9 px-3 rounded-lg text-[12.5px] font-semibold text-[#2563B8] hover:bg-[#F6F9FE]">
              ＋ Add a section
            </button>
            <small className="block text-[11.5px] text-[#6B7380]">Cards in a removed section move to the first one.</small>
          </div>

          <div>
            <p className="text-[14px] font-semibold">Cards</p>
            <ul className="mt-2 space-y-2">
              {cards.map((c, i) => (
                <li key={c.ref} className={`rounded-xl border px-3 py-2.5 ${c.slot ? 'border-dashed border-[#9CC0EE] bg-[#F6F9FE]' : 'border-[#E8E4DC]'}`}>
                  <div className="flex items-center gap-2">
                    <input className={`${field} mt-0 flex-1`} aria-label="Card title" value={c.title} maxLength={160} onChange={(e) => setCards((x) => x.map((y) => (y.ref === c.ref ? { ...y, title: e.target.value } : y)))} />
                    <button type="button" aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)} className="h-9 w-8 rounded-lg text-[#6B7380] hover:bg-[#F6F3EE] disabled:opacity-30">
                      ↑
                    </button>
                    <button type="button" aria-label="Move down" disabled={i === cards.length - 1} onClick={() => move(i, 1)} className="h-9 w-8 rounded-lg text-[#6B7380] hover:bg-[#F6F3EE] disabled:opacity-30">
                      ↓
                    </button>
                    <button type="button" aria-label={`Remove ${c.title}`} disabled={cards.length < 2} onClick={() => setCards((x) => x.filter((y) => y.ref !== c.ref))} className="h-9 w-8 rounded-lg text-[#8A919C] hover:bg-[#F6F3EE] disabled:opacity-30">
                      ✕
                    </button>
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11.5px] text-[#6B7380]">
                    <span className="font-semibold">{KIND_WORD[c.kind] ?? c.kind}</span>
                    {c.slot && <span className="rounded-full bg-[#EAF2FD] px-2 py-0.5 font-semibold text-[#2563B8]">Slot: each deal picks its own</span>}
                    {c.libraryItemId && <span className="rounded-full bg-[#F6F3EE] px-2 py-0.5 font-semibold text-[#4A515C]">Library: stays current</span>}
                    <select aria-label="Section" value={c.sectionId} onChange={(e) => setCards((x) => x.map((y) => (y.ref === c.ref ? { ...y, sectionId: e.target.value } : y)))} className="ml-auto rounded-md border border-[#D5D9DE] bg-white px-2 py-1 text-[12px]">
                      {sections.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </div>
        <Collapse open={!!error}>
          <p role="alert" className="mx-5 mb-2 rounded-lg bg-[#FDECEA] px-3 py-2 text-[13px] text-[#9A2E1C]">
            {error}
          </p>
        </Collapse>
        <div className="flex justify-end gap-2 border-t border-[#F1EEE7] px-5 py-3">
          <button type="button" onClick={close} className="h-10 px-4 rounded-[10px] border border-[#D5D9DE] bg-white text-[13px] font-semibold hover:bg-[#FAF8F4]">
            Cancel
          </button>
          <button type="button" disabled={busy || !name.trim()} onClick={() => void save()} className="h-10 px-4 rounded-[10px] bg-[#3F8CEA] text-[13px] font-semibold text-white hover:bg-[#2F7AD6] disabled:opacity-40">
            {busy ? 'Saving…' : 'Save template'}
          </button>
        </div>
      </div>
    </div>
  );
}
