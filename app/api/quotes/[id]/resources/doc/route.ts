import { NextResponse } from 'next/server';
import { jsonError } from '@/lib/db/server';
import { getVersion, getVersionLines, loadPriceBook } from '@/lib/data/quotes';
import { buildPriceLines } from '@/lib/pricing/lines';
import { toModelInputs } from '@/lib/quote/toModelInputs';
import { getDealShareLink } from '@/lib/data/shareLinks';
import { getProposalCustomization } from '@/lib/data/proposalText';
import { docsOf } from '@/lib/proposal/docs';
import { repFor } from '@/lib/resources/server';
import { quoteMoney } from '@/lib/data/markets';
import { moneyOf } from '@/lib/money';

/**
 * A deal room document for the rep's Page view: the copy the prospect reads (the shared version's) when the link
 * has one, else the copy in the version the rep is working on, with the figures it renders on.
 */
export async function GET(req: Request, { params }: { params: { id: string } }) {
  try {
    const { db, quoteId, activeVersionId, customer } = await repFor(params.id);
    const url = new URL(req.url);
    const docId = url.searchParams.get('doc') ?? '';
    const link = await getDealShareLink(db, quoteId);
    const tries: Array<{ id: number | null | undefined; from: 'shared' | 'working' }> = [
      { id: link?.versionId, from: 'shared' },
      { id: Number(url.searchParams.get('version')) || activeVersionId, from: 'working' },
    ];
    for (const t of tries) {
      if (!t.id) continue;
      const v = await getVersion(db, t.id);
      if (!v || v.quoteId !== quoteId || !v.outputs) continue;
      const custom = await getProposalCustomization(db, v.id);
      const doc = docsOf(custom.layout).find((d) => d.id === docId);
      if (!doc) continue;
      let lines = await getVersionLines(db, v.id, v.inputs.communities.map((c) => c.name || 'Unnamed community'));
      if (!lines.length) {
        const fmt = await quoteMoney(db, quoteId);
        lines = buildPriceLines(v.inputs, toModelInputs(v.inputs), (await loadPriceBook(db, fmt.code)).book, undefined, moneyOf(fmt));
      }
      return NextResponse.json(
        { doc, from: t.from, ctx: { figures: { draft: v.inputs, outputs: v.outputs, lines }, defaults: custom.defaults ?? null, versionId: v.id, versionNo: v.versionNo, savedAt: v.savedAt, dealName: customer } },
        { headers: { 'cache-control': 'no-store' } },
      );
    }
    return NextResponse.json({ doc: null }, { headers: { 'cache-control': 'no-store' } });
  } catch (e) {
    return jsonError(e);
  }
}
