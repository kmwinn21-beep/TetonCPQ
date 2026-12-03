import { redirect } from 'next/navigation';
import { getDb } from '@/lib/db/client';
import { requirePageUser } from '@/lib/auth/server';
import { allowed } from '@/lib/auth/permissions';
import { getTypes } from '@/lib/data/types';
import { TypesSettings } from '@/components/settings/TypesSettings';

export const dynamic = 'force-dynamic';

export default async function TypesPage() {
  const user = await requirePageUser();
  if (!allowed(user, 'types.manage')) redirect('/settings');
  const db = await getDb();
  return <TypesSettings initial={await getTypes(db)} />;
}
