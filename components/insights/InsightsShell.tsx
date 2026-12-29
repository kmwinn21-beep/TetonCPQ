'use client';

/** Insights: the page title and its tabs (Pricing, Pilots, Sales cycle, Team activity, Deal rooms). */
import { createContext, useContext, useEffect, useState, useTransition } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { SegGroup } from '@/components/form/SegGroup';
import { TABS, type TabKey } from '@/lib/insights/tabs';

/** Moves to another Insights view (a tab or a filter) with the page's loading indicator. Outside Insights: null. */
const Nav = createContext<((href: string) => void) | null>(null);
export const useInsightsNav = () => useContext(Nav);

export function InsightsShell({ tab, children }: { tab: TabKey; children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, start] = useTransition();
  // Moves at once, while the tab loads.
  const [shown, setShown] = useState<TabKey>(tab);
  useEffect(() => setShown(tab), [tab]);

  const go = (k: TabKey) => {
    if (k === tab) return;
    setShown(k);
    const q = new URLSearchParams();
    if (k !== 'pricing') q.set('tab', k);
    const market = params.get('market');
    if (market) q.set('market', market);
    // The pricing and pilot tabs share their filters.
    if ((k === 'pricing' || k === 'pilots') && (tab === 'pricing' || tab === 'pilots')) for (const x of ['period', 'type', 'owner']) if (params.get(x)) q.set(x, params.get(x)!);
    const s = q.toString();
    nav(s ? `${pathname}?${s}` : pathname);
  };
  const nav = (href: string) => start(() => router.push(href, { scroll: false }));

  return (
    <div className="max-w-[1320px] mx-auto pb-24">
      <div className="mb-4">
        <h1 className="text-2xl font-semibold">Insights</h1>
        <p className="text-sm text-teton-ui-gray mt-1">Pricing, pilots, the sales cycle and how the team works, from the deals in the app.</p>
      </div>
      <div className="mb-4 -mx-4 px-4 sm:mx-0 sm:px-0 overflow-x-auto flex items-center gap-3">
        <SegGroup label="Insights" thumbClass="bg-white shadow-sm" className="inline-flex rounded-xl bg-[#EEEBE4] p-1 gap-0.5">
          {TABS.map((t) => (
            <button key={t.key} type="button" role="radio" aria-checked={shown === t.key} onClick={() => go(t.key)} className={`min-h-[40px] whitespace-nowrap px-3 sm:px-4 rounded-lg text-[13px] font-semibold transition-colors duration-200 ${shown === t.key ? 'text-teton-ink' : 'text-teton-ui-gray hover:text-teton-ink'}`}>
              {t.label}
            </button>
          ))}
        </SegGroup>
        <span role="status" aria-live="polite" className={`inline-flex flex-none items-center gap-2 text-[12.5px] font-semibold text-teton-ui-gray transition-opacity duration-200 motion-reduce:transition-none ${pending ? 'opacity-100' : 'opacity-0'}`}>
          {pending && (
            <>
              <span className="h-4 w-4 rounded-full border-2 border-[#D9D3C7] border-t-teton-ink animate-spin motion-reduce:animate-none" aria-hidden="true" />
              Loading…
            </>
          )}
        </span>
      </div>
      <div className="relative" aria-busy={pending}>
        {/* A thin bar sweeping across the top while the next view loads. */}
        <div className={`pointer-events-none absolute inset-x-0 -top-2 h-[3px] overflow-hidden rounded-full transition-opacity duration-200 ${pending ? 'opacity-100' : 'opacity-0'}`} aria-hidden="true">
          <div className="h-full w-1/3 rounded-full bg-[#257de0] animate-[insights-load_1.1s_ease-in-out_infinite] motion-reduce:animate-none motion-reduce:w-full motion-reduce:opacity-60" />
        </div>
        <div className={`transition-opacity duration-200 motion-reduce:transition-none ${pending ? 'opacity-50 pointer-events-none' : ''}`}>
          <Nav.Provider value={nav}>{children}</Nav.Provider>
        </div>
      </div>
    </div>
  );
}
