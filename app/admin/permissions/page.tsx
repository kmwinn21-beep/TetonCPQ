import { redirect } from 'next/navigation';

/** Moved to Settings → Permissions. */
export default function OldPermissionsPage() {
  redirect('/settings/permissions');
}
