import { StakeholderVarsProvider } from '@/components/proposal/stakeholderVars';
import { stakeholderVarsFor } from '@/lib/data/dealDetails';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getDb } from '@/lib/db/client';
import { getQuoteEditor, getVersion, getVersionLines, listExports, loadPriceBook } from '@/lib/data/quotes';
import { versionChanges } from '@/lib/quote/liveFields';
import { syncLive } from '@/lib/data/liveSync';
import { buildPriceLines } from '@/lib/pricing/lines';
import { toModelInputs } from '@/lib/quote/toModelInputs';
import { ProposalView } from '@/components/proposal/ProposalView';
import { RepPageNotes } from '@/components/proposal/PageNotes';
import { ScopeStampProvider } from '@/components/proposal/ScopeStampContext';
import { stampForDraft } from '@/lib/data/dealStage';
import { getSessionUser, requirePageUser } from '@/lib/auth/server';
import { accessForVersion } from '@/lib/data/access';
import { getProposalCustomization } from '@/lib/data/proposalText';
import { ProposalTextProvider } from '@/components/proposal/EditableText';
import { ValueLabelsProvider } from '@/components/proposal/ProposalSections';
import { FloorPlanStatusProvider } from '@/components/proposal/FloorPlanStatus';
import { listFloorPlans } from '@/lib/data/floorPlans';
import { scopePageData } from '@/lib/data/scopePageData';
import { ScopeDataProvider } from '@/components/proposal/ScopeData';
import { MoneyProvider } from '@/components/money';
import { quoteMoney } from '@/lib/data/markets';
import { moneyOf } from '@/lib/money';

export const dynamic = 'force-dynamic';

async function load(raw: string, catchUp: { userId: number } | null = null) {
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) return null;
  const db = await getDb();
  let v = await getVersion(db, id);
  // Proposals come from saved versions only — never from a draft that can still change.
  if (!v || v.status === 'draft' || !v.outputs) return null;
  // Opening the active version brings it up to date with updates that save themselves (names, wording, timeline,
  // ROI assumptions) made before they did. Only for someone who may edit the deal's inputs.
  if (catchUp) {
    const live = await syncLive(db, v.quoteId, catchUp.userId);
    if (live?.kind === 'updated' && live.versionId === id) v = (await getVersion(db, id))!;
  }
  const money = await quoteMoney(db, v.quoteId);
  let lines = await getVersionLines(db, id, v.inputs.communities.map((c) => c.name || 'Unnamed community'));
  // Versions saved before price lines were stored: rebuild them from the version's own inputs.
  if (!lines.length) lines = buildPriceLines(v.inputs, toModelInputs(v.inputs), (await loadPriceBook(db, money.code)).book, undefined, moneyOf(money));
  const history = await listExports(db, id);
  // Changes in the current draft that need a new version and aren't in this one (e.g. a pilot ticked since).
  const editor = await getQuoteEditor(db, v.quoteId);
  const pending = editor ? versionChanges(v.inputs, editor.draft).length : 0;
  const newer = editor ? editor.versions.filter((x) => x.versionNo > v.versionNo).length : 0;
  const custom = await getProposalCustomization(db, id);
  // For previewing input changes in the browser: the price book, and the number the next saved version gets.
  const { products } = await loadPriceBook(db, money.code);
  const nextVersionNo = editor?.draftVersionNo ?? v.versionNo + 1;
  // Floor plans are the deal's current ones, not the version's: the pill shows what's still missing now.
  const planIds = Array.from(new Set((await listFloorPlans(db, v.quoteId)).map((f) => f.communityId)));
  const deal = (await db.execute({ sql: 'SELECT deal_id FROM quotes WHERE id = ?', args: [v.quoteId] })).rows[0];
  const scopeStamp = deal ? await stampForDraft(db, Number(deal.deal_id), v.inputs) : null;
  // Floor plans and their notes for scope pages (every plan: the picker lists them all).
  const scopeData = await scopePageData(db, v.quoteId, custom.layout, false);
  // The deal's stakeholders, for {signor_first} and the like in the wording.
  const stakeVars = deal ? await stakeholderVarsFor(db, Number(deal.deal_id)) : [];
  return { id, v, lines, history, pending, newer, custom, products, nextVersionNo, planIds, scopeStamp, scopeData, stakeVars, money };
}

export async function generateMetadata({ params }: { params: { versionId: string } }): Promise<Metadata> {
  if (!(await getSessionUser())) return { title: 'Proposal' };
  const d = await load(params.versionId);
  return { title: d ? `Teton proposal — ${d.v.inputs.customerName} (v${d.v.versionNo})` : 'Proposal' };
}

export default async function ProposalPage({ params }: { params: { versionId: string } }) {
  const user = await requirePageUser();
  const vid = Number(params.versionId);
  const early = Number.isInteger(vid) && vid > 0 ? await accessForVersion(await getDb(), vid, user).catch(() => null) : null;
  const d = await load(params.versionId, early?.inputs ? { userId: user.id } : null);
  if (!d) notFound();
  // Edit Deliverables: wording and layout; Edit Inputs: figures open their inputs.
  const access = await accessForVersion(await getDb(), d.id, user);
  const { id, v, lines, history, pending, newer, custom, products, nextVersionNo, planIds, scopeStamp, scopeData, stakeVars, money } = d;
  return (
    <MoneyProvider format={money}>
    <div className="proposal-page min-h-screen bg-teton-almost-white print:bg-white">
      {/* Wording and layout are editable on screen; figures come from the saved version, or a preview of input changes. */}
      <ProposalTextProvider versionId={id} initial={custom.edits} initialLayout={custom.layout} editable={access.deliverables} defaults={custom.defaults}>
        <ValueLabelsProvider>
          <FloorPlanStatusProvider communityIds={planIds}>
          <ScopeStampProvider value={scopeStamp}>
          <ScopeDataProvider data={scopeData} quoteId={v.quoteId}>
          <StakeholderVarsProvider value={stakeVars}>
          <RepPageNotes quoteId={v.quoteId} editable={access.deliverables}>
          <ProposalView
            versionId={id}
            quoteId={v.quoteId}
            versionNo={v.versionNo}
            nextVersionNo={nextVersionNo}
            status={v.status}
            sentTo={v.sentTo}
            sentAt={v.sentAt}
            sentBy={v.sentByName}
            savedAt={v.savedAt}
            history={history}
            pendingChanges={pending}
            newerVersions={newer}
            draft={v.inputs}
            outputs={v.outputs!}
            lines={lines}
            products={products}
            canEditInputs={access.inputs}
          />
          </RepPageNotes>
          </StakeholderVarsProvider>
          </ScopeDataProvider>
          </ScopeStampProvider>
          </FloorPlanStatusProvider>
        </ValueLabelsProvider>
      </ProposalTextProvider>
    </div>
    </MoneyProvider>
  );
}
