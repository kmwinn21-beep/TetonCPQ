'use client';

/**
 * The Content library page: search (title, file name, tag, deal, product), category tabs, tag and product buttons,
 * and a card per item with how the deals that used it turned out. Upload files, add links and videos, edit
 * categories, and open an item to see its deal rooms, preview it, edit it, replace its file or archive it.
 */
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { SegGroup } from '@/components/form/SegGroup';
import { SavedSections } from './SavedSections';
import { Recordings } from './Recordings';
import { Collapse } from '@/components/form/fields';
import { uploadTo } from '@/lib/resources/upload';
import { tagCounts, winRate, type LibraryCategory, type LibraryItem, type LibraryItemDetail, type LibraryProduct, type Outcome } from '@/lib/data/libraryModel';
import { BasisToggle, FilterBar, ItemFields, Modal, OutcomeBar, Thumb, api, btn, dark, eyebrow, field, kindLabel, rateText, sizeText, useFiltered, useFilters, useLibrary, type LibraryData } from './LibraryParts';

type Meta = { title: string; categoryId: number | null; product: LibraryProduct | null; tags: string[] };

type View = 'content' | 'sections' | 'recordings';

/** The library: its content, the deal room sections people saved, and recordings. ?view=sections / recordings opens on those. */
export function LibraryPage() {
  const [view, setView] = useState<View>('content');
  useEffect(() => {
    const v = new URLSearchParams(window.location.search).get('view');
    if (v === 'sections' || v === 'recordings') setView(v);
  }, []);
  const pick = (v: View) => {
    setView(v);
    const u = new URL(window.location.href);
    if (v !== 'content') u.searchParams.set('view', v);
    else u.searchParams.delete('view');
    window.history.replaceState(null, '', u);
  };
  return (
    <div className="max-w-6xl mx-auto">
      <SegGroup role="tablist" label="Library" thumbClass="bg-white" className="mb-4 inline-flex gap-0.5 rounded-[11px] bg-[#EEEAE2] p-1">
        {(
          [
            ['content', 'Content'],
            ['sections', 'Saved sections'],
            ['recordings', 'Recordings'],
          ] as const
        ).map(([k, l]) => (
          <button key={k} type="button" role="tab" aria-selected={view === k} onClick={() => pick(k)} className={`min-h-[38px] rounded-md px-4 text-[13.5px] font-semibold transition-colors ${view === k ? 'text-teton-ink' : 'text-[#5A6270] hover:text-teton-ink'}`}>
            {l}
          </button>
        ))}
      </SegGroup>
      <div key={view} className="[animation:fadeUp_.18s_ease-out] motion-reduce:[animation:none]">
        {view === 'content' ? <ContentLibrary /> : view === 'sections' ? <SavedSections /> : <Recordings />}
      </div>
    </div>
  );
}

