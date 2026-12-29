import { redirect } from 'next/navigation';
import { getDb } from '@/lib/db/client';
import { requirePageUser } from '@/lib/auth/server';
import { allowed } from '@/lib/auth/permissions';
import { usageReport } from '@/lib/data/usage';
import { insightsData } from '@/lib/data/insights';
import { listMarkets } from '@/lib/data/markets';
import { listRoles } from '@/lib/data/roles';
import { insights, rangeOf } from '@/lib/usage/report';
import { periodOf, pilotFindings, pilotReport, pricingFindings, pricingReport, typeOf } from '@/lib/insights/pricing';
import { formatMoney } from '@/lib/money';
import { InsightsShell } from '@/components/insights/InsightsShell';
import { TABS, type TabKey } from '@/lib/insights/tabs';
import { PricingTab } from '@/components/insights/PricingTab';
import { PilotsTab } from '@/components/insights/PilotsTab';
import { UsageDashboard } from '@/components/usage/UsageDashboard';
import { RoomsTab } from '@/components/insights/RoomsTab';
import { roomInsights, roomPeriodOf } from '@/lib/insights/rooms';

export const dynamic = 'force-dynamic';

type Params = { tab?: string; range?: string; period?: string; market?: string; role?: string; type?: string; owner?: string };

/** Insights: pricing, pilots, the sales cycle, the team's activity and what prospects bookmark in deal rooms. Admins, and whoever has "View Insights" (RevOps and the VP of Sales by default). */
export default async function InsightsPage({ searchParams }: { searchParams: Params }) {
  const user = await requirePageUser();
  if (!allowed(user, 'usage.view')) redirect('/deals');
  const db = await getDb();
  const tab: TabKey = TABS.some((t) => t.key === searchParams.tab) ? (searchParams.tab as TabKey) : 'pricing';
  const markets = (await listMarkets(db)).filter((m) => m.deals > 0 || m.people > 0).map((m) => ({ code: m.code, name: m.name }));
  const market = markets.some((m) => m.code === searchParams.market) ? searchParams.market! : null;

  if (tab === 'rooms') {
    const period = roomPeriodOf(searchParams.range);
    return (
      <InsightsShell tab={tab}>
        <RoomsTab r={await roomInsights(db, { period, market })} period={period} markets={markets} market={market} />
      </InsightsShell>
    );
  }

  if (tab === 'cycle' || tab === 'team') {
    const roles = (await listRoles(db)).filter((r) => r.users > 0).map((r) => ({ key: r.key, name: r.name }));
    const role = roles.some((r) => r.key === searchParams.role) ? searchParams.role! : null;
    const report = await usageReport(db, { range: rangeOf(searchParams.range), market, role });
    return (
      <InsightsShell tab={tab}>
        <UsageDashboard view={tab} report={report} insights={insights(report)} markets={markets} roles={roles} market={market} role={role} />
      </InsightsShell>
    );
  }

  const data = await insightsData(db, { market });
  const ownerId = Number(searchParams.owner);
  const owner = data.owners.some((o) => o.id === ownerId) ? ownerId : null;
  const filters = { period: periodOf(searchParams.period), type: typeOf(searchParams.type), owner };
  const now = Date.now();
  const money = (n: number) => formatMoney(data.money, n);
  const common = { filters, money: data.money, markets, market, owners: data.owners, otherCurrency: data.otherCurrency };
  if (tab === 'pilots') {
    const r = pilotReport(data.deals, filters, now);
    return (
      <InsightsShell tab={tab}>
        <PilotsTab report={r} findings={pilotFindings(r, money)} {...common} />
      </InsightsShell>
    );
  }
  const r = pricingReport(data.deals, filters, now);
  return (
    <InsightsShell tab={tab}>
      <PricingTab report={r} findings={pricingFindings(r, money)} {...common} />
    </InsightsShell>
  );
}
