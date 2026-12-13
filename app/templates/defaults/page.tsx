import { getDb } from '@/lib/db/client';
import { getQuoteEditor, getVersion, getVersionLines, listDeals, loadPriceBook } from '@/lib/data/quotes';
import { requirePageUser } from '@/lib/auth/server';
import { allowed } from '@/lib/auth/permissions';
import { computeOutputs } from '@/lib/quote/outputs';
import { sampleDraft } from '@/lib/quote/sampleDraft';
import { buildPriceLines } from '@/lib/pricing/lines';
import { toModelInputs } from '@/lib/quote/toModelInputs';
import { defaultsHistory, getDefaultsDraft } from '@/lib/data/proposalDefaults';
import { DefaultTextEditor } from '@/components/templates/DefaultTextEditor';

export const dynamic = 'force-dynamic';

/**
 * Templates → Default text: the company's starting wording for every page and section, page and section names,
 * categories and company pages, edited on a sample proposal (or any deal's figures) and published for new versions.
 */
export default async function DefaultTextPage({ searchParams }: { searchParams: { deal?: string } }) {
  const user = await requirePageUser();
  const db = await getDb();
  const { book } = await loadPriceBook(db);
  const deals = (await listDeals(db, user.id, user)).filter((d) => d.savedVersions > 0).map((d) => ({ quoteId: d.quoteId, name: d.customerName }));

  let preview = null as null | { source: number | null; draft: Awaited<ReturnType<typeof sampleDraft>>; outputs: ReturnType<typeof computeOutputs>['outputs']; lines: ReturnType<typeof computeOutputs>['lines'] };
  const dealId = Number(searchParams.deal);
  if (dealId) {
    const ed = await getQuoteEditor(db, dealId);
    const v = ed?.activeVersionId ? await getVersion(db, ed.activeVersionId) : null;
    if (v?.outputs) {
      let lines = await getVersionLines(db, v.id, v.inputs.communities.map((c) => c.name || 'Unnamed community'));
      if (!lines.length) lines = buildPriceLines(v.inputs, toModelInputs(v.inputs), book);
      preview = { source: dealId, draft: v.inputs, outputs: v.outputs, lines };
    }
  }
  if (!preview) {
    const draft = sampleDraft(book);
    const { outputs, lines } = computeOutputs(draft, book);
    preview = { source: null, draft, outputs, lines };
  }
  const draft = await getDefaultsDraft(db);
  return <DefaultTextEditor initial={draft} history={await defaultsHistory(db)} canEdit={allowed(user, 'templates.defaults')} deals={deals} preview={preview} />;
}
