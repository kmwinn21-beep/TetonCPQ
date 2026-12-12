import { notFound } from 'next/navigation';
import { getDb } from '@/lib/db/client';
import { getQuoteEditor } from '@/lib/data/quotes';
import { QuoteEditor } from '@/components/quote/QuoteEditor';
import { requirePageUser } from '@/lib/auth/server';
import { accessForQuote } from '@/lib/data/access';
import { markDealSeen } from '@/lib/data/dealGlance';
import { MoneyProvider } from '@/components/money';
import { dealMoney } from '@/lib/data/markets';

export const dynamic = 'force-dynamic';

export default async function QuotePage({ params }: { params: { id: string } }) {
  const user = await requirePageUser();
  const id = Number(params.id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const db = await getDb();
  const data = await getQuoteEditor(db, id);
  if (!data) notFound();
  await markDealSeen(db, user.id, data.dealId);
  return (
    <MoneyProvider format={await dealMoney(db, data.dealId)}>
      <QuoteEditor initial={data} access={await accessForQuote(db, id, user)} />
    </MoneyProvider>
  );
}