function ContentLibrary() {
  const [archived, setArchived] = useState(false);
  const { data, setData, error, load } = useLibrary(archived);
  const { f, set } = useFilters();
  const [basis, setBasis] = useState<'added' | 'opened'>('added');
  const [open, setOpen] = useState<number | null>(null);
  const [dialog, setDialog] = useState<null | 'upload' | 'link' | 'categories'>(null);
  const sorted = useFiltered(data?.items ?? [], f, basis);
  if (error) return <p className="text-sm text-[#B4442C]">{error}</p>;
  if (!data) return <p className="text-sm text-teton-ui-gray">Loading…</p>;
  const empty = !data.items.length && !archived;
  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 mb-1">
        <h1 className="text-2xl font-semibold flex-1 min-w-[200px]">
          {archived ? 'Archived content' : 'Content library'} <span className="text-[14px] font-medium text-teton-ui-gray">· {data.items.length} item{data.items.length === 1 ? '' : 's'}</span>
        </h1>
        {data.can.categories && !archived && (
          <button type="button" className={btn} onClick={() => setDialog('categories')}>
            ⚙ Categories
          </button>
        )}
        {data.can.add && !archived && (
          <>
            <button type="button" className={btn} onClick={() => setDialog('upload')}>
              ⤒ Upload
            </button>
            <button type="button" className={dark} onClick={() => setDialog('link')}>
              ＋ Link or video
            </button>
          </>
        )}
      </div>
      <p className="text-sm text-teton-ui-gray mb-4">
        Decks, case studies, videos and links anyone can add to their deal rooms, with how the deals that used them turned out.{' '}
        <button type="button" className="font-semibold text-[#1F5FB5] hover:underline" onClick={() => (setArchived(!archived), setOpen(null))}>
          {archived ? '← Back to the library' : 'See archived'}
        </button>
      </p>
      {empty ? (
        <div className="rounded-2xl border border-[#E7E2D9] bg-white px-6 py-12 text-center">
          <div className="text-[34px]" aria-hidden="true">📚</div>
          <h2 className="mt-2 text-[17px] font-semibold">The library is empty</h2>
          <p className="mt-1 text-[13.5px] text-teton-ui-gray max-w-md mx-auto">Upload content here, or save something when you add it to a deal room; it’ll show up for everyone.</p>
          {data.can.add && (
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <button type="button" className={dark} onClick={() => setDialog('upload')}>
                ⤒ Upload to the library
              </button>
              <button type="button" className={btn} onClick={() => setDialog('link')}>
                ＋ Link or video
              </button>
            </div>
          )}
        </div>
      ) : (
        <>
          <FilterBar items={data.items} categories={data.categories} f={f} set={set} />
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className="text-[12px] text-teton-ui-gray">Count deal rooms:</span>
            <div className="w-full sm:w-[380px]">
              <BasisToggle basis={basis} set={setBasis} />
            </div>
          </div>
          {sorted.length ? (
            <div className="mt-3 grid gap-3 grid-cols-[repeat(auto-fill,minmax(220px,1fr))]">
              {sorted.map((it) => (
                <button key={it.id} type="button" onClick={() => setOpen(it.id)} className={`text-left rounded-2xl border bg-white p-3 transition-[border-color,box-shadow] duration-200 hover:border-teton-ink ${open === it.id ? 'border-teton-ink shadow-[0_0_0_1px_#1C2430]' : 'border-[#E7E2D9]'}`}>
                  <Thumb it={it} />
                  <b className="mt-2.5 block text-[14px] leading-snug">{it.title}</b>
                  <span className="mt-0.5 block text-[11.5px] text-teton-ui-gray truncate">
                    {[it.categoryName, kindLabel(it), it.file?.name].filter(Boolean).join(' · ')}
                  </span>
                  {f.q && it.match && it.match !== 'Title' && <span className="mt-1 block text-[11.5px] text-[#1F5FB5] truncate">{it.match}</span>}
                  <OutcomeBar t={it[basis]} />
                </button>
              ))}
            </div>
          ) : (
            <p className="mt-8 text-center text-[13.5px] text-teton-ui-gray">{archived ? 'Nothing archived.' : 'Nothing matches. Try fewer tags or a different search.'}</p>
          )}
          <p className="mt-3 text-[11.5px] text-teton-ui-gray">The bar: green won · coral lost · blue still open. “No decision” and duplicates are left out of won and lost.</p>
        </>
      )}
      <ItemDrawer id={open} data={data} basis={basis} onClose={() => setOpen(null)} onChanged={load} />
      <UploadDialog open={dialog === 'upload'} data={data} onClose={() => setDialog(null)} onDone={() => (setDialog(null), void load())} />
      <LinkDialog open={dialog === 'link'} data={data} onClose={() => setDialog(null)} onDone={() => (setDialog(null), void load())} />
      <CategoriesDialog open={dialog === 'categories'} categories={data.categories} onClose={() => setDialog(null)} onChange={(categories) => (setData({ ...data, categories }), void load())} />
    </div>
  );
}

// ---------------------------------------------------------------- one item

