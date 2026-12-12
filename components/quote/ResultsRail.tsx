'use client';

import { useState } from 'react';
import { Collapse, SheetOrCollapse } from '@/components/form/fields';
import { usePersistedOpen } from '@/components/Sidebar';
import Link from 'next/link';
import type { ModelInputs, ModelResult } from '@/lib/model';
import type { PriceBook } from '@/lib/pricing/catalog';
import { previewTotals, type PreviewTotals } from '@/lib/quote/previewTotals';
import type { VersionSummary } from '@/lib/data/quotes';
import type { QuoteDraft } from '@/lib/quote/draft';
import { count, dateLabel } from '@/lib/format';
import { useMoney } from '@/components/money';
import { openPanel, panelElId, usePanelOpener } from './panelNav';
import type { DealAgreement } from '@/lib/data/agreements';
import { AGREEMENT_OPEN, firstOf, partChips } from './AgreementAlert';


/** A titled block of label / value rows in the live preview. */
function Rows({ title, tag, rows }: { title: string; tag?: string; rows: Array<[string, string, boolean?]> }) {
  return (
    <div className="pt-3 first:pt-0">
      <p className="text-[11px] font-semibold uppercase tracking-wider text-teton-ui-gray mb-1.5">
        {title}
        {tag && <span className="ml-1.5 normal-case tracking-normal font-normal">{tag}</span>}
      </p>
      <dl className="space-y-1.5">
        {rows.map(([label, value, total]) => (
          <div key={label} className={`flex items-baseline justify-between gap-3 ${total ? 'border-t border-teton-off-white pt-1.5' : ''}`}>
            <dt className={`text-xs ${total ? 'font-semibold text-teton-ink' : 'text-teton-dark-gray'}`}>{label}</dt>
            <dd className={`text-sm tabular-nums text-right ${total ? 'font-semibold' : 'font-medium'}`}>{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/**
 * The totals from the business case as the inputs change: the investment table
 * (every row, even ones removed from a proposal), Edge units and sensors, and
 * the pilot's cost table.
 */
export function KpiPreview({ result, error, draft, inputs, book }: { result: ModelResult | null; error: string | null; draft?: QuoteDraft; inputs?: ModelInputs | null; book?: PriceBook }) {
  const money = useMoney();
  // Collapsible; open by default, and remembered on this browser.
  const [open, setOpen] = usePersistedOpen('teton.livePreview.open', false, { phoneClosed: true });
  usePanelOpener('live-preview', setOpen);
  if (error) return <div className="card text-sm"><p className="font-medium">Can’t calculate yet</p><p className="text-teton-ui-gray mt-1">{error}</p></div>;
  if (!result || !draft || !inputs || !book) return null;
  let t: PreviewTotals | null = null;
  try {
    t = previewTotals(draft, inputs, result, book);
  } catch {
    t = null; // a half-entered draft
  }
  if (!t) return null;
  const mo = (n: number) => `${money(n)} / mo`;
  return (
    <div className="card" id={panelElId('live-preview')}>
      <button type="button" className="flex w-full items-center gap-2 text-left" aria-expanded={open} aria-controls="live-preview" onClick={() => setOpen(!open)}>
        <Chevron open={open} />
        <h2 className="text-sm font-semibold">Live preview</h2>
        {/* The headline (the top cards' figures moved here): contract value, or the cost of ownership. */}
        <span className="ml-auto text-xs text-teton-ui-gray tabular-nums">{t.opex ? `${money(t.opex.contract)} · ${t.opex.termMonths} mo` : t.capex ? `${money(t.capex.ownership)} · ${t.capex.years}-yr cost` : `${result.roiCase.charAt(0).toUpperCase() + result.roiCase.slice(1)} case`}</span>
      </button>
      <SheetOrCollapse open={open} onClose={() => setOpen(false)} id="live-preview" title="Live preview">
      <div className="pt-3 divide-y divide-teton-off-white [&>*]:pb-3 [&>*:last-child]:pb-0">
        <Rows title="Scope" rows={[['Residents/Beds', count(t.scope.residents)], ['Edge units', count(t.scope.edgeUnits)], ['Sensors', count(t.scope.sensors)], ['Additional sensors', count(t.scope.additionalSensors)], ...(t.scope.pendants ? [[draft.commercial.ecall === 'inovonics' ? 'Pull-cords' : 'Pendants', count(t.scope.pendants)] as [string, string]] : [])]} />
        {t.capex && (
          <Rows
            title="Investment"
            tag={t.opex ? '· CapEx' : undefined}
            rows={[
              ['Base packages', money(t.capex.basePackages)],
              ...(t.capex.ecallUnits > 0 ? ([['E-Call units (E-Call only)', money(t.capex.ecallUnits)]] as Array<[string, string]>) : []),
              ['Additional sensors', money(t.capex.sensors)],
              ...(t.capex.items.filter((x) => x.billing !== 'monthly').map((x) => [x.name, money(x.total)]) as Array<[string, string]>),
              ['One-time equipment cost', money(t.capex.equipment), true],
              t.capex.softwareUpfront > 0 ? ['Software & services, upfront', money(t.capex.softwareUpfront)] : ['Software & services', mo(t.capex.softwareMonthly)],
              ...(t.capex.items.filter((x) => x.billing === 'monthly').map((x) => [x.name, mo(x.total)]) as Array<[string, string]>),
              ...(t.capex.renewals > 0 ? ([['E-Call renewals', money(t.capex.renewals)]] as Array<[string, string]>) : []),
              ...(t.capex.itemsRenewals > 0 ? ([['Item renewals', money(t.capex.itemsRenewals)]] as Array<[string, string]>) : []),
              [`${t.capex.years === 4 ? 'Four' : t.capex.years}-year cost of ownership`, money(t.capex.ownership), true],
            ]}
          />
        )}
        {t.opex && (
          <Rows
            title="Investment"
            tag={t.capex ? '· OpEx' : undefined}
            rows={[
              ['Installation', money(t.opex.install)],
              ['Additional sensors', money(t.opex.sensors)],
              ...(t.opex.items ? ([['Other one-time items', money(t.opex.items)]] as Array<[string, string]>) : []),
              ['Monthly cost', mo(t.opex.monthly)],
              ['Total Year 1 investment', money(t.opex.year1), true],
              [`Contract value · ${t.opex.termMonths} months`, money(t.opex.contract), true],
            ]}
          />
        )}
        {t.finish && <Rows title="Concealed finish" tag="· optional" rows={[['Add-on for the deal', t.finish.low === t.finish.high ? money(t.finish.low) : `${money(t.finish.low)}–${money(t.finish.high)}`]]} />}
        {t.pilot && (
          <Rows
            title="Pilot"
            tag={`· ${t.pilot.months} months`}
            rows={[
              ['Installation', money(t.pilot.install)],
              ['Additional sensors', money(t.pilot.sensors)],
              ...(t.pilot.items ? ([['Other one-time items', money(t.pilot.items)]] as Array<[string, string]>) : []),
              ['Monthly fees', money(t.pilot.fees)],
              ['Total pilot cost', money(t.pilot.total), true],
            ]}
          />
        )}
      </div>
      </SheetOrCollapse>
    </div>
  );
}

/**
 * The top of the deal panel: the headline number (contract value for a subscription, cost of ownership for an
 * equipment purchase) and three supporting figures, always visible. Details opens the full live preview below.
 */
export function RailHero({ result, draft, inputs, book, unsaved, onSave, saving, draftNo }: { result: ModelResult | null; draft?: QuoteDraft; inputs?: ModelInputs | null; book?: PriceBook; unsaved: number; onSave?: () => void; saving?: boolean; draftNo: number }) {
  const money = useMoney();
  let t: PreviewTotals | null = null;
  try {
    if (result && draft && inputs && book) t = previewTotals(draft, inputs, result, book);
  } catch {
    t = null;
  }
  const head = t?.opex ? { v: t.opex.contract, label: `contract value · ${t.opex.termMonths} months` } : t?.capex ? { v: t.capex.ownership, label: `${t.capex.years === 4 ? 'four' : t.capex.years}-year cost of ownership` } : null;
  const tiles: Array<[string, string]> = t?.capex && !t.opex
    ? [['Equipment', money(t.capex.equipment)], ['Software', t.capex.softwareUpfront ? money(t.capex.softwareUpfront) : `${money(t.capex.softwareMonthly)}/mo`], ['Pilot cost', t.pilot ? money(t.pilot.total) : '—']]
    : t?.opex
      ? [['Monthly', `${money(t.opex.monthly)}/mo`], ['One-time', money(t.opex.install + t.opex.sensors + t.opex.items)], ['Pilot cost', t.pilot ? money(t.pilot.total) : '—']]
      : [];
  return (
    <div className="px-4 pt-3.5 pb-3.5">
      <p className="flex items-center justify-between text-[10.5px] font-semibold uppercase tracking-[.14em] text-[#8A919C]">
        <span>Live preview · {result ? result.roiCase.charAt(0).toUpperCase() + result.roiCase.slice(1) : 'Target'} case</span>
        <button type="button" onClick={() => openPanel('live-preview')} className="normal-case tracking-normal text-[12px] font-semibold text-[#2F78C8] hover:underline">Details ›</button>
      </p>
      {head ? (
        <p className="flex flex-wrap items-baseline gap-x-2 mt-1.5">
          <b className="text-[24px] font-bold tabular-nums tracking-tight">{money(head.v)}</b>
          <span className="text-[12px] text-[#6B7380]">{head.label}</span>
        </p>
      ) : (
        <p className="mt-1.5 text-[13px] text-[#6B7380]">Add products and a community to see the price.</p>
      )}
      {tiles.length > 0 && (
        <div className="grid grid-cols-3 gap-2 mt-3">
          {tiles.map(([k, v]) => (
            <div key={k} className="rounded-[10px] border border-[#F0ECE4] bg-[#FBFAF7] px-2.5 py-2 min-w-0">
              <p className="text-[10.5px] text-[#8A919C]">{k}</p>
              <b className="block text-[13px] mt-0.5 tabular-nums truncate">{v}</b>
            </div>
          ))}
        </div>
      )}
      {unsaved > 0 && onSave && (
        <div className="mt-3 flex items-center gap-2 rounded-[10px] border border-[#F0D58A] bg-[#FFF6DD] px-3 py-2 text-[12px] drawer-in">
          <span className="w-2 h-2 rounded-full bg-[#E2A72B]" aria-hidden="true" />
          <span className="flex-1"><b>{unsaved} unsaved {unsaved === 1 ? 'change' : 'changes'}</b></span>
          <button type="button" onClick={onSave} disabled={saving} className="h-7 rounded-[8px] bg-teton-ink px-2.5 text-[12px] font-semibold text-white disabled:opacity-50">{saving ? 'Saving…' : `Save v${draftNo}`}</button>
        </div>
      )}
    </div>
  );
}

const Chevron = ({ open }: { open: boolean }) => (
  <svg className={`w-4 h-4 flex-shrink-0 text-teton-ui-gray transition-transform duration-300 ${open ? 'rotate-90' : ''}`} viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
    <path fillRule="evenodd" d="M7.2 4.2a.75.75 0 011.06 0l5.25 5.25a.75.75 0 010 1.06l-5.25 5.25a.75.75 0 11-1.06-1.06L11.92 10 7.2 5.28a.75.75 0 010-1.06z" clipRule="evenodd" />
  </svg>
);

/** One saved version: its name, when and by whom, and (opened) what changed from the version before it. */
/** The agreement request made from a version (for its tag), and the version on the shared link. */
interface VersionTag {
  who: string;
  email: string;
  createdAt: string;
  payload: DealAgreement['byVersion'][number]['payload'];
  /** Still waiting for the agreement (the summary links to the alert). */
  waiting: boolean;
  /** The active version's number when it isn't this one. */
  activeNo: number | null;
}
const tagDate = (at: string) => {
  const d = new Date(`${at.replace(' ', 'T')}Z`);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
};

function VersionCard({ v, quoteId, active, busy, onMakeActive, onDelete, readOnly, ag, shared }: { v: VersionSummary; quoteId: number; active: boolean; busy: boolean; onMakeActive: () => void; onDelete: () => void; readOnly?: boolean; ag?: VersionTag | null; shared?: boolean }) {
  const money = useMoney();
  const [open, setOpen] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const name = v.changeNote || `v${v.versionNo}`;
  return (
    <li className={`rounded-lg border ${active ? 'border-teton-green/60 bg-teton-pale-green/30' : ag ? 'border-[#EFB2A5] bg-gradient-to-r from-[#FFF5F2] to-white shadow-[inset_3px_0_0_#D9553F]' : 'border-teton-off-white'} text-sm`}>
      <button type="button" className="w-full flex items-start gap-2 px-3 py-2 text-left" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="mt-0.5"><Chevron open={open} /></span>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="font-medium truncate">{name}</span>
            {v.changeNote && <span className="text-xs text-teton-ui-gray">v{v.versionNo}</span>}
            <span className="ml-auto flex flex-wrap items-center justify-end gap-1">
              {active && <span className="text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded-full bg-teton-pale-green text-[#256B41]">Active</span>}
              {shared && <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-[#EAF2FD] text-[#1F5FB5] whitespace-nowrap">🔗 Shared</span>}
              {v.auto && <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-[#F1F0FC] text-[#3F3A8A] whitespace-nowrap" title="Saved automatically: updates that save themselves, after the version before it was in front of a prospect">Auto-saved</span>}
              {ag && <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-[#FDE3DD] text-[#B23A26] whitespace-nowrap">✍ Agreement requested</span>}
            </span>
          </span>
          <span className="block text-xs text-teton-ui-gray">
            {dateLabel(v.savedAt)}{v.savedByName ? ` · ${v.savedByName}` : ''}
            {v.status === 'sent' && ` · sent ${dateLabel(v.sentAt)}${v.sentByName ? ` by ${v.sentByName}` : ''}`}
            {v.edits.length > 0 && ` · updated ${dateLabel(v.edits[0].at)}`}
          </span>
          {ag && <span className="block mt-0.5 text-[11.5px] font-medium text-[#B23A26]">{ag.who} requested the agreement on this version · {tagDate(ag.createdAt)}</span>}
        </span>
      </button>
      <Collapse open={open}>
        <div className="px-3 pb-2.5 pl-9">
          {ag && (
            <div className="mb-2 rounded-lg border border-[#F3D4CC] bg-[#FFFAF8] px-2.5 py-2 text-xs leading-relaxed text-[#3A3F47]">
              <b className="font-semibold text-teton-ink">Agreement requested from this version</b> by {ag.who}
              {ag.who !== ag.email ? ` (${ag.email})` : ''}, {tagDate(ag.createdAt)}.
              <span className="mt-1 flex flex-wrap gap-1">
                {partChips(ag.payload, true).map((c) => (
                  <span key={c.k} className={`rounded-full px-1.5 py-px text-[10.5px] font-semibold ${c.cls}`}>
                    {c.t}
                  </span>
                ))}
              </span>
              {ag.waiting && (
                <button type="button" className="mt-1 font-semibold text-[#1F5FB5] underline" onClick={() => window.dispatchEvent(new Event(AGREEMENT_OPEN))}>
                  View request
                </button>
              )}
            </div>
          )}
          {ag && ag.activeNo != null && (
            <p className="mb-2 flex gap-1.5 rounded-lg border border-[#F1D68A] bg-teton-pale-yellow px-2 py-1.5 text-[11.5px] leading-snug text-[#8A5A00]" role="note">
              <span aria-hidden="true">⚠</span>
              <span>
                v{ag.activeNo} is the active version, but {firstOf(ag.who)} asked for the agreement from <b>v{v.versionNo}</b>. Write the agreement from v{v.versionNo}, or make it active first.
              </span>
            </p>
          )}
          {v.changes.length ? (
            <ul className="list-disc pl-4 space-y-0.5 text-xs text-teton-dark-gray">
              {v.changes.map((c, i) => <li key={i}>{c}</li>)}
            </ul>
          ) : (
            <p className="text-xs text-teton-ui-gray">{v.versionNo === 1 ? 'The first version.' : 'No list of changes for this version.'}</p>
          )}
          {v.edits.length > 0 && (
            <div className="mt-2">
              <p className="text-[10.5px] font-bold uppercase tracking-wider text-teton-ui-gray">Updated since it was saved</p>
              {v.edits.map((e, i) => (
                <div key={i} className="mt-1">
                  <p className="text-[11px] text-teton-ui-gray">
                    {dateLabel(e.at)}
                    {e.by ? ` · ${e.by}` : ''}
                  </p>
                  <ul className="list-disc pl-4 space-y-0.5 text-xs text-teton-dark-gray">
                    {e.changes.map((c, j) => <li key={j}>{c}</li>)}
                  </ul>
                </div>
              ))}
            </div>
          )}
          <p className="text-xs text-teton-ui-gray tabular-nums mt-2">
            Year 1 investment {money(v.totalInvestment12, { compact: true })} · net {money(v.netBenefit12, { compact: true })}
          </p>
        </div>
      </Collapse>
      <div className="flex items-center gap-3 px-3 pb-2 pl-9 text-xs">
        <Link className="underline" href={`/quotes/${quoteId}/results?v=${v.id}`}>Results</Link>
        <Link className="underline" href={`/proposal/${v.id}`}>Proposal</Link>
        {!readOnly && <span className="ml-auto flex items-center gap-1.5">
          {!active && (
            <button type="button" className="btn-secondary py-0.5 px-2 text-xs" disabled={busy} onClick={onMakeActive}>
              Make Active
            </button>
          )}
          <button type="button" className="py-0.5 px-2 text-xs rounded-md text-teton-dark-gray hover:bg-teton-red/20 hover:text-teton-ink" disabled={busy} onClick={() => setConfirming(true)} aria-label={`Delete ${name}`}>
            Delete
          </button>
        </span>}
      </div>
      <Collapse open={confirming}>
        <div className="mx-3 mb-2.5 rounded-md bg-teton-red/20 px-2.5 py-2 text-xs" role="alertdialog" aria-label={`Delete ${name}?`}>
          <p>
            Delete <b>{name}</b>{v.changeNote ? ` (v${v.versionNo})` : ''} for good? Its inputs, results and proposal are removed and can’t be recovered.
          </p>
          {ag && <p className="mt-1.5 rounded bg-[#FDE3DD] px-2 py-1.5 font-semibold text-[#9A2E1C]">✍ {ag.who} requested the agreement on this version. Delete it only if the agreement won’t be based on it.</p>}
          <div className="flex gap-2 mt-1.5">
            <button type="button" className="py-1 px-2.5 rounded-md bg-[#C2412D] text-white font-medium disabled:opacity-50" disabled={busy} onClick={() => { setConfirming(false); onDelete(); }}>
              Delete version
            </button>
            <button type="button" className="py-1 px-2.5 rounded-md hover:bg-white/60" onClick={() => setConfirming(false)}>
              Cancel
            </button>
          </div>
        </div>
      </Collapse>
    </li>
  );
}

/** Unsaved changes to the draft, shown above the active version in Version History. */
export interface UnsavedChanges {
  draftNo: number;
  changes: string[];
  /** Year 1 figures for the draft as it stands, and for the active version (to show what moved). */
  inv: number | null;
  net: number | null;
  was: { inv: number | null; net: number | null } | null;
  saving: boolean;
  onSave: () => void;
  onDiscard: () => void;
  /** Scope work the discard would throw away, in words; and a discard that keeps it. */
  scopeLost?: string[];
  onDiscardKeepScope?: () => void;
}

/** The amber card for unsaved changes: what changed, the Year 1 figures now, Save (a new version) or Discard. */
function UnsavedCard({ u, readOnly }: { u: UnsavedChanges; readOnly?: boolean }) {
  const money = useMoney();
  const [open, setOpen] = useState(true);
  const [confirming, setConfirming] = useState(false);
  const fig = (now: number | null, was: number | null | undefined) =>
    now == null ? '–' : (
      <>
        {money(now, { compact: true })}
        {was != null && Math.round(was) !== Math.round(now) && <span className="text-[#8A5A00]/70"> (was {money(was, { compact: true })})</span>}
      </>
    );
  return (
    <li className="rounded-lg border border-[#E9C46A] bg-[#FFF6DD] text-sm drawer-in" aria-label="Unsaved changes">
      <button type="button" className="w-full flex items-start gap-2 px-3 py-2 text-left" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="mt-0.5"><Chevron open={open} /></span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2">
            <span className="font-medium truncate">Unsaved changes</span>
            <span className="text-xs text-teton-ui-gray">v{u.draftNo}</span>
            <span className="ml-auto text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded-full bg-[#F5DC93] text-[#7A5200]">{u.changes.length} unsaved</span>
          </span>
          <span className="block text-xs text-teton-ui-gray">Not saved as a version yet</span>
        </span>
      </button>
      <Collapse open={open}>
        <div className="px-3 pb-2.5 pl-9">
          <ul className="list-disc pl-4 space-y-0.5 text-xs text-teton-dark-gray">
            {u.changes.map((c, i) => <li key={i}>{c}</li>)}
          </ul>
          <p className="text-xs text-teton-ui-gray tabular-nums mt-2">
            Year 1 investment {fig(u.inv, u.was?.inv)} · net {fig(u.net, u.was?.net)}
          </p>
        </div>
      </Collapse>
      {!readOnly && (
        <div className="flex items-center gap-2 px-3 pb-2 pl-9 text-xs">
          <button type="button" className="btn-primary py-0.5 px-2.5 text-xs" disabled={u.saving} onClick={u.onSave}>{u.saving ? 'Saving…' : 'Save'}</button>
          <button type="button" className="py-0.5 px-2 text-xs rounded-md text-teton-dark-gray hover:bg-teton-red/20 hover:text-teton-ink" disabled={u.saving} onClick={() => setConfirming(true)}>Discard</button>
        </div>
      )}
      <Collapse open={confirming}>
        <div className="mx-3 mb-2.5 rounded-md bg-teton-red/20 px-2.5 py-2 text-xs" role="alertdialog" aria-label="Discard the unsaved changes?">
          <p>Discard {u.changes.length === 1 ? 'this change' : `all ${u.changes.length} changes`}? The deal goes back to the active version; this can’t be undone.</p>
          {!!u.scopeLost?.length && (
            <div className="mt-1.5">
              <p className="font-medium">That includes scope work:</p>
              <ul className="list-disc pl-4">{u.scopeLost.map((t) => <li key={t}>{t}</li>)}</ul>
            </div>
          )}
          <div className="flex flex-wrap gap-2 mt-1.5">
            {!!u.scopeLost?.length && u.onDiscardKeepScope && (
              <button type="button" className="py-1 px-2.5 rounded-md bg-white font-medium border border-teton-pale-gray" onClick={() => { setConfirming(false); u.onDiscardKeepScope!(); }}>Keep scope, discard the rest</button>
            )}
            <button type="button" className="py-1 px-2.5 rounded-md bg-[#C2412D] text-white font-medium" onClick={() => { setConfirming(false); u.onDiscard(); }}>{u.scopeLost?.length ? 'Discard everything' : 'Discard changes'}</button>
            <button type="button" className="py-1 px-2.5 rounded-md hover:bg-white/60" onClick={() => setConfirming(false)}>Cancel</button>
          </div>
        </div>
      </Collapse>
    </li>
  );
}

/**
 * Version History: every saved version, the active one first. Collapsed to its
 * header (with the count and the active version) until opened.
 */
export function VersionsPanel({ versions, quoteId, activeId, busy = false, onMakeActive, onDelete, readOnly = false, unsaved, agreement = null }: { versions: VersionSummary[]; quoteId: number; activeId?: number | null; busy?: boolean; onMakeActive?: (v: VersionSummary) => void; onDelete?: (v: VersionSummary) => void; readOnly?: boolean; unsaved?: UnsavedChanges | null; agreement?: DealAgreement | null }) {
  const [open, setOpen] = useState(false);
  usePanelOpener('version-history', setOpen);
  const active = versions.find((v) => v.id === activeId) ?? null;
  const ordered = active ? [active, ...versions.filter((v) => v !== active)] : versions;
  // The version the latest agreement request came from (a newer request moves the tag).
  const req = agreement ? agreement.open ?? agreement.lastSent : null;
  const tagged = req?.versionId != null ? agreement!.byVersion.find((b) => b.versionId === req.versionId) ?? null : null;
  const taggedNo = tagged ? versions.find((v) => v.id === tagged.versionId)?.versionNo ?? tagged.versionNo : null;
  return (
    <div className="card" id={panelElId('version-history')}>
      <button type="button" className="w-full flex items-center gap-2 text-left" aria-expanded={open} aria-controls="version-history" onClick={() => setOpen(!open)}>
        <Chevron open={open} />
        <h2 className="text-sm font-semibold flex-1">Version History</h2>
        {tagged && taggedNo != null && <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-[#FDE3DD] text-[#B23A26] whitespace-nowrap">✍ Agreement · v{taggedNo}</span>}
        <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-teton-off-white text-teton-dark-gray whitespace-nowrap">
          {versions.length} {versions.length === 1 ? 'version' : 'versions'}
          {active && ` · v${active.versionNo} active`}
        </span>
        {unsaved && unsaved.changes.length > 0 && <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[#FFF1CC] text-[#8A5A00] whitespace-nowrap drawer-in">{unsaved.changes.length} unsaved</span>}
      </button>
      <SheetOrCollapse open={open} onClose={() => setOpen(false)} id="version-history" title="Version History">
        <div className="pt-3">
          {unsaved && unsaved.changes.length > 0 && versions.length > 0 && (
            <ul className="mb-2">
              <UnsavedCard u={unsaved} readOnly={readOnly} />
            </ul>
          )}
          {versions.length === 0 ? (
            <p className="text-sm text-teton-ui-gray">None yet. “Save version” freezes exactly what you see — inputs and results — so you can always answer “what did we send them?”</p>
          ) : (
            <ul className="space-y-2">
              {ordered.map((v) => (
                <VersionCard
                  key={v.id}
                  v={v}
                  quoteId={quoteId}
                  active={v.id === activeId}
                  busy={busy}
                  onMakeActive={() => onMakeActive?.(v)}
                  onDelete={() => onDelete?.(v)}
                  readOnly={readOnly}
                  shared={agreement?.sharedVersionId === v.id}
                  ag={tagged && tagged.versionId === v.id ? { ...tagged, waiting: !!agreement?.open, activeNo: v.id === activeId ? null : active?.versionNo ?? null } : null}
                />
              ))}
            </ul>
          )}
        </div>
      </SheetOrCollapse>
    </div>
  );
}
