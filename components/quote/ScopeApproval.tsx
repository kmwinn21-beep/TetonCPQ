'use client';

/**
 * Scope approval on the deal page: the shared state (the approval, whether it still covers the counts, who can
 * approve), the confirmation with the scope table (styled like the floor plan viewer's Summary tab), and the stamp.
 * The stepper, the floor plan viewer and the room types section all open the same dialog.
 */
import { createContext, useContext, useState } from 'react';
import type { QuoteDraft } from '@/lib/quote/draft';
import { scopeByCommunity } from '@/lib/proposal/scopeByCommunity';
import { devicesLabel } from '@/lib/quote/roomTypes';
import { liveApproval, scopeKey, stampText, type ScopeApproval } from '@/lib/quote/scopeStamp';
import { Modal } from '@/components/library/LibraryParts';

export interface ScopeApprovalState {
  /** The approval, if it still covers the draft's counts. */
  approval: ScopeApproval | null;
  /** Approved before, but the counts changed since. */
  stale: boolean;
  canApprove: boolean;
  openApprove: () => void;
}
export const ScopeApprovalContext = createContext<ScopeApprovalState | null>(null);
export const useScopeApproval = () => useContext(ScopeApprovalContext);

/** The context's value from the stage data and the draft on screen. */
export function scopeApprovalState(approval: ScopeApproval | null | undefined, draft: QuoteDraft, canApprove: boolean, openApprove: () => void): ScopeApprovalState {
  const live = liveApproval(approval, draft);
  return { approval: live, stale: !!approval && !live, canApprove, openApprove };
}

const n = (v: number | null | undefined) => (v == null ? '–' : v.toLocaleString('en-US'));

