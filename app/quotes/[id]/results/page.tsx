import { notFound } from 'next/navigation';
import { getDb } from '@/lib/db/client';
import { getQuoteEditor, getVersion } from '@/lib/data/quotes';
import { ResultsView } from '@/components/results/ResultsView';
import { requirePageUser } from '@/lib/auth/server';
import { allowed } from '@/lib/auth/permissions';
import { liveCostBook } from '@/lib/data/costBook';
import { MoneyProvider } from '@/components/money';
import { dealMoney, listMarkets, quoteMarket } from '@/lib/data/markets';
import { ALL_MARKET_ROLES } from '@/lib/markets/access';

export const dynamic = 'force-dynamic';

/** Results for the current draft, or — with ?v=<versionId> — exactly what a saved version contained. */
export default async function ResultsPage({ params, searchParams }: { params: { id: string }; searchParams: { v?: string; compare?: string } }) {
  const user = await requirePageUser();
  const quoteId = Number(params.id);
  if (!Number.isInteger(quoteId) || quoteId <= 0) notFound();
  const db = await getDb();
  const editor = await getQuoteEditor(db, quoteId);
  if (!editor) notFound();

  let version = null;
  if (searchParams.v) {
    const v = await getVersion(db, Number(searchParams.v));
    if (!v || v.quoteId !== quoteId || v.status === 'draft') notFound();
    version = v;
  }

  // Compare against: ?compare=<id>, else the previous saved version (or the latest one, for the draft).
  const others = editor.versions.filter((x) => x.id !== version?.id);
  const defaultCompare = version ? others.find((x) => x.versionNo < version.versionNo) : others[0];
  const compareId = searchParams.compare ? Number(searchParams.compare) : defaultCompare?.id;
  let compare = null;
  if (compareId) {
    const c = await getVersion(db, compareId);
    if (c && c.quoteId === quoteId && c.outputs) compare = { id: c.id, versionNo: c.versionNo, savedAt: c.savedAt, inputs: c.inputs, outputs: c.outputs };
  }

  // The internal deal margin: only for people who can see it, from the cost book in effect.
  const code = await quoteMarket(db, quoteId);
  const mRow = code === 'US' ? null : (await listMarkets(db)).find((m) => m.code === code) ?? null;
  const live = allowed(user, 'margin.view') ? await liveCostBook(db, code) : undefined;
  const margin = live === undefined ? undefined : live && { versionNo: live.versionNo, publishedAt: live.publishedAt, inputs: live.inputs, market: mRow && { name: mRow.name, currency: mRow.currency } };
  // Outside the US: the price book it's priced from, and (leaders only) the rate for a rough USD figure.
  const market = mRow && { code: mRow.code, name: mRow.name, currency: mRow.currency, usd: ALL_MARKET_ROLES.includes(user.role) && mRow.usdRate ? { rate: mRow.usdRate, at: mRow.rateSetAt } : null };

  return (
    <MoneyProvider format={await dealMoney(db, editor.dealId)}>
    <ResultsView
      margin={margin}
      market={market}
      versionId={version?.id ?? null}
      compare={compare}
      quoteId={quoteId}
      draft={version ? version.inputs : editor.draft}
      stored={version ? { versionNo: version.versionNo, savedAt: version.savedAt, note: version.changeNote, engineVersion: version.engineVersion, savedBy: version.savedByName, outputs: version.outputs, guardrails: version.guardrails } : null}
      versions={editor.versions}
      draftVersionNo={editor.draftVersionNo}
      products={editor.products}
    />
    </MoneyProvider>
  );
}
