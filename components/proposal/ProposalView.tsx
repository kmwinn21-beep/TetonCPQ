'use client';

/**
 * The proposal screen: toolbar, Removed panel and the document, rendered from
 * the saved version or, while a rep is changing inputs, from a preview of it.
 */
import { isEcallOnlyDeal } from '@/lib/quote/draft';
import { mixOf, viewsOf } from '@/lib/proposal/offer';
import { onePagerInfo } from '@/lib/proposal/onePager';
import type { PriceLine } from '@/lib/pricing/lines';
import { priceBook, type Product } from '@/lib/pricing/catalog';
import { useMemo } from 'react';
import { BookContext } from './bookContext';
import type { QuoteDraft } from '@/lib/quote/draft';
import type { StoredOutputs } from '@/lib/quote/outputs';
import { BusinessCaseDocument, type BcProps } from './BusinessCase';
import { ProposalToolbar, type SentRecord } from './ProposalToolbar';
import { RemovedPanel } from './ProposalSections';
import { WhatIfWorkspace } from './WhatIf';
import { CommentsProvider } from './Comments';
import { DocFrame, DocsProvider, DocTabs, OpenDocStrip } from './Documents';

export function ProposalView(p: {
  versionId: number;
  quoteId: number;
  versionNo: number;
  nextVersionNo: number;
  status: string;
  sentTo: string | null;
  sentAt: string | null;
  sentBy: string | null;
  savedAt: string | null;
  history: SentRecord[];
  pendingChanges: number;
  newerVersions: number;
  draft: QuoteDraft;
  outputs: StoredOutputs;
  lines: PriceLine[];
  products: Product[];
  /** Edit Inputs: figures open their inputs (what-if). */
  canEditInputs?: boolean;
}) {
  const book = useMemo(() => priceBook(p.products), [p.products]);
  return (
    <BookContext.Provider value={book}>
    <WhatIfWorkspace
      versionId={p.versionId}
      versionNo={p.versionNo}
      nextVersionNo={p.nextVersionNo}
      pendingDealChanges={p.pendingChanges}
      draft={p.draft}
      outputs={p.outputs}
      lines={p.lines}
      products={p.products}
      enabled={p.canEditInputs !== false}
    >
      {(data, banner) => (
        <CommentsProvider versionId={p.versionId} versionNo={p.versionNo} quoteId={p.quoteId}>
          {/* The Proposal, or the rep's document open in its tab (its own pages and wording). */}
          <DocsProvider quoteId={p.quoteId} versionNo={p.versionNo}>
          <DocFrame>
          <ProposalToolbar
            below={<DocTabs />}
            versionId={p.versionId}
            quoteId={p.quoteId}
            versionNo={p.versionNo}
            status={p.status}
            sentTo={p.sentTo}
            sentAt={p.sentAt}
            sentBy={p.sentBy}
            history={p.history}
            pendingChanges={p.pendingChanges}
            newerVersions={p.newerVersions}
            banner={banner}
            bothPricing={data.draft.presentation === 'both'}
            ecallOnly={isEcallOnlyDeal(data.draft)}
            onePagers={onePagerInfo(data.draft)}
            mix={{ own: mixOf(data.draft), views: viewsOf(data.draft) }}
            options={{ draft: data.draft, book }}
          />
          <OpenDocStrip />
          <div className="proposal-doc relative max-w-[8.5in] mx-auto">
            {/* Removed sections and figures, to add back: beside the page on wide screens, above it otherwise. */}
            <div className="no-print hidden sm:block px-4 pt-4 2xl:p-0 2xl:absolute 2xl:right-full 2xl:top-6 2xl:mr-6 2xl:w-56 2xl:h-full">
              <div className="2xl:sticky 2xl:top-[calc(var(--proposal-chrome-h,96px)+16px)] 2xl:max-h-[calc(100vh-var(--proposal-chrome-h,96px)-32px)] 2xl:overflow-y-auto">
                <RemovedPanel bothPricing={data.draft.presentation === 'both'} ecallOnly={isEcallOnlyDeal(data.draft)} onePagers={onePagerInfo(data.draft)} hideForBusinessCase />
              </div>
            </div>
            <DocumentInFormat draft={data.draft} outputs={data.outputs} lines={data.lines} versionNo={p.versionNo} savedAt={p.savedAt} />
          </div>
          </DocFrame>
          </DocsProvider>
        </CommentsProvider>
      )}
    </WhatIfWorkspace>
    </BookContext.Provider>
  );
}

/** The proposal: the business case. */
export function DocumentInFormat(props: BcProps) {
  return <BusinessCaseDocument {...props} />;
}
