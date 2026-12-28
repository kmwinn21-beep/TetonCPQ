'use client';

/**
 * Pieces shared by the Content library page and the deal room's "Add from the library" picker: loading the library,
 * the search / category / tag / product / sort filters, an item's thumbnail and its won-lost-open bar, and a dialog
 * shell that animates in and out.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { SegGroup } from '@/components/form/SegGroup';
import { PRODUCT_LABEL, SORTS, filterItems, tagCounts, winRate, type LibraryCan, type LibraryCategory, type LibraryItem, type LibraryProduct, type LibrarySort, type Tally } from '@/lib/data/libraryModel';

export interface LibraryData {
  items: LibraryItem[];
  categories: LibraryCategory[];
  can: LibraryCan;
  promptOn: boolean;
}

export async function api<T>(url: string, method = 'GET', body?: unknown): Promise<T> {
  const r = await fetch(url, { method, cache: 'no-store', headers: body === undefined ? undefined : { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
  const j = (await r.json().catch(() => ({}))) as T & { error?: string };
  if (!r.ok) throw new Error(j.error ?? 'Something went wrong. Try again.');
  return j;
}

export function useLibrary(archived = false) {
  const [data, setData] = useState<LibraryData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    try {
      setData(await api<LibraryData>(`/api/library${archived ? '?archived=1' : ''}`));
    } catch (e) {
      setError((e as Error).message);
    }
  }, [archived]);
  useEffect(() => {
    void load();
  }, [load]);
  return { data, setData, error, load };
}

export interface Filters {
  q: string;
  categoryId: number | null;
  tags: string[];
  product: LibraryProduct | null;
  sort: LibrarySort;
}
export function useFilters(start: Partial<Filters> = {}) {
  const [f, setF] = useState<Filters>({ q: '', categoryId: null, tags: [], product: null, sort: 'won', ...start });
  const set = (p: Partial<Filters>) => setF((x) => ({ ...x, ...p }));
  return { f, set };
}
export function useFiltered(items: LibraryItem[], f: Filters, basis: 'added' | 'opened' = 'added') {
  return useMemo(() => filterItems(items, { ...f, basis }), [items, f, basis]);
}

const chip = (on: boolean) =>
  `inline-flex items-center gap-1 min-h-[32px] px-3 rounded-full text-[12.5px] font-semibold whitespace-nowrap transition-colors duration-200 motion-reduce:transition-none ${on ? 'bg-teton-ink text-white' : 'bg-[#F1EEE8] text-[#3A3F47] hover:bg-[#E8E3DA]'}`;

/** Search, category tabs (with counts), tag buttons (all of them must match), product buttons and the sort. */
export function FilterBar({ items, categories, f, set, compact = false }: { items: LibraryItem[]; categories: LibraryCategory[]; f: Filters; set: (p: Partial<Filters>) => void; compact?: boolean }) {
  const [allTags, setAllTags] = useState(false);
  const tags = tagCounts(items);
  const shownTags = allTags ? tags : tags.slice(0, compact ? 6 : 10);
  const toggleTag = (t: string) => set({ tags: f.tags.some((x) => x.toLowerCase() === t.toLowerCase()) ? f.tags.filter((x) => x.toLowerCase() !== t.toLowerCase()) : [...f.tags, t] });
  const counts = new Map<number, number>();
  for (const it of items) if (it.categoryId != null) counts.set(it.categoryId, (counts.get(it.categoryId) ?? 0) + 1);
  return (
    <div className="min-w-0">
      <label className="flex items-center gap-2 h-11 rounded-xl border border-[#D5D9DE] bg-white px-3 focus-within:border-[#3F8CEA] focus-within:ring-[3px] focus-within:ring-[#3F8CEA]/15">
        <svg className="w-4 h-4 text-teton-ui-gray flex-shrink-0" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M21 21l-4.3-4.3" strokeLinecap="round" /></svg>
        <input className="flex-1 min-w-0 bg-transparent outline-none text-[14px]" placeholder="Search by name, file, tag, deal or product" value={f.q} onChange={(e) => set({ q: e.target.value })} aria-label="Search the library" />
        {f.q && (
          <button type="button" className="w-7 h-7 rounded-md text-teton-ui-gray hover:bg-teton-almost-white" onClick={() => set({ q: '' })} aria-label="Clear the search">
            ✕
          </button>
        )}
      </label>
      <div className="mt-2.5 flex gap-1 border-b border-[#E7E2D9] overflow-x-auto" role="tablist" aria-label="Categories">
        {[{ id: null as number | null, name: 'All', n: items.length }, ...categories.map((c) => ({ id: c.id as number | null, name: c.name, n: counts.get(c.id) ?? 0 }))].map((c) => (
          <button
            key={c.id ?? 'all'}
            type="button"
            role="tab"
            aria-selected={f.categoryId === c.id}
            onClick={() => set({ categoryId: c.id })}
            className={`px-2.5 py-2 -mb-px border-b-2 text-[13px] font-semibold whitespace-nowrap transition-colors duration-200 ${f.categoryId === c.id ? 'border-teton-ink text-teton-ink' : 'border-transparent text-teton-ui-gray hover:text-teton-ink'}`}
          >
            {c.name} <span className="font-medium text-[#9AA0A8]">{c.n}</span>
          </button>
        ))}
      </div>
      {tags.length > 0 && (
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
          <span className="text-[10.5px] font-bold uppercase tracking-[.7px] text-teton-ui-gray mr-0.5">Tags</span>
          {shownTags.map((t) => {
            const on = f.tags.some((x) => x.toLowerCase() === t.tag.toLowerCase());
            return (
              <button key={t.tag} type="button" aria-pressed={on} className={chip(on)} onClick={() => toggleTag(t.tag)}>
                {t.tag}
                {on && <span aria-hidden="true">✕</span>}
              </button>
            );
          })}
          {tags.length > shownTags.length && (
            <button type="button" className={chip(false)} onClick={() => setAllTags(true)}>
              ＋{tags.length - shownTags.length} more
            </button>
          )}
          {allTags && tags.length > (compact ? 6 : 10) && (
            <button type="button" className="text-[12px] font-semibold text-[#1F5FB5] hover:underline px-1" onClick={() => setAllTags(false)}>
              Fewer
            </button>
          )}
        </div>
      )}
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <span className="text-[10.5px] font-bold uppercase tracking-[.7px] text-teton-ui-gray mr-0.5">Product</span>
        {(['rm', 'ecall'] as const).map((p) => (
          <button key={p} type="button" aria-pressed={f.product === p} className={chip(f.product === p)} onClick={() => set({ product: f.product === p ? null : p })}>
            {PRODUCT_LABEL[p]}
          </button>
        ))}
        <span className="flex-1" />
        <label className="flex items-center gap-1.5 text-[12px] text-teton-ui-gray">
          Sort
          <select className="h-8 rounded-lg border border-[#D5D9DE] bg-white px-2 text-[12.5px] font-semibold text-teton-ink" value={f.sort} onChange={(e) => set({ sort: e.target.value as LibrarySort })}>
            {Object.entries(SORTS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
      </div>
    </div>
  );
}

const KIND_LOOK: Record<string, [string, string]> = {
  pdf: ['📄', 'bg-gradient-to-br from-[#FBE3DE] to-[#F7C7BC]'],
  video: ['▶', 'bg-gradient-to-br from-[#1C232C] to-[#3A4656] text-white'],
  link: ['🔗', 'bg-gradient-to-br from-[#E6EEFB] to-[#C9DBF5]'],
  deck: ['🗂', 'bg-gradient-to-br from-[#FFF0D6] to-[#F6D79A]'],
  image: ['🖼', 'bg-gradient-to-br from-[#E8F3EC] to-[#C6E3D0]'],
  doc: ['📝', 'bg-gradient-to-br from-[#EEF0F2] to-[#D9DDE2]'],
};
export function lookOf(it: Pick<LibraryItem, 'kind' | 'file' | 'provider'>): [string, string] {
  if (it.kind === 'video' || (it.kind === 'embed' && !['canva', 'gslides', 'pitch', 'web'].includes(it.provider ?? ''))) return KIND_LOOK.video;
  if (it.kind === 'embed') return KIND_LOOK.deck;
  if (it.kind === 'link') return KIND_LOOK.link;
  const m = it.file?.mime ?? '';
  if (m === 'application/pdf') return KIND_LOOK.pdf;
  if (m.startsWith('image/')) return KIND_LOOK.image;
  if (/presentation|powerpoint/.test(m)) return KIND_LOOK.deck;
  return KIND_LOOK.doc;
}
export function kindLabel(it: Pick<LibraryItem, 'kind' | 'file' | 'provider'>): string {
  if (it.kind === 'link') return 'Link';
  if (it.kind === 'embed') return ({ canva: 'Canva', gslides: 'Google Slides', pitch: 'Pitch', youtube: 'YouTube', vimeo: 'Vimeo', loom: 'Loom', wistia: 'Wistia' } as Record<string, string>)[it.provider ?? ''] ?? 'Embed';
  if (it.kind === 'video') return 'Video';
  const ext = it.file?.name.match(/\.([a-z0-9]{1,6})$/i)?.[1];
  return ext ? ext.toUpperCase() : 'File';
}
export function Thumb({ it, className = 'h-[74px] text-[22px]' }: { it: Pick<LibraryItem, 'kind' | 'file' | 'provider'>; className?: string }) {
  const [icon, cls] = lookOf(it);
  return (
    <div className={`rounded-[10px] grid place-items-center flex-shrink-0 ${cls} ${className}`} aria-hidden="true">
      {icon}
    </div>
  );
}
export const sizeText = (n: number) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

/** Green won · coral lost · blue open (no decision left out), with the counts. */
export function OutcomeBar({ t, short = false }: { t: Tally; short?: boolean }) {
  const decided = t.won + t.lost + t.open;
  const pct = (n: number) => `${decided ? (100 * n) / decided : 0}%`;
  return (
    <div>
      <div className="mt-2 flex h-[7px] rounded-full overflow-hidden bg-[#EEE9E0]" role="img" aria-label={`${t.won} won, ${t.lost} lost, ${t.open} open`}>
        <i className="block bg-[#2E9A5B]" style={{ width: pct(t.won) }} />
        <i className="block bg-[#D9553F]" style={{ width: pct(t.lost) }} />
        <i className="block bg-[#8DB4EA]" style={{ width: pct(t.open) }} />
      </div>
      <div className="mt-1 flex flex-wrap justify-between gap-x-2 text-[11.5px] text-teton-ui-gray">
        <span>{t.rooms ? `${short ? '' : 'In '}${t.rooms} deal room${t.rooms === 1 ? '' : 's'}` : 'Not in any deal room yet'}</span>
        {t.rooms > 0 && (
          <span>
            <b className="font-semibold text-[#1F6B3A]">{t.won} won</b> · {t.lost} lost{short ? '' : ` · ${t.open} open`}
          </span>
        )}
      </div>
    </div>
  );
}
export const rateText = (t: Tally) => {
  const r = winRate(t);
  return r == null ? '—' : `${r}%`;
};

/** A dialog: a sheet from the bottom on phones, centered on wider screens; animates in and out. */
export function Modal({ open, onClose, label, wide = false, children }: { open: boolean; onClose: () => void; label: string; wide?: boolean; children: React.ReactNode }) {
  const [shown, setShown] = useState(open);
  const [kids, setKids] = useState(children);
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    if (open) {
      setShown(true);
      setLeaving(false);
      setKids(children);
    } else if (shown) {
      setLeaving(true);
      const t = setTimeout(() => (setShown(false), setLeaving(false)), 200);
      return () => clearTimeout(t);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, children]);
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [open, onClose]);
  if (!shown || typeof document === 'undefined') return null;
  return createPortal(
    <div className="fixed inset-0 z-[95] flex items-end sm:items-center justify-center sm:p-6 whitespace-normal text-left" role="dialog" aria-modal="true" aria-label={label} style={{ fontFamily: 'Inter, system-ui, sans-serif' }}>
      <button type="button" tabIndex={-1} aria-label="Close" className={`absolute inset-0 bg-black/45 transition-opacity duration-200 motion-reduce:transition-none ${leaving ? 'opacity-0' : 'opacity-100 [animation:fadeIn_.2s_ease-out]'}`} onClick={onClose} />
      <div
        className={`relative w-full ${wide ? 'sm:w-[min(1000px,100%)]' : 'sm:w-[540px]'} max-h-[92dvh] flex flex-col bg-white text-teton-ink rounded-t-[18px] sm:rounded-[18px] shadow-[0_24px_60px_rgba(0,0,0,.28)] transition-[opacity,transform] duration-200 motion-reduce:transition-none ${
          leaving ? 'opacity-0 translate-y-3' : '[animation:sheetUp_.25s_ease-out] sm:[animation:fadeScale_.2s_ease-out] motion-reduce:[animation:none]'
        }`}
      >
        {open ? children : kids}
      </div>
    </div>,
    document.body,
  );
}

