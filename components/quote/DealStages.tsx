'use client';

/**
 * The deal's stage on the deal page: a dot stepper above the header buttons (Quote → Scoping → Proposal →
 * Agreement → Closed Won). Nothing else takes room until a dot is clicked: its detail (what's happened, the latest
 * activity, the next buttons) slides open under the stepper and pushes the page down. The Agreement dot also shows
 * the agreement's sub-steps. On phones it's a compact card that opens as a bottom sheet.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Collapse, SheetOrCollapse } from '@/components/form/fields';
import { Modal } from '@/components/library/LibraryParts';
import { openPanel } from './panelNav';
import { openShare } from './DealLinkButtons';
import { useScopeApproval } from './ScopeApproval';
import type { DealStage, StageActivity } from '@/lib/data/dealStage';
import { AGREEMENT_STEPS, STAGE_POS, TURN_LABEL, daysSince, shortDate, type AgreementStepId, type StageId, type SubTone } from '@/lib/quote/stages';

export type StageData = DealStage & { caps: { approveScope: boolean; logSteps: boolean } };

/** The stage, re-read when `bump` changes and when the tab comes back into view. */
export function useDealStage(quoteId: number, bump: unknown) {
  const [data, setData] = useState<StageData | null>(null);
  const load = useCallback(async () => {
    try {
      const r = await fetch(`/api/quotes/${quoteId}/stage`, { cache: 'no-store' });
      if (r.ok) setData((await r.json()) as StageData);
    } catch {
      /* the stepper just stays as it was */
    }
  }, [quoteId]);
  useEffect(() => {
    const t = setTimeout(() => void load(), 400);
    return () => clearTimeout(t);
  }, [load, bump]);
  useEffect(() => {
    const on = () => document.visibilityState === 'visible' && void load();
    document.addEventListener('visibilitychange', on);
    return () => document.removeEventListener('visibilitychange', on);
  }, [load]);
  return { data, reload: load, setData };
}

type Sel = { stage: StageId; sub?: string } | null;
const IDX: Record<StageId, number> = { quote: 0, scoping: 1, proposal: 2, agreement: 3, won: 4 };

const tone: Record<SubTone, string> = {
  done: 'bg-[#E3F4E8] text-[#1F6B3A]',
  now: 'bg-teton-ink text-white',
  pend: 'bg-[#FFF1DC] text-[#8A5A00]',
  teton: 'bg-[#FDE3DD] text-[#B23A26]',
  prospect: 'bg-[#E8F1FD] text-[#1F5FB5]',
};
const pip: Record<SubTone, string> = {
  done: 'bg-[#1F6B3A] shadow-[0_0_0_1px_#1F6B3A]',
  now: 'bg-teton-ink shadow-[0_0_0_1px_#14191F,0_0_0_4px_rgba(20,25,31,.12)]',
  pend: 'bg-[#E0B04A] shadow-[0_0_0_1px_#E0B04A]',
  teton: 'bg-[#B23A26] shadow-[0_0_0_1px_#B23A26,0_0_0_4px_rgba(178,58,38,.14)]',
  prospect: 'bg-[#1F5FB5] shadow-[0_0_0_1px_#1F5FB5,0_0_0_4px_rgba(31,95,181,.14)]',
};
export const turnPill = (t: 'teton' | 'prospect') => <span className={`inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-bold ${tone[t]}`}>{TURN_LABEL[t]}</span>;
const Chip = ({ className, children }: { className: string; children: React.ReactNode }) => <span className={`inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-bold ${className}`}>{children}</span>;

const stageTooltip = (label: string, at: string | null, state: string) => (state === 'todo' ? label : state === 'skipped' ? `${label} · skipped` : `${label}${at ? ` · since ${shortDate(at)}` : ''}`);

