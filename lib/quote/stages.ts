/**
 * Deal stages: Quote → Scoping → Proposal → Agreement → Closed Won, worked out from what has happened on the deal
 * (nobody sets them by hand). Pure: the facts come from lib/data/dealStage.ts.
 *
 * - Quote: from the deal's creation. Shared with no floor plans and no counts: a half-step ("Shared estimate").
 * - Scoping: a floor plan uploaded, or room types / bed counts entered. Approved scope adds a sub-dot that waits
 *   for the proposal ("Pending · Finalize & Share Proposal").
 * - Proposal: scope approved, and the proposal shared (emailed on the link) or marked sent.
 * - Agreement: an agreement requested, sent (in the app or logged), or a Teton round sent. Sub-steps below.
 * - Closed Won: the agreement signed.
 * Stages only move forward: the first time each is reached is kept (`reached`).
 */

export const STAGES = [
  { id: 'quote', label: 'Quote' },
  { id: 'scoping', label: 'Scoping' },
  { id: 'proposal', label: 'Proposal' },
  { id: 'agreement', label: 'Agreement' },
  { id: 'won', label: 'Closed Won' },
] as const;
export type StageId = (typeof STAGES)[number]['id'];
/** Where each main dot sits on the line (%). */
export const STAGE_POS = [0, 25, 50, 75, 100];

export const AGREEMENT_STEPS = [
  { id: 'requested', label: 'Requested' },
  { id: 'drafting', label: 'Drafting' },
  { id: 'sent', label: 'Sent to prospect' },
  { id: 'redlines', label: 'Redlines' },
  { id: 'final', label: 'Final' },
  { id: 'execution', label: 'Execution copy' },
  { id: 'theirs', label: 'Their signature' },
  { id: 'counter', label: 'Countersignature' },
] as const;
export type AgreementStepId = (typeof AGREEMENT_STEPS)[number]['id'];

export interface StageFacts {
  createdAt: string;
  /** First share email (any content) and what that link shows. */
  sharedAt: string | null;
  sharedContent: 'both' | 'room' | null;
  firstPlanAt: string | null;
  hasPlans: boolean;
  hasCounts: boolean;
  scope: { approvedAt: string; approvedBy: string; stale: boolean } | null;
  /** The proposal emailed on the link after scope was approved, or marked sent. */
  proposalSentAt: string | null;
  proposalSentManual: boolean;
  agreement: {
    requestedAt: string | null;
    requestedBy: string | null;
    /** Teton's first round uploaded (drafting). */
    draftedAt: string | null;
    /** First Teton round sent (in the app or logged), or the request marked sent. */
    sentAt: string | null;
    /** Most prospect rounds received on any one document (0: none yet). */
    prospectRounds: number;
    /** Whose turn on the needed documents: Teton's if any is with Teton, else the prospect's. */
    turn: 'teton' | 'prospect' | null;
    docs: number;
    finals: number;
    allFinalAt: string | null;
    finalPdfs: number;
    signing: { sentAt: string; prospectSigned: boolean; prospectSignedAt: string | null; countersigner: string | null; signers: string[] } | null;
    signedAt: string | null;
  };
  /** The first time each stage was reached (kept, so stages don't move back). */
  reached: Partial<Record<StageId, string>>;
}

export type DotState = 'done' | 'now' | 'todo' | 'skipped';
export type SubTone = 'done' | 'now' | 'pend' | 'teton' | 'prospect';
export interface StageSub {
  key: string;
  /** Position on the line (%). */
  at: number;
  label: string;
  tone: SubTone;
  /** The stage whose detail it opens. */
  stage: StageId;
}
export interface AgreementStep {
  id: AgreementStepId;
  label: string;
  state: DotState;
  at: string | null;
  /** Teton Review / Prospect Review while redlining. */
  turn: 'teton' | 'prospect' | null;
}
export interface StageView {
  current: number;
  won: boolean;
  /** How far the line is filled (%). */
  fill: number;
  stages: Array<{ id: StageId; label: string; state: DotState; at: string | null }>;
  subs: StageSub[];
  agreementSteps: AgreementStep[];
  /** The agreement step that's current (null outside the agreement stage). */
  agreementStep: AgreementStepId | null;
}

/** Pill words while redlining (everywhere in the app). */
export const TURN_LABEL = { teton: 'Teton Review', prospect: 'Prospect Review' } as const;

const IDX: Record<StageId, number> = { quote: 0, scoping: 1, proposal: 2, agreement: 3, won: 4 };

/** The stage the facts reach on their own (before the "never back" rule). */
export function factStage(f: StageFacts): number {
  const a = f.agreement;
  if (a.signedAt) return 4;
  if (a.requestedAt || a.sentAt || a.draftedAt || a.signing) return 3;
  if (f.scope && f.proposalSentAt) return 2;
  if (f.hasPlans || f.hasCounts || f.scope) return 1;
  return 0;
}

/** When the facts say a stage was reached (null: not known, e.g. counts typed in). */
function factDate(f: StageFacts, i: number): string | null {
  const a = f.agreement;
  if (i === 0) return f.createdAt;
  if (i === 1) return f.firstPlanAt;
  if (i === 2) return f.proposalSentAt;
  if (i === 3) return earliest(a.requestedAt, a.sentAt, a.draftedAt, a.signing?.sentAt ?? null);
  return a.signedAt;
}

const earliest = (...xs: Array<string | null>) => xs.filter((x): x is string => !!x).sort()[0] ?? null;

