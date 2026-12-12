import { notFound } from 'next/navigation';
import { getDb } from '@/lib/db/client';
import { getQuoteEditor, getVersion } from '@/lib/data/quotes';
import { requirePageUser } from '@/lib/auth/server';
import { allowed } from '@/lib/auth/permissions';
import { liveCostBook } from '@/lib/data/costBook';
import { missingCosts } from '@/lib/margin/costBook';
import { marginBases, type MarginBasis } from '@/lib/margin/dealMargin';
import { MarginReport } from '@/components/margin/MarginReport';
import { whatIfFromQuery } from '@/lib/margin/sensitivity';
import { MoneyProvider } from '@/components/money';
import { dealMoney, quoteMarket } from '@/lib/data/markets';

export const dynamic = 'force-dynamic';

/** The 2-page deal margin report (internal), for printing or the PDF route. ?v=<versionId> for a saved version, ?basis=; c.<cost> and d.<deal input> add a what-if page. */
export default async function MarginReportPage({ params, searchParams }: { params: { id: string }; searchParams: Record<string, string | string[] | undefined> & { v?: string; basis?: string } }) {
  const user = await requirePageUser();
  if (!allowed(user, 'margin.view')) notFound();
  const quoteId = Number(params.id);
  if (!Number.isInteger(quoteId) || quoteId <= 0) notFound();
  const db = await getDb();
  const editor = await getQuoteEditor(db, quoteId);
  if (!editor) notFound();
  let draft = editor.draft;
  let versionNo: number | null = null;
  if (searchParams.v) {
    const v = await getVersion(db, Number(searchParams.v));
    if (!v || v.quoteId !== quoteId || v.status === 'draft') notFound();
    draft = v.inputs;
    versionNo = v.versionNo;
  }
  const cost = await liveCostBook(db, await quoteMarket(db, quoteId));
  if (!cost || missingCosts(cost.inputs).length) return <p style={{ padding: 40, fontFamily: 'Inter, system-ui, sans-serif' }}>The cost book isn’t complete yet, so there’s no margin to report.</p>;
  const bases = marginBases(draft);
  const basis = (bases as string[]).includes(searchParams.basis ?? '') ? (searchParams.basis as MarginBasis) : bases[0];
  return <MoneyProvider format={await dealMoney(db, editor.dealId)}><MarginReport draft={draft} products={editor.products} cost={{ versionNo: cost.versionNo, publishedAt: cost.publishedAt, inputs: cost.inputs }} basis={basis} versionNo={versionNo} by={user.name} whatIf={whatIfFromQuery(searchParams)} /></MoneyProvider>;
}
