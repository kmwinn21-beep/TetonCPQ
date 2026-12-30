'use client';

/**
 * Website deal rooms: the "Add a section" drawer's tabs (a new section, a library item, a saved section, sections
 * copied from another deal's room) and the "Save section to the library" dialog.
 */
import { useEffect, useMemo, useState } from 'react';
import { Collapse } from '@/components/form/fields';
import { SegGroup } from '@/components/form/SegGroup';
import { Modal, useLibrary } from '@/components/library/LibraryParts';
import { LIVE_TYPES, SECTION_TYPES, sectionTypeName, type OtherRoom, type RoomSection, type SavedSection, type SectionType } from '@/lib/resources/site';

async function api<T>(url: string, method = 'GET', body?: unknown): Promise<T> {
  const r = await fetch(url, { method, headers: body ? { 'content-type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined, cache: 'no-store' });
  const j = (await r.json().catch(() => ({}))) as T & { error?: string };
  if (!r.ok) throw new Error(j.error ?? 'Something went wrong');
  return j;
}

export const SECTION_ICON: Record<SectionType, [string, string]> = {
  embed: ['▣', '#E5EEFC'],
  carousel: ['◫', '#E5EEFC'],
  picks: ['★', '#F1EFFF'],
  implementation: ['📅', '#EAF2FE'],
  layout: ['▥', '#F0EBFB'],
  cards: ['▤', '#F0EBFB'],
  text: ['¶', '#F1EEE8'],
  welcome: ['👋', '#FDF0EE'],
  team: ['👥', '#EEF8F1'],
  cta: ['→', '#FFF4D6'],
  plan: ['☑', '#EEF8F1'],
  proposal: ['$', '#E5EEFC'],
  roi: ['▦', '#E8F5EC'],
  pricing: ['%', '#E8F5EC'],
  agreement: ['✍', '#F0EBFB'],
  people: ['◎', '#FDF0EE'],
  qa: ['?', '#FFF4D6'],
  booking: ['📅', '#E5EEFC'],
};

type Tab = 'new' | 'library' | 'saved' | 'rooms';
const TABS: Array<[Tab, string]> = [
  ['new', 'Sections'],
  ['library', 'Library'],
  ['saved', 'Saved'],
  ['rooms', 'Other rooms'],
];
export type Added = { roomSections: RoomSection[]; ids: number[] };

const row = 'flex w-full items-center gap-3 rounded-[13px] border border-[#E8E4DC] bg-white px-3 py-2.5 text-left hover:border-teton-ink transition-colors disabled:opacity-50';
const addPill = 'flex-none rounded-full border border-[#D5D9DE] px-3 py-1 text-[12.5px] font-semibold';
const callout = 'rounded-[12px] border border-[#E8E4DC] bg-[#F4F1EB] px-3.5 py-3 text-[12.5px] leading-relaxed text-[#5A6270]';
const initials = (s: string) =>
  s
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

/** The drawer's body. `post` adds at the drawer's spot ({ type } | { savedId } | …) and closes it. */
export function AddSection({ quoteId, post, onNew, toLibrary, unavailable = {} }: { quoteId: number; post: (body: Record<string, unknown>, cards: boolean) => Promise<boolean>; onNew: (t: SectionType) => void; toLibrary: () => void; /** Section types this deal can't have yet, and why (shown greyed out). */ unavailable?: Partial<Record<SectionType, string>> }) {
  const [tab, setTab] = useState<Tab>('new');
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const run = async (key: string, body: Record<string, unknown>) => {
    setBusy(key);
    const ok = await post(body, true);
    if (!ok) setBusy(null);
  };
  const m = (...xs: Array<string | null | undefined>) => !q.trim() || xs.join(' ').toLowerCase().includes(q.trim().toLowerCase());
  return (
    <div>
      <SegGroup role="tablist" label="Where it comes from" thumbClass="bg-white" className="grid grid-cols-4 gap-0.5 rounded-[11px] bg-[#EEEAE2] p-1">
        {TABS.map(([k, l]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`min-h-[38px] rounded-md px-1 text-[12.5px] sm:text-[13px] font-semibold transition-colors ${tab === k ? 'text-teton-ink' : 'text-[#5A6270] hover:text-teton-ink'}`}>
            {l}
          </button>
        ))}
      </SegGroup>
      {tab !== 'new' && (
        <input value={q} onChange={(e) => setQ(e.target.value)} type="search" placeholder={tab === 'library' ? 'Search the library' : tab === 'saved' ? 'Search saved sections' : 'Search deals and sections'} aria-label="Search" className="mt-3 w-full h-10 rounded-[10px] border border-[#D5D9DE] bg-white px-3 text-[13.5px] outline-none focus:border-[#3F8CEA]" />
      )}
      <div key={tab} className="mt-3 [animation:fadeUp_.18s_ease-out] motion-reduce:[animation:none]">
        {tab === 'new' && (
          <>
            <p className="mb-3 text-[13px] text-[#5A6270]">Sections stack down the page. You can move, hide or delete any of them later.</p>
            {([
              ['Content', SECTION_TYPES.filter((t) => !LIVE_TYPES.has(t.type) && t.type !== 'plan')],
              ['From this deal', SECTION_TYPES.filter((t) => LIVE_TYPES.has(t.type) || t.type === 'plan')],
            ] as const).map(([head, list], gi) => (
              <div key={head} className={gi ? 'mt-5' : ''}>
                <h3 className="mb-2 flex items-center gap-2 text-[11px] font-extrabold uppercase tracking-[1.4px] text-[#8A919C]">
                  {head}
                  {gi === 1 && <span className="rounded-full bg-[#E6F4EC] px-2 py-0.5 text-[10.5px] normal-case tracking-normal font-bold text-[#2F7A52]">Live</span>}
                </h3>
                {gi === 1 && <p className="mb-2.5 text-[12.5px] leading-snug text-[#5A6270]">These fill in from the deal: they stay current as the quote, the agreement and the people change.</p>}
                <div className="grid gap-2">
                  {list.map((t) => (
                    <button key={t.type} type="button" disabled={!!unavailable[t.type]} onClick={() => onNew(t.type)} className="flex items-start gap-3 rounded-[14px] border border-[#E8E4DC] bg-white p-3.5 text-left hover:border-teton-ink transition-colors disabled:opacity-55 disabled:hover:border-[#E8E4DC] disabled:cursor-not-allowed">
                      <span className="w-10 h-10 rounded-[11px] grid place-items-center text-[16px] font-bold flex-none" style={{ background: SECTION_ICON[t.type][1] }} aria-hidden="true">
                        {SECTION_ICON[t.type][0]}
                      </span>
                      <span className="min-w-0">
                        <b className="block text-[14px]">{t.name}</b>
                        <span className="block text-[12.5px] leading-snug text-[#5A6270]">{t.hint}</span>
                        {unavailable[t.type] && <span className="mt-1 block text-[12px] font-semibold leading-snug text-[#8A5A00]">{unavailable[t.type]}</span>}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </>
        )}
        {tab === 'library' && <LibraryTab m={m} busy={busy} add={(id) => void run(`l${id}`, { libraryItemId: id })} />}
        {tab === 'saved' && <SavedTab m={m} busy={busy} add={(id) => void run(`s${id}`, { savedId: id })} toLibrary={toLibrary} />}
        {tab === 'rooms' && <RoomsTab quoteId={quoteId} m={m} busy={busy} copy={(fromQuoteId, keys) => void run(`r${fromQuoteId}`, { fromQuoteId, keys })} />}
      </div>
    </div>
  );
}

const Loading = () => <p className="py-6 text-center text-[13px] text-[#8A919C]" role="status">Loading…</p>;
const Empty = ({ children }: { children: React.ReactNode }) => <p className="py-6 text-center text-[13px] text-[#5A6270]">{children}</p>;

function LibraryTab({ m, busy, add }: { m: (...xs: Array<string | null | undefined>) => boolean; busy: string | null; add: (id: number) => void }) {
  const { data, error } = useLibrary();
  const [cat, setCat] = useState<number | null>(null);
  if (error) return <Empty>{error}</Empty>;
  if (!data) return <Loading />;
  const cats = data.categories.filter((c) => data.items.some((it) => it.categoryId === c.id));
  const items = data.items.filter((it) => (cat == null || it.categoryId === cat) && m(it.title, it.categoryName, it.tags.join(' '), it.provider));
  const chip = (on: boolean) => `flex-none min-h-[34px] rounded-full border px-3 text-[12.5px] font-semibold transition-colors ${on ? 'border-teton-ink bg-teton-ink text-white' : 'border-[#D5D9DE] bg-white text-[#5A6270] hover:border-teton-ink'}`;
  return (
    <>
      {cats.length > 1 && (
        <div className="-mx-5 mb-3 flex gap-1.5 overflow-x-auto px-5 pb-1">
          <button type="button" className={chip(cat == null)} aria-pressed={cat == null} onClick={() => setCat(null)}>
            All
          </button>
          {cats.map((c) => (
            <button key={c.id} type="button" className={chip(cat === c.id)} aria-pressed={cat === c.id} onClick={() => setCat(c.id)}>
              {c.name}
            </button>
          ))}
        </div>
      )}
      <div className="grid gap-1.5">
        {items.map((it) => (
          <button key={it.id} type="button" className={row} disabled={!!busy} onClick={() => add(it.id)}>
            <span className="w-10 h-10 rounded-[10px] grid place-items-center flex-none bg-[#E5EEFC] text-[10px] font-extrabold tracking-wide text-[#2F5E9E]" aria-hidden="true">
              {it.kind === 'video' ? 'VID' : it.kind === 'embed' ? 'EMB' : it.kind === 'link' ? 'LINK' : it.file?.mime === 'application/pdf' ? 'PDF' : 'FILE'}
            </span>
            <span className="min-w-0 flex-1">
              <b className="block truncate text-[13.5px]">{it.title}</b>
              <span className="block truncate text-[12px] text-[#8A919C]">
                {[it.categoryName, it.added.rooms ? `used in ${it.added.rooms} ${it.added.rooms === 1 ? 'room' : 'rooms'}` : null].filter(Boolean).join(' · ')}
              </span>
            </span>
            <span className={addPill}>{busy === `l${it.id}` ? 'Adding…' : 'Add'}</span>
          </button>
        ))}
        {!items.length && <Empty>{data.items.length ? 'Nothing matches.' : 'The library is empty so far.'}</Empty>}
      </div>
      <p className={`${callout} mt-4`}>Each item drops in as its own section. Library items stay linked, so a new version shows up in every room that uses it.</p>
    </>
  );
}

function SavedTab({ m, busy, add, toLibrary }: { m: (...xs: Array<string | null | undefined>) => boolean; busy: string | null; add: (id: number) => void; toLibrary: () => void }) {
  const [list, setList] = useState<SavedSection[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api<{ saved: SavedSection[] }>('/api/library/sections').then((j) => setList(j.saved), (e: Error) => setError(e.message));
  }, []);
  if (error) return <Empty>{error}</Empty>;
  if (!list) return <Loading />;
  const shown = list.filter((s) => m(s.name, s.title, s.ownerName, sectionTypeName(s.type)));
  return (
    <>
      <div className={callout}>
        Sections saved <b className="text-teton-ink">with their content</b>. Add one and it drops in ready to go, with its own copy of the cards: edits you make here don’t change the saved one.{' '}
        <button type="button" onClick={toLibrary} className="font-semibold text-[#2F6FD0] underline-offset-2 hover:underline">
          Library › Saved sections
        </button>
      </div>
      <div className="mt-3 grid gap-1.5">
        {shown.map((s) => (
          <button key={s.id} type="button" className={row} disabled={!!busy} onClick={() => add(s.id)}>
            <span className="w-10 h-10 rounded-[10px] grid place-items-center text-[16px] flex-none" style={{ background: SECTION_ICON[s.type][1] }} aria-hidden="true">
              {SECTION_ICON[s.type][0]}
            </span>
            <span className="min-w-0 flex-1">
              <b className="block truncate text-[13.5px]">{s.name}</b>
              <span className="block truncate text-[12px] text-[#8A919C]">
                {[sectionTypeName(s.type), s.cards ? `${s.cards} ${s.cards === 1 ? 'card' : 'cards'}` : null, s.ownerName, s.shared ? null : 'just you'].filter(Boolean).join(' · ')}
              </span>
            </span>
            <span className={addPill}>{busy === `s${s.id}` ? 'Adding…' : 'Add'}</span>
          </button>
        ))}
        {!shown.length && <Empty>{list.length ? 'Nothing matches.' : 'Nothing saved yet.'}</Empty>}
      </div>
      <p className="mt-3 text-[12px] text-[#8A919C]">To save one, click the bookmark on any section’s toolbar.</p>
    </>
  );
}

function RoomsTab({ quoteId, m, busy, copy }: { quoteId: number; m: (...xs: Array<string | null | undefined>) => boolean; busy: string | null; copy: (fromQuoteId: number, keys: string[]) => void }) {
  const [rooms, setRooms] = useState<OtherRoom[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const [sel, setSel] = useState<Record<number, string[]>>({});
  useEffect(() => {
    api<{ rooms: OtherRoom[] }>(`/api/quotes/${quoteId}/resources/sections/rooms`).then((j) => setRooms(j.rooms), (e: Error) => setError(e.message));
  }, [quoteId]);
  const shown = useMemo(() => (rooms ?? []).filter((r) => m(r.customer, r.ownerName, ...r.sections.map((s) => s.title))), [rooms, m]);
  if (error) return <Empty>{error}</Empty>;
  if (!rooms) return <Loading />;
  return (
    <>
      <p className="mb-3 text-[13px] text-[#5A6270]">Copy sections from another deal’s room, with their cards. Its comments and the prospect’s activity stay behind, and its customer’s name becomes this one’s.</p>
      <div className="grid gap-2">
        {shown.map((r) => {
          const on = open === r.quoteId;
          const picked = sel[r.quoteId] ?? [];
          return (
            <div key={r.quoteId} className="rounded-[13px] border border-[#E8E4DC] bg-white">
              <button type="button" aria-expanded={on} onClick={() => setOpen(on ? null : r.quoteId)} className="flex w-full items-center gap-3 px-3 py-2.5 text-left">
                <span className="w-9 h-9 rounded-[9px] grid place-items-center flex-none bg-[#F1EEE8] text-[12px] font-extrabold" aria-hidden="true">
                  {initials(r.customer)}
                </span>
                <span className="min-w-0 flex-1">
                  <b className="block truncate text-[13.5px]">{r.customer}</b>
                  <span className="block truncate text-[12px] text-[#8A919C]">{[r.style === 'website' ? 'Website room' : 'Classic room', r.ownerName, `${r.sections.length} ${r.sections.length === 1 ? 'section' : 'sections'}`].filter(Boolean).join(' · ')}</span>
                </span>
                <span className={`text-[#8A919C] transition-transform duration-200 motion-reduce:transition-none ${on ? 'rotate-180' : ''}`} aria-hidden="true">
                  ▾
                </span>
              </button>
              <Collapse open={on}>
                <div className="border-t border-[#F0ECE4] px-2 pt-1.5 pb-2.5">
                  {r.sections.map((s) => {
                    const c = picked.includes(s.key);
                    return (
                      <button
                        key={s.key}
                        type="button"
                        role="checkbox"
                        aria-checked={c}
                        onClick={() => setSel((x) => ({ ...x, [r.quoteId]: c ? picked.filter((k) => k !== s.key) : [...picked, s.key] }))}
                        className="flex w-full items-center gap-2.5 rounded-[9px] px-2 min-h-[42px] text-left hover:bg-[#F7F4EE]"
                      >
                        <span className={`w-5 h-5 flex-none rounded-md border-2 grid place-items-center text-[11px] text-white transition-colors ${c ? 'bg-[#3F8CEA] border-[#3F8CEA]' : 'border-[#C9CDD3]'}`} aria-hidden="true">
                          {c ? '✓' : ''}
                        </span>
                        <span className="min-w-0 flex-1 truncate text-[13.5px]">{s.title}</span>
                        <span className="flex-none text-[11.5px] text-[#8A919C]">{s.cards ? `${s.cards} ${s.cards === 1 ? 'card' : 'cards'}` : sectionTypeName(s.type)}</span>
                      </button>
                    );
                  })}
                  <div className="mt-2 flex justify-end px-1">
                    <button type="button" disabled={!picked.length || !!busy} onClick={() => copy(r.quoteId, r.sections.filter((s) => picked.includes(s.key)).map((s) => s.key))} className="min-h-[40px] px-4 rounded-[10px] bg-teton-ink text-white text-[13px] font-semibold disabled:opacity-40">
                      {busy === `r${r.quoteId}` ? 'Copying…' : picked.length ? `Copy ${picked.length} ${picked.length === 1 ? 'section' : 'sections'}` : 'Pick sections to copy'}
                    </button>
                  </div>
                </div>
              </Collapse>
            </div>
          );
        })}
        {!shown.length && <Empty>{rooms.length ? 'Nothing matches.' : 'No other rooms have sections to copy yet.'}</Empty>}
      </div>
    </>
  );
}

/** "Save section to the library": its name and who can use it. */
export function SaveSectionDialog({ quoteId, section, onClose, onSaved }: { quoteId: number; section: RoomSection | null; onClose: () => void; onSaved: (s: SavedSection) => void }) {
  const [name, setName] = useState('');
  const [shared, setShared] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (!section) return;
    setName(section.title);
    setShared(true);
    setErr(null);
    setBusy(false);
  }, [section]);
  const save = async () => {
    if (!section) return;
    setBusy(true);
    try {
      onSaved((await api<{ saved: SavedSection }>(`/api/quotes/${quoteId}/resources/sections/${section.id}/save`, 'POST', { name, shared })).saved);
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  };
  return (
    <Modal open={!!section} onClose={onClose} label="Save section to the library">
      <form
        className="p-5 sm:p-6"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <h2 className="text-[17px] font-bold">Save section to the library</h2>
        <p className="mt-1.5 text-[13.5px] leading-relaxed text-[#5A6270]">Saves a copy of “{section?.title}” with its content, ready to drop into any room. The customer’s name becomes whichever room it goes into.</p>
        <label className="mt-4 block">
          <span className="text-[12.5px] font-semibold text-[#5A6270]">Name</span>
          <input autoFocus value={name} onChange={(e) => setName(e.target.value)} maxLength={80} className="mt-1 w-full h-11 rounded-[10px] border border-[#D5D9DE] px-3 text-[14px] outline-none focus:border-[#3F8CEA]" />
        </label>
        <div className="mt-4">
          <span className="text-[12.5px] font-semibold text-[#5A6270]">Who can use it</span>
          <SegGroup label="Who can use it" thumbClass="bg-white" className="mt-1 inline-flex gap-0.5 rounded-[11px] bg-[#EEEAE2] p-1">
            {(
              [
                [false, 'Just me'],
                [true, 'Everyone'],
              ] as const
            ).map(([v, l]) => (
              <button key={l} type="button" role="radio" aria-checked={shared === v} onClick={() => setShared(v)} className={`min-h-[36px] rounded-md px-4 text-[13px] font-semibold transition-colors ${shared === v ? 'text-teton-ink' : 'text-[#5A6270]'}`}>
                {l}
              </button>
            ))}
          </SegGroup>
        </div>
        <p className={`${callout} mt-4`}>It shows up in the Saved tab when you add a section, and in Library › Saved sections. Rooms that use it keep their own copy.</p>
        {err && (
          <p className="mt-3 text-[13px] text-[#B4442C]" role="alert">
            {err}
          </p>
        )}
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="min-h-[42px] px-4 rounded-[10px] border border-[#D5D9DE] text-[13.5px] font-semibold">
            Cancel
          </button>
          <button type="submit" disabled={busy || !name.trim()} className="min-h-[42px] px-4 rounded-[10px] bg-teton-ink text-white text-[13.5px] font-semibold disabled:opacity-50">
            {busy ? 'Saving…' : 'Save to library'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
