import { redirect } from 'next/navigation';
import { requirePageUser } from '@/lib/auth/server';
import { settingsTabsFor } from '@/lib/auth/settingsTabs';
import { SettingsTabs } from '@/components/settings/SettingsTabs';

export const dynamic = 'force-dynamic';

/** Settings: Types (the lists reps pick from), Markets, Users and Permissions. */
export default async function SettingsLayout({ children }: { children: React.ReactNode }) {
  const user = await requirePageUser();
  const tabs = settingsTabsFor(user);
  if (!tabs.length) redirect('/deals');
  return (
    <div className="max-w-[90rem] mx-auto">
      <SettingsTabs tabs={tabs} />
      {children}
    </div>
  );
}
