import type { Metadata } from 'next';
import { getDb } from '@/lib/db/client';
import { getVersion, getVersionLines, loadPriceBook } from '@/lib/data/quotes';
import { buildPriceLines } from '@/lib/pricing/lines';
import { toModelInputs } from '@/lib/quote/toModelInputs';
import { getProposalCustomization } from '@/lib/data/proposalText';
import { prospectLayout } from '@/lib/proposal/docs';
import { daysLeft, EXPIRY_WARNING_DAYS, linkByToken, linkState, recordOpen } from '@/lib/data/shareLinks';
import { prospectSession } from '@/lib/auth/prospect';
import { markSeen } from '@/lib/data/prospectMail';
import { ProspectClosed, ProspectGate } from '@/components/share/ProspectGate';
import { ProspectView } from '@/components/share/ProspectView';
import { ScopeStampProvider } from '@/components/proposal/ScopeStampContext';
import { stampForDraft } from '@/lib/data/dealStage';
import { prospectAccess } from '@/lib/data/agreementDocs';
import { scopePageData } from '@/lib/data/scopePageData';
import { ScopeDataProvider } from '@/components/proposal/ScopeData';
import { StakeholderVarsProvider } from '@/components/proposal/stakeholderVars';
import { stakeholderVarsFor } from '@/lib/data/dealDetails';
import { calcForLink } from '@/lib/data/roiCalc';
import { ProspectCalcView } from '@/components/share/ProspectCalcView';
import { matrixForLink } from '@/lib/data/decisionMatrix';
import { ProspectMatrixOnly } from '@/components/matrix/ProspectMatrixOnly';
import { MoneyProvider } from '@/components/money';
import { dealMoney } from '@/lib/data/markets';
import { moneyOf } from '@/lib/money';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: { token: string } }): Promise<Metadata> {
  const l = await linkByToken(await getDb(), params.token);
  return { title: l ? (l.matrixOnly ? `Vendor decision matrix for ${l.dealName} — Teton` : l.calcOnly ? `ROI calculator for ${l.dealName} — Teton` : l.content === 'room' ? `Deal room for ${l.dealName} — Teton` : `Proposal for ${l.dealName} — Teton`) : 'Proposal — Teton', robots: { index: false, follow: false } };
}

/**
 * A proposal shared with a prospect: the email gate (and code, when the link needs one), then the proposal itself,
 * read-only, with comments if the rep allowed them.
 */