/** The deal's counts, one row per community: what the approval covers. */
export function ScopeTable({ draft }: { draft: QuoteDraft }) {
  const s = scopeByCommunity(draft);
  const dev = devicesLabel(draft.commercial.ecall);
  const area = s.anyCommonArea;
  const th = 'px-2 py-2 text-[10px] font-bold uppercase tracking-[.08em] text-teton-ui-gray whitespace-nowrap';
  const td = 'px-2 py-2.5 text-right tabular-nums whitespace-nowrap';
  return (
    <div>
      <div className={`grid gap-2.5 ${s.anyDevices && s.anySensors ? 'sm:grid-cols-3' : 'sm:grid-cols-2'}`}>
        {s.anySensors && (
          <div className="rounded-[10px] border border-[#CFE0F7] bg-[#EEF4FD] px-3.5 py-2.5">
            <div className="text-[10px] font-bold uppercase tracking-[.1em] text-[#1F5FB5]">Sensors</div>
            <div className="text-[24px] font-bold leading-tight tabular-nums">{n(s.total.sensors?.total)}</div>
            <div className="text-[11.5px] text-teton-ui-gray">{n(s.total.sensors?.additional)} additional · {n(s.total.sensors?.included)} included (one per resident)</div>
          </div>
        )}
        {s.anySensors && (
          <div className="rounded-[10px] border border-[#DDD3F3] bg-[#F4F0FC] px-3.5 py-2.5">
            <div className="text-[10px] font-bold uppercase tracking-[.1em] text-[#5B3FA8]">Edge units</div>
            <div className="text-[24px] font-bold leading-tight tabular-nums">{n(s.total.edge)}</div>
            <div className="text-[11.5px] text-teton-ui-gray">Across {s.rows.length} {s.rows.length === 1 ? 'community' : 'communities'}</div>
          </div>
        )}
        {s.anyDevices && (
          <div className="rounded-[10px] border border-[#F2D5CE] bg-[#FDF2EF] px-3.5 py-2.5">
            <div className="text-[10px] font-bold uppercase tracking-[.1em] text-[#B23A26]">E-Call {dev.toLowerCase()}</div>
            <div className="text-[24px] font-bold leading-tight tabular-nums">{n(s.total.devices)}</div>
            <div className="text-[11.5px] text-teton-ui-gray">Contingency included</div>
          </div>
        )}
      </div>
      <div className="mt-3 overflow-x-auto overscroll-x-contain">
        <table className="w-full min-w-[640px] border-collapse text-[13px]">
          <thead>
            <tr>
              <th colSpan={3 + s.careCols.length} />
              {s.anySensors && <th />}
              {s.anySensors && (
                <th colSpan={area ? 4 : 3} className="px-2 pt-1 pb-1 text-center text-[9.5px] font-bold uppercase tracking-[.12em] text-[#1F5FB5]">
                  <span className="block border-b border-[#9CB9E6] pb-1">Sensors</span>
                </th>
              )}
              {s.anyDevices && <th />}
            </tr>
            <tr className="border-b-[1.5px] border-teton-ink">
              <th className={`${th} text-left`}>Community</th>
              {s.careCols.map((c) => <th key={c.key} className={`${th} text-right`}>{c.label} units</th>)}
              <th className={`${th} text-right`}>Total units</th>
              <th className={`${th} text-right`}>Residents</th>
              {s.anySensors && <th className={`${th} text-right`}>Edge units</th>}
              {s.anySensors && <th className={`${th} text-right`}>Included</th>}
              {s.anySensors && <th className={`${th} text-right`}>Additional</th>}
              {s.anySensors && area && <th className={`${th} text-right`}>Common areas</th>}
              {s.anySensors && <th className={`${th} text-right text-teton-ink`}>Total</th>}
              {s.anyDevices && <th className={`${th} text-right`}>{dev}</th>}
            </tr>
          </thead>
          <tbody>
            {s.rows.map((r) => (
              <tr key={r.id} className="border-b border-[#E3E5E3]">
                <td className="px-2 py-2.5 font-semibold">{r.name || 'Community'}</td>
                {s.careCols.map((c) => <td key={c.key} className={td}>{n(r.units[c.key] ?? 0)}</td>)}
                <td className={td}>{n(r.totalUnits)}</td>
                <td className={td}>{n(r.beds)}</td>
                {s.anySensors && <td className={td}>{n(r.edge)}</td>}
                {s.anySensors && <td className={td}>{n(r.sensors?.included)}</td>}
                {s.anySensors && <td className={td}>{n(r.sensors?.additional)}</td>}
                {s.anySensors && area && <td className={td}>{n(r.sensors?.commonArea)}</td>}
                {s.anySensors && <td className={`${td} font-bold`}>{n(r.sensors?.total)}</td>}
                {s.anyDevices && <td className={td}>{n(r.devices)}</td>}
              </tr>
            ))}
            <tr className="font-bold">
              <td className="px-2 pt-3 pb-1">Total</td>
              {s.careCols.map((c) => <td key={c.key} className={`${td} pt-3`}>{n(s.total.units[c.key])}</td>)}
              <td className={`${td} pt-3`}>{n(s.total.totalUnits)}</td>
              <td className={`${td} pt-3`}>{n(s.total.beds)}</td>
              {s.anySensors && <td className={`${td} pt-3`}>{n(s.total.edge)}</td>}
              {s.anySensors && <td className={`${td} pt-3`}>{n(s.total.sensors?.included)}</td>}
              {s.anySensors && <td className={`${td} pt-3`}>{n(s.total.sensors?.additional)}</td>}
              {s.anySensors && area && <td className={`${td} pt-3`}>{n(s.total.sensors?.commonArea)}</td>}
              {s.anySensors && <td className={`${td} pt-3 text-[14px]`}>{n(s.total.sensors?.total)}</td>}
              {s.anyDevices && <td className={`${td} pt-3`}>{n(s.total.devices)}</td>}
            </tr>
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-[11.5px] text-teton-ui-gray">Residents are the beds billed (a shared room counts each resident). One sensor per resident is included; the rest are additional.</p>
    </div>
  );
}