/** The stepper and its detail panel (desktop), or the compact card and its sheet (phones). */
export function DealStages({ quoteId, st, saved, openAgreement, onChanged }: { quoteId: number; st: StageData | null; saved: boolean; openAgreement: () => void; onChanged: () => void }) {
  const [sel, setSel] = useState<Sel>(null);
  // Keep the last detail on screen while the panel closes.
  const [shown, setShown] = useState<Sel>(null);
  useEffect(() => {
    if (sel) setShown(sel);
  }, [sel]);
  const [sheet, setSheet] = useState(false);
  const [dialog, setDialog] = useState<null | 'proposal' | 'sent' | 'received'>(null);
  if (!st) return <div className="hidden sm:block h-[86px] mx-[46px]" aria-hidden="true" />;
  const v = st.view;
  const toggle = (s: Sel) => setSel((cur) => (cur && s && cur.stage === s.stage && cur.sub === s.sub ? null : s));
  const pos = (s: Sel) => (s ? (s.sub ? (v.subs.find((x) => x.key === s.sub)?.at ?? STAGE_POS[IDX[s.stage]]) : STAGE_POS[IDX[s.stage]]) : 0);
  const cur = v.stages[v.current];
  const detailProps = { st, saved, openAgreement, onChanged, openDialog: setDialog, quoteId };

  return (
    <div className="w-full basis-full" data-stages>
      {/* Desktop and tablet: the stepper. */}
      <div className="hidden sm:block">
        <div className="relative h-[82px] mx-[46px] mt-1" role="group" aria-label={`Deal stage: ${cur.label}`}>
          <div className="absolute left-0 right-0 top-[31px] h-1 rounded-full bg-[#E2DDD3]" />
          <div className="absolute left-0 top-[31px] h-1 rounded-full bg-[#1F6B3A] transition-[width] duration-500 ease-out motion-reduce:transition-none" style={{ width: `${v.fill}%` }} />
          {v.stages.map((s, i) => {
            const isSel = sel?.stage === s.id && !sel.sub;
            const ring = s.state === 'now' ? 'bg-teton-ink border-teton-ink text-white shadow-[0_0_0_4px_rgba(20,25,31,.13)]' : s.state === 'done' ? 'bg-[#1F6B3A] border-[#1F6B3A] text-white' : s.state === 'skipped' ? 'bg-white border-dashed border-[#B9B2A6] text-[#9A9388]' : 'bg-white border-[#D3CDC2] text-teton-ui-gray';
            const days = s.state === 'now' ? daysSince(s.at) : null;
            return (
              <button
                key={s.id}
                type="button"
                className="group absolute top-[20px] w-[120px] -translate-x-1/2 rounded-lg text-center focus:outline-none focus-visible:ring-2 focus-visible:ring-[#3F8CEA]"
                style={{ left: `${STAGE_POS[i]}%` }}
                onClick={() => toggle({ stage: s.id })}
                aria-expanded={isSel}
                aria-controls="stage-detail"
                title={stageTooltip(s.label, s.at, s.state)}
              >
                <i className={`mx-auto grid h-[26px] w-[26px] place-items-center rounded-full border-2 text-[11px] font-extrabold not-italic transition-shadow duration-200 ${ring} ${isSel ? '!shadow-[0_0_0_4px_rgba(31,95,181,.3)]' : 'group-hover:shadow-[0_0_0_4px_rgba(31,95,181,.15)]'}`}>
                  {s.state === 'done' ? '✓' : s.state === 'skipped' ? '–' : i + 1}
                </i>
                <b className={`mt-1 block whitespace-nowrap text-[12px] ${s.state === 'todo' || s.state === 'skipped' ? 'font-semibold text-teton-ui-gray' : ''} ${isSel ? 'underline underline-offset-[3px]' : ''}`}>{s.label}</b>
                <small className="block whitespace-nowrap text-[10.5px] text-teton-ui-gray">{s.state === 'skipped' ? 'skipped' : days != null ? `${days} day${days === 1 ? '' : 's'}` : s.state === 'done' && s.at ? shortDate(s.at) : ''}</small>
              </button>
            );
          })}
          {v.subs.map((s) => (
            <button
              key={s.key}
              type="button"
              className="absolute top-0 -translate-x-1/2 rounded-full text-center focus:outline-none focus-visible:ring-2 focus-visible:ring-[#3F8CEA]"
              style={{ left: `${s.at}%` }}
              onClick={() => toggle({ stage: s.stage, sub: s.key })}
              aria-expanded={sel?.sub === s.key}
              aria-controls="stage-detail"
            >
              <span className={`inline-block max-w-[220px] truncate rounded-full px-[7px] py-[2px] text-[10.5px] font-bold ${tone[s.tone]} ${sel?.sub === s.key ? 'ring-2 ring-[#3F8CEA]/50' : ''}`}>{s.label}</span>
              <span className={`mx-auto mt-[7px] block h-3 w-3 rounded-full border-2 border-white ${pip[s.tone]}`} />
            </button>
          ))}
        </div>
        <Collapse open={!!sel} id="stage-detail">
          <div className="relative mt-2.5 mb-1 rounded-[13px] border border-teton-off-white bg-white px-3.5 py-3 shadow-[0_8px_24px_rgba(0,0,0,.06)]">
            <span className="absolute -top-[7px] h-3 w-3 rotate-45 border-l border-t border-teton-off-white bg-white transition-[left] duration-300 ease-out motion-reduce:transition-none" style={{ left: `calc(46px + (100% - 92px) * ${pos(shown) / 100} - 6px)` }} aria-hidden="true" />
            {shown && <StageDetailBody sel={shown} onClose={() => setSel(null)} {...detailProps} />}
          </div>
        </Collapse>
      </div>

      {/* Phones: a compact card; tap for the detail as a sheet. */}
      <div className="sm:hidden">
        <button type="button" className="mt-1 w-full rounded-xl border border-teton-off-white bg-white px-3 py-2.5 text-left" onClick={() => setSheet(true)} aria-haspopup="dialog">
          <span className="flex items-baseline gap-2">
            <b className="text-[14.5px]">{cur.label}</b>
            <span className="text-[11.5px] text-teton-ui-gray">stage {v.current + 1} of 5</span>
            <span className="ml-auto text-teton-ui-gray" aria-hidden="true">⌄</span>
          </span>
          <span className="mt-2 flex gap-[3px]" aria-hidden="true">
            {v.stages.map((s, i) => {
              const part = i === v.current && !v.won ? Math.max(0, Math.min(1, (v.fill - STAGE_POS[i]) / 25)) : 0;
              return (
                <i key={s.id} className={`relative h-1.5 flex-1 overflow-hidden rounded-full ${s.state === 'done' ? 'bg-[#1F6B3A]' : 'bg-[#E2DDD3]'}`}>
                  {part > 0 && <span className="absolute inset-y-0 left-0 bg-[#1F6B3A]" style={{ width: `${part * 100}%` }} />}
                </i>
              );
            })}
          </span>
          {v.subs.at(-1) && (
            <span className="mt-2 flex items-center gap-1.5 text-[12px]">
              <Chip className={tone[v.subs.at(-1)!.tone]}>{v.subs.at(-1)!.label}</Chip>
            </span>
          )}
        </button>
        {/* In the body: the sticky header's blur would otherwise hold the sheet inside it. */}
        {typeof document !== 'undefined' &&
          createPortal(
            <SheetOrCollapse open={sheet} onClose={() => setSheet(false)} title="Deal stage" subtitle={`${cur.label} · stage ${v.current + 1} of 5`}>
              {(isSheet) => (isSheet ? <PhoneStages {...detailProps} /> : null)}
            </SheetOrCollapse>,
            document.body,
          )}
      </div>

      <ProposalSentDialog open={dialog === 'proposal'} onClose={() => setDialog(null)} quoteId={quoteId} onDone={onChanged} />
      <OutsideDialog kind={dialog === 'sent' || dialog === 'received' ? dialog : null} onClose={() => setDialog(null)} quoteId={quoteId} docs={st.detail.agreement.docs} onDone={onChanged} />
    </div>
  );
}

