'use client';

/**
 * The deal page's input tabs (one row under the header cards: each tab with its icon, count and a dot when something's
 * needed) and the right panel's Readiness section (what's still needed before the deal is ready).
 */
import { useLayoutEffect, useRef, useState } from 'react';
import { useWatch } from 'react-hook-form';
import type { QuoteDraft } from '@/lib/quote/draft';
import { dealProducts, hasImplementation } from '@/lib/quote/products';
import { normalizePlan } from '@/lib/quote/implementationPlan';
import { PackSvg } from '@/components/resources/CardIcon';
import { TINTS, packIcon } from '@/lib/resources/iconPack';
import { Collapse } from '@/components/form/fields';
import { useFloorPlans } from './FloorPlans';
import { openPanel } from './panelNav';

/** A tab was picked by hand: the header cards close to give the inputs room. */
export const DEAL_TAB_PICKED = 'teton:deal-tab-picked';
const picked = () => window.dispatchEvent(new Event(DEAL_TAB_PICKED));

export type DealTab = 'pricing' | 'communities' | 'implementation' | 'terms' | 'assumptions';
type Tone = 'ok' | 'warn' | 'bad';
type TabItem = { id: DealTab; label: string; icon: string; tint: string; count?: number | null; dot?: Tone | null };

/** The sections each tab holds (the first is where a jump to the tab lands). */
export const TAB_SECTIONS: Record<DealTab, readonly string[]> = {
  pricing: ['pricing', 'scenarios'],
  communities: ['communities'],
  implementation: ['implplan', 'resources'],
  terms: ['terms'],
  assumptions: ['roisetup', 'roiassumptions'],
};
/** The groups inside ROI Assumptions (collapsible on their own). */
export const ASSUMPTION_GROUPS = ['valuation', 'metrics', 'revenue', 'movein', 'falls', 'staffing', 'cfo'] as const;
export const tabOfSection = (id: string): DealTab | null =>
  id === 'assumptions' || id === 'case' || id === 'schedule' || (ASSUMPTION_GROUPS as readonly string[]).includes(id) ? 'assumptions' : ((Object.keys(TAB_SECTIONS) as DealTab[]).find((t) => TAB_SECTIONS[t].includes(id)) ?? null);

function Tile({ icon, tint }: { icon: string; tint: string }) {
  const t = TINTS[tint] ?? TINTS.stone;
  const ic = packIcon(icon) ?? packIcon('document')!;
  return (
    <span className="w-6 h-6 rounded-[7px] grid place-items-center flex-shrink-0" style={{ background: t.bg, color: t.fg }} aria-hidden="true">
      <PackSvg icon={ic} className="w-[14px] h-[14px]" />
    </span>
  );
}
const dotCls: Record<Tone, string> = { ok: 'bg-[#3BA66B]', warn: 'bg-[#E0A43A]', bad: 'bg-[#D9573E]' };

/** The tabs' counts and the readiness rows, from the deal as it's being edited. */
function useDealStatus() {
  const d = useWatch<QuoteDraft>() as QuoteDraft;
  const fp = useFloorPlans();
  const ps = dealProducts(d);
  // Core products added in the price book count too (their items are on the deal).
  const nProducts = ps.length + (d.extraCores ?? []).length;
  const productCount = nProducts ? nProducts + (hasImplementation(ps) ? 1 : 0) : 0;
  const cs = d.communities ?? [];
  const stages = normalizePlan(d.implementationPlan).order.length;
  const withPlan = fp ? cs.filter((c) => fp.plans.some((p) => p.communityId === c.id)).length : null;
  const plansTone: Tone | null = withPlan == null || !cs.length ? null : withPlan === cs.length ? 'ok' : withPlan ? 'warn' : 'bad';
  const tabs: TabItem[] = [
    { id: 'pricing', label: 'Products & pricing', icon: 'pricing', tint: 'lilac', count: productCount || null, dot: productCount ? null : 'bad' },
    { id: 'communities', label: 'Communities', icon: 'building', tint: 'sky', count: cs.length || null, dot: !cs.length ? 'bad' : plansTone && plansTone !== 'ok' ? plansTone : null },
    { id: 'implementation', label: 'Implementation', icon: 'checklist', tint: 'mint', count: stages || null },
    { id: 'terms', label: 'Terms / notes', icon: 'document', tint: 'sand' },
    { id: 'assumptions', label: 'Assumptions', icon: 'dashboard', tint: 'stone', count: TAB_SECTIONS.assumptions.length },
  ];
  return { tabs, productCount, cs, withPlan, plansTone };
}

