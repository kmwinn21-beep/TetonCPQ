'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { SegGroup } from '@/components/form/SegGroup';

export type SettingsTab = 'types' | 'markets' | 'entities' | 'commission' | 'users' | 'permissions';
const LABEL: Record<SettingsTab, string> = { types: 'Types', markets: 'Markets', entities: 'Entities', commission: 'Commission', users: 'Users', permissions: 'Permissions' };

/** Settings' tabs (only those the person can open); the pill slides to the open one. */
export function SettingsTabs({ tabs }: { tabs: SettingsTab[] }) {
  const pathname = usePathname();
  return (
    <SegGroup role="tablist" label="Settings" thumbClass="bg-teton-ink" className="inline-flex gap-1 rounded-xl bg-[#F1EEE8] p-1 mb-5">
      {tabs.map((t) => {
        const on = pathname === `/settings/${t}` || pathname.startsWith(`/settings/${t}/`);
        return (
          <Link key={t} href={`/settings/${t}`} role="tab" aria-selected={on} aria-pressed={on} className={`px-3.5 min-h-[36px] inline-flex items-center rounded-lg text-[13px] font-semibold transition-colors duration-200 ${on ? 'text-white' : 'text-teton-ui-gray hover:text-teton-ink'}`}>
            {LABEL[t]}
          </Link>
        );
      })}
    </SegGroup>
  );
}
