import { redirect } from 'next/navigation';
import { getDb } from '@/lib/db/client';
import { requirePageUser } from '@/lib/auth/server';
import { allowed } from '@/lib/auth/permissions';
import { usageReport } from '@/lib/data/usage';
import { listMarkets } from '@/lib/data/markets';
import { listRoles } from '@/lib/data/roles';
import { insights, rangeOf } from '@/lib/usage/report';
import { UsageDashboard } from '@/components/usage/UsageDashboard';

export const dynamic = 'force-dynamic';

/** The Usage dashboard: admins, and whoever has "View the Usage dashboard" (RevOps and the VP of Sales by default). */
export default async function UsagePage({ searchParams }: { searchParams: { range?: string; market?: string; role?: string } }) {
  const user = await requirePageUser();
  if (!allowed(user, 'usage.view')) redirect('/deals');
  const db = await getDb();
  const markets = (await listMarkets(db)).filter((m) => m.deals > 0 || m.people > 0).map((m) => ({ code: m.code, name: m.name }));
  const roles = (await listRoles(db)).filter((r) => r.users > 0).map((r) => ({ key: r.key, name: r.name }));
  const market = markets.some((m) => m.code === searchParams.market) ? searchParams.market! : null;
  const role = roles.some((r) => r.key === searchParams.role) ? searchParams.role! : null;
  const report = await usageReport(db, { range: rangeOf(searchParams.range), market, role });
  return <UsageDashboard report={report} insights={insights(report)} markets={markets} roles={roles} market={market} role={role} />;
}
