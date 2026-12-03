import { allowed, type Grantee } from './permissions';
import type { SettingsTab } from '@/components/settings/SettingsTabs';

/** The Settings tabs someone can open: Types with "Manage types"; Users and Permissions for admins. */
export function settingsTabsFor(u: Grantee): SettingsTab[] {
  const out: SettingsTab[] = [];
  if (allowed(u, 'types.manage')) out.push('types');
  if (u.role === 'admin') out.push('users', 'permissions');
  return out;
}