/** One row of tabs; the selection pill slides to the chosen one. */
export function DealTabs({ tab, onTab }: { tab: DealTab; onTab: (t: DealTab) => void }) {
  const { tabs } = useDealStatus();
  const listRef = useRef<HTMLDivElement>(null);
  const [pill, setPill] = useState<{ x: number; w: number } | null>(null);
  useLayoutEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const measure = () => {
      const el = list.querySelector<HTMLElement>(`[data-tab="${tab}"]`);
      if (el) setPill({ x: el.offsetLeft, w: el.offsetWidth });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(list);
    return () => ro.disconnect();
  }, [tab]);
  // Phones: keep the chosen tab in view in the sideways strip.
  useLayoutEffect(() => {
    // Sideways only (scrollIntoView would move the page too).
    const list = listRef.current;
    const el = list?.querySelector<HTMLElement>(`[data-tab="${tab}"]`);
    if (!list || !el) return;
    if (el.offsetLeft < list.scrollLeft) list.scrollLeft = el.offsetLeft - 8;
    else if (el.offsetLeft + el.offsetWidth > list.scrollLeft + list.clientWidth) list.scrollLeft = el.offsetLeft + el.offsetWidth - list.clientWidth + 8;
  }, [tab]);
  return (
    <div
      ref={listRef}
      role="tablist"
      aria-label="Deal inputs"
      className="relative flex gap-1 rounded-[14px] border border-[#ECE8DF] bg-white p-[5px] overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      onKeyDown={(e) => {
        if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
        const i = tabs.findIndex((t) => t.id === tab);
        const next = tabs[(i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length].id;
        onTab(next);
        picked();
        listRef.current?.querySelector<HTMLElement>(`[data-tab="${next}"]`)?.focus();
      }}
    >
      {pill && (
        <span
          aria-hidden="true"
          className="absolute top-[5px] bottom-[5px] left-0 rounded-[10px] bg-[#F6F4F0] shadow-[inset_0_0_0_1px_#E4E0D6] transition-[transform,width] duration-300 ease-out motion-reduce:transition-none"
          style={{ width: pill.w, transform: `translateX(${pill.x}px)` }}
        />
      )}
      {tabs.map((t) => {
        const on = t.id === tab;
        return (
          <button
            key={t.id}
            type="button"
            role="tab"
            id={`tab-${t.id}`}
            data-tab={t.id}
            aria-selected={on}
            aria-controls={`tabpanel-${t.id}`}
            tabIndex={on ? 0 : -1}
            onClick={() => {
              onTab(t.id);
              picked();
            }}
            className={`relative z-[1] flex-1 basis-0 min-w-max flex items-center justify-center gap-2 h-11 px-3.5 rounded-[10px] text-[13.5px] whitespace-nowrap transition-colors duration-200 ${on ? 'text-teton-ink font-semibold' : 'text-[#4E5562] hover:text-teton-ink'}`}
          >
            <Tile icon={t.icon} tint={t.tint} />
            {t.label}
            {t.count != null && (
              <span className={`min-w-[22px] h-5 px-1.5 rounded-full text-[11px] font-semibold grid place-items-center transition-colors duration-200 ${on ? 'bg-teton-ink text-white' : 'bg-[#E9E5DC] text-[#4E5562]'}`}>{t.count}</span>
            )}
            {t.dot && <span className={`w-2 h-2 rounded-full ${dotCls[t.dot]}`} aria-label={t.dot === 'bad' ? 'Needed' : 'Needs attention'} />}
          </button>
        );
      })}
    </div>
  );
}

/** The right panel's Readiness section: products, communities and floor plans, each a dot; a row jumps to its tab. */
export function ReadinessPanel({ onTab }: { onTab: (t: DealTab) => void }) {
  const { productCount, cs, withPlan, plansTone } = useDealStatus();
  const [open, setOpen] = useState(true);
  const rows: Array<{ label: string; tone: Tone; note: string; go: () => void; action?: string }> = [
    { label: 'Products', tone: productCount ? 'ok' : 'bad', note: productCount ? String(productCount) : 'none yet', go: () => onTab('pricing') },
    {
      label: 'Communities',
      tone: cs.length ? 'ok' : 'bad',
      note: cs.length ? `${cs.length}${cs.some((c) => c.pilot) ? ` · ${cs.filter((c) => c.pilot).length} pilot` : ''}` : 'none yet',
      go: () => onTab('communities'),
    },
    ...(withPlan != null && cs.length && plansTone
      ? [{ label: 'Floor plans', tone: plansTone, note: `${withPlan} of ${cs.length}`, go: () => openPanel('floor-plans'), action: plansTone === 'ok' ? undefined : 'Upload →' }]
      : []),
  ];
  const done = rows.filter((r) => r.tone === 'ok').length;
  return (
    <section className="card" aria-label="Readiness">
      <div className="flex items-center gap-2">
        <button type="button" className="flex flex-1 min-w-0 items-center gap-2 text-left" aria-expanded={open} aria-controls="readiness-body" onClick={() => setOpen((o) => !o)}>
          <svg className={`w-4 h-4 flex-shrink-0 text-teton-ui-gray transition-transform duration-300 motion-reduce:transition-none ${open ? 'rotate-90' : ''}`} viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
            <path fillRule="evenodd" d="M7.2 4.2a.75.75 0 011.06 0l5.25 5.25a.75.75 0 010 1.06l-5.25 5.25a.75.75 0 11-1.06-1.06L11.92 10 7.2 5.28a.75.75 0 010-1.06z" clipRule="evenodd" />
          </svg>
          <h2 className="text-sm font-semibold">Readiness</h2>
        </button>
        <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold whitespace-nowrap ${done === rows.length ? 'bg-[#E3F4EA] text-[#23774A]' : 'bg-[#FFF4D6] text-[#8A5A00]'}`}>
          {done === rows.length ? 'Ready' : `${done} of ${rows.length}`}
        </span>
      </div>
      <Collapse open={open} id="readiness-body">
        <div className="flex gap-[3px] mt-3" aria-hidden="true">
          {rows.map((r) => (
            <i key={r.label} className={`flex-1 h-[5px] rounded-full ${dotCls[r.tone]}`} />
          ))}
        </div>
        <ul className="mt-2 -mx-2">
          {rows.map((r) => (
            <li key={r.label}>
              <button type="button" onClick={r.go} className="w-full flex items-center gap-2.5 px-2 py-1.5 rounded-[9px] text-[13px] text-left hover:bg-teton-off-white">
                <span className={`w-2 h-2 rounded-full flex-shrink-0 ${dotCls[r.tone]}`} aria-hidden="true" />
                {r.label}
                <small className="ml-auto text-[12px] text-[#8A919C]">{r.note}</small>
                {r.action && <span className="text-[12px] font-semibold text-teton-blue">{r.action}</span>}
              </button>
            </li>
          ))}
        </ul>
      </Collapse>
    </section>
  );
}
