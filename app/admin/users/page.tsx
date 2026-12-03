import { redirect } from 'next/navigation';

/** Moved to Settings → Users. */
export default function OldUsersPage() {
  redirect('/settings/users');
}
