import { redirect } from 'next/navigation';
import { getDb } from '@/lib/db/client';
import { requirePageUser } from '@/lib/auth/server';
import { allowed } from '@/lib/auth/permissions';
import { listMarkets } from '@/lib/data/markets';
import { MarketsSettings } from '@/components/settings/MarketsSettings';

export const dynamic = 'force-dynamic';

export default async function MarketsPage({ searchParams }: { searchParams: { market?: string } }) {
  const user = await requirePageUser();
  if (!allowed(user, 'markets.manage')) redirect('/settings');
  return <MarketsSettings markets={await listMarkets(await getDb())} openMarket={searchParams.market ?? null} />;
}