export const btn = 'inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3.5 rounded-[10px] border border-[#D5D9DE] bg-white text-[13px] font-semibold text-teton-ink hover:bg-teton-almost-white disabled:opacity-50 whitespace-nowrap transition-colors duration-200';
export const dark = 'inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3.5 rounded-[10px] bg-teton-ink text-white text-[13px] font-semibold hover:bg-black disabled:opacity-50 whitespace-nowrap transition-colors duration-200';
export const field = 'w-full h-10 rounded-[10px] border border-[#D5D9DE] bg-white px-3 text-[13.5px] outline-none focus:border-[#3F8CEA] focus:ring-[3px] focus:ring-[#3F8CEA]/15';
export const eyebrow = 'block mb-1 mt-3 text-[10.5px] font-bold uppercase tracking-[.8px] text-teton-ui-gray';

/** Title, category, product and tags (the upload, link, save-to-library and edit forms). */
export function ItemFields({
  v,
  set,
  categories,
  tagsKnown,
}: {
  v: { title: string; categoryId: number | null; product: LibraryProduct | null; tags: string[] };
  set: (p: Partial<{ title: string; categoryId: number | null; product: LibraryProduct | null; tags: string[] }>) => void;
  categories: LibraryCategory[];
  tagsKnown: string[];
}) {
  const [tag, setTag] = useState('');
  const add = (t: string) => {
    const s = t.replace(/,/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40);
    if (s && !v.tags.some((x) => x.toLowerCase() === s.toLowerCase())) set({ tags: [...v.tags, s].slice(0, 12) });
    setTag('');
  };
  const suggest = tag.trim() ? tagsKnown.filter((t) => t.toLowerCase().includes(tag.trim().toLowerCase()) && !v.tags.some((x) => x.toLowerCase() === t.toLowerCase())).slice(0, 5) : [];
  return (
    <div>
      <label className="block">
        <span className={eyebrow}>Title</span>
        <input className={field} value={v.title} maxLength={160} onChange={(e) => set({ title: e.target.value })} />
      </label>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-2">
        <label className="block min-w-0">
          <span className={eyebrow}>Category</span>
          <select className={field} value={v.categoryId ?? ''} onChange={(e) => set({ categoryId: e.target.value ? Number(e.target.value) : null })}>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <label className="block min-w-0">
          <span className={eyebrow}>Product</span>
          <select className={field} value={v.product ?? ''} onChange={(e) => set({ product: (e.target.value || null) as LibraryProduct | null })}>
            <option value="">Any / not specific</option>
            {(['rm', 'ecall', 'both'] as const).map((p) => (
              <option key={p} value={p}>
                {p === 'rm' ? 'Teton Resident Monitoring' : p === 'ecall' ? 'Teton Nurse / E-Call' : 'Both products'}
              </option>
            ))}
          </select>
        </label>
      </div>
      <span className={eyebrow}>
        Tags <span className="normal-case tracking-normal font-medium">(optional)</span>
      </span>
      <div className="flex flex-wrap gap-1.5 items-center rounded-[10px] border border-[#D5D9DE] px-2 py-1.5 focus-within:border-[#3F8CEA] focus-within:ring-[3px] focus-within:ring-[#3F8CEA]/15">
        {v.tags.map((t) => (
          <span key={t} className="inline-flex items-center gap-1 rounded-full bg-teton-ink text-white px-2.5 py-1 text-[12px] font-semibold">
            {t}
            <button type="button" aria-label={`Remove ${t}`} className="opacity-80 hover:opacity-100" onClick={() => set({ tags: v.tags.filter((x) => x !== t) })}>
              ✕
            </button>
          </span>
        ))}
        <input
          className="flex-1 min-w-[120px] h-8 outline-none text-[13px]"
          placeholder={v.tags.length ? 'Add another…' : 'e.g. memory care, falls'}
          value={tag}
          onChange={(e) => (e.target.value.endsWith(',') ? add(e.target.value) : setTag(e.target.value))}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              add(tag);
            } else if (e.key === 'Backspace' && !tag && v.tags.length) set({ tags: v.tags.slice(0, -1) });
          }}
          onBlur={() => tag && add(tag)}
          aria-label="Add a tag"
        />
      </div>
      {suggest.length > 0 && (
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {suggest.map((t) => (
            <button key={t} type="button" className="rounded-full bg-[#F1EEE8] px-2.5 py-1 text-[12px] font-semibold hover:bg-[#E8E3DA]" onMouseDown={(e) => (e.preventDefault(), add(t))}>
              ＋ {t}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Added to the deal room vs opened by the prospect. */
export function BasisToggle({ basis, set }: { basis: 'added' | 'opened'; set: (b: 'added' | 'opened') => void }) {
  return (
    <SegGroup className="relative flex rounded-[10px] bg-[#F1EEE8] p-[3px] gap-0.5" thumbClass="bg-white shadow-sm rounded-[8px]" label="Count deal rooms">
      {(['added', 'opened'] as const).map((b) => (
        <button key={b} type="button" role="radio" aria-checked={basis === b} onClick={() => set(b)} className={`relative z-[1] flex-1 min-h-[34px] px-3 rounded-[8px] text-[12.5px] font-semibold transition-colors duration-200 ${basis === b ? 'text-teton-ink' : 'text-teton-ui-gray'}`}>
          {b === 'added' ? 'Added to the deal room' : 'Opened by the prospect'}
        </button>
      ))}
    </SegGroup>
  );
}