/** Phones: every stage as a row; tapping one shows its detail. */
function PhoneStages(p: DetailProps) {
  const v = p.st.view;
  const [open, setOpen] = useState<StageId>(v.stages[v.current].id);
  return (
    <ol className="space-y-2 pt-2">
      {v.stages.map((s, i) => (
        <li key={s.id} className="rounded-xl border border-teton-off-white">
          <button type="button" className="flex min-h-[48px] w-full items-center gap-3 px-3 text-left" onClick={() => setOpen(s.id)} aria-expanded={open === s.id}>
            <i className={`grid h-6 w-6 shrink-0 place-items-center rounded-full border-2 text-[10.5px] font-extrabold not-italic ${s.state === 'now' ? 'border-teton-ink bg-teton-ink text-white' : s.state === 'done' ? 'border-[#1F6B3A] bg-[#1F6B3A] text-white' : s.state === 'skipped' ? 'border-dashed border-[#B9B2A6] text-[#9A9388]' : 'border-[#D3CDC2] text-teton-ui-gray'}`}>{s.state === 'done' ? '✓' : s.state === 'skipped' ? '–' : i + 1}</i>
            <b className={`text-[14px] ${s.state === 'todo' ? 'font-semibold text-teton-ui-gray' : ''}`}>{s.label}</b>
            <span className="ml-auto text-[11.5px] text-teton-ui-gray">{s.state === 'skipped' ? 'skipped' : s.at && s.state !== 'todo' ? shortDate(s.at) : ''}</span>
          </button>
          <Collapse open={open === s.id}>
            <div className="border-t border-teton-off-white px-3 py-3">
              <StageDetailBody sel={{ stage: s.id }} {...p} />
            </div>
          </Collapse>
        </li>
      ))}
    </ol>
  );
}

type DetailProps = { quoteId: number; st: StageData; saved: boolean; openAgreement: () => void; onChanged: () => void; openDialog: (d: 'proposal' | 'sent' | 'received') => void };

const btn = 'inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-[9px] border border-[#DCD6CC] bg-white px-3 text-[12.5px] font-semibold text-teton-ink hover:bg-teton-almost-white disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap transition-colors duration-200';
const dark = 'inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-[9px] bg-teton-ink px-3 text-[12.5px] font-semibold text-white hover:bg-black disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap transition-colors duration-200';

