'use client';

/** Insights: the page title and its tabs (Pricing, Pilots, Sales cycle, Team activity). */
import { useEffect, useState, useTransition } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { SegGroup } from '@/components/form/SegGroup';
import { TABS, type TabKey } from '@/lib/insights/tabs';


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
    start(() => router.push(s ? `${pathname}?${s}` : pathname, { scroll: false }));
  };

  return (
    <div className="max-w-[1320px] mx-auto pb-24">
      <div className="mb-4">
        <h1 className="text-2xl font-semibold">Insights</h1>
        <p className="text-sm text-teton-ui-gray mt-1">Pricing, pilots, the sales cycle and how the team works, from the deals in the app.</p>
      </div>
      <div className="mb-4 -mx-4 px-4 sm:mx-0 sm:px-0 overflow-x-auto">
        <SegGroup label="Insights" thumbClass="bg-white shadow-sm" className="inline-flex rounded-xl bg-[#EEEBE4] p-1 gap-0.5">
          {TABS.map((t) => (
            <button key={t.key} type="button" role="radio" aria-checked={shown === t.key} onClick={() => go(t.key)} className={`min-h-[40px] whitespace-nowrap px-3 sm:px-4 rounded-lg text-[13px] font-semibold transition-colors duration-200 ${shown === t.key ? 'text-teton-ink' : 'text-teton-ui-gray hover:text-teton-ink'}`}>
              {t.label}
            </button>
          ))}
        </SegGroup>
      </div>
      <div className={`transition-opacity duration-200 motion-reduce:transition-none ${pending ? 'opacity-60' : ''}`}>{children}</div>
    </div>
  );
}