/** The agreement's sub-steps and which one is current. */
export function agreementSteps(f: StageFacts): { steps: AgreementStep[]; current: AgreementStepId | null } {
  const a = f.agreement;
  const signed = !!a.signedAt;
  const allFinal = a.docs > 0 && a.finals === a.docs;
  const sigSent = !!a.signing;
  let current: AgreementStepId;
  if (signed) current = 'counter';
  else if (sigSent && a.signing!.prospectSigned) current = 'counter';
  else if (sigSent) current = 'theirs';
  else if (allFinal) current = 'execution';
  else if (a.prospectRounds > 0) current = 'redlines';
  else if (a.sentAt) current = 'sent';
  else if (a.draftedAt || a.requestedAt) current = a.draftedAt ? 'drafting' : a.requestedAt ? 'drafting' : 'requested';
  else current = 'requested';
  const order = AGREEMENT_STEPS.map((s) => s.id);
  const ci = order.indexOf(current);
  const dates: Record<AgreementStepId, string | null> = {
    requested: a.requestedAt,
    drafting: a.draftedAt,
    sent: a.sentAt,
    redlines: null,
    final: a.allFinalAt,
    execution: a.allFinalAt,
    theirs: a.signing?.sentAt ?? null,
    counter: a.signing?.prospectSignedAt ?? null,
  };
  const steps = AGREEMENT_STEPS.map((s, i) => {
    let state: DotState = i < ci ? 'done' : i === ci ? 'now' : 'todo';
    if (signed) state = 'done';
    // Started by Teton without a request: the request step didn't happen.
    if (s.id === 'requested' && !a.requestedAt && i < ci) state = 'skipped';
    // Final straight after sending (accepted as sent): no redline rounds.
    if (s.id === 'redlines' && a.prospectRounds === 0 && i < ci) state = 'skipped';
    const label = s.id === 'redlines' && a.prospectRounds > 0 ? `Redlines · round ${a.prospectRounds}` : s.label;
    const turn = (s.id === 'redlines' || s.id === 'sent') && state === 'now' ? (s.id === 'sent' ? 'prospect' : a.turn) : null;
    return { id: s.id, label, state, at: dates[s.id], turn };
  });
  return { steps, current: signed ? null : current };
}

export function stageView(f: StageFacts): StageView {
  const fromFacts = factStage(f);
  const stored = Math.max(-1, ...Object.keys(f.reached).map((k) => IDX[k as StageId] ?? -1));
  const current = Math.max(fromFacts, stored);
  const won = current === 4;
  const ag = agreementSteps(f);
  // Proposal skipped: agreements went out before a proposal was shared.
  const proposalSkipped = current >= 3 && !f.reached.proposal && !f.proposalSentAt;
  const stages = STAGES.map((s, i) => {
    let state: DotState = won || i < current ? 'done' : i === current ? 'now' : 'todo';
    if (s.id === 'proposal' && proposalSkipped) state = 'skipped';
    const at = i <= current ? (f.reached[s.id] ?? factDate(f, i)) : null;
    return { id: s.id, label: s.label, state, at };
  });

  const subs: StageSub[] = [];
  let fill = STAGE_POS[current];
  const scopeAt = (STAGE_POS[1] + STAGE_POS[2]) / 2 + 6.25; // 43.75: three quarters of the way to Proposal
  if (current === 0 && f.sharedAt) {
    fill = 12.5;
    subs.push({ key: 'shared', at: 12.5, label: f.sharedContent === 'room' ? 'Shared deal room' : 'Shared estimate', tone: 'now', stage: 'quote' });
  }
  if (f.scope && current >= 1 && !proposalSkipped) {
    const pending = current === 1;
    if (pending) fill = scopeAt;
    subs.push({
      key: 'scope',
      at: scopeAt,
      label: f.scope.stale ? 'Counts changed · re-approve scope' : pending ? 'Pending · Finalize & Share Proposal' : `Scope approved ${shortDate(f.scope.approvedAt)}`,
      tone: f.scope.stale ? 'pend' : pending ? 'pend' : 'done',
      stage: 'scoping',
    });
  } else if (current === 1 && f.scope === null && (f.hasPlans || f.hasCounts)) {
    // nothing extra: the Scoping dot itself is current
  }
  if (current === 3 && ag.current) {
    const i = AGREEMENT_STEPS.findIndex((s) => s.id === ag.current);
    fill = STAGE_POS[3] + 25 * ((i + 0.5) / AGREEMENT_STEPS.length);
    const step = ag.steps[i];
    const turn = step.turn;
    subs.push({ key: 'agreement', at: fill, label: turn ? `${TURN_LABEL[turn]}${step.id === 'redlines' ? ` · round ${f.agreement.prospectRounds}` : ''}` : step.label, tone: turn ?? 'now', stage: 'agreement' });
  }
  return { current, won, fill, stages, subs, agreementSteps: ag.steps, agreementStep: current === 3 ? ag.current : null };
}

/** "Dec 2" from an SQLite timestamp or ISO date. */
export function shortDate(at: string | null | undefined): string {
  if (!at) return '';
  const d = new Date(at.includes('T') || at.endsWith('Z') ? at : `${at.replace(' ', 'T')}Z`);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
}

/** Whole days between an SQLite timestamp and now. */
export function daysSince(at: string | null | undefined, now = new Date()): number | null {
  if (!at) return null;
  const t = Date.parse(at.includes('T') ? at : `${at.replace(' ', 'T')}Z`);
  return Number.isNaN(t) ? null : Math.max(0, Math.floor((now.getTime() - t) / 86_400_000));
}