function Activity({ items, title = 'Latest activity' }: { items: StageActivity[]; title?: string }) {
  if (!items.length) return null;
  return (
    <div className="mt-2.5 border-t border-[#F1EEE7] pt-2">
      <span className="text-[10px] font-extrabold uppercase tracking-[.1em] text-teton-ui-gray">{title}</span>
      <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[12.5px] text-teton-dark-gray">
        {items.map((a, i) => (
          <li key={i}>
            {a.text} <span className="text-teton-ui-gray">· {shortDate(a.at)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Head({ title, chips, onClose }: { title: string; chips?: React.ReactNode; onClose?: () => void }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <b className="text-[14px]">{title}</b>
      {chips}
      {onClose && (
        <button type="button" className="ml-auto grid h-8 w-8 place-items-center rounded-lg text-teton-ui-gray hover:bg-teton-almost-white" onClick={onClose} aria-label="Close">
          ✕
        </button>
      )}
    </div>
  );
}

/** The detail for a stage (or one of its sub-dots). */
function StageDetailBody({ sel, onClose, ...p }: DetailProps & { sel: NonNullable<Sel>; onClose?: () => void }) {
  const { st } = p;
  const v = st.view;
  const s = v.stages[IDX[sel.stage]];
  const d = st.detail;
  const scope = useScopeApproval();
  const since = s.state === 'now' && s.at ? <Chip className="bg-[#EFEBE3] text-teton-ui-gray">{`${daysSince(s.at) ?? 0} days`}</Chip> : s.at && s.state === 'done' ? <Chip className="bg-[#EFEBE3] text-teton-ui-gray">since {shortDate(s.at)}</Chip> : null;
  const todo = s.state === 'todo' ? <Chip className="bg-[#EFEBE3] text-teton-ui-gray">Not yet</Chip> : s.state === 'skipped' ? <Chip className="bg-[#EFEBE3] text-teton-ui-gray">Skipped</Chip> : null;
  const approval = d.scoping.approval;
  const approveBtn = (label: string) => (
    <button type="button" className={dark} disabled={!scope?.canApprove || !d.scoping.hasCounts} title={!scope?.canApprove ? 'RevOps approves scope' : !d.scoping.hasCounts ? 'Add room types or bed counts first' : undefined} onClick={() => scope?.openApprove()}>
      {label}
    </button>
  );

  if (sel.stage === 'quote')
    return (
      <>
        <Head title="Quote" chips={<>{since}</>} onClose={onClose} />
        <p className="mt-1 text-[13px] text-teton-dark-gray">
          Created {shortDate(d.quote.createdAt)}{d.quote.owner ? ` by ${d.quote.owner}` : ''}.
          {d.quote.sharedAt ? ` ${d.quote.sharedContent === 'room' ? 'Deal room' : 'Estimate'} shared ${shortDate(d.quote.sharedAt)}.` : ' Not shared yet.'}
          {v.current === 0 && ' Scoping starts when a floor plan is uploaded or room types / bed counts are entered.'}
        </p>
        <Activity items={st.activity.quote} />
        {v.current === 0 && (
          <div className="mt-2.5 flex flex-wrap gap-2">
            <button type="button" className={dark} onClick={() => openPanel('floor-plans')}>Upload floor plans</button>
            <button type="button" className={btn} onClick={openShare}>Share…</button>
          </div>
        )}
      </>
    );

  if (sel.stage === 'scoping' && sel.sub === 'scope' && approval) {
    const pending = v.current === 1;
    return (
      <>
        <Head title={approval.stale ? 'Counts changed since approval' : pending ? 'Pending · Finalize & Share Proposal' : 'Scope approved'} chips={approval.stale ? <Chip className="bg-[#FFF1DC] text-[#8A5A00]">Needs approval again</Chip> : pending ? <Chip className="bg-[#FFF1DC] text-[#8A5A00]">Waiting on the rep</Chip> : <Chip className="bg-[#E3F4E8] text-[#1F6B3A]">✓ Approved</Chip>} onClose={onClose} />
        <p className="mt-1 text-[13px] text-teton-dark-gray">
          Scope approved by {approval.approvedBy} {shortDate(approval.approvedAt)}{approval.note ? ` (“${approval.note}”)` : ''}.
          {approval.stale ? ' The counts have changed since, so the stamp is off until scope is approved again.' : pending ? ' Update the proposal with the scoped counts and share it.' : ''}
        </p>
        <div className="mt-2.5 flex flex-wrap gap-2">
          {approval.stale && approveBtn('Approve scope again…')}
          {pending && !approval.stale && (
            <>
              <button type="button" className={dark} onClick={openShare}>Share proposal</button>
              <button type="button" className={btn} disabled={!st.caps.logSteps} onClick={() => p.openDialog('proposal')}>Mark proposal sent…</button>
            </>
          )}
        </div>
      </>
    );
  }

  if (sel.stage === 'scoping')
    return (
      <>
        <Head title="Scoping" chips={<>{approval && !approval.stale ? <Chip className="bg-[#E3F4E8] text-[#1F6B3A]">✓ Scope approved</Chip> : approval ? <Chip className="bg-[#FFF1DC] text-[#8A5A00]">Counts changed</Chip> : null}{since}{todo}</>} onClose={onClose} />
        <p className="mt-1 text-[13px] text-teton-dark-gray">
          {d.scoping.hasCounts ? `${d.scoping.beds.toLocaleString('en-US')} beds across ${d.scoping.communities} ${d.scoping.communities === 1 ? 'community' : 'communities'}` : 'No room types or bed counts yet'}
          {` · ${d.scoping.plans} floor plan${d.scoping.plans === 1 ? '' : 's'}`}.
          {approval ? ` Approved by ${approval.approvedBy} ${shortDate(approval.approvedAt)}${approval.note ? ` (“${approval.note}”)` : ''}.` : ' Scoping is complete once RevOps approves the counts.'}
        </p>
        <Activity items={st.activity.scoping} title={s.state === 'done' ? 'Activity' : 'Latest activity'} />
        <div className="mt-2.5 flex flex-wrap gap-2">
          {(!approval || approval.stale) && s.state !== 'todo' && approveBtn(approval ? 'Approve scope again…' : 'Mark scoping complete…')}
          <button type="button" className={btn} onClick={() => openPanel('floor-plans')}>Floor plans</button>
          {approval && scope?.canApprove && <WithdrawButton quoteId={p.quoteId} onDone={p.onChanged} />}
        </div>
      </>
    );

  if (sel.stage === 'proposal') {
    const people = d.proposal.people;
    const opened = people.filter((x) => x.opened).length;
    return (
      <>
        <Head title="Proposal" chips={<>{s.state === 'now' && <Chip className="bg-[#E8F1FD] text-[#1F5FB5]">{opened ? 'Prospect reviewing' : 'Sent'}</Chip>}{since}{todo}</>} onClose={onClose} />
        <p className="mt-1 text-[13px] text-teton-dark-gray">
          {s.state === 'skipped'
            ? 'Agreements went out before a proposal was shared.'
            : d.proposal.sentAt
              ? `${d.proposal.versionNo ? `v${d.proposal.versionNo} ` : ''}${people.length ? `shared with ${people.map((x) => x.name).slice(0, 3).join(', ')}${people.length > 3 ? ` and ${people.length - 3} more` : ''}` : 'marked sent'} ${shortDate(d.proposal.sentAt)}${people.length ? ` · opened by ${opened} of ${people.length}` : ''}.`
              : 'Starts once scope is approved and the proposal is shared (or marked sent).'}
        </p>
        <Activity items={st.activity.proposal} />
        {s.state === 'now' && (
          <div className="mt-2.5 flex flex-wrap gap-2">
            <button type="button" className={dark} onClick={openShare}>Share…</button>
            <button type="button" className={btn} onClick={p.openAgreement}>Open agreement</button>
            <button type="button" className={btn} disabled={!st.caps.logSteps} onClick={() => p.openDialog('sent')}>Mark agreement sent…</button>
          </div>
        )}
        {s.state === 'todo' && v.current >= 1 && approval && !approval.stale && (
          <div className="mt-2.5 flex flex-wrap gap-2">
            <button type="button" className={dark} onClick={openShare}>Share proposal</button>
            <button type="button" className={btn} disabled={!st.caps.logSteps} onClick={() => p.openDialog('proposal')}>Mark proposal sent…</button>
          </div>
        )}
      </>
    );
  }

  if (sel.stage === 'agreement') return <AgreementDetail {...p} onClose={onClose} since={since} todo={todo} />;

  const sig = d.agreement.signing;
  return (
    <>
      <Head title="Closed Won" chips={s.state === 'done' ? <Chip className="bg-[#E3F4E8] text-[#1F6B3A]">✓ Signed {shortDate(s.at)}</Chip> : todo} onClose={onClose} />
      <p className="mt-1 text-[13px] text-teton-dark-gray">{s.state === 'done' ? `The agreement is signed${sig?.countersigner ? `, countersigned by ${sig.countersigner}` : ''}.` : 'Reached when the agreement is fully signed.'}</p>
      <Activity items={st.activity.won} />
      {s.state === 'done' && (
        <div className="mt-2.5 flex flex-wrap gap-2">
          <button type="button" className={btn} onClick={p.openAgreement}>Open agreement</button>
        </div>
      )}
    </>
  );
}

function AgreementDetail({ onClose, since, todo, ...p }: DetailProps & { onClose?: () => void; since: React.ReactNode; todo: React.ReactNode }) {
  const v = p.st.view;
  const a = p.st.detail.agreement;
  const [step, setStep] = useState<AgreementStepId>(v.agreementStep ?? (v.won ? 'counter' : 'requested'));
  useEffect(() => {
    if (v.agreementStep) setStep(v.agreementStep);
  }, [v.agreementStep]);
  const reached = v.current >= 3;
  const cur = v.agreementSteps.find((x) => x.id === step)!;
  const rowRef = useRef<HTMLDivElement>(null);
  return (
    <>
      <Head title="Agreement" chips={<>{since}{todo}</>} onClose={onClose} />
      {!reached ? (
        <p className="mt-1 text-[13px] text-teton-dark-gray">Starts when the prospect requests an agreement, or Teton sends one (in the app, or logged here).</p>
      ) : (
        <>
          <div ref={rowRef} className="mt-2.5 flex overflow-x-auto rounded-[11px] border border-teton-off-white bg-[#FBFAF7] px-1.5 py-2.5 [scrollbar-width:none]" role="tablist" aria-label="Agreement steps">
            {v.agreementSteps.map((x, i) => (
              <button
                key={x.id}
                type="button"
                role="tab"
                aria-selected={x.id === step}
                className={`relative min-w-[96px] flex-1 px-1 text-center text-[11px] ${x.state === 'done' || x.state === 'now' ? 'text-teton-ink' : 'text-teton-ui-gray'} ${x.id === step || x.state === 'now' ? 'font-bold' : ''}`}
                onClick={() => setStep(x.id)}
              >
                {i > 0 && <span className={`absolute left-[-50%] top-2 h-0.5 w-full ${x.state === 'done' || x.state === 'now' ? 'bg-[#1F6B3A]' : 'bg-[#E2DDD3]'}`} aria-hidden="true" />}
                <i className={`relative z-[1] mx-auto mb-1 grid h-[18px] w-[18px] place-items-center rounded-full border-2 text-[9px] font-extrabold not-italic text-white ${x.state === 'done' ? 'border-[#1F6B3A] bg-[#1F6B3A]' : x.state === 'now' ? 'border-teton-ink bg-teton-ink shadow-[0_0_0_3px_rgba(20,25,31,.12)]' : x.state === 'skipped' ? 'border-dashed border-[#B9B2A6] bg-white !text-[#9A9388]' : 'border-[#D3CDC2] bg-white'} ${x.id === step ? '!shadow-[0_0_0_3px_rgba(31,95,181,.3)]' : ''}`}>
                  {x.state === 'done' ? '✓' : x.state === 'skipped' ? '–' : ''}
                </i>
                <span className="block whitespace-nowrap">{x.label}</span>
              </button>
            ))}
          </div>
          <div className="mt-2.5 border-t border-[#F1EEE7] pt-2.5">
            <StepDetail step={cur} {...p} />
          </div>
          <Activity items={p.st.activity.agreement} />
        </>
      )}
      {!reached && (
        <div className="mt-2.5 flex flex-wrap gap-2">
          <button type="button" className={btn} onClick={p.openAgreement}>Open agreement</button>
          <button type="button" className={btn} disabled={!p.st.caps.logSteps} onClick={() => p.openDialog('sent')}>Mark agreement sent…</button>
        </div>
      )}
      {a.docs.length === 0 && reached && null}
    </>
  );
}

function StepDetail({ step, st, openAgreement, openDialog }: DetailProps & { step: (StageData['view']['agreementSteps'])[number] }) {
  const a = st.detail.agreement;
  const sig = a.signing;
  const label = AGREEMENT_STEPS.find((x) => x.id === step.id)!.label;
  const state = step.state === 'done' ? <Chip className="bg-[#E3F4E8] text-[#1F6B3A]">✓ Done{step.at ? ` ${shortDate(step.at)}` : ''}</Chip> : step.state === 'skipped' ? <Chip className="bg-[#EFEBE3] text-teton-ui-gray">Skipped</Chip> : step.state === 'todo' ? <Chip className="bg-[#EFEBE3] text-teton-ui-gray">Not yet</Chip> : null;
  const docs = a.docs.length ? (
    <ul className="mt-1.5 space-y-1 text-[12.5px]">
      {a.docs.map((x) => (
        <li key={x.id} className="flex flex-wrap items-center gap-2">
          <span className="font-semibold">{x.name}</span>
          {x.status === 'with_teton' ? turnPill('teton') : x.status === 'with_prospect' ? turnPill('prospect') : x.status === 'final' ? <Chip className="bg-[#E3F4E8] text-[#1F6B3A]">✓ Final{x.finalPdf ? ' · PDF added' : ''}</Chip> : <Chip className="bg-[#EFEBE3] text-teton-ui-gray">Not sent</Chip>}
          {x.prospectRounds > 0 && <span className="text-teton-ui-gray">{x.prospectRounds} round{x.prospectRounds === 1 ? '' : 's'} of their redlines</span>}
        </li>
      ))}
    </ul>
  ) : null;
  const open = <button type="button" className={btn} onClick={openAgreement}>Open agreement</button>;
  const sent = <button type="button" className={btn} disabled={!st.caps.logSteps} onClick={() => openDialog('sent')}>Mark sent outside the app…</button>;
  const received = <button type="button" className={btn} disabled={!st.caps.logSteps} onClick={() => openDialog('received')}>Log their redlines…</button>;
  const now = step.state === 'now';
  let body: React.ReactNode;
  let buttons: React.ReactNode = open;
  switch (step.id) {
    case 'requested':
      body = a.requestedBy ? `${a.requestedBy} requested an agreement.` : step.state === 'skipped' ? 'Teton started the agreement without a request.' : 'Waiting for the prospect to request an agreement (or for Teton to send one).';
      break;
    case 'drafting':
      body = now ? 'Teton is drafting. Upload the first draft in the agreement, or log a draft you emailed directly.' : 'Teton’s first draft.';
      if (now) buttons = <>{open}{sent}</>;
      break;
    case 'sent':
      body = now ? 'Sent to the prospect · waiting for their redlines.' : 'Teton’s first round went to the prospect.';
      if (now) buttons = <>{open}{received}</>;
      break;
    case 'redlines':
      body = <>Redlining{a.prospectRounds ? ` · ${a.prospectRounds} round${a.prospectRounds === 1 ? '' : 's'} of their redlines so far` : ''}.{docs}</>;
      if (now) buttons = a.turn === 'teton' ? <><button type="button" className={dark} onClick={openAgreement}>Review redlines</button>{sent}</> : <>{open}{received}</>;
      break;
    case 'final':
      body = <>Every needed document final.{docs}</>;
      break;
    case 'execution':
      body = now ? `Drafting the execution copy · ${a.docs.filter((x) => x.finalPdf).length} of ${a.docs.length} final PDFs added.` : 'The final PDFs to sign.';
      if (now) buttons = <><button type="button" className={dark} onClick={openAgreement}>Add final PDFs / send for signature</button></>;
      break;
    case 'theirs':
      body = sig ? `Out for signature since ${shortDate(sig.sentAt)} · ${sig.signers.join(', ') || 'the prospect’s signers'}.` : 'The prospect’s signers sign first.';
      break;
    case 'counter':
      body = sig ? `${sig.prospectSigned ? `The prospect signed ${shortDate(sig.prospectSignedAt)}. ` : ''}${sig.countersigner ? `${sig.countersigner} countersigns for Teton.` : 'Teton countersigns.'}` : 'Teton countersigns last.';
      if (now) buttons = <button type="button" className={dark} onClick={openAgreement}>Countersign</button>;
      break;
  }
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <b className="text-[13px]">{step.id === 'redlines' ? step.label : step.id === 'counter' && sig?.countersigner ? `Awaiting countersignature from ${sig.countersigner}` : step.id === 'theirs' ? 'Awaiting their signature' : step.id === 'execution' ? 'Drafting execution copy' : label}</b>
        {now && step.turn && turnPill(step.turn)}
        {state}
      </div>
      <div className="mt-1 text-[13px] text-teton-dark-gray">{body}</div>
      <div className="mt-2.5 flex flex-wrap gap-2">{buttons}</div>
    </>
  );
}

function WithdrawButton({ quoteId, onDone }: { quoteId: number; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      className={btn}
      disabled={busy}
      onClick={async () => {
        if (!window.confirm('Withdraw the scope approval? The stamp comes off the floor plans and the proposal until scope is approved again.')) return;
        setBusy(true);
        try {
          const r = await fetch(`/api/quotes/${quoteId}/stage`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'withdrawScope' }) });
          if (!r.ok) window.alert((await r.json()).error || 'Couldn’t withdraw it');
          onDone();
        } finally {
          setBusy(false);
        }
      }}
    >
      Withdraw approval
    </button>
  );
}

function ProposalSentDialog({ open, onClose, quoteId, onDone }: { open: boolean; onClose: () => void; quoteId: number; onDone: () => void }) {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <Modal open={open} onClose={onClose} label="Mark the proposal sent">
      <div className="p-4 sm:p-5">
        <h2 className="text-[17px] font-bold">Mark the proposal sent?</h2>
        <p className="mt-1 text-[13px] text-teton-dark-gray">For a proposal that went out another way (emailed as a PDF, handed over in a meeting). The deal moves to Proposal.</p>
        <label className="mt-3 block text-[10.5px] font-bold uppercase tracking-[.08em] text-teton-ui-gray" htmlFor="prop-note">How it went out (optional)</label>
        <input id="prop-note" className="input-field mt-1 w-full" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Emailed the PDF to Dana Lee" />
        {error && <p role="alert" className="mt-3 rounded-lg bg-teton-red/30 px-3 py-2 text-[13px]">{error}</p>}
      </div>
      <div className="flex justify-end gap-2 border-t border-teton-off-white px-4 py-3 sm:px-5 pb-[max(.75rem,env(safe-area-inset-bottom))]">
        <button type="button" className="btn-ghost min-h-[40px]" onClick={onClose}>Cancel</button>
        <button
          type="button"
          className={dark + ' min-h-[40px]'}
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            setError(null);
            try {
              const r = await fetch(`/api/quotes/${quoteId}/stage`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'proposalSent', note }) });
              if (!r.ok) throw new Error((await r.json()).error || 'Couldn’t mark it sent');
              setNote('');
              onDone();
              onClose();
            } catch (e) {
              setError(e instanceof Error ? e.message : 'Couldn’t mark it sent');
            } finally {
              setBusy(false);
            }
          }}
        >
          Mark sent
        </button>
      </div>
    </Modal>
  );
}

