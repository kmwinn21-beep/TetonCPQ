'use client';

/**
 * + Add → Floor plans & scope → "Choose scope pages…": a drawer with every scope page the deal can have (the
 * all-communities summary, then each community's summary and its floor plan pages), ticked when they're in. Ticking
 * adds, unticking removes; "With notes / No notes" sets whether the pages show the plans' notes.
 */
import { useEffect, useMemo, useState } from 'react';
import { SegGroup } from '@/components/form/SegGroup';
import { useProposalText } from './EditableText';
import { useScopeData } from './ScopeData';
import { bcPagesOf } from '@/lib/proposal/bcPages';
import { isScopePage, scopePageOrder, scopePlanId, scopeSumId, setScopePages, SCOPE_ALL, type ScopePlanInfo } from '@/lib/proposal/scopePages';
import { planPageCount } from '@/lib/client/scopePdf';

/** A community as the picker shows it. */
export interface ScopeCommunity {
  id: string;
  name: string;
  /** Its care settings, e.g. "Assisted living, Memory care". */
  cares: string;
}

export interface ScopeInfo {
  communities: ScopeCommunity[];
  /** The scope is approved (every community's pages carry the stamp). */
  approved: boolean;
}

// Pages per plan file, kept while the proposal is open (a PDF is read once).
const counted = new Map<number, number>();

/** How many pages each of the deal's plans has (images: one); unknown ones are counted in the background. */
export function usePlanPageCounts(plans: ScopePlanInfo[], fileUrl: ((id: number) => string) | null, active: boolean): Record<number, number> {
  const [, bump] = useState(0);
  useEffect(() => {
    if (!active || !fileUrl) return;
    let live = true;
    for (const p of plans) {
      if (counted.has(p.id)) continue;
      if (p.mime !== 'application/pdf') {
        counted.set(p.id, 1);
        continue;
      }
      counted.set(p.id, 0);
      planPageCount(fileUrl(p.id), p.mime)
        .then((n) => counted.set(p.id, Math.max(1, n)))
        .catch(() => counted.set(p.id, 1))
        .finally(() => live && bump((x) => x + 1));
    }
    bump((x) => x + 1);
    return () => {
      live = false;
    };
  }, [plans, fileUrl, active]);
  return Object.fromEntries(plans.map((p) => [p.id, counted.get(p.id) || 1]));
}

export const planIsCounting = (plans: ScopePlanInfo[]) => plans.some((p) => counted.get(p.id) === 0);

const base = (name: string) => name.replace(/\.[a-z0-9]+$/i, '');

/** The page list after `ids` are in (for the quick adds in + Add). */
export function withScopePages(pages: string[], ids: string[], order: string[]): string[] {
  return setScopePages(pages, Array.from(new Set([...pages.filter(isScopePage), ...ids])), order);
}

function Check({ state }: { state: 'on' | 'off' | 'part' }) {
  return (
    <span aria-hidden="true" className={`w-[18px] h-[18px] flex-shrink-0 rounded-[5px] border-[1.5px] grid place-items-center text-[11px] font-bold text-white transition-colors duration-150 ${state === 'off' ? 'border-teton-pale-gray bg-white' : 'border-[#1F5FB5] bg-[#1F5FB5]'}`}>
      {state === 'on' ? '✓' : state === 'part' ? '–' : ''}
    </span>
  );
}

