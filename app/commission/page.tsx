import { redirect } from 'next/navigation';
import { getDb } from '@/lib/db/client';
import { requirePageUser } from '@/lib/auth/server';
import { allowed } from '@/lib/auth/permissions';
import { getPlan, listReps, repDeals, repNumbers } from '@/lib/data/commission';
import { CommissionCalculator } from '@/components/commission/CommissionCalculator';

export const dynamic = 'force-dynamic';

/** The commission calculator: reps (and admins) only. Admins can look at it as any rep (?rep=id). */
export default async function CommissionPage({ searchParams }: { searchParams: { rep?: string } }) {
  const user = await requirePageUser();
  if (!allowed(user, 'commission.calculator')) redirect('/deals');
  const db = await getDb();
  const admin = user.role === 'admin';
  const reps = admin ? await listReps(db) : [];
  const asId = admin && searchParams.rep ? Number(searchParams.rep) : user.id;
  const as = (admin && reps.find((r) => r.userId === asId)) || (await repNumbers(db, user.id));
  if (!as) redirect('/deals');
  const { deals, otherCurrency } = await repDeals(db, as.userId);
  return (
    <CommissionCalculator
      key={as.userId}
      plan={await getPlan(db)}
      rep={as}
      self={as.userId === user.id}
      reps={admin ? reps.map((r) => ({ id: r.userId, name: r.name })) : null}
      deals={deals}
      otherCurrency={otherCurrency}
      canManage={allowed(user, 'commission.manage')}
    />
  );
}
