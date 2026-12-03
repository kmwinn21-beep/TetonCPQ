import { redirect } from 'next/navigation';
import { requirePageUser } from '@/lib/auth/server';
import { settingsTabsFor } from '@/lib/auth/settingsTabs';

export const dynamic = 'force-dynamic';

export default async function SettingsHome() {
  const tabs = settingsTabsFor(await requirePageUser());
  redirect(tabs.length ? `/settings/${tabs[0]}` : '/deals');
}
