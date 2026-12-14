import { redirect } from 'next/navigation';
import { getDb } from '@/lib/db/client';
import { requirePageUser } from '@/lib/auth/server';
import { allowed } from '@/lib/auth/permissions';
import { getPlan, listReps } from '@/lib/data/commission';
import { CommissionSettings } from '@/components/settings/CommissionSettings';

export const dynamic = 'force-dynamic';

export default async function CommissionSettingsPage() {
  const user = await requirePageUser();
  if (!allowed(user, 'commission.manage')) redirect('/settings');
  const db = await getDb();
  return <CommissionSettings plan={await getPlan(db)} reps={await listReps(db)} />;
}
