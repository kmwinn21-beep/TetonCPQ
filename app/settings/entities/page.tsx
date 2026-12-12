import { redirect } from 'next/navigation';
import { getDb } from '@/lib/db/client';
import { requirePageUser } from '@/lib/auth/server';
import { allowed } from '@/lib/auth/permissions';
import { listMarkets } from '@/lib/data/markets';
import { listEntities } from '@/lib/data/entities';
import { EntitiesSettings } from '@/components/settings/EntitiesSettings';

export const dynamic = 'force-dynamic';

export default async function EntitiesPage() {
  const user = await requirePageUser();
  if (!allowed(user, 'markets.manage')) redirect('/settings');
  const db = await getDb();
  const markets = (await listMarkets(db)).map((m) => ({ code: m.code, name: m.name }));
  return <EntitiesSettings entities={await listEntities(db)} markets={markets} />;
}
