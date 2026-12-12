import { getDb } from '@/lib/db/client';
import { requirePageUser } from '@/lib/auth/server';
import { listTeam } from '@/lib/data/userTokens';
import { UsersAdmin } from '@/components/auth/UsersAdmin';
import { listRoles } from '@/lib/data/roles';
import { listMarkets } from '@/lib/data/markets';

export const dynamic = 'force-dynamic';

export default async function UsersPage() {
  const me = await requirePageUser({ admin: true });
  const db = await getDb();
  const users = await listTeam(db);
  const markets = (await listMarkets(db)).map(({ code, name, currency, status }) => ({ code, name, currency, status }));
  return <UsersAdmin initial={users} meId={me.id} roles={await listRoles(db)} markets={markets} />;
}