/** Agreement steps done outside the app: Teton's round emailed directly, or the prospect's redlines received by email. */
function OutsideDialog({ kind, onClose, quoteId, docs, onDone }: { kind: 'sent' | 'received' | null; onClose: () => void; quoteId: number; docs: StageData['detail']['agreement']['docs']; onDone: () => void }) {
  const [last, setLast] = useState<'sent' | 'received'>('sent');
  useEffect(() => {
    if (kind) setLast(kind);
  }, [kind]);
  const k = kind ?? last;
  const fit = docs.filter((d) => (k === 'sent' ? d.status === 'draft' || d.status === 'with_teton' : d.status === 'with_prospect'));
  const [doc, setDoc] = useState<number | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [who, setWho] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    setDoc(fit[0]?.id ?? null);
    setFile(null);
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind]);
  const noDoc = docs.length > 0 && !fit.length;
  async function save() {
    setBusy(true);
    setError(null);
    try {
      const q = new URLSearchParams({ kind: k, name: file?.name ?? '', who, note, ...(doc ? { doc: String(doc) } : {}) });
      const r = await fetch(`/api/quotes/${quoteId}/agreement-doc/outside?${q}`, { method: 'POST', body: file ? await file.arrayBuffer() : new ArrayBuffer(0) });
      if (!r.ok) throw new Error((await r.json()).error || 'Couldn’t log it');
      setWho('');
      setNote('');
      onDone();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Couldn’t log it');
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal open={!!kind} onClose={onClose} label={k === 'sent' ? 'Mark sent to the prospect' : 'Log the prospect’s redlines'}>
      <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5">
        <h2 className="text-[17px] font-bold">{k === 'sent' ? 'Mark sent to the prospect' : 'Log the prospect’s redlines'}</h2>
        <p className="mt-1 text-[13px] text-teton-dark-gray">
          {k === 'sent' ? 'For a round you emailed directly. Upload the Word file you sent so the next redlines compare against it. Nobody gets an email from the app.' : 'For redlines that came back by email. Upload their Word file: its changes show up for Teton Review, like any round.'}
        </p>
        {docs.length > 1 && (
          <>
            <label className="mt-3 block text-[10.5px] font-bold uppercase tracking-[.08em] text-teton-ui-gray" htmlFor="out-doc">Document</label>
            <select id="out-doc" className="input-field mt-1 w-full" value={doc ?? ''} onChange={(e) => setDoc(Number(e.target.value) || null)}>
              {fit.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
          </>
        )}
        {noDoc && <p className="mt-3 rounded-lg bg-teton-pale-yellow px-3 py-2 text-[13px]">{k === 'sent' ? 'Every document is with the prospect or final.' : 'No document is with the prospect right now: mark Teton’s round sent first.'}</p>}
        <label className="mt-3 block text-[10.5px] font-bold uppercase tracking-[.08em] text-teton-ui-gray" htmlFor="out-file">Word file{k === 'sent' ? ' (optional if it’s already uploaded in the agreement)' : ''}</label>
        <input id="out-file" type="file" accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document" className="mt-1 block w-full text-[13px] file:mr-3 file:min-h-[36px] file:rounded-[9px] file:border file:border-[#DCD6CC] file:bg-white file:px-3 file:text-[12.5px] file:font-semibold" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
        <label className="mt-3 block text-[10.5px] font-bold uppercase tracking-[.08em] text-teton-ui-gray" htmlFor="out-who">{k === 'sent' ? 'Sent to' : 'From'} (optional)</label>
        <input id="out-who" className="input-field mt-1 w-full" maxLength={120} value={who} onChange={(e) => setWho(e.target.value)} placeholder="e.g. Dana Lee" />
        <label className="mt-3 block text-[10.5px] font-bold uppercase tracking-[.08em] text-teton-ui-gray" htmlFor="out-note">Note (optional)</label>
        <input id="out-note" className="input-field mt-1 w-full" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
        {error && <p role="alert" className="mt-3 rounded-lg bg-teton-red/30 px-3 py-2 text-[13px]">{error}</p>}
      </div>
      <div className="flex justify-end gap-2 border-t border-teton-off-white px-4 py-3 sm:px-5 pb-[max(.75rem,env(safe-area-inset-bottom))]">
        <button type="button" className="btn-ghost min-h-[40px]" onClick={onClose}>Cancel</button>
        <button type="button" className={dark + ' min-h-[40px]'} disabled={busy || noDoc || (k === 'received' && !file)} onClick={() => void save()}>
          {busy ? 'Saving…' : k === 'sent' ? 'Mark sent' : 'Log redlines'}
        </button>
      </div>
    </Modal>
  );
}
