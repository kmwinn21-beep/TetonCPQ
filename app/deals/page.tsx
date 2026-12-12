import { getDb } from '@/lib/db/client';
import { listDeals } from '@/lib/data/quotes';
import { requirePageUser } from '@/lib/auth/server';
import { DealsModule } from '@/components/deals/DealsModule';
import { allowed } from '@/lib/auth/permissions';
import { lastViewedMarket, listMarkets } from '@/lib/data/markets';
import { homeOf, switcherMarkets, viewMarket } from '@/lib/markets/access';

export const dynamic = 'force-dynamic';

export default async function DealsPage({ searchParams }: { searchParams: { view?: string; reason?: string; archived?: string } }) {
  const user = await requirePageUser();
  const db = await getDb();
  const deals = await listDeals(db, user.id, user);
  // The market switcher (people with more than one market to look at) or, for everyone else once more than one
  // market is live, a quiet chip saying which market (and currency) this is.
  const markets = await listMarkets(db);
  const options = switcherMarkets(user, markets, deals.filter((d) => !d.archived).map((d) => d.market));
  const current = viewMarket(user, await lastViewedMarket(db, user.id), options);
  const home = markets.find((m) => m.code === homeOf(user));
  const chip = current == null && home && markets.filter((m) => m.status === 'live').length > 1 ? { code: home.code, name: home.name, currency: home.currency } : null;
  const justArchived = searchParams.archived ? deals.find((d) => d.archived && String(d.quoteId) === searchParams.archived) : undefined;
  return <DealsModule deals={deals} userId={user.id} canCreate={allowed(user, 'deal.create')} archivedView={searchParams.view === 'archived'} reason={searchParams.reason} justArchived={justArchived} switcher={current == null ? null : { options, current }} chip={chip} />;
}