const OUTCOME: Record<Outcome, [string, string]> = { won: ['Won', 'bg-[#E3F4E8] text-[#1F6B3A]'], lost: ['Lost', 'bg-[#FBE3DE] text-[#B23A26]'], open: ['Open', 'bg-[#EEF5FE] text-[#1F5FB5]'], nd: ['No decision', 'bg-[#F1EEE8] text-[#6E737B]'] };
const day = (s: string) => new Date(`${s.replace(' ', 'T')}Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
const dur = (s: number) => (s >= 60 ? `${Math.round(s / 60)} min` : `${s} s`);

function ItemDrawer({ id, data, basis, onClose, onChanged }: { id: number | null; data: LibraryData; basis: 'added' | 'opened'; onClose: () => void; onChanged: () => void }) {
  const [it, setIt] = useState<LibraryItemDetail | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [tab, setTab] = useState<'rooms' | 'preview' | 'details'>('rooms');
  const [b, setB] = useState(basis);
  const [replacing, setReplacing] = useState(false);
  const last = useRef<number | null>(null);
  useEffect(() => setB(basis), [basis]);
  useEffect(() => {
    if (id == null) {
      if (it) {
        setLeaving(true);
        const t = setTimeout(() => (setIt(null), setLeaving(false)), 200);
        return () => clearTimeout(t);
      }
      return;
    }
    setLeaving(false);
    if (last.current !== id) setTab('rooms');
    last.current = id;
    void api<{ item: LibraryItemDetail }>(`/api/library/${id}`).then((j) => setIt(j.item));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
  useEffect(() => {
    if (id == null) return;
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [id, onClose]);
  if (!it) return null;
  const t = it[b];
  const uses = b === 'opened' ? it.uses.filter((u) => u.openedBy > 0) : it.uses;
  const refresh = async (next?: LibraryItemDetail) => {
    setIt(next ?? (await api<{ item: LibraryItemDetail }>(`/api/library/${it.id}`)).item);
    onChanged();
  };
  return (
    <div className="fixed inset-0 z-[80] pointer-events-none" style={{ fontFamily: 'Inter, system-ui, sans-serif' }}>
      <button type="button" tabIndex={-1} aria-label="Close" className={`absolute inset-0 bg-black/20 pointer-events-auto transition-opacity duration-200 sm:hidden ${leaving ? 'opacity-0' : 'opacity-100'}`} onClick={onClose} />
      <aside className={`absolute right-0 top-0 h-full w-full sm:w-[540px] max-w-full bg-white border-l border-[#ECE8DF] shadow-[-12px_0_30px_rgba(0,0,0,.12)] flex flex-col pointer-events-auto ${leaving ? 'drawer-out' : 'drawer-in'}`} aria-label={it.title}>
        <div className="flex items-start gap-3 px-4 sm:px-5 pt-4 pb-3 border-b border-[#F0EDE7]">
          <Thumb it={it} className="w-14 h-14 text-[22px]" />
          <div className="min-w-0 flex-1">
            <b className="block text-[16px] leading-snug">{it.title}</b>
            <span className="block text-[12px] text-teton-ui-gray">
              {[it.categoryName, kindLabel(it), it.file && sizeText(it.file.size), it.createdBy && `added by ${it.createdBy}, ${day(it.createdAt)}`].filter(Boolean).join(' · ')}
            </span>
            {(it.tags.length > 0 || it.product) && (
              <div className="mt-1.5 flex flex-wrap gap-1">
                {it.product && <span className="rounded-full bg-[#E4EFFD] px-2 py-0.5 text-[11px] font-semibold text-[#1F5FB5]">{it.product === 'rm' ? 'Resident Monitoring' : it.product === 'ecall' ? 'Nurse / E-Call' : 'Both products'}</span>}
                {it.tags.map((x) => (
                  <span key={x} className="rounded-full bg-[#F1EEE8] px-2 py-0.5 text-[11px] font-semibold">
                    {x}
                  </span>
                ))}
              </div>
            )}
            {it.archived && <span className="mt-1.5 inline-block rounded-full bg-[#FFF3D6] px-2 py-0.5 text-[11px] font-semibold text-[#5E3E00]">Archived</span>}
          </div>
          <button type="button" className="w-9 h-9 flex-shrink-0 rounded-lg border border-[#E3E6EA] text-teton-ui-gray hover:bg-teton-almost-white" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>
        <div className="flex-1 overflow-y-auto overscroll-contain px-4 sm:px-5 py-3">
          <BasisToggle basis={b} set={setB} />
          <div className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-2">
            {[
              ['Deal rooms', String(t.rooms), ''],
              ['Won', String(t.won), 'text-[#1F6B3A]'],
              ['Lost', String(t.lost), 'text-[#B23A26]'],
              ['Win rate', rateText(t), ''],
            ].map(([k, v, c]) => (
              <div key={k} className="rounded-[10px] bg-[#F7F4EE] px-2.5 py-2">
                <small className="block text-[10.5px] font-semibold uppercase tracking-[.5px] text-teton-ui-gray">{k}</small>
                <b className={`text-[19px] ${c}`}>{v}</b>
                {k === 'Win rate' && winRate(t) != null && <small className="block text-[10.5px] text-teton-ui-gray">of {t.won + t.lost} decided</small>}
              </div>
            ))}
          </div>
          <SegGroup className="relative mt-4 flex rounded-[10px] bg-[#F1EEE8] p-[3px] gap-0.5" thumbClass="bg-white shadow-sm rounded-[8px]" label="Item">
            {(
              [
                ['rooms', `Deal rooms (${uses.length})`],
                ['preview', 'Preview'],
                ['details', 'Details'],
              ] as const
            ).map(([k, l]) => (
              <button key={k} type="button" role="radio" aria-checked={tab === k} onClick={() => setTab(k)} className={`relative z-[1] flex-1 min-h-[34px] rounded-[8px] text-[12.5px] font-semibold transition-colors duration-200 ${tab === k ? 'text-teton-ink' : 'text-teton-ui-gray'}`}>
                {l}
              </button>
            ))}
          </SegGroup>
          {tab === 'rooms' && (
            <div className="mt-2 [animation:fadeIn_.2s_ease-out] motion-reduce:[animation:none]">
              {uses.length ? (
                <ul className="divide-y divide-[#F1EEE7]">
                  {uses.map((u) => (
                    <li key={u.dealId} className="py-2.5 flex flex-wrap items-start gap-x-3 gap-y-1">
                      <div className="min-w-0 flex-1">
                        {u.quoteId ? (
                          <Link href={`/quotes/${u.quoteId}`} className="text-[13.5px] font-semibold hover:underline">
                            {u.dealName}
                          </Link>
                        ) : (
                          <b className="text-[13.5px]">{u.dealName}</b>
                        )}
                        <span className="block text-[11.5px] text-teton-ui-gray">
                          {[u.ownerName, `added ${day(u.addedAt)}${u.addedBy && u.addedBy !== u.ownerName ? ` by ${u.addedBy}` : ''}`, u.removedAt && `removed ${day(u.removedAt)}`].filter(Boolean).join(' · ')}
                        </span>
                      </div>
                      <span className={`rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold whitespace-nowrap ${OUTCOME[u.outcome][1]}`}>
                        {OUTCOME[u.outcome][0]}
                        {u.outcomeAt && u.outcome !== 'open' ? ` · ${day(u.outcomeAt)}` : ''}
                      </span>
                      <span className="basis-full text-[12px] text-[#3A3F47]">{u.openedBy ? `Opened by ${u.openedBy} ${u.openedBy === 1 ? 'person' : 'people'}${u.seconds ? ` · ${dur(u.seconds)}` : ''}` : <span className="text-teton-ui-gray">Not opened by the prospect{u.outcome === 'open' ? ' yet' : ''}</span>}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="py-6 text-center text-[13px] text-teton-ui-gray">{b === 'opened' ? 'No prospect has opened it yet.' : 'Not in any deal room yet. Add it from a deal room’s “＋ Add” menu.'}</p>
              )}
            </div>
          )}
          {tab === 'preview' && (
            <div className="mt-3 [animation:fadeIn_.2s_ease-out] motion-reduce:[animation:none]">
              <Preview it={it} />
            </div>
          )}
          {tab === 'details' && (
            <div className="[animation:fadeIn_.2s_ease-out] motion-reduce:[animation:none]">
              <Details it={it} data={data} onSaved={(n) => void refresh(n)} onReplace={() => setReplacing(true)} />
            </div>
          )}
        </div>
      </aside>
      <ReplaceDialog open={replacing} it={it} onClose={() => setReplacing(false)} onDone={(n) => (setReplacing(false), void refresh(n))} />
    </div>
  );
}

function Preview({ it }: { it: LibraryItemDetail }) {
  const src = `/api/library/${it.id}/file`;
  const m = it.file?.mime ?? '';
  if (it.file && m === 'application/pdf') return <iframe src={src} title={it.title} className="w-full h-[60dvh] rounded-xl border border-[#E7E2D9]" />;
  if (it.file && m.startsWith('image/')) return <img src={src} alt={it.title} className="w-full rounded-xl border border-[#E7E2D9]" />; // eslint-disable-line @next/next/no-img-element
  if (it.file && m.startsWith('video/')) return <video src={src} controls className="w-full rounded-xl bg-black" />;
  if (it.file)
    return (
      <a href={`${src}?dl=1`} className={btn}>
        ⤓ Download {it.file.name}
      </a>
    );
  return (
    <div className="rounded-xl border border-[#E7E2D9] p-3">
      <p className="text-[12.5px] text-teton-ui-gray break-all">{it.url}</p>
      <a href={it.url ?? '#'} target="_blank" rel="noreferrer" className={`${btn} mt-2`}>
        Open ↗
      </a>
    </div>
  );
}

function Details({ it, data, onSaved, onReplace }: { it: LibraryItemDetail; data: LibraryData; onSaved: (n: LibraryItemDetail) => void; onReplace: () => void }) {
  const [v, setV] = useState<Meta>({ title: it.title, categoryId: it.categoryId, product: it.product, tags: it.tags });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => setV({ title: it.title, categoryId: it.categoryId, product: it.product, tags: it.tags }), [it]);
  const changed = v.title !== it.title || v.categoryId !== it.categoryId || v.product !== it.product || JSON.stringify(v.tags) !== JSON.stringify(it.tags);
  const run = async (fn: () => Promise<{ item: LibraryItemDetail }>) => {
    setBusy(true);
    setErr(null);
    try {
      onSaved((await fn()).item);
    } catch (e) {
      setErr((e as Error).message);
    }
    setBusy(false);
  };
  return (
    <div className="mt-1">
      {data.can.edit ? (
        <>
          <ItemFields v={v} set={(p) => setV({ ...v, ...p })} categories={data.categories} tagsKnown={tagCounts(data.items).map((x) => x.tag)} />
          <Collapse open={changed}>
            <div className="flex justify-end gap-2 pt-3">
              <button type="button" className={btn} onClick={() => setV({ title: it.title, categoryId: it.categoryId, product: it.product, tags: it.tags })}>
                Cancel
              </button>
              <button type="button" className={dark} disabled={busy} onClick={() => void run(() => api(`/api/library/${it.id}`, 'PATCH', v))}>
                Save
              </button>
            </div>
          </Collapse>
        </>
      ) : (
        <p className="mt-3 text-[12.5px] text-teton-ui-gray">You can see this item but not change it.</p>
      )}
      {it.file && (
        <div className="mt-4 rounded-xl border border-[#E7E2D9] p-3">
          <div className="flex items-center gap-2">
            <span className="min-w-0 flex-1 text-[13px]">
              <b className="block truncate">{it.file.name}</b>
              <span className="text-[11.5px] text-teton-ui-gray">{sizeText(it.file.size)} · current file</span>
            </span>
            {data.can.edit && (
              <button type="button" className={btn} onClick={onReplace}>
                Replace file
              </button>
            )}
          </div>
          {it.versions.length > 0 && (
            <>
              <p className={eyebrow}>Earlier versions</p>
              <ul className="space-y-1">
                {it.versions.map((x, i) => (
                  <li key={i} className="text-[12px] text-[#3A3F47]">
                    {x.fileName} <span className="text-teton-ui-gray">· replaced {day(x.replacedAt)}{x.replacedBy ? ` by ${x.replacedBy}` : ''} · {x.mode === 'everywhere' ? 'updated everywhere' : 'new deal rooms only'}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
      {it.url && <p className="mt-4 text-[12px] text-teton-ui-gray break-all">Address: {it.url}</p>}
      {data.can.archive && (
        <div className="mt-4 flex justify-end">
          <button type="button" className={`${btn} ${it.archived ? '' : '!text-[#C2412D] !border-[#F3D3CC]'}`} disabled={busy} onClick={() => void run(() => api(`/api/library/${it.id}/archive`, 'POST', { archived: !it.archived }))}>
            {it.archived ? 'Restore to the library' : 'Archive'}
          </button>
        </div>
      )}
      {!it.archived && data.can.archive && <p className="mt-1 text-right text-[11.5px] text-teton-ui-gray">Archiving hides it from the library; deal rooms that use it keep their cards.</p>}
      {err && <p role="alert" className="mt-2 text-[12.5px] text-[#B4442C]">{err}</p>}
    </div>
  );
}

// ---------------------------------------------------------------- upload, link, replace

/** "Choose by type": the server picks the category from what it is (a video goes in Videos, …). */
const BY_TYPE: LibraryCategory = { id: 0, name: 'Choose by type', position: 0, count: 0 };
const mimeOf = (f: File) => f.type || (/\.mov$/i.test(f.name) ? 'video/quicktime' : /\.pdf$/i.test(f.name) ? 'application/pdf' : '');
type Up = { key: string; file: File; progress: number; id?: number; error?: string; title: string };
let seq = 0;

function Drop({ onFiles, multiple = true, label }: { onFiles: (f: File[]) => void; multiple?: boolean; label: string }) {
  const ref = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => ref.current?.click()}
        onDragOver={(e) => (e.preventDefault(), setOver(true))}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          onFiles([...e.dataTransfer.files]);
        }}
        className={`w-full rounded-xl border-[1.5px] border-dashed px-4 py-5 text-center text-[12.5px] transition-colors duration-200 ${over ? 'border-[#1F5FB5] bg-[#F1F7FE]' : 'border-[#C5CAD1] bg-[#FBFAF7] hover:bg-[#F6F3EC]'}`}
      >
        <b className="block text-[13.5px] text-teton-ink">⤒ {label}</b>
        <span className="text-teton-ui-gray">PDF, deck, document, image or video</span>
      </button>
      <input ref={ref} type="file" multiple={multiple} className="hidden" onChange={(e) => (onFiles([...(e.target.files ?? [])]), (e.target.value = ''))} />
    </>
  );
}

function UploadDialog({ open, data, onClose, onDone }: { open: boolean; data: LibraryData; onClose: () => void; onDone: () => void }) {
  const [ups, setUps] = useState<Up[]>([]);
  const [meta, setMeta] = useState<Omit<Meta, 'title'>>({ categoryId: 0, product: null, tags: [] });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (open) {
      setUps([]);
      setErr(null);
      setMeta({ categoryId: 0, product: null, tags: [] });
    }
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const add = (files: File[]) => {
    const next = files.map((file) => ({ key: `u${++seq}`, file, progress: 0, title: file.name.replace(/\.[a-z0-9]{1,6}$/i, '').replace(/[_-]+/g, ' ').trim() }));
    setUps((u) => [...u, ...next]);
    for (const u of next)
      void uploadTo<{ id: number }>('/api/library/upload', new File([u.file], u.file.name, { type: mimeOf(u.file) }), (p) => setUps((l) => l.map((x) => (x.key === u.key ? { ...x, progress: p } : x))))
        .then((r) => setUps((l) => l.map((x) => (x.key === u.key ? { ...x, progress: 1, id: r.id } : x))))
        .catch((e: Error) => setUps((l) => l.map((x) => (x.key === u.key ? { ...x, error: e.message } : x))));
  };
  const ready = ups.filter((u) => u.id);
  const waiting = ups.some((u) => !u.id && !u.error);
  const save = async () => {
    setBusy(true);
    setErr(null);
    try {
      for (const u of ready) await api('/api/library', 'POST', { fileId: u.id, title: u.title, ...meta });
      onDone();
    } catch (e) {
      setErr((e as Error).message);
    }
    setBusy(false);
  };
  return (
    <Modal open={open} onClose={onClose} label="Upload to the library">
      <div className="px-5 pt-5 pb-3 border-b border-[#F0EDE7]">
        <h2 className="text-[17px] font-bold">Upload to the library</h2>
        <p className="text-[12.5px] text-teton-ui-gray">Several files at once is fine; each becomes its own item.</p>
      </div>
      <div className="flex-1 overflow-y-auto px-5 py-3">
        <Drop onFiles={add} label="Drop files here, or browse" />
        {ups.map((u) => (
          <div key={u.key} className="mt-2 flex items-center gap-2 rounded-xl border border-[#E7E2D9] px-2.5 py-2">
            <div className="min-w-0 flex-1">
              <input className="w-full text-[13px] font-semibold outline-none bg-transparent" value={u.title} onChange={(e) => setUps((l) => l.map((x) => (x.key === u.key ? { ...x, title: e.target.value } : x)))} aria-label={`Title for ${u.file.name}`} />
              <span className={`block text-[11.5px] ${u.error ? 'text-[#B4442C]' : 'text-teton-ui-gray'}`}>{u.error ?? `${u.file.name} · ${sizeText(u.file.size)} · ${u.id ? 'uploaded' : `uploading ${Math.round(u.progress * 100)}%`}`}</span>
            </div>
            <button type="button" className="w-8 h-8 rounded-lg text-teton-ui-gray hover:text-[#B4442C]" aria-label={`Remove ${u.file.name}`} onClick={() => setUps((l) => l.filter((x) => x.key !== u.key))}>
              ✕
            </button>
          </div>
        ))}
        <ItemFieldsNoTitle meta={meta} setMeta={setMeta} data={data} />
        {err && <p role="alert" className="mt-2 text-[12.5px] text-[#B4442C]">{err}</p>}
      </div>
      <div className="flex justify-end gap-2 px-5 py-3.5 border-t border-[#F0EDE7] pb-[max(14px,env(safe-area-inset-bottom))]">
        <button type="button" className={btn} onClick={onClose}>
          Cancel
        </button>
        <button type="button" className={dark} disabled={busy || waiting || !ready.length} onClick={() => void save()}>
          {busy ? 'Adding…' : waiting ? 'Uploading…' : `Add ${ready.length > 1 ? `${ready.length} ` : ''}to the library`}
        </button>
      </div>
    </Modal>
  );
}

function ItemFieldsNoTitle({ meta, setMeta, data }: { meta: Omit<Meta, 'title'>; setMeta: (m: Omit<Meta, 'title'>) => void; data: LibraryData }) {
  return (
    <div className="[&>div>label:first-child]:hidden">
      <ItemFields v={{ ...meta, title: '' }} set={(p) => setMeta({ ...meta, ...(({ title: _t, ...r }) => r)({ title: '', ...p }) })} categories={[BY_TYPE, ...data.categories]} tagsKnown={tagCounts(data.items).map((x) => x.tag)} />
    </div>
  );
}

function LinkDialog({ open, data, onClose, onDone }: { open: boolean; data: LibraryData; onClose: () => void; onDone: () => void }) {
  const [url, setUrl] = useState('');
  const [v, setV] = useState<Meta>({ title: '', categoryId: 0, product: null, tags: [] });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (open) {
      setUrl('');
      setErr(null);
      setV({ title: '', categoryId: 0, product: null, tags: [] });
    }
  }, [open]);
  const save = async () => {
    setBusy(true);
    setErr(null);
    try {
      await api('/api/library', 'POST', { url, ...v });
      onDone();
    } catch (e) {
      setErr((e as Error).message);
    }
    setBusy(false);
  };
  return (
    <Modal open={open} onClose={onClose} label="Add a link or video">
      <div className="px-5 pt-5 pb-3 border-b border-[#F0EDE7]">
        <h2 className="text-[17px] font-bold">Add a link or video</h2>
        <p className="text-[12.5px] text-teton-ui-gray">YouTube, Vimeo, Loom and Wistia videos, Canva, Google Slides and Pitch decks, and any site’s embed code (&lt;iframe …&gt;) show inside the deal room; anything else is a link.</p>
      </div>
      <div className="flex-1 overflow-y-auto px-5 py-3">
        <label className="block">
          <span className={eyebrow}>Address</span>
          <input className={field} value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://… or <iframe src=…>" maxLength={5000} autoFocus />
        </label>
        <ItemFields v={v} set={(p) => setV({ ...v, ...p })} categories={[BY_TYPE, ...data.categories]} tagsKnown={tagCounts(data.items).map((x) => x.tag)} />
        {err && <p role="alert" className="mt-2 text-[12.5px] text-[#B4442C]">{err}</p>}
      </div>
      <div className="flex justify-end gap-2 px-5 py-3.5 border-t border-[#F0EDE7] pb-[max(14px,env(safe-area-inset-bottom))]">
        <button type="button" className={btn} onClick={onClose}>
          Cancel
        </button>
        <button type="button" className={dark} disabled={busy || !url.trim()} onClick={() => void save()}>
          {busy ? 'Adding…' : 'Add to library'}
        </button>
      </div>
    </Modal>
  );
}

function ReplaceDialog({ open, it, onClose, onDone }: { open: boolean; it: LibraryItemDetail; onClose: () => void; onDone: (n: LibraryItemDetail) => void }) {
  const [up, setUp] = useState<Up | null>(null);
  const [mode, setMode] = useState<'everywhere' | 'new'>('everywhere');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (open) (setUp(null), setErr(null), setMode('everywhere'));
  }, [open]);
  const openRooms = it.uses.filter((u) => u.outcome === 'open' && !u.removedAt).length;
  const pick = (files: File[]) => {
    const file = files[0];
    if (!file) return;
    const u: Up = { key: `r${++seq}`, file, progress: 0, title: '' };
    setUp(u);
    void uploadTo<{ id: number }>('/api/library/upload', new File([file], file.name, { type: mimeOf(file) }), (p) => setUp((x) => (x ? { ...x, progress: p } : x)))
      .then((r) => setUp((x) => (x ? { ...x, progress: 1, id: r.id } : x)))
      .catch((e: Error) => setUp((x) => (x ? { ...x, error: e.message } : x)));
  };
  const save = async () => {
    setBusy(true);
    setErr(null);
    try {
      onDone((await api<{ item: LibraryItemDetail }>(`/api/library/${it.id}/replace`, 'POST', { fileId: up?.id, mode })).item);
    } catch (e) {
      setErr((e as Error).message);
    }
    setBusy(false);
  };
  const opt = (m: 'everywhere' | 'new', title: string, body: string) => (
    <button type="button" role="radio" aria-checked={mode === m} onClick={() => setMode(m)} className={`w-full text-left rounded-xl border px-3.5 py-3 transition-[border-color,box-shadow] duration-200 ${mode === m ? 'border-teton-ink shadow-[0_0_0_1px_#1C2430]' : 'border-[#E7E2D9] hover:border-[#C5CAD1]'}`}>
      <b className="block text-[13.5px]">{title}</b>
      <span className="block text-[12px] leading-snug text-teton-ui-gray">{body}</span>
    </button>
  );
  return (
    <Modal open={open} onClose={onClose} label="Replace the file">
      <div className="px-5 pt-5 pb-3 border-b border-[#F0EDE7]">
        <h2 className="text-[17px] font-bold">Replace the file?</h2>
        <p className="text-[12.5px] text-teton-ui-gray break-words">
          {it.file?.name}
          {up ? ` → ${up.file.name}` : ''}
        </p>
      </div>
      <div className="flex-1 overflow-y-auto px-5 py-3 space-y-2">
        {!up ? (
          <Drop onFiles={pick} multiple={false} label="Choose the new file" />
        ) : (
          <p className={`text-[12.5px] ${up.error ? 'text-[#B4442C]' : 'text-teton-ui-gray'}`}>{up.error ?? `${sizeText(up.file.size)} · ${up.id ? 'uploaded' : `uploading ${Math.round(up.progress * 100)}%`}`}</p>
        )}
        <div role="radiogroup" aria-label="Where the new file goes" className="space-y-2 pt-1">
          {opt('everywhere', 'Update everywhere', `The ${openRooms} open deal room${openRooms === 1 ? '' : 's'} using it show the new file now. Won and lost deals keep the file they had, so their history stays true.`)}
          {opt('new', 'Only new deal rooms', 'Deal rooms that already have it keep the old file. Anything added from now on gets the new one.')}
        </div>
        <p className="text-[11.5px] text-teton-ui-gray">The old file stays as an earlier version of the item.</p>
        {err && <p role="alert" className="text-[12.5px] text-[#B4442C]">{err}</p>}
      </div>
      <div className="flex justify-end gap-2 px-5 py-3.5 border-t border-[#F0EDE7] pb-[max(14px,env(safe-area-inset-bottom))]">
        <button type="button" className={btn} onClick={onClose}>
          Cancel
        </button>
        <button type="button" className={dark} disabled={busy || !up?.id} onClick={() => void save()}>
          {busy ? 'Replacing…' : 'Replace'}
        </button>
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------- categories

function CategoriesDialog({ open, categories, onClose, onChange }: { open: boolean; categories: LibraryCategory[]; onClose: () => void; onChange: (c: LibraryCategory[]) => void }) {
  const [name, setName] = useState('');
  const [editing, setEditing] = useState<{ id: number; name: string } | null>(null);
  const [deleting, setDeleting] = useState<{ c: LibraryCategory; to: number | null } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const run = async (body: Record<string, unknown>) => {
    setBusy(true);
    setErr(null);
    try {
      onChange((await api<{ categories: LibraryCategory[] }>('/api/library/categories', 'POST', body)).categories);
      return true;
    } catch (e) {
      setErr((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  };
  const move = (i: number, d: -1 | 1) => {
    const ids = categories.map((c) => c.id);
    const j = i + d;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    void run({ action: 'reorder', ids });
  };
  const small = 'w-9 h-9 rounded-lg text-teton-ui-gray hover:bg-teton-almost-white hover:text-teton-ink disabled:opacity-30 flex-shrink-0';
  return (
    <Modal open={open} onClose={onClose} label="Categories">
      <div className="px-5 pt-5 pb-3 border-b border-[#F0EDE7]">
        <h2 className="text-[17px] font-bold">Categories</h2>
        <p className="text-[12.5px] text-teton-ui-gray">Tabs in the library, and a filter when adding to a deal room. Renaming updates every item.</p>
      </div>
      <div className="flex-1 overflow-y-auto px-5 py-2">
        <ul className="divide-y divide-[#F1EEE7]">
          {categories.map((c, i) => (
            <li key={c.id} className="py-1.5">
              <div className="flex items-center gap-1">
                <button type="button" className={small} disabled={busy || i === 0} onClick={() => move(i, -1)} aria-label={`Move ${c.name} up`}>
                  ↑
                </button>
                <button type="button" className={small} disabled={busy || i === categories.length - 1} onClick={() => move(i, 1)} aria-label={`Move ${c.name} down`}>
                  ↓
                </button>
                {editing?.id === c.id ? (
                  <>
                    <input className={`${field} flex-1 min-w-0`} value={editing.name} autoFocus onChange={(e) => setEditing({ id: c.id, name: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && void run({ action: 'rename', id: c.id, name: editing.name }).then((ok) => ok && setEditing(null))} aria-label="Category name" />
                    <button type="button" className={dark} disabled={busy} onClick={() => void run({ action: 'rename', id: c.id, name: editing.name }).then((ok) => ok && setEditing(null))}>
                      Save
                    </button>
                    <button type="button" className={btn} onClick={() => setEditing(null)}>
                      Cancel
                    </button>
                  </>
                ) : (
                  <>
                    <span className="flex-1 min-w-0 truncate text-[13.5px] font-semibold px-1">{c.name}</span>
                    <span className="text-[11.5px] text-teton-ui-gray whitespace-nowrap">
                      {c.count} item{c.count === 1 ? '' : 's'}
                    </span>
                    <button type="button" className={small} onClick={() => setEditing({ id: c.id, name: c.name })} aria-label={`Rename ${c.name}`}>
                      ✎
                    </button>
                    <button type="button" className={small} disabled={categories.length < 2} onClick={() => setDeleting({ c, to: categories.find((x) => x.id !== c.id)?.id ?? null })} aria-label={`Delete ${c.name}`}>
                      🗑
                    </button>
                  </>
                )}
              </div>
              <Collapse open={deleting?.c.id === c.id}>
                {deleting?.c.id === c.id && (
                  <div className="mt-1.5 rounded-xl bg-[#FDF0EE] px-3 py-2.5 text-[12.5px]">
                    {c.count ? (
                      <label className="block">
                        <b>Delete “{c.name}”?</b> Its {c.count} item{c.count === 1 ? '' : 's'} move to:
                        <select className={`${field} mt-1.5`} value={deleting.to ?? ''} onChange={(e) => setDeleting({ c, to: Number(e.target.value) })}>
                          {categories
                            .filter((x) => x.id !== c.id)
                            .map((x) => (
                              <option key={x.id} value={x.id}>
                                {x.name}
                              </option>
                            ))}
                        </select>
                      </label>
                    ) : (
                      <b>Delete “{c.name}”?</b>
                    )}
                    <span className="block mt-1 text-teton-ui-gray">Deal rooms that use these items don’t change.</span>
                    <div className="mt-2 flex justify-end gap-2">
                      <button type="button" className={btn} onClick={() => setDeleting(null)}>
                        Cancel
                      </button>
                      <button type="button" className={`${dark} !bg-[#B23A26]`} disabled={busy} onClick={() => void run({ action: 'delete', id: c.id, moveTo: deleting.to }).then((ok) => ok && setDeleting(null))}>
                        {c.count ? 'Move and delete' : 'Delete'}
                      </button>
                    </div>
                  </div>
                )}
              </Collapse>
            </li>
          ))}
        </ul>
        <div className="mt-2 flex gap-2">
          <input className={`${field} flex-1`} placeholder="New category name" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && name.trim() && void run({ action: 'add', name }).then((ok) => ok && setName(''))} aria-label="New category name" />
          <button type="button" className={btn} disabled={busy || !name.trim()} onClick={() => void run({ action: 'add', name }).then((ok) => ok && setName(''))}>
            ＋ Add
          </button>
        </div>
        {err && <p role="alert" className="mt-2 text-[12.5px] text-[#B4442C]">{err}</p>}
      </div>
      <div className="flex justify-end px-5 py-3.5 border-t border-[#F0EDE7] pb-[max(14px,env(safe-area-inset-bottom))]">
        <button type="button" className={dark} onClick={onClose}>
          Done
        </button>
      </div>
    </Modal>
  );
}

export type { LibraryItem };