export function ScopePicker({ open, onClose, info }: { open: boolean; onClose: () => void; info: ScopeInfo }) {
  const { layout, setLayout } = useProposalText();
  const data = useScopeData();
  const plans = useMemo(() => data?.plans ?? [], [data]);
  const counts = usePlanPageCounts(plans, data?.fileUrl ?? null, open);
  const order = useMemo(() => scopePageOrder(info.communities, plans, counts), [info.communities, plans, counts]);
  const pages = bcPagesOf(layout);
  const [shown, setShown] = useState(open);
  const [leaving, setLeaving] = useState(false);
  const [want, setWant] = useState<Set<string>>(new Set());
  const [notes, setNotes] = useState<'on' | 'off'>('on');
  const [after, setAfter] = useState<string>('');
  const [spots, setSpots] = useState<Array<{ id: string; title: string }>>([]);

  // Opening: start from what's in the proposal; closing: keep the last content while it slides out.
  useEffect(() => {
    if (open) {
      setShown(true);
      setLeaving(false);
      setWant(new Set(pages.filter(isScopePage)));
      setNotes(layout.bcScopeNotes === 'off' ? 'off' : 'on');
      const list = Array.from(document.querySelectorAll<HTMLElement>('[data-bc-page]'))
        .map((e) => ({ id: e.dataset.bcPage ?? '', title: e.dataset.bcTitle ?? '' }))
        .filter((p) => p.id && !isScopePage(p.id));
      setSpots(list);
      setAfter(['sitescope', 'contents', 'execsum', 'cover'].find((x) => list.some((p) => p.id === x)) ?? list[list.length - 1]?.id ?? '');
    } else if (shown) {
      setLeaving(true);
      const t = setTimeout(() => {
        setShown(false);
        setLeaving(false);
      }, 200);
      return () => clearTimeout(t);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [open, onClose]);
  if (!shown) return null;

  const inNow = new Set(pages.filter(isScopePage));
  const adds = order.filter((id) => want.has(id) && !inNow.has(id));
  const removes = Array.from(inNow).filter((id) => !want.has(id));
  const notesChanged = (layout.bcScopeNotes === 'off' ? 'off' : 'on') !== notes;
  const toggle = (ids: string[], on: boolean) =>
    setWant((w) => {
      const n = new Set(w);
      for (const id of ids) on ? n.add(id) : n.delete(id);
      return n;
    });
  const stateOf = (ids: string[]): 'on' | 'off' | 'part' => {
    const k = ids.filter((id) => want.has(id)).length;
    return k === 0 ? 'off' : k === ids.length ? 'on' : 'part';
  };
  const apply = () => {
    setLayout((l) => ({ ...l, bcPages: setScopePages(bcPagesOf(l), order.filter((id) => want.has(id)), order, after || null), bcScopeNotes: notes === 'off' ? 'off' : undefined }));
    onClose();
    const first = adds[0];
    if (first)
      setTimeout(() => {
        const el = document.querySelector<HTMLElement>(`[data-bc-page="${CSS.escape(first)}"]`);
        el?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
      }, 260);
  };
  const label =
    adds.length && !removes.length ? `Add ${adds.length} page${adds.length === 1 ? '' : 's'}` : removes.length && !adds.length ? `Remove ${removes.length} page${removes.length === 1 ? '' : 's'}` : adds.length || removes.length ? 'Update pages' : notesChanged ? 'Save' : 'No changes';
  // A plain function, not a component, so ticking doesn't remount the rows (and lose keyboard focus).
  const row = ({ id, title, sub, kid = false, thumb }: { id: string; title: string; sub?: string; kid?: boolean; thumb: 'page' | 'plan' }) => (
    <label key={id} className={`flex items-center gap-2.5 min-h-[44px] py-1.5 pr-1 cursor-pointer rounded-lg hover:bg-teton-almost-white ${kid ? 'pl-7' : 'pl-1'}`}>
      <input type="checkbox" className="sr-only peer" checked={want.has(id)} onChange={(e) => toggle([id], e.target.checked)} />
      <span className="peer-focus-visible:ring-2 peer-focus-visible:ring-[#3F8CEA] rounded-[5px]">
        <Check state={want.has(id) ? 'on' : 'off'} />
      </span>
      <span aria-hidden="true" className={`w-7 h-8 flex-shrink-0 rounded border border-teton-off-white grid place-items-center text-[11px] text-teton-light-gray ${thumb === 'plan' ? 'bg-[repeating-linear-gradient(90deg,#F4F2EE_0_5px,#fff_5px_7px)]' : 'bg-white'}`}>{thumb === 'page' ? '▤' : ''}</span>
      <span className="flex-1 min-w-0">
        <span className="block truncate text-[12.5px] font-semibold text-teton-ink">{title}</span>
        {sub && <span className="block truncate text-[11px] text-teton-ui-gray">{sub}</span>}
      </span>
      {inNow.has(id) && <span className="flex-shrink-0 text-[10px] font-semibold text-teton-light-gray">In</span>}
    </label>
  );

  return (
    <div data-edit-ui className="no-print fixed inset-0 z-[40]" style={{ fontFamily: 'Inter, system-ui, sans-serif' }}>
      <div className={`absolute inset-0 bg-[rgba(15,23,32,.28)] transition-opacity duration-200 motion-reduce:transition-none ${leaving ? 'opacity-0' : 'opacity-100'}`} onClick={onClose} aria-hidden="true" />
      <div role="dialog" aria-modal="true" aria-label="Add scope pages" className={`absolute right-0 top-0 h-full w-[520px] max-w-full bg-white text-teton-ink shadow-xl flex flex-col ${leaving ? 'drawer-out' : 'drawer-in'}`}>
        <div className="px-5 pt-4 pb-3 border-b border-teton-off-white">
          <div className="flex items-center gap-2">
            <h3 className="flex-1 text-[16px] font-bold">Add scope pages</h3>
            <button type="button" className="w-9 h-9 rounded-lg border border-teton-pale-gray text-teton-ui-gray text-xs" onClick={onClose} aria-label="Close">
              ✕
            </button>
          </div>
          <p className="mt-1 text-[12px] leading-[1.45] text-teton-ui-gray">Tick the pages to add. Pages already in the proposal are ticked; untick one to remove it. Order: all-communities summary, then each community’s summary followed by its plans.</p>
          <SegGroup className="relative mt-3 inline-flex rounded-[9px] bg-[#F1EEE8] p-[3px] gap-0.5" thumbClass="bg-white shadow-sm rounded-[7px]" label="Plan notes">
            {(['on', 'off'] as const).map((v) => (
              <button key={v} type="button" role="radio" aria-checked={notes === v} className={`relative z-[1] px-3 py-1.5 min-h-[32px] rounded-[7px] text-[12px] transition-colors duration-200 ${notes === v ? 'font-semibold text-teton-ink' : 'text-teton-ui-gray'}`} onClick={() => setNotes(v)}>
                {v === 'on' ? 'With notes' : 'No notes'}
              </button>
            ))}
          </SegGroup>
        </div>
        <div className="flex-1 overflow-y-auto overscroll-contain px-4 py-2">
          {row({ id: SCOPE_ALL, title: 'All communities summary', sub: '1 page · every community and the devices by room type', thumb: 'page' })}
          {info.communities.map((c) => {
            const own = plans.filter((p) => p.communityId === c.id);
            const ids = [scopeSumId(c.id), ...own.flatMap((p) => Array.from({ length: counts[p.id] ?? 1 }, (_, i) => scopePlanId(p.id, i + 1)))];
            const st = stateOf(ids);
            return (
              <div key={c.id} className="mt-2 pt-2 border-t border-teton-off-white">
                <label className="flex items-center gap-2.5 min-h-[44px] pl-1 pr-1 cursor-pointer rounded-lg hover:bg-teton-almost-white">
                  <input type="checkbox" className="sr-only peer" checked={st === 'on'} onChange={() => toggle(ids, st !== 'on')} aria-label={`Every page for ${c.name}`} />
                  <span className="peer-focus-visible:ring-2 peer-focus-visible:ring-[#3F8CEA] rounded-[5px]">
                    <Check state={st} />
                  </span>
                  <span className="flex-1 min-w-0 truncate text-[13px] font-bold">
                    {c.name}
                    {c.cares && <span className="font-normal text-[11.5px] text-teton-ui-gray"> · {c.cares}</span>}
                  </span>
                  <span className={`flex-shrink-0 rounded-full px-2 py-[2px] text-[10.5px] font-bold ${info.approved ? 'bg-[#E6F4EA] text-[#1F6B3A]' : 'bg-[#FFF4D6] text-[#8A5A00]'}`}>{info.approved ? '✓ Approved' : 'Not approved'}</span>
                </label>
                {row({ id: scopeSumId(c.id), title: 'Community summary', sub: 'Cards, devices by room type, notes', kid: true, thumb: 'page' })}
                {own.map((p) => {
                  const n = counts[p.id] ?? 1;
                  const noteCount = (data?.notes ?? []).filter((x) => x.planId === p.id).length;
                  return Array.from({ length: n }, (_, i) => (
                    row({ id: scopePlanId(p.id, i + 1), title: `${base(p.name)}${n > 1 ? ` · page ${i + 1}` : ''}`, sub: i === 0 && noteCount ? `${noteCount} note${noteCount === 1 ? '' : 's'}` : undefined, kid: true, thumb: 'plan' })
                  ));
                })}
                {!own.length && <p className="pl-7 py-1.5 text-[11.5px] text-teton-light-gray">No floor plans uploaded yet</p>}
              </div>
            );
          })}
          {planIsCounting(plans) && <p className="py-2 text-[11px] text-teton-light-gray">Counting floor plan pages…</p>}
        </div>
        <div className="flex flex-wrap items-center gap-2 px-5 py-3 pb-[max(.75rem,env(safe-area-inset-bottom))] border-t border-teton-off-white">
          <label className="flex-1 min-w-0 flex items-center gap-1.5 text-[12px] text-teton-ui-gray">
            Add after
            <select value={after} onChange={(e) => setAfter(e.target.value)} className="min-w-0 max-w-[200px] h-9 rounded-lg border border-teton-pale-gray bg-white px-2 text-[12px] font-semibold text-teton-ink" aria-label="Add new pages after">
              {spots.map((p, i) => (
                <option key={p.id} value={p.id}>
                  {i + 1}. {p.title}
                </option>
              ))}
            </select>
          </label>
          <button type="button" disabled={!adds.length && !removes.length && !notesChanged} onClick={apply} className="h-10 px-4 rounded-lg bg-teton-ink text-white text-[13px] font-semibold hover:bg-black disabled:opacity-40 disabled:cursor-default">
            {label}
          </button>
        </div>
      </div>
    </div>
  );
}