/** Confirm the counts, then approve: the approver's name and the date go on the stamp. */
export function ApproveScopeDialog({ open, onClose, quoteId, draft, saved, onDone }: { open: boolean; onClose: () => void; quoteId: number; draft: QuoteDraft; /** The draft on screen is saved (the server approves what's saved). */ saved: boolean; onDone: () => void }) {
  const [checked, setChecked] = useState(false);
  const [pricing, setPricing] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function approve() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/quotes/${quoteId}/stage`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'approveScope', key: scopeKey(draft), note }) });
      const b = await res.json();
      if (!res.ok) throw new Error(b.error || 'Couldn’t approve the scope');
      setChecked(false);
      setPricing(false);
      setNote('');
      onDone();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Couldn’t approve the scope');
    } finally {
      setBusy(false);
    }
  }
  const box = (on: boolean, set: (v: boolean) => void, text: string) => (
    <label className="mt-2 flex min-h-[32px] cursor-pointer items-start gap-2.5 text-[13px] leading-snug">
      <input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0 accent-[#1F6B3A]" checked={on} onChange={(e) => set(e.target.checked)} />
      <span>{text}</span>
    </label>
  );
  return (
    <Modal open={open} onClose={onClose} label="Mark scoping complete" wide>
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-5">
        <h2 className="text-[17px] font-bold">Mark scoping complete?</h2>
        <p className="mt-1 text-[13px] text-teton-dark-gray">Check the counts below. Approving puts your name and today’s date on every floor plan page, the room types and the proposal’s Scope page (prospects see “Teton Client Success Team”).</p>
        <div className="mt-3">
          <ScopeTable draft={draft} />
        </div>
        {box(checked, setChecked, 'I’ve checked these counts against the floor plans (or the prospect’s room list).')}
        {box(pricing, setPricing, 'Pricing uses these counts. Changing them later voids this approval, and scope needs approving again.')}
        <label className="mt-3 block text-[10.5px] font-bold uppercase tracking-[.08em] text-teton-ui-gray" htmlFor="scope-note">Note (optional, kept with the approval)</label>
        <input id="scope-note" className="input-field mt-1 w-full" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Common areas counted from floor 1 only" />
        {error && <p role="alert" className="mt-3 rounded-lg bg-teton-red/30 px-3 py-2 text-[13px]">{error}</p>}
      </div>
      <div className="flex flex-none flex-wrap items-center justify-end gap-2 border-t border-teton-off-white px-4 py-3 sm:px-5 pb-[max(.75rem,env(safe-area-inset-bottom))]">
        {!saved && <span className="mr-auto text-[12px] text-teton-ui-gray">Saving your latest changes…</span>}
        <button type="button" className="btn-ghost min-h-[40px]" onClick={onClose}>Cancel</button>
        <button type="button" className="inline-flex min-h-[40px] items-center gap-1.5 rounded-[10px] bg-[#1F6B3A] px-4 text-[13px] font-semibold text-white hover:bg-[#185730] disabled:opacity-50" disabled={!checked || !pricing || busy || !saved} onClick={() => void approve()}>
          <Check /> {busy ? 'Approving…' : 'Approve scope'}
        </button>
      </div>
    </Modal>
  );
}

export const Check = ({ className = 'h-3.5 w-3.5' }: { className?: string }) => (
  <svg aria-hidden="true" viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5 10 17.5 19 7.5" /></svg>
);

/** The green seal with a check. */
export const Seal = ({ size = 28 }: { size?: number }) => (
  <span className="grid shrink-0 place-items-center rounded-full bg-[#1F6B3A] text-white shadow-[0_0_0_3px_#CFE8D7]" style={{ width: size, height: size }} aria-hidden="true">
    <Check className={size > 30 ? 'h-4 w-4' : 'h-3.5 w-3.5'} />
  </span>
);

/** "Scoped and approved by …": floating on a floor plan ("overlay") or as a banner. */
export function ScopeStamp({ approval, prospect = false, variant = 'banner', className = '' }: { approval: Pick<ScopeApproval, 'approvedAt' | 'approvedBy'>; prospect?: boolean; variant?: 'banner' | 'overlay'; className?: string }) {
  const t = stampText(approval, prospect);
  if (variant === 'overlay')
    return (
      <div className={`pointer-events-none flex items-center gap-2 rounded-[10px] border-2 border-[#1F6B3A] bg-white/95 py-1.5 pl-1.5 pr-3 text-[11.5px] leading-tight text-[#1F6B3A] shadow-[0_4px_14px_rgba(0,0,0,.12)] ${className}`} role="note" aria-label={`${t.line1} ${t.line2}`}>
        <Seal />
        <span>
          <b className="block text-[12px] text-teton-ink">{t.line1}</b>
          {t.line2}
        </span>
      </div>
    );
  return (
    <div className={`flex items-center gap-2.5 rounded-[11px] border border-[#CFE8D7] bg-[#F4FBF6] px-3 py-2 text-[12.5px] text-[#1F6B3A] ${className}`} role="note">
      <Seal />
      <span>
        <b>{t.line1}</b> {t.line2}
      </span>
    </div>
  );
}