export default async function SharedProposalPage({ params }: { params: { token: string } }) {
  const db = await getDb();
  const l = await linkByToken(db, params.token);
  if (!l) return <ProspectClosed reason="missing" ownerName="" ownerEmail="" />;
  const state = linkState(l);
  if (state !== 'ok') return <ProspectClosed reason={state} ownerName={l.ownerName} ownerEmail={l.ownerEmail} expiresOn={l.expiresOn} />;
  const who = await prospectSession(l);
  if (!who) return <ProspectGate token={l.token} dealName={l.dealName} ownerName={l.ownerName} ownerEmail={l.ownerEmail} needsCode={l.verifyEmail} room={l.content === 'room'} calc={l.calcOnly} matrix={l.matrixOnly} teamOnly={!l.people.length} />;

  // Every amount on the page is in the deal's market's money.
  const money = await dealMoney(db, l.dealId);

  // Decision matrix only: the matrix fills the page.
  if (l.matrixOnly) {
    const m = await matrixForLink(db, l, who);
    if (!m) return <ProspectClosed reason="missing" ownerName={l.ownerName} ownerEmail={l.ownerEmail} />;
    if (!who.team) await recordOpen(db, l, who.email);
    const left = daysLeft(l.expiresOn);
    return (
      <ProspectMatrixOnly
        token={l.token}
        dealName={l.dealName}
        ownerName={l.ownerName}
        ownerEmail={l.ownerEmail}
        email={who.email}
        name={l.people.find((x) => x.email === who.email.toLowerCase())?.name ?? null}
        team={!!who.team}
        teamOnly={!!who.team && !l.people.length}
        resourceId={m.resourceId}
        firstVisit={!!m.firstVisit}
        expiryWarning={l.expiryDays == null && left <= EXPIRY_WARNING_DAYS ? left : null}
      />
    );
  }

  // Calculator only: the calculator fills the page.
  if (l.calcOnly) {
    const c = await calcForLink(db, l, who);
    if (!c) return <ProspectClosed reason="missing" ownerName={l.ownerName} ownerEmail={l.ownerEmail} />;
    if (!who.team) await recordOpen(db, l, who.email);
    const left = daysLeft(l.expiresOn);
    return (
      <MoneyProvider format={money}>
      <ProspectCalcView
        token={l.token}
        dealName={l.dealName}
        ownerName={l.ownerName}
        ownerEmail={l.ownerEmail}
        email={who.email}
        team={!!who.team}
        teamOnly={!!who.team && !l.people.length}
        title={c.card.title}
        resourceId={c.card.id}
        draft={c.draft}
        outputs={c.outputs}
        expiryWarning={l.expiryDays == null && left <= EXPIRY_WARNING_DAYS ? left : null}
      />
      </MoneyProvider>
    );
  }

  const v = await getVersion(db, l.versionId);
  // Deal room only: no proposal, so the version (often the draft) needs no figures.
  const roomOnly = l.content === 'room';
  if (!v || (!v.outputs && !roomOnly)) return <ProspectClosed reason="missing" ownerName={l.ownerName} ownerEmail={l.ownerEmail} />;
  // Their access can hide the proposal (e.g. outside counsel a signatory invited sees the agreement only).
  const canSeeProposal = !!who.team || (await prospectAccess(db, l.dealId, who.email)).showProposal;
  // Documents in the deal room are read on the version's figures: a room-only link's people, or anyone who may see the proposal.
  const docsOk = !!v.outputs && (roomOnly || canSeeProposal);
  const needLines = !roomOnly || docsOk;
  let lines = needLines ? await getVersionLines(db, v.id, v.inputs.communities.map((c) => c.name || 'Unnamed community')) : [];
  if (!lines.length && needLines) lines = buildPriceLines(v.inputs, toModelInputs(v.inputs), (await loadPriceBook(db, money.code)).book, undefined, moneyOf(money));
  // The prospect's pages only: the rep's hidden pages and documents stay on the server.
  const stored = await getProposalCustomization(db, v.id);
  const custom = { ...stored, layout: prospectLayout(stored.layout) };
  // The deal's owner and collaborators can look too; their visits aren't the prospect's.
  if (!who.team) {
    await recordOpen(db, l, who.email);
    await markSeen(db, l, who.email).catch(() => {});
  }
  // Not emailed to anyone yet: it isn't counting down.
  const left = l.expiryDays != null ? Infinity : daysLeft(l.expiresOn);
  const hideProposal = roomOnly || !v.outputs || !canSeeProposal;
  const scopeStamp = hideProposal ? null : await stampForDraft(db, l.dealId, v.inputs);
  // Scope pages: only the plans (and notes) the proposal's pages show.
  const scopeData = hideProposal ? { plans: [], notes: [] } : await scopePageData(db, v.quoteId, custom.layout, true);
  // Stakeholder names in the wording ({signor_first}…): only the ones it uses.
  const stakeVars = await stakeholderVarsFor(db, l.dealId, JSON.stringify(stored));
  // A deal-room link the calculator was shared on keeps it as a card (on the same version's figures).
  const calcNow = hideProposal && l.calcShared ? await calcForLink(db, l, who) : null;
  // Ticked in Share: the calculator and the matrix are tabs of their own.
  const calcTabC = l.partsSet && l.parts.calc ? (calcNow ?? (await calcForLink(db, l, who))) : null;
  const calcTab = calcTabC ? { title: calcTabC.card.title, resourceId: calcTabC.card.id, draft: calcTabC.draft, outputs: calcTabC.outputs } : null;
  const matrixTab = l.partsSet && l.parts.matrix ? ((await matrixForLink(db, l, who))?.resourceId ?? null) : null;
  const calcFigures = calcNow ? { draft: calcNow.draft, outputs: calcNow.outputs } : null;
  return (
    <MoneyProvider format={money}>
    <StakeholderVarsProvider value={stakeVars}>
    <ScopeStampProvider value={scopeStamp}>
    <ScopeDataProvider data={scopeData} quoteId={v.quoteId} token={l.token}>
    <ProspectView
      token={l.token}
      versionId={v.id}
      quoteId={v.quoteId}
      versionNo={v.versionNo}
      savedAt={v.savedAt}
      draft={hideProposal ? null : v.inputs}
      outputs={hideProposal ? null : v.outputs}
      roomOnly={roomOnly}
      teamOnly={!!who.team && !l.people.length}
      lines={hideProposal ? [] : lines}
      calcFigures={calcFigures}
      calcTab={calcTab}
      matrixTab={matrixTab}
      docFigures={docsOk && v.outputs ? { draft: v.inputs, outputs: v.outputs, lines } : null}
      edits={hideProposal ? {} : custom.edits}
      layout={custom.layout}
      defaults={custom.defaults}
      dealName={l.dealName}
      team={!!who.team}
      ownerName={l.ownerName}
      email={who.email}
      allowComments={l.allowComments && !who.team}
      allowPdf={l.allowPdf}
      expiresOn={l.expiresOn}
      expiryWarning={left <= EXPIRY_WARNING_DAYS ? left : null}
    />
    </ScopeDataProvider>
    </ScopeStampProvider>
    </StakeholderVarsProvider>
    </MoneyProvider>
  );
}
