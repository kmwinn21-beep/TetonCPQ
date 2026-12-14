import { allowed, type Grantee } from './permissions';
import type { SettingsTab } from '@/components/settings/SettingsTabs';

/** The Settings tabs someone can open: Types with "Manage types", Markets and Contracting entities with "Manage markets"; Commission with "Set commission rates"; Users and Permissions for admins. */
export function settingsTabsFor(u: Grantee): SettingsTab[] {
  const out: SettingsTab[] = [];
  if (allowed(u, 'types.manage')) out.push('types');
  if (allowed(u, 'markets.manage')) out.push('markets', 'entities');
  if (allowed(u, 'commission.manage')) out.push('commission');
  if (u.role === 'admin') out.push('users', 'permissions');
  return out;
}
