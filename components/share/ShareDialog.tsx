'use client';

/**
 * Share a proposal with prospects: who may open it (each with a first name for the email), whether they verify their
 * email with a 6-digit code, whether they may comment and download a PDF, and when the link expires (30 days by
 * default). Then the email they get: the proposal's name, the opening line ("Hey {first name} - …") and a note, sent
 * from here. The link to copy, who was emailed and who opened it, and a way to turn it off.
 */
import { CalcWalkthroughRow } from '@/components/roiCalc/CalcNotes';
import { CALC_TITLE } from '@/lib/resources/model';
import { PersonAccess, usePeopleAccess } from './PersonAccess';
import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Collapse } from '@/components/form/fields';
import { useDocs } from '@/components/proposal/Documents';
import { SHARE_THIS_VERSION } from '@/components/proposal/RoomDocs';
import { usePageTitle } from '@/components/proposal/EditableText';
import { canHide, hiddenOf, setShown } from '@/lib/proposal/docs';
import { SegGroup } from '@/components/form/SegGroup';
import { EmailPreview, type EmailPart } from './EmailPreview';
import { ResourcesSection } from '@/components/resources/ResourcesSection';
import { ResourcesEditor } from '@/components/resources/ResourcesEditor';
import type { ShareLink } from '@/lib/data/shareLinks';
import { NO_PARTS, SHARE_PARTS, partsList, type SharePart, type ShareParts } from '@/lib/share/parts';
import type { EmailText } from '@/lib/email/registry';
import type { DealDetails } from '@/lib/dealDetails/shared';
import { fullName, missingOf, type Stakeholder } from '@/lib/stakeholders';
import { StakeholderPicker } from './StakeholderPicker';
import { CalcCommsPicker, type CalcComm, type CalcCommsValue, type CalcProducts } from '@/components/roiCalc/CalcComms';
import { DEAL_DETAILS_SAVED } from '@/components/quote/DealHeaderCards';
import { STAKEHOLDER_EDIT } from '@/components/quote/Stakeholders';
import { openPanel } from '@/components/quote/panelNav';
import { useTrack } from '@/lib/usage/track';

const DEFAULT_INTRO = 'Hey {first name} - here is your proposal from Teton!';
/** Deal room only: the link's own opening line starts blank (the "Your deal room is ready" template's is used). */
const ROOM_INTRO = '';
/**
 * The proposal + deal room, the deal room only, the ROI calculator only, or the vendor decision matrix only (the last
 * two are deal-room links that open just that card).
 */
type Content = 'both' | 'room' | 'calc' | 'matrix';
/** What a Share opens with: the parts ticked in the menu. */
export type ShareContent = ShareParts;
const MATRIX_ICON = '▥';
type EmailCfg = { enabled: boolean; text: EmailText };
const DAY = 86400000;
const isoDay = (plus = 0) => new Date(Date.now() + plus * DAY).toISOString().slice(0, 10);
const longDay = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
const when = (iso: string | null) => {
  if (!iso) return '';
  const t = new Date(iso.includes('T') ? iso : `${iso.replace(' ', 'T')}Z`).getTime();
  const m = Math.round((Date.now() - t) / 60000);
  if (m < 60) return m < 1 ? 'just now' : `${m} min ago`;
  if (m < 60 * 24) return `${Math.round(m / 60)} h ago`;
  return new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
};
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** "Dana" from "dana.lee@…" (a suggestion, editable). */
const guessFirst = (email: string) => {
  const p = email.split('@')[0].split(/[._-]+/).filter(Boolean);
  return p.length > 1 && /^[a-z]{2,}$/i.test(p[0]) ? p[0][0].toUpperCase() + p[0].slice(1).toLowerCase() : '';
};
interface Person {
  email: string;
  /** First name, for the email's opening line. */
  name: string;
  /** Someone new (not a stakeholder yet): what the Share dialog had for them, saved to the deal's stakeholders. */
  first?: string;
  last?: string;
  title?: string;
  types?: string[];
}

/** The Proposal's pages with a tick each: unticked pages stay with the rep (the prospect's view and PDF leave them out). */
function SharePages({ disabled }: { disabled: boolean }) {
  const d = useDocs();
  const titleOf = usePageTitle();
  const [all, setAll] = useState(false);
  if (!d) return null;
  const l = d.proposal.layout;
  const pages = d.proposalPages;
  const hidden = hiddenOf(l);
  const shown = pages.filter((p) => !hidden.has(p)).length;
  const name = (id: string) => l.bcCustom?.[id]?.header?.eyebrow?.trim() || l.bcCustom?.[id]?.title?.trim() || (id.startsWith('bcpage-') ? 'Added page' : titleOf(id));
  const list = all || pages.length <= 7 ? pages : pages.slice(0, 6);
  return (
    <div className="mb-3">
      <div className="flex items-center gap-2 mb-1.5 mt-1">
        <b className="text-[13px]">Proposal pages</b>
        <span className="rounded-full bg-[#E3F4EA] px-2 text-[11px] font-bold text-[#23804B]">{shown} of {pages.length} shown</span>
        {hidden.size > 0 && !disabled && (
          <button type="button" className="ml-auto text-[12px] font-semibold text-[#1F5FB5] hover:underline" onClick={() => d.setProposal((x) => ({ ...x, bcHiddenPages: undefined }))}>
            Show all
          </button>
        )}
      </div>
      <ul className="rounded-[10px] border border-teton-off-white divide-y divide-teton-off-white">
        {list.map((p) => {
          const on = !hidden.has(p);
          const locked = disabled || !canHide(l, p);
          return (
            <li key={p}>
              <label className={`flex items-center gap-2.5 px-3 min-h-[40px] text-[13px] ${locked ? '' : 'cursor-pointer'}`} title={p === 'cover' ? 'The cover is always shown' : undefined}>
                <input type="checkbox" className="h-4 w-4 accent-[#3F8CEA]" checked={on} disabled={locked} onChange={() => d.setProposal((x) => setShown(x, p, !on))} />
                <span className={on ? '' : 'text-teton-ui-gray'}>
                  {name(p)}
                  {!on && <small className="block text-[11px]">Hidden from prospect</small>}
                </span>
              </label>
            </li>
          );
        })}
        {list.length < pages.length && (
          <li>
            <button type="button" className="w-full min-h-[36px] text-[12.5px] text-teton-ui-gray hover:text-teton-ink" onClick={() => setAll(true)}>
              + {pages.length - list.length} more
            </button>
          </li>
        )}
      </ul>
      <p className="mt-1.5 text-[11.5px] leading-snug text-teton-ui-gray">Unticked pages stay in your Proposal; the prospect’s Proposal tab and PDF leave them out. Your documents reach them only through the deal room.</p>
    </div>
  );
}

const PART_UI: Record<SharePart, { icon: string; title: string; tab: string }> = {
  proposal: { icon: '📄', title: 'Proposal', tab: 'Proposal' },
  room: { icon: '🗂', title: 'Deal room', tab: 'Resources' },
  calc: { icon: '⇅', title: 'ROI calculator', tab: 'ROI calculator' },
  matrix: { icon: MATRIX_ICON, title: 'Vendor decision matrix', tab: 'Decision matrix' },
};
/** The proposal and the calculator read a saved version's figures. */
const needsVersion = (k: SharePart) => k === 'proposal' || k === 'calc';
const partsKey = (p: ShareParts) => partsList(p).join(',');
/** What the dialog is about: the proposal, the deal room, or (no email from Teton) the calculator and/or matrix alone. */
const modeOf = (p: ShareParts): Content => (p.proposal ? 'both' : p.room ? 'room' : p.calc && !p.matrix ? 'calc' : p.matrix && !p.calc ? 'matrix' : 'room');
const DEFAULT_PARTS = (canProposal: boolean): ShareParts => ({ proposal: canProposal, room: true, calc: false, matrix: false });

/** A checkbox: ✓ when ticked, a dash when some of what it stands for is (Share all). */
function CheckBox({ on, mixed = false }: { on: boolean; mixed?: boolean }) {
  const lit = on || mixed;
  return (
    <span aria-hidden="true" className={`grid h-5 w-5 flex-none place-items-center rounded-[6px] border-2 transition-colors duration-150 motion-reduce:transition-none ${lit ? 'border-teton-ink bg-teton-ink' : 'border-[#C9CDD3] bg-white'}`}>
      <svg viewBox="0 0 16 16" className={`h-3 w-3 text-white transition-transform duration-150 motion-reduce:transition-none ${lit ? 'scale-100' : 'scale-0'}`} fill="none" stroke="currentColor" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round">
        {mixed && !on ? <path d="M4 8h8" /> : <path d="M3.5 8.5l3 3 6-7" />}
      </svg>
    </span>
  );
}

/**
 * What goes on the link: a box for each part and "Share all" above them (a dash when only some are ticked). Below, the
 * tabs the prospect will get. Used in the Share menu and in the Share dialog.
 */
export function PartChecks({ value, onChange, canProposal, versionNo, now = null, disabled = false, preview = true }: { value: ShareParts; onChange: (p: ShareParts) => void; canProposal: boolean; versionNo: number | null; /** What the live link shares now (a "Shared now" chip). */ now?: ShareParts | null; disabled?: boolean; preview?: boolean }) {
  const can = (k: SharePart) => !disabled && (canProposal || !needsVersion(k));
  const avail = SHARE_PARTS.filter(can);
  const n = partsList(value).length;
  const allOn = avail.length > 0 && avail.every((k) => value[k]);
  const setAll = () => onChange(allOn ? { ...NO_PARTS } : { ...value, ...Object.fromEntries(avail.map((k) => [k, true])) });
  const hint = (k: SharePart) =>
    !canProposal && needsVersion(k)
      ? k === 'proposal'
        ? 'Save a version first to add the proposal'
        : 'Save a version first: the calculator reads its ROI'
      : k === 'proposal'
        ? `The business case${versionNo ? ` (v${versionNo})` : ''}`
        : k === 'room'
          ? 'Resources, your team, floor plans'
          : k === 'calc'
            ? 'Their ROI, with numbers they can change'
            : 'Their team scores vendors side by side';
  const only = n === 1 ? partsList(value)[0] : null;
  const lite = n > 0 && !value.proposal && !value.room;
  return (
    <div>
      <button type="button" role="menuitemcheckbox" aria-checked={allOn ? true : n ? 'mixed' : false} disabled={!avail.length} onClick={setAll} className="flex w-full min-h-[46px] items-center gap-3 rounded-xl px-3 text-left transition-colors duration-150 hover:bg-teton-almost-white disabled:opacity-50">
        <CheckBox on={allOn} mixed={n > 0} />
        <b className="flex-1 text-[13.5px] font-semibold">Share all</b>
        <span className="text-[11.5px] text-teton-ui-gray">
          {n} of {avail.length || SHARE_PARTS.length}
        </span>
      </button>
      <Collapse open={allOn && preview}>
        <p className="mx-3 mb-1.5 rounded-[10px] bg-teton-almost-white px-3 py-2 text-[11.5px] leading-snug text-teton-ui-gray">Everything there is now. Something you add to the deal later waits until you tick it.</p>
      </Collapse>
      <div className="mx-3 border-t border-teton-off-white" />
      {SHARE_PARTS.map((k) => {
        const on = value[k];
        const off = !can(k);
        return (
          <button key={k} type="button" role="menuitemcheckbox" aria-checked={on} disabled={off} onClick={() => onChange({ ...value, [k]: !on })} className={`mt-0.5 flex w-full min-h-[54px] items-center gap-3 rounded-xl px-3 py-1.5 text-left transition-colors duration-150 hover:bg-teton-almost-white disabled:cursor-not-allowed ${on ? 'bg-[#FAF8F5]' : ''} ${off ? 'opacity-50' : ''}`}>
            <CheckBox on={on} />
            <span className="grid h-9 w-9 flex-none place-items-center rounded-[10px] bg-teton-almost-white text-[16px]" aria-hidden="true">{PART_UI[k].icon}</span>
            <span className="min-w-0 flex-1">
              <span className="flex flex-wrap items-center gap-x-2">
                <b className="text-[13.5px] font-semibold">{PART_UI[k].title}</b>
                {now?.[k] && <span className="whitespace-nowrap rounded-full bg-[#E9F0FC] px-1.5 py-px text-[10.5px] font-bold text-[#2F78C8]">Shared now</span>}
              </span>
              <span className="block text-[11.5px] leading-snug text-teton-ui-gray">{hint(k)}</span>
            </span>
          </button>
        );
      })}
      {preview && (
        <>
          <p className="mx-3 mt-1.5 border-t border-teton-off-white pt-2 text-[11.5px] leading-snug text-teton-ui-gray">The Agreement tab shows to the people you give agreement access, in the next step.</p>
          <div className="mx-1 mt-2 rounded-[12px] bg-teton-almost-white p-2.5">
            <p className="text-[10.5px] font-bold uppercase tracking-[.08em] text-teton-ui-gray">Their tabs</p>
            <Collapse open={n > 0}>
              <div className="mt-1.5 flex flex-wrap gap-1">
                {partsList(value).map((k) => (
                  <span key={k} className="rounded-[8px] bg-white px-2 py-1 text-[12px] font-semibold shadow-sm [animation:fadeIn_.15s_ease-out] motion-reduce:[animation:none]">
                    {PART_UI[k].tab}
                  </span>
                ))}
              </div>
            </Collapse>
            <p className="mt-1.5 text-[11.5px] leading-snug text-teton-ui-gray">
              {!n
                ? 'Tick at least one.'
                : only === 'calc' || only === 'matrix'
                  ? `Opens straight on the ${only === 'calc' ? 'calculator' : 'matrix'}. No email from Teton: you send the link yourself.`
                  : lite
                    ? 'No email from Teton: you send the link yourself.'
                    : n === 1
                      ? 'Just this, no other tabs.'
                      : 'One tab each, in this order.'}
            </p>
          </div>
        </>
      )}
    </div>
  );
}

/** Step one of sharing: tick what goes on the link. A menu under the button (a sheet on phones), not a dialog. */
export function SharePicker({ quoteId, anchor, onPick, onClose, center = false, selected, canProposal = true, versionNo = null }: { quoteId: number; anchor: DOMRect | null; onPick: (p: ShareParts) => void; onClose: () => void; center?: boolean; /** What's ticked in the dialog (changing it from there). */ selected?: ShareParts; /** A saved version exists (the proposal and calculator need one). */ canProposal?: boolean; versionNo?: number | null }) {
  const [now, setNow] = useState<{ parts: ShareParts; people: number } | null | undefined>(undefined);
  const [ticks, setTicks] = useState<ShareParts | null>(selected ?? null);
  const [closing, setClosing] = useState(false);
  useEffect(() => {
    void fetch(`/api/quotes/${quoteId}/share`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { link?: ShareLink | null } | null) => {
        const l = j?.link ?? null;
        setNow(l ? { parts: l.parts, people: l.people.length } : null);
        setTicks((t) => t ?? (l ? l.parts : DEFAULT_PARTS(canProposal)));
      });
    // Esc closes only this menu (over the Share dialog, the dialog stays).
    const k = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopImmediatePropagation();
      shut();
    };
    window.addEventListener('keydown', k, true);
    return () => window.removeEventListener('keydown', k, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quoteId]);
  const shut = (then?: () => void) => { setClosing(true); setTimeout(then ?? onClose, 160); };
  const right = anchor ? Math.max(12, window.innerWidth - anchor.right) : 12;
  const n = ticks ? partsList(ticks).length : 0;
  const same = !!ticks && !!now && partsKey(ticks) === partsKey(now.parts);
  return (
    <div className={`no-print fixed inset-0 z-[90] whitespace-normal text-left ${center ? 'flex items-end sm:items-center justify-center' : ''}`} style={{ fontFamily: 'Inter, system-ui, sans-serif' }}>
      <div className={`absolute inset-0 ${center ? 'bg-black/30 backdrop-blur-[3px]' : 'bg-black/30 sm:bg-transparent'} transition-opacity duration-150 ${closing ? 'opacity-0' : '[animation:fadeIn_.15s_ease-out]'}`} onClick={() => shut()} />
      <div
        role="menu"
        aria-label="What do you want to share?"
        className={`${center ? 'relative max-sm:w-full sm:[animation:fadeScale_.18s_ease-out]' : 'absolute'} max-sm:inset-x-0 max-sm:bottom-0 max-sm:max-h-[92dvh] max-sm:overflow-y-auto max-sm:rounded-t-2xl sm:w-[400px] sm:rounded-2xl bg-white text-teton-ink shadow-[0_18px_50px_rgba(0,0,0,.22)] ring-1 ring-black/5 p-2 transition-[opacity,transform] duration-150 motion-reduce:transition-none motion-reduce:[animation:none] ${closing ? 'opacity-0 sm:-translate-y-1 max-sm:translate-y-4' : center ? 'max-sm:[animation:sheetUp_.22s_ease-out]' : 'max-sm:[animation:sheetUp_.22s_ease-out] sm:[animation:fadeUp_.15s_ease-out]'}`}
        style={!center && typeof window !== 'undefined' && window.innerWidth >= 640 ? { top: (anchor?.bottom ?? 56) + 8, right, maxHeight: `calc(100dvh - ${(anchor?.bottom ?? 56) + 20}px)`, overflowY: 'auto' } : undefined}
      >
        <div className="sm:hidden mx-auto mb-1 mt-1 h-1 w-10 rounded-full bg-teton-pale-gray" />
        <p className="px-3 pt-2 pb-1.5 text-[10.5px] font-bold uppercase tracking-[.08em] text-teton-ui-gray">What do you want to share?</p>
        {ticks ? (
          <PartChecks value={ticks} onChange={setTicks} canProposal={canProposal} versionNo={versionNo} now={now?.parts ?? null} />
        ) : (
          <p className="px-3 py-6 text-center text-[13px] text-teton-ui-gray">Loading…</p>
        )}
        <div className="flex items-center gap-2 p-2 pt-3">
          <span className="flex-1 text-[11.5px] leading-snug text-teton-ui-gray">{now ? `One link per deal${now.people ? `, ${now.people} ${now.people === 1 ? 'person' : 'people'} on it` : ''}. This changes what it shows.` : 'One link per deal.'}</span>
          <button type="button" disabled={!n} onClick={() => ticks && shut(() => onPick(ticks))} className="inline-flex min-h-[40px] items-center rounded-[11px] bg-teton-ink px-4 text-[13.5px] font-semibold text-white transition-colors duration-150 hover:bg-black disabled:opacity-40">
            {selected ? 'Done' : same ? 'Next' : `Next · share ${n}`}
          </button>
        </div>
      </div>
    </div>
  );
}

export function ShareButton({ quoteId, versionId, versionNo, className }: { quoteId: number; versionId: number; versionNo: number; className: string }) {
  const [open, setOpen] = useState<false | 'plain' | 'version'>(false);
  const [menu, setMenu] = useState<DOMRect | null | false>(false);
  const [pick, setPick] = useState<ShareParts | null>(null);
  // "Update the link to vN" (a document changed since the shared version): open set to show this version.
  useEffect(() => {
    const on = () => setOpen('version');
    window.addEventListener(SHARE_THIS_VERSION, on);
    return () => window.removeEventListener(SHARE_THIS_VERSION, on);
  }, []);
  // Arriving from the deal page's "Deal Room" button (?resources=1): straight into the deal room editor.
  const [room, setRoom] = useState<string | null | false>(false);
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('resources') !== '1') return;
    void fetch(`/api/quotes/${quoteId}/share`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { link?: { token: string } | null } | null) => setRoom(j?.link ? `${window.location.origin}/p/${j.link.token}` : null));
  }, [quoteId]);
  const closeRoom = () => {
    setRoom(false);
    const u = new URL(window.location.href);
    u.searchParams.delete('resources');
    window.history.replaceState(null, '', u.toString());
  };
  return (
    <>
      <button type="button" className={className} onClick={(e) => setMenu(e.currentTarget.getBoundingClientRect())} aria-haspopup="menu" aria-label="Share" title="Share a link to this proposal with your prospect">
        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth={2.2} viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" d="M7 17L17 7M9 7h8v8" /></svg>
        <span data-hide-at="2">Share</span>
      </button>
      {/* On the page itself, not inside the toolbar (whose no-wrap text and layout would leak in). */}
      {menu !== false && createPortal(<SharePicker quoteId={quoteId} anchor={menu} versionNo={versionNo} onClose={() => setMenu(false)} onPick={(c) => { setMenu(false); setPick(c); setOpen('plain'); }} />, document.body)}
      {open && createPortal(<ShareDialog key={pick ? partsList(pick).join() : 'live'} quoteId={quoteId} versionId={versionId} versionNo={versionNo} startThisVersion={open === 'version'} pick={open === 'plain' && pick ? pick : undefined} pickFirst onClose={() => setOpen(false)} />, document.body)}
      {room !== false && createPortal(<ResourcesEditor quoteId={quoteId} versionId={versionId} linkUrl={room} onClose={closeRoom} />, document.body)}
    </>
  );
}

/**
 * "Documents in the deal room": a switch per document for its card (on: in the room and shown). A document the
 * shared version doesn't have can't go in until the link is updated. `sharedNo`: the link keeps showing that version.
 */
function ShareRoomDocs({ disabled, sharedNo }: { disabled: boolean; sharedNo: number | null }) {
  const d = useDocs();
  const room = d?.room;
  if (!d || !room?.data || !d.docs.length) return null;
  const shared = room.data.sharedDocs;
  return (
    <div className="mb-3">
      <b className="mb-1.5 mt-1 block text-[13px]">Documents in the deal room</b>
      <ul className="rounded-[10px] border border-teton-off-white divide-y divide-teton-off-white">
        {d.docs.map((doc) => {
          const card = room.cardOf(doc.id);
          const on = !!card && !card.hidden;
          const later = sharedNo != null && !!shared && !shared.prints[doc.id];
          const set = (v: boolean) => {
            if (card) void room.patch(card.id, { hidden: !v });
            else if (v) void room.add(doc, { sectionId: (room.data!.settings.sections.find((s) => /doc|deck/i.test(s.name)) ?? room.data!.settings.sections[0])?.id ?? '', allowDownload: true, notify: false });
          };
          return (
            <li key={doc.id} className="flex items-center gap-2.5 px-3 min-h-[44px] py-1.5 text-[13px]">
              <span className="min-w-0 flex-1">
                <span className="block truncate">{doc.name}</span>
                <small className="block text-[11px] text-teton-ui-gray">{later ? `Made after v${sharedNo}: update the link to share it` : on ? 'In the deal room' : card ? 'Hidden from the prospect' : 'Not in the deal room'}</small>
              </span>
              <Toggle on={on && !later} onChange={(v) => !disabled && !later && set(v)} label={`${doc.name} in the deal room`} />
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)} className={`relative w-[34px] h-5 flex-shrink-0 rounded-full transition-colors duration-200 motion-reduce:transition-none ${on ? 'bg-[#3F8CEA]' : 'bg-[#D5D9DE]'}`}>
      <span className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform duration-200 motion-reduce:transition-none ${on ? 'translate-x-[14px]' : ''}`} />
    </button>
  );
}

/**
 * The Share dialog. `versionId` is the saved version being viewed (null on a deal with nothing saved yet: then only
 * the deal room can be shared, and the proposal can be added once a version is saved).
 */
export function ShareDialog({ quoteId, versionId, versionNo, onClose, startThisVersion = false, pick, pickFirst = false, fromRoomEditor = false }: { quoteId: number; versionId: number | null; versionNo: number | null; onClose: () => void; startThisVersion?: boolean; pick?: ShareParts; pickFirst?: boolean; fromRoomEditor?: boolean }) {
  useTrack('share', quoteId);
  const [closing, setClosing] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [canEdit, setCanEdit] = useState(true);
  const [dealName, setDealName] = useState('');
  const [link, setLink] = useState<ShareLink | null>(null);
  const [people, setPeople] = useState<Person[]>([]);
  // Each person's tabs and agreement access (for people already on the link; saved right away).
  const access = usePeopleAccess(quoteId);
  const [draft, setDraft] = useState('');
  const [allowComments, setAllowComments] = useState(true);
  const [allowPdf, setAllowPdf] = useState(true);
  const [verifyEmail, setVerifyEmail] = useState(false);
  const [expiresOn, setExpiresOn] = useState(isoDay(30));
  // Until it's first emailed, a link doesn't count down: it lasts this many days from the first email.
  const [expiryDays, setExpiryDays] = useState(30);
  const [useThisVersion, setUseThisVersion] = useState(startThisVersion);
  const [proposalName, setProposalName] = useState('');
  const [intro, setIntro] = useState(DEFAULT_INTRO);
  const [note, setNote] = useState('');
  const [emailOpen, setEmailOpen] = useState(true);
  // Calculator: they may change the numbers, and may add people (calculator only).
  const [calcEdit, setCalcEdit] = useState(true);
  const [calcAdd, setCalcAdd] = useState(true);
  // Decision matrix only: may they add teammates, and where it starts (until their team has set it up).
  const [mxAdd, setMxAdd] = useState(true);
  const [mxBlank, setMxBlank] = useState(false);
  const [mxVendors, setMxVendors] = useState<string[]>(['Teton']);
  const [mxDraft, setMxDraft] = useState('');
  const [mxDirty, setMxDirty] = useState(false);
  const [mxStart, setMxStart] = useState<{ started: boolean; vendors: number; cats: number; names?: string[] | null; blank?: boolean } | null>(null);
  const [calcTitle, setCalcTitle] = useState(CALC_TITLE);
  // The communities the calculator covers (the deal room card's setting, saved with the link), once loaded.
  const [calcComms, setCalcComms] = useState<CalcCommsValue | null>(null);
  const [calcAll, setCalcAll] = useState<CalcComm[]>([]);
  const [calcProds, setCalcProds] = useState<CalcProducts | null>(null);
  // What's saved on the card, so a change in the picker counts as unsaved (Save changes, not Done).
  const [calcCommsSaved, setCalcCommsSaved] = useState<CalcCommsValue | null>(null);
  const commsKey = (v: CalcCommsValue | null) => (v ? JSON.stringify([v.comms?.length && v.comms.length < calcAll.length ? [...v.comms].sort() : null, v.line, [...(v.out ?? [])].sort(), v.prodSwitch !== false]) : '');
  useEffect(() => {
    void fetch(`/api/quotes/${quoteId}/resources/calculator`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { communities?: CalcComm[]; products?: CalcProducts; choice?: { comms: string[] | null; line: boolean; out?: CalcCommsValue['out']; prodSwitch?: boolean } } | null) => {
        if (!j?.choice) return;
        setCalcAll(j.communities ?? []);
        setCalcProds(j.products ?? null);
        const ch = { comms: j.choice.comms, line: j.choice.line, out: j.choice.out ?? [], prodSwitch: j.choice.prodSwitch !== false };
        setCalcComms(ch);
        setCalcCommsSaved(ch);
      })
      .catch(() => {});
  }, [quoteId]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // The deal's stakeholders (to pick from), and who the last save added to them (with what's still missing).
  const [stakeholders, setStakeholders] = useState<Stakeholder[]>([]);
  const [added, setAdded] = useState<Array<{ p: Stakeholder; i: number }>>([]);
  useEffect(() => {
    void fetch(`/api/quotes/${quoteId}/details`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((b: { details?: DealDetails | null } | null) => setStakeholders(b?.details?.signatories ?? []))
      .catch(() => {});
  }, [quoteId]);
  const [copied, setCopied] = useState(false);
  // The email preview: beside the form on wide screens, a second tab on narrower ones.
  const [me, setMe] = useState({ name: '', email: '' });
  const [from, setFrom] = useState('tetonproposals@useparlay.app');
  const [preparedOn, setPreparedOn] = useState<string | null>(null);
  const [focus, setFocus] = useState<EmailPart | null>(null);
  const [tab, setTab] = useState<'form' | 'preview'>('form');
  // What's on the link: the proposal and the deal room, or the deal room on its own (no proposal yet).
  const [parts, setParts] = useState<ShareParts>(() => DEFAULT_PARTS(!!versionId));
  // What the dialog is about: the proposal, the deal room, or the calculator and/or matrix alone.
  const content = modeOf(parts);
  const [emails, setEmails] = useState<{ share: EmailCfg; room: EmailCfg } | null>(null);
  const [roomFacts, setRoomFacts] = useState({ resources: 0, people: 0 });
  // Adding the proposal to a deal-room-only link: email everyone ("Your proposal is ready"), or not.
  const [confirmAdd, setConfirmAdd] = useState(false);

  const fill = (l: ShareLink | null, deal = dealName) => {
    setLink(l);
    setConfirmAdd(false);
    if (!l) {
      setProposalName(`${deal} proposal`.trim());
      setParts(DEFAULT_PARTS(!!versionId));
      setIntro(versionId ? DEFAULT_INTRO : ROOM_INTRO);
      return;
    }
    setParts(l.parts);
    setCalcEdit(l.calcEdit);
    setCalcAdd(l.calcAddPeople);
    setMxAdd(l.matrixAddPeople);
    setMxDirty(false);
    setCalcTitle(l.calcTitle ?? CALC_TITLE);
    setPeople(l.people.map((x) => ({ email: x.email, name: x.name ?? '' })));
    setAllowComments(l.allowComments);
    setAllowPdf(l.allowPdf);
    setVerifyEmail(l.verifyEmail);
    setExpiresOn(l.expiresOn);
    if (l.expiryDays != null) setExpiryDays(l.expiryDays);
    setUseThisVersion(false);
    setProposalName(l.proposalName ?? `${deal} proposal`.trim());
    setIntro(l.intro ?? (l.content === 'room' ? ROOM_INTRO : DEFAULT_INTRO));
    setNote(l.note ?? '');
    setEmailOpen(l.people.some((x) => !x.emailedAt));
  };
  useEffect(() => {
    void fetch(`/api/quotes/${quoteId}/share${versionId ? `?version=${versionId}` : ''}`, { cache: 'no-store' })
      .then((r) => r.json())
      .then((j: { link: ShareLink | null; matrixStart?: { started: boolean; vendors: number; cats: number; names?: string[] | null; blank?: boolean }; canEdit?: boolean; dealName?: string; me?: { name: string; email: string }; from?: string; preparedOn?: string | null; emails?: { share: EmailCfg; room: EmailCfg }; room?: { resources: number; people: number } }) => {
        setDealName(j.dealName ?? '');
        setMxStart(j.matrixStart ?? null);
        // Shared before, not yet set up by their team: show the starting point as saved.
        if (j.matrixStart?.names) {
          setMxVendors(j.matrixStart.names);
          setMxBlank(!!j.matrixStart.blank);
        }
        if (j.emails) setEmails(j.emails);
        if (j.room) setRoomFacts(j.room);
        if (j.me) setMe(j.me);
        if (j.from) setFrom(j.from);
        setPreparedOn(j.preparedOn ?? null);
        fill(j.link, j.dealName ?? '');
        if (pick) {
          setParts(pick);
          if (!j.link || j.link.parts.proposal !== pick.proposal) setIntro(pick.proposal ? DEFAULT_INTRO : ROOM_INTRO);
        }
        setCanEdit(j.canEdit !== false);
        setLoaded(true);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quoteId]);
  const close = () => {
    setClosing(true);
    setTimeout(onClose, 180);
  };
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Typed emails (or "Name <email>") become people on Enter, comma or leaving the field.
  const parseDraft = (): Person[] | null => {
    const parts = draft.split(/[,;\n]+/).map((x) => x.trim()).filter(Boolean);
    const out: Person[] = [];
    for (const t of parts) {
      const m = t.match(/^(.*)<([^>]+)>$/);
      const email = (m ? m[2] : t).trim().toLowerCase();
      if (!EMAIL.test(email)) {
        setError(`“${email}” isn’t an email address`);
        return null;
      }
      const full = m ? m[1].replace(/"/g, '').trim() : '';
      out.push({ email, name: full ? full.split(/\s+/)[0] : guessFirst(email) });
    }
    return out;
  };
  const addDraft = () => {
    const add = parseDraft();
    if (!add) return false;
    setError(null);
    setPeople((list) => [...list, ...add.filter((p) => !list.some((x) => x.email === p.email))]);
    setDraft('');
    return true;
  };
  const allPeople = (): Person[] | null => {
    const add = parseDraft();
    if (!add) return null;
    return [...people, ...add.filter((p) => !people.some((x) => x.email === p.email))];
  };
  const stdIntro = content === 'room' ? ROOM_INTRO : DEFAULT_INTRO;
  /** Switch what's shared; an untouched opening line follows the choice. */
  const pickParts = (p: ShareParts) => {
    if (!partsList(p).length) return;
    const c = modeOf(p);
    if (intro.trim() === (content === 'room' ? ROOM_INTRO : DEFAULT_INTRO)) setIntro(c === 'room' ? ROOM_INTRO : DEFAULT_INTRO);
    setParts(p);
    setConfirmAdd(false);
  };
  // The proposal goes on a link that had the deal room only: everyone on it will see it.
  const addingProposal = !!link && link.content === 'room' && content === 'both';
  const calc = parts.calc;
  const mx = parts.matrix;
  // The calculator and/or matrix without the proposal or deal room: no email from Teton, no preview, no proposal settings.
  const lite = !parts.proposal && !parts.room;
  const addVendor = () => {
    const n = mxDraft.replace(/\s+/g, ' ').trim();
    if (n && !mxVendors.some((v) => v.toLowerCase() === n.toLowerCase()) && n.toLowerCase() !== 'current state' && mxVendors.length < 6) {
      setMxVendors((v) => [...v, n]);
      setMxDirty(true);
    }
    setMxDraft('');
  };
  // Calculator only: it follows the deal's active version (saving a new version updates it).
  const calcVersionNo = link?.activeVersionNo ?? versionNo;
  const save = async (): Promise<ShareLink | null> => {
    const list = allPeople();
    if (!list) return null;
    setDraft('');
    setPeople(list);
    setBusy(true);
    setError(null);
    const r = await fetch(`/api/quotes/${quoteId}/share`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        parts: partsList(parts),
        versionId: parts.proposal ? (!link || useThisVersion || link.content === 'room' ? versionId : link.versionId) : calc ? (!link || useThisVersion || !link.calcShared ? versionId : link.versionId) : (link?.versionId ?? versionId),
        calcEdit,
        calcAddPeople: calcAdd,
        matrixAddPeople: mxAdd,
        ...(mx && !mxStart?.started ? { matrixStart: { blank: mxBlank, vendors: mxVendors } } : {}),
        ...(calc ? { calcTitle: calcTitle.trim() || CALC_TITLE, ...(calcComms ? { calcComms: calcComms.comms ?? [], calcCommsLine: calcComms.line, calcOut: calcComms.out ?? [], calcProdSwitch: calcComms.prodSwitch !== false } : {}) } : {}),
        emails: list.map((p) => ({ email: p.email, name: p.name.trim() || null, ...(p.first != null ? { first: p.first, last: p.last, title: p.title, types: p.types } : {}) })),
        allowComments,
        allowPdf,
        verifyEmail,
        ...(pending && !lite ? { expiryDays } : { expiresOn }),
        proposalName,
        intro: intro.trim() === stdIntro.trim() ? null : intro,
        note,
      }),
    });
    const j = (await r.json().catch(() => ({}))) as { link?: ShareLink; error?: string; details?: DealDetails | null; added?: Stakeholder[] };
    setBusy(false);
    if (!r.ok || !j.link) {
      setError(j.error ?? 'Couldn’t save. Try again.');
      return null;
    }
    fill(j.link);
    if (calc && calcComms) setCalcCommsSaved(calcComms);
    if (mx) void fetch(`/api/quotes/${quoteId}/share`, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).then((x: { matrixStart?: { started: boolean; vendors: number; cats: number; names?: string[] | null; blank?: boolean } } | null) => x?.matrixStart && setMxStart(x.matrixStart));
    // New people became stakeholders: the Deal details card and panel show them (with a bubble for what's missing).
    if (j.details && j.added?.length) {
      const all = j.details.signatories;
      setStakeholders(all);
      setAdded(j.added.map((p) => ({ p, i: all.findIndex((x) => x.email === p.email) })));
      window.dispatchEvent(new CustomEvent(DEAL_DETAILS_SAVED, { detail: j.details }));
    }
    return j.link;
  };
  /** Add the proposal to a deal-room-only link, then (by default) email everyone on it that it's ready. */
  const addProposal = async (email: boolean) => {
    const l = await save();
    if (!l || !email) return;
    await send(l.people.map((x) => x.email), true);
  };
  const send = async (only?: string[], saved = false) => {
    const l = changed && !saved ? await save() : link;
    if (!l) return;
    setBusy(true);
    setError(null);
    const r = await fetch(`/api/quotes/${quoteId}/share/send`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(only ? { emails: only } : {}) });
    const j = (await r.json().catch(() => ({}))) as { sent?: string[]; link?: ShareLink; error?: string };
    setBusy(false);
    if (!r.ok) return setError(j.error ?? 'Couldn’t send. Try again.');
    if (j.link) fill(j.link);
    setNotice(j.sent?.length ? `Emailed ${j.sent.length === 1 ? j.sent[0] : `${j.sent.length} people`}` : 'Everyone has the email already');
    setTimeout(() => setNotice(null), 3000);
  };
  const turnOff = async () => {
    if (!window.confirm('Turn this link off? It stops opening for everyone. Their comments stay with the deal.')) return;
    setBusy(true);
    await fetch(`/api/quotes/${quoteId}/share`, { method: 'DELETE' });
    setBusy(false);
    fill(null);
    setPeople([]);
    setExpiresOn(isoDay(30));
    setExpiryDays(30);
    setVerifyEmail(false);
  };
  const url = link ? `${typeof window === 'undefined' ? '' : window.location.origin}/p/${link.token}` : '';
  // Not emailed to anyone yet (no link, or a team-only one): the expiry waits for the first email.
  const pending = !link || (link.expiryDays != null && !link.people.some((x) => x.emailedAt));
  const teamOnly = !people.length && !draft.trim();
  const copy = async (u = url) => {
    await navigator.clipboard?.writeText(u).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };
  /** Calculator or matrix only: save, then copy the link to paste into their own email. */
  const saveAndCopy = async () => {
    const l = await save();
    if (l) await copy(`${window.location.origin}/p/${l.token}`);
  };
  // Change: the same menu, centered over this dialog; picking switches the dialog in place (edits stay).
  const [picking, setPicking] = useState(false);
  const changed =
    !link ||
    useThisVersion ||
    partsKey(link.parts) !== partsKey(parts) ||
    link.calcEdit !== calcEdit ||
    link.calcAddPeople !== calcAdd ||
    link.matrixAddPeople !== mxAdd ||
    (mx && mxDirty && !mxStart?.started) ||
    (calc && (link.calcTitle ?? CALC_TITLE) !== (calcTitle.trim() || CALC_TITLE)) ||
    (calc && commsKey(calcComms) !== commsKey(calcCommsSaved)) ||
    link.allowComments !== allowComments ||
    link.allowPdf !== allowPdf ||
    link.verifyEmail !== verifyEmail ||
    (pending && !lite ? link.expiryDays !== expiryDays : link.expiresOn !== expiresOn) ||
    (link.proposalName ?? `${dealName} proposal`.trim()) !== proposalName ||
    (link.intro ?? (link.content === 'room' ? ROOM_INTRO : DEFAULT_INTRO)) !== intro ||
    (link.note ?? '') !== note ||
    draft.trim() !== '' ||
    JSON.stringify(link.people.map((x) => [x.email, x.name ?? ''])) !== JSON.stringify(people.map((x) => [x.email, x.name]));
  const notEmailed = link ? people.filter((p) => !link.people.find((x) => x.email === p.email)?.emailedAt).length : people.length;
  const daysLeft = Math.round((Date.parse(`${expiresOn}T00:00:00Z`) - Date.parse(`${isoDay()}T00:00:00Z`)) / DAY);
  const row = 'flex items-center justify-between gap-3 py-2.5 border-t border-teton-off-white text-[13px]';
  const btn = 'inline-flex items-center justify-center gap-1.5 h-9 px-3.5 rounded-[10px] border border-[#D5D9DE] bg-white text-[13px] font-semibold text-teton-ink hover:bg-teton-almost-white disabled:opacity-50 whitespace-nowrap';
  const dark = 'inline-flex items-center justify-center gap-1.5 h-9 px-3.5 rounded-[10px] bg-teton-ink text-white text-[13px] font-semibold hover:bg-black disabled:opacity-50 whitespace-nowrap';
  const label = 'mb-1.5 text-[10.5px] font-bold uppercase tracking-[.8px] text-teton-ui-gray';
  const field = 'w-full rounded-[10px] border border-[#D5D9DE] px-3 text-[13px] outline-none focus:border-[#3F8CEA] focus:ring-[3px] focus:ring-[#3F8CEA]/15 disabled:bg-teton-almost-white';
  const firstOf = (p: Person) => p.name.trim().split(/\s+/)[0] || 'there';
  const previewEmail = useMemo(
    () => ({ url: url || `${typeof window === 'undefined' ? '' : window.location.origin}/p/…`, proposalName: proposalName.trim() || `${dealName} proposal`.trim(), intro, note, preparedOn, allowComments, allowPdf, verify: verifyEmail, expiresOn }),
    [url, proposalName, dealName, intro, note, preparedOn, allowComments, allowPdf, verifyEmail, expiresOn],
  );
  const roomPreview = useMemo(() => (content === 'room' ? { dealName, resources: roomFacts.resources, people: roomFacts.people, t: emails?.room.text } : null), [content, dealName, roomFacts, emails]);
  const preview = <EmailPreview people={people} repName={me.name} replyTo={me.email} from={from} focus={focus} email={previewEmail} room={roomPreview} />;
  // The email this link sends, and whether an admin turned it off.
  const mailOff = !!emails && !(content === 'room' ? emails.room.enabled : emails.share.enabled);
  const mailName = content === 'room' ? 'Your deal room is ready' : 'Proposal shared';
  const focusOn = (part: EmailPart) => ({ onFocus: () => setFocus(part), onBlur: () => setFocus((f) => (f === part ? null : f)) });

  return (
    <div className="no-print fixed inset-0 z-[90] flex items-end sm:items-center justify-center whitespace-normal text-left" role="dialog" aria-modal="true" aria-label={lite ? (calc && mx ? 'Share the ROI calculator and decision matrix' : calc ? 'Share the ROI calculator' : 'Share the decision matrix') : content === 'room' ? 'Share the deal room' : 'Share this proposal'} style={{ fontFamily: 'Inter, system-ui, sans-serif' }}>
      <div className={`absolute inset-0 bg-black/45 transition-opacity duration-200 motion-reduce:transition-none ${closing ? 'opacity-0' : 'opacity-100 [animation:fadeIn_.2s_ease-out]'}`} onClick={close} />
      <div
        className={`relative w-full sm:w-[600px] ${lite ? '' : 'min-[1180px]:w-[1140px] min-[1180px]:h-[88dvh]'} max-h-[92dvh] flex rounded-t-2xl sm:rounded-2xl bg-white text-teton-ink shadow-[0_24px_60px_rgba(0,0,0,.3)] transition-[opacity,transform] duration-200 motion-reduce:transition-none ${closing ? 'opacity-0 translate-y-3' : 'max-sm:[animation:sheetUp_.25s_ease-out] sm:[animation:fadeScale_.2s_ease-out] motion-reduce:[animation:none]'}`}
      >
        <div className="flex flex-col min-w-0 flex-1 min-[1180px]:flex-none min-[1180px]:w-[600px]">
        <div className="flex items-start gap-3 px-5 sm:px-6 pt-5 pb-3.5 border-b border-teton-off-white">
          <div className="min-w-0">
            <h2 className="text-[17px] font-bold">{dealName ? `Share with ${dealName}` : content === 'room' ? 'Share the deal room' : 'Share this proposal'}</h2>
            <p className="mt-0.5 text-[12.5px] text-teton-ui-gray">
              {lite ? `One link for this deal: the ${calc && mx ? 'calculator and matrix' : calc ? 'calculator' : 'matrix'} now, the deal room and proposal when you’re ready` : content === 'room' ? 'One link for this deal: the deal room now, the proposal when it’s ready' : link && link.content === 'both' ? `The link shows v${link.versionNo}` : `A link to v${versionNo}`} · only the people you list can open it
            </p>
          </div>
          <button type="button" className="ml-auto w-8 h-8 flex-shrink-0 rounded-lg border border-teton-pale-gray text-teton-ui-gray hover:bg-teton-almost-white text-xs" onClick={close} aria-label="Close">
            ✕
          </button>
        </div>
        {loaded && !lite && (
          <div className="min-[1180px]:hidden px-5 sm:px-6 pt-3">
            <SegGroup className="relative flex rounded-[10px] bg-teton-almost-white p-[3px] gap-0.5" thumbClass="bg-white shadow-sm rounded-[8px]" label="Settings or email preview">
              {(['form', 'preview'] as const).map((t) => (
                <button key={t} type="button" role="radio" aria-checked={tab === t} onClick={() => setTab(t)} className={`relative z-[1] flex-1 h-8 rounded-[8px] text-[12.5px] font-semibold transition-colors duration-200 ${tab === t ? 'text-teton-ink' : 'text-teton-ui-gray'}`}>
                  {t === 'form' ? 'Settings' : 'Email preview'}
                </button>
              ))}
            </SegGroup>
          </div>
        )}
        {!loaded ? (
          <p className="px-6 py-10 text-center text-sm text-teton-ui-gray">Loading…</p>
        ) : tab === 'preview' && !lite ? (
          <div className="min-[1180px]:hidden flex-1 min-h-[60dvh] flex flex-col [animation:fadeIn_.2s_ease-out] motion-reduce:[animation:none]">{preview}</div>
        ) : null}
        {loaded && (
          <div className={`flex-1 overflow-y-auto overscroll-contain px-5 sm:px-6 pt-4 pb-2 ${tab === 'preview' && !lite ? 'hidden min-[1180px]:block' : ''}`}>
            {pickFirst ? (
              <div className="mb-3 flex items-center gap-3 rounded-[12px] border border-teton-off-white bg-teton-almost-white px-3 py-2.5 [animation:fadeIn_.2s_ease-out] motion-reduce:[animation:none]">
                <span className="flex flex-shrink-0 -space-x-1.5" aria-hidden="true">
                  {partsList(parts).map((k) => (
                    <span key={k} className="w-8 h-8 rounded-lg bg-white shadow-sm ring-2 ring-teton-almost-white flex items-center justify-center text-[15px]">{PART_UI[k].icon}</span>
                  ))}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[10.5px] font-bold uppercase tracking-[.08em] text-teton-ui-gray">Sharing</span>
                  <b className="block text-[13px] font-semibold">{partsList(parts).map((k) => PART_UI[k].title).join(' · ')}</b>
                </span>
                <button type="button" className="min-h-[36px] px-3 rounded-lg text-[12.5px] font-semibold text-[#2F78C8] hover:bg-white" onClick={() => setPicking(true)}>Change</button>
              </div>
            ) : (
              <>
                <p className={label}>What you’re sharing</p>
                <div className="mb-3 rounded-[12px] border border-teton-off-white p-1">
                  <PartChecks value={parts} onChange={pickParts} canProposal={!!versionId} versionNo={link?.content === 'both' && !useThisVersion ? link.versionNo : versionNo} now={link?.parts ?? null} disabled={!canEdit} preview={false} />
                </div>
              </>
            )}
            {/* The Proposal's pages, each ticked to show it to the prospect (this version's proposal only). */}
            {versionId && (!link || useThisVersion || link.content === 'room' || link.versionId === versionId) && (
              <Collapse open={content === 'both'}>
                <SharePages disabled={!canEdit} />
              </Collapse>
            )}
            {/* The deal's documents, each with a switch for its card in the deal room. */}
            {parts.room && <ShareRoomDocs disabled={!canEdit} sharedNo={link && link.content === 'both' && !useThisVersion && link.versionId !== versionId ? link.versionNo : null} />}
            <Collapse open={lite}>
              <p className="mb-3 rounded-[10px] bg-[#EEF5FE] px-3 py-2 text-[12px] leading-snug text-[#1F4F96]">
                <b>No email goes out from Teton.</b> Copy the link and send it however you like. When you’re ready, tick the deal room or the proposal: <b>same link, same people</b>, and their {calc && mx ? 'numbers and scores' : calc ? 'numbers' : 'scores'} come with them.
              </p>
            </Collapse>
            <Collapse open={!!link && (link.calcOnly || link.matrixOnly) && partsKey(link.parts) !== partsKey(parts) && !!link.people.length}>
              <p className="mb-3 rounded-[10px] bg-[#FFF6E5] px-3 py-2 text-[12px] leading-snug text-[#7A4B00]">
                Same link. The {link?.people.length ?? 0} {link?.people.length === 1 ? 'person' : 'people'} on it will see {partsList(parts).length > 1 ? `these tabs (${partsList(parts).map((k) => PART_UI[k].tab).join(', ')})` : PART_UI[partsList(parts)[0] ?? 'room'].tab.toLowerCase()} next time they open it. Their {link?.calcOnly ? 'numbers stay as they left them' : 'scores and privacy choices stay as they are'}.
              </p>
            </Collapse>
            <Collapse open={!parts.proposal && parts.room}>
              <p className="mb-3 rounded-[10px] bg-[#EEF5FE] px-3 py-2 text-[12px] leading-snug text-[#1F4F96]">
                They’ll see the deal room and can <b>request a proposal</b> from it. When you’re ready, tick the proposal: same link, same people.
              </p>
            </Collapse>
            <Collapse open={addingProposal}>
              <p className="mb-3 rounded-[10px] bg-[#FFF6E5] px-3 py-2 text-[12px] leading-snug text-[#7A4B00]">
                Adding the proposal shows it to the {link?.people.length ?? 0} {link?.people.length === 1 ? 'person' : 'people'} on the link. You’ll be asked whether to email them when you save.
              </p>
            </Collapse>
            <Collapse open={calc}>
              <>
                <p className={label}>Calculator</p>
                <div className="-mt-1 mb-3">
                  <label className="block pb-2.5">
                    <span className="mb-1 block text-[13px]">Page title</span>
                    <input className={`${field} h-9`} value={calcTitle} maxLength={80} disabled={!canEdit} onChange={(e) => setCalcTitle(e.target.value)} placeholder={CALC_TITLE} aria-label="Calculator page title" />
                    <span className="mt-1 block text-[11.5px] text-teton-ui-gray">The heading under “ROI calculator” on their page.</span>
                  </label>
                  {calc && <CalcWalkthroughRow quoteId={quoteId} edit={canEdit} row={row} />}
                  <div className={row}>
                    <span>
                      Numbers from
                      <small className="block text-[11.5px] text-teton-ui-gray">The deal’s active version. Save a new version and the calculator updates; their changes stay. Pricing isn’t shown.</small>
                    </span>
                    <b className="text-[13px] font-semibold whitespace-nowrap">v{calcVersionNo}</b>
                  </div>
                  {calcComms && (
                    <CalcCommsPicker
                      all={calcAll}
                      products={calcProds}
                      value={calcComms}
                      onChange={setCalcComms}
                      disabled={!canEdit}
                      row={row}
                      hint="The same setting as the calculator’s Settings in the deal room. Separate from the proposal’s choice."
                    />
                  )}
                  <div className={row}>
                    <span>
                      Let them change numbers
                      <small className="block text-[11.5px] text-teton-ui-gray">{calcEdit ? 'Each person gets their own numbers.' : 'Off: they can only look at Teton’s case.'}</small>
                    </span>
                    <Toggle on={calcEdit} onChange={setCalcEdit} label="Let them change numbers" />
                  </div>
                  <div className={row}>
                    <span>
                      Let them add people
                      <small className="block text-[11.5px] text-teton-ui-gray">They can give a colleague access from the calculator. You’re told who they add.</small>
                    </span>
                    <Toggle on={calcAdd} onChange={setCalcAdd} label="Let them add people" />
                  </div>
                </div>
              </>
            </Collapse>
            <Collapse open={mx}>
              <>
                <p className={label}>Matrix</p>
                <div className="-mt-1 mb-3">
                  {mxStart?.started ? (
                    <div className={row}>
                      <span>
                        Set up by their team
                        <small className="block text-[11.5px] text-teton-ui-gray">They’ve started, so the criteria and vendors are theirs now.</small>
                      </span>
                      <b className="text-[12.5px] font-semibold whitespace-nowrap">{mxStart.vendors} vendor{mxStart.vendors === 1 ? '' : 's'} · {mxStart.cats} categor{mxStart.cats === 1 ? 'y' : 'ies'}</b>
                    </div>
                  ) : (
                    <>
                      <div className={`${row} max-sm:flex-wrap`}>
                        <span>
                          Criteria
                          <small className="block text-[11.5px] text-teton-ui-gray">Where their Set up tab starts. They can add, remove and reweight.</small>
                        </span>
                        <select
                          className="h-9 max-sm:w-full rounded-[9px] border border-[#D5D9DE] bg-white px-2.5 text-[13px] font-medium"
                          value={mxBlank ? 'blank' : 'std'}
                          disabled={!canEdit}
                          onChange={(e) => { setMxBlank(e.target.value === 'blank'); setMxDirty(true); }}
                          aria-label="Criteria to start with"
                        >
                          <option value="std">Teton standard · 7 categories, 114 criteria</option>
                          <option value="blank">Blank: they build their own</option>
                        </select>
                      </div>
                      <div className="py-2.5 border-t border-teton-off-white text-[13px]">
                        Vendors to start with
                        <small className="block text-[11.5px] text-teton-ui-gray">Optional. Leave just Teton and they’ll add the rest.</small>
                        <div className="mt-2 flex flex-wrap items-center gap-1.5">
                          <span className="inline-flex items-center h-8 rounded-full bg-teton-almost-white px-3 text-[12.5px] text-teton-ui-gray" title="Always there: what they do today">Current state</span>
                          {mxVendors.map((v) => (
                            <span key={v} className="inline-flex items-center gap-1 h-8 rounded-full border border-[#D5D9DE] bg-white pl-3 pr-1 text-[12.5px] font-medium [animation:fadeIn_.15s_ease-out] motion-reduce:[animation:none]">
                              {v}
                              {canEdit && (
                                <button type="button" className="w-6 h-6 rounded-full text-[11px] text-teton-ui-gray hover:bg-teton-almost-white" aria-label={`Remove ${v}`} onClick={() => { setMxVendors((l) => l.filter((x) => x !== v)); setMxDirty(true); }}>
                                  ✕
                                </button>
                              )}
                            </span>
                          ))}
                          {canEdit && mxVendors.length < 6 && (
                            <input
                              className="h-8 w-[140px] rounded-full border border-dashed border-[#C8CDD3] px-3 text-[12.5px] outline-none focus:border-[#3F8CEA]"
                              value={mxDraft}
                              maxLength={60}
                              placeholder="+ Add vendor"
                              aria-label="Add a vendor"
                              onChange={(e) => setMxDraft(e.target.value)}
                              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); addVendor(); } }}
                              onBlur={addVendor}
                            />
                          )}
                        </div>
                      </div>
                    </>
                  )}
                  <div className={row}>
                    <span>
                      Let them add teammates
                      <small className="block text-[11.5px] text-teton-ui-gray">They can bring their evaluation team in from the matrix. You’re told who they add.</small>
                    </span>
                    <Toggle on={mxAdd} onChange={setMxAdd} label="Let them add teammates" />
                  </div>
                  <p className="mt-1 rounded-[10px] bg-teton-almost-white px-3 py-2 text-[12px] leading-snug text-teton-dark-gray">
                    <span aria-hidden="true">🕶 </span>Each person picks what Teton sees: <b>anonymized</b> scores or nothing (<b>private</b>, the starting choice). If anyone anonymizes, you’ll see vendors as Vendor 1, 2, 3…
                  </p>
                </div>
              </>
            </Collapse>
            <Collapse open={parts.room}>
              <>
                <p className={label}>Deal room</p>
                <div className="-mt-1 mb-3">
                  <ResourcesSection quoteId={quoteId} versionId={link?.versionId ?? versionId ?? 0} linkUrl={link ? url : null} canEdit={canEdit} onEdit={fromRoomEditor ? close : undefined} />
                </div>
              </>
            </Collapse>
            <p className={label}>Who can open it</p>
            <StakeholderPicker
              stakeholders={stakeholders}
              selected={new Set(people.map((p) => p.email))}
              canEdit={canEdit}
              onToggle={(sp) => {
                const email = sp.email.toLowerCase();
                setPeople((list) => (list.some((x) => x.email === email) ? list.filter((x) => x.email !== email) : [...list, { email, name: sp.first }]));
              }}
              onAdd={(np) => {
                if (people.some((x) => x.email === np.email)) return 'They’re already on the list';
                // Already a stakeholder: pick them (no duplicate).
                const known = stakeholders.find((x) => x.email.toLowerCase() === np.email);
                setPeople((list) => [...list, known ? { email: np.email, name: known.first } : { email: np.email, name: np.first, first: np.first, last: np.last, title: np.title, types: np.types }]);
                return null;
              }}
            />
            {people.length > 0 && <p className="mb-1.5 mt-3 text-[11.5px] font-semibold text-teton-dark-gray">{lite ? 'Can open it' : 'Sending to'}</p>}
            {people.length > 0 && (
              <ul className="mb-2 rounded-[10px] border border-teton-off-white divide-y divide-teton-off-white">
                {people.map((p, i) => {
                  const lp = link?.people.find((x) => x.email === p.email);
                  return (
                    <li key={p.email} className="flex flex-wrap items-center gap-x-2 gap-y-0.5 px-2.5 py-1.5 [animation:fadeIn_.15s_ease-out]">
                      <input
                        className="w-[110px] h-8 rounded-lg border border-transparent hover:border-[#D5D9DE] focus:border-[#3F8CEA] px-2 text-[13px] font-semibold outline-none"
                        value={p.name}
                        placeholder="First name"
                        aria-label={`First name for ${p.email}`}
                        disabled={!canEdit}
                        onChange={(e) => setPeople((list) => list.map((x, k) => (k === i ? { ...x, name: e.target.value } : x)))}
                      />
                      <span className="flex-1 min-w-0 truncate text-[12.5px] text-teton-dark-gray">{p.email}</span>
                      {!stakeholders.some((x) => x.email.toLowerCase() === p.email) && (
                        <span className="rounded-full bg-[#E9F0FC] px-1.5 py-px text-[10.5px] font-bold text-[#2F78C8]" title="Added to this deal’s stakeholders when you save">
                          New
                        </span>
                      )}
                      {lp?.addedBy && (
                        <span className="rounded-full bg-[#F0EBFB] px-1.5 py-px text-[10.5px] font-bold text-[#5B3FA8] whitespace-nowrap" title={`${lp.addedByName ?? lp.addedBy} added them from the ${link?.matrixOnly ? 'decision matrix' : 'calculator'}${lp.startFrom === 'copy' ? ', with a copy of their numbers' : ''}`}>
                          Added by {(lp.addedByName ?? lp.addedBy).split(/\s+/)[0]}
                        </span>
                      )}
                      {!lite && <span className="hidden sm:inline text-[11px] text-teton-ui-gray whitespace-nowrap">{lp?.emailedAt ? `Emailed ${when(lp.emailedAt)}` : link && lp ? 'Not emailed' : ''}</span>}
                      {canEdit && (
                        <button type="button" className="w-6 h-6 rounded-md text-teton-ui-gray hover:bg-teton-almost-white text-[11px]" onClick={() => setPeople((list) => list.filter((x) => x.email !== p.email))} aria-label={`Remove ${p.email}`}>
                          ✕
                        </button>
                      )}
                      {lp && !lite && <PersonAccess email={p.email} pa={access} />}
                    </li>
                  );
                })}
              </ul>
            )}
            {added.length > 0 && (
              <div className="mb-2 rounded-[10px] border border-[#CFE8D7] bg-[#F4FBF6] px-3 py-2 text-[12.5px] text-[#1F5B37] drawer-in" role="status">
                {added.map(({ p, i }) => {
                  const miss = missingOf(p).filter((m) => m !== 'email');
                  return (
                    <p key={p.email} className="flex flex-wrap items-center gap-x-1.5">
                      <span>✓ <b>{fullName(p) || p.email}</b> was added to this deal’s stakeholders.</span>
                      {miss.length > 0 && i >= 0 && (
                        <button
                          type="button"
                          className="font-semibold text-[#2F78C8] hover:underline"
                          onClick={() => {
                            close();
                            openPanel('deal-details');
                            window.dispatchEvent(new CustomEvent(STAKEHOLDER_EDIT, { detail: i }));
                          }}
                        >
                          Add {miss.join(' and ')} →
                        </button>
                      )}
                    </p>
                  );
                })}
              </div>
            )}
            {!people.length && <p className="mb-1.5 rounded-[10px] border border-dashed border-[#D5D9DE] bg-[#FBFAF7] px-3 py-2 text-[12px] text-teton-ui-gray">Nobody yet. Pick stakeholders or add someone now, or create the link first and add people when the deal room is ready.</p>}
            <p className="mt-1.5 text-[11.5px] leading-snug text-teton-ui-gray">{lite && people.length ? 'They enter their email to open it; it has to be one of these. Anyone new is added to the deal’s stakeholders.' : people.length ? 'They enter their email to open it; it has to be one of these. First names go in the email’s opening line. Anyone new is added to the deal’s stakeholders.' : 'Without anyone on it, only your team can open the link: build the room, preview it as the prospect, then add people.'}</p>

            <div className="mt-3">
              <div className={row}>
                <span>
                  Verify their email with a 6-digit code
                  <small className="block text-[11.5px] text-teton-ui-gray">When they open the link, we email them a code to enter</small>
                </span>
                <Toggle on={verifyEmail} onChange={setVerifyEmail} label="Verify their email with a 6-digit code" />
              </div>
              <div className={`${row} ${lite ? '!hidden' : ''}`}>
                <span>
                  Allow comments
                  <small className="block text-[11.5px] text-teton-ui-gray">On a page, a section, or the whole proposal; you’re notified</small>
                </span>
                <Toggle on={allowComments} onChange={setAllowComments} label="Allow comments" />
              </div>
              <div className={`${row} ${lite ? '!hidden' : ''}`}>
                <span>Allow PDF download</span>
                <Toggle on={allowPdf} onChange={setAllowPdf} label="Allow PDF download" />
              </div>
              {pending && !lite ? (
                <div className={row}>
                  <span>
                    Link lasts
                    <small className="block text-[11.5px] text-teton-ui-gray">Starts when you first email it{expiryDays > 0 ? ` (sent today, it would close ${longDay(isoDay(expiryDays))})` : ''}</small>
                  </span>
                  <label className="flex items-center gap-1.5 text-[13px]">
                    <input type="number" min={1} max={365} className="h-9 w-[72px] rounded-[9px] border border-[#D5D9DE] px-2.5 text-[13px] font-medium" value={expiryDays} onChange={(e) => setExpiryDays(Math.max(1, Math.min(365, Math.round(Number(e.target.value) || 1))))} aria-label="Days the link lasts after the first email" disabled={!canEdit} />
                    days
                  </label>
                </div>
              ) : (
                <div className={row}>
                  <span>
                    Link expires
                    <small className="block text-[11.5px] text-teton-ui-gray">{daysLeft < 0 ? 'That date has passed' : daysLeft === 0 ? 'Last day: today' : `${longDay(expiresOn)} · in ${daysLeft} day${daysLeft === 1 ? '' : 's'}`}</small>
                  </span>
                  <input type="date" className="h-9 rounded-[9px] border border-[#D5D9DE] px-2.5 text-[13px] font-medium" value={expiresOn} min={isoDay()} max={isoDay(365)} onChange={(e) => e.target.value && setExpiresOn(e.target.value)} aria-label="Expiry date" disabled={!canEdit} />
                </div>
              )}
              {content === 'both' && link && link.content === 'both' && versionId && link.versionId !== versionId && (
                <div className={row}>
                  <span>
                    Shows v{link.versionNo}
                    <small className="block text-[11.5px] text-teton-ui-gray">You’re viewing v{versionNo}. Switch the link to it?</small>
                  </span>
                  <Toggle on={useThisVersion} onChange={setUseThisVersion} label={`Show v${versionNo} instead`} />
                </div>
              )}
            </div>

            {/* The email they get. */}
            <div className={`mt-2 rounded-xl border border-teton-off-white ${lite ? 'hidden' : ''}`}>
              <button type="button" className="w-full flex items-center gap-2 px-3.5 py-2.5 text-left" aria-expanded={emailOpen} onClick={() => setEmailOpen((o) => !o)}>
                <span className="text-[13px] font-semibold">The email they get</span>
                <span className="text-[11.5px] text-teton-ui-gray truncate">{content === 'room' ? `${dealName} deal room` : proposalName}</span>
                <svg className={`ml-auto w-3.5 h-3.5 text-teton-ui-gray transition-transform duration-300 motion-reduce:transition-none ${emailOpen ? 'rotate-180' : ''}`} viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path fillRule="evenodd" d="M5.2 7.2a.75.75 0 011.06 0L10 10.94l3.74-3.74a.75.75 0 111.06 1.06l-4.27 4.27a.75.75 0 01-1.06 0L5.2 8.26a.75.75 0 010-1.06z" clipRule="evenodd" /></svg>
              </button>
              <Collapse open={emailOpen}>
                <div className="px-3.5 pb-3.5 space-y-3 min-w-0">
                  {content === 'room' && (
                    <p className="text-[11.5px] leading-snug text-teton-ui-gray">
                      Sends “Your deal room is ready” (wording in Templates → Emails). The opening message below replaces the template’s for this link; leave it blank to use the template’s.
                    </p>
                  )}
                  <label className={content === 'room' ? 'hidden' : 'block'}>
                    <span className="mb-1 block text-[12px] font-semibold">Proposal name</span>
                    <input className={`${field} h-9`} value={proposalName} maxLength={120} disabled={!canEdit} {...focusOn('name')} onChange={(e) => setProposalName(e.target.value)} placeholder="ABC Senior Living proposal" />
                    <span className="mt-1 block text-[11px] text-teton-ui-gray">Shown beside the proposal’s picture, and in the subject line.</span>
                  </label>
                  <label className="block">
                    <span className="mb-1 flex items-baseline gap-2 text-[12px] font-semibold">
                      Opening message
                      {intro !== stdIntro && canEdit && (
                        <button type="button" className="text-[11px] font-medium text-[#1F5FB5] hover:underline" onClick={() => setIntro(stdIntro)}>
                          Use the standard one
                        </button>
                      )}
                    </span>
                    <input className={`${field} h-9`} value={intro} maxLength={300} disabled={!canEdit} {...focusOn('intro')} onChange={(e) => setIntro(e.target.value)} placeholder={content === 'room' ? 'The template’s opening line' : undefined} />
                    <span className="mt-1 block text-[11px] leading-snug text-teton-ui-gray whitespace-normal break-words">
                      <code className="rounded bg-teton-almost-white px-1">{'{first name}'}</code> becomes each person’s first name
                      {people[0] && intro.trim() ? <> · e.g. “{intro.trim().replace(/\{first name\}/gi, firstOf(people[0]))}”</> : null}
                    </span>
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-[12px] font-semibold">
                      Note <span className="font-normal text-teton-ui-gray">(optional, shown above the {content === 'room' ? 'deal room' : 'proposal'})</span>
                    </span>
                    <textarea className={`${field} py-2 min-h-[72px] resize-y`} value={note} maxLength={2000} disabled={!canEdit} {...focusOn('note')} onChange={(e) => setNote(e.target.value)} placeholder="Great talking today. Here’s the proposal we discussed…" />
                  </label>
                </div>
              </Collapse>
            </div>

            {link && (
              <>
                <p className={`${label} mt-4`}>Link</p>
                <div className="flex gap-2">
                  <span className="flex-1 min-w-0 h-9 rounded-[10px] border border-[#D5D9DE] bg-teton-almost-white px-3 flex items-center text-[12.5px] text-teton-dark-gray truncate" title={url}>
                    {url.replace(/^https?:\/\//, '')}
                  </span>
                  <button type="button" className={btn} onClick={() => void copy()}>
                    {copied ? 'Copied ✓' : 'Copy link'}
                  </button>
                </div>
                <p className={`${label} mt-4`}>Activity</p>
                <ul className="rounded-[10px] border border-teton-off-white text-[12px] divide-y divide-teton-off-white">
                  {link.people.map((x) => (
                    <li key={x.email} className="flex items-center gap-2.5 px-3 py-2">
                      <span className={`w-[7px] h-[7px] rounded-full flex-shrink-0 ${x.firstOpenedAt ? 'bg-[#2E9E64]' : 'bg-[#C8CDD3]'}`} />
                      <b className="font-semibold truncate">{x.email}</b>
                      <span className="text-teton-ui-gray whitespace-nowrap">{x.firstOpenedAt ? `opened it · ${x.views} view${x.views === 1 ? '' : 's'}` : x.emailedAt ? 'emailed, not opened yet' : link.calcOnly || link.matrixOnly ? 'not opened yet' : 'not emailed yet'}</span>
                      <span className="ml-auto flex items-center gap-2 text-teton-ui-gray whitespace-nowrap">
                        {when(x.lastOpenedAt)}
                        {canEdit && x.emailedAt && (
                          <button type="button" className="text-[11px] font-semibold text-[#1F5FB5] hover:underline disabled:opacity-50" disabled={busy} onClick={() => void send([x.email])}>
                            Send again
                          </button>
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
              </>
            )}
            {error && (
              <p role="alert" className="mt-3 rounded-[9px] bg-[#FDF0EE] px-3 py-2 text-[12.5px] text-[#B4442C]">
                {error}
              </p>
            )}
            <div className="h-3" />
          </div>
        )}
        {loaded && (
          <div className="flex flex-wrap items-center gap-2 px-5 sm:px-6 py-3.5 border-t border-teton-off-white bg-[#FAFAFB] rounded-b-2xl min-[1180px]:rounded-br-none pb-[max(0.875rem,env(safe-area-inset-bottom))]">
            {link && canEdit && (
              <button type="button" className={`${btn} !text-[#C2412D] !border-[#F3D3CC]`} disabled={busy} onClick={() => void turnOff()}>
                Turn off link
              </button>
            )}
            {notice && <span role="status" className="text-[12px] font-medium text-[#256B41] [animation:fadeIn_.2s_ease-out]">✓ {notice}</span>}
            <span className="flex-1" />
            {mailOff && canEdit && !addingProposal && !lite && (
              <span className="basis-full text-[11.5px] leading-snug text-[#7A4B00]">The “{mailName}” email is off in Templates → Emails: create the link and copy it to them yourself.</span>
            )}
            {canEdit && addingProposal ? (
              confirmAdd ? (
                <span className="basis-full flex flex-wrap items-center gap-2 rounded-[10px] bg-white border border-[#E6E8EB] px-3 py-2 [animation:fadeIn_.2s_ease-out] motion-reduce:[animation:none]">
                  <span className="flex-1 min-w-[200px] text-[12.5px] leading-snug">
                    Email the {link!.people.length} {link!.people.length === 1 ? 'person' : 'people'} on the link that their proposal is ready?
                    {mailOff && <span className="block text-[11.5px] text-[#7A4B00]">The “Proposal shared” email is off in Templates → Emails.</span>}
                  </span>
                  <button type="button" className={btn} disabled={busy} onClick={() => void addProposal(false)}>
                    Don’t email
                  </button>
                  <button type="button" className={dark} disabled={busy || mailOff} onClick={() => void addProposal(true)}>
                    {busy ? 'Working…' : 'Add and email them →'}
                  </button>
                </span>
              ) : (
                <button type="button" className={dark} disabled={busy} onClick={() => setConfirmAdd(true)}>
                  Add the proposal…
                </button>
              )
            ) : lite ? (
              <>
                {canEdit && link && changed && (
                  <button type="button" className={btn} disabled={busy} onClick={() => void save()}>
                    {busy ? 'Saving…' : 'Save changes'}
                  </button>
                )}
                {canEdit && (!link || changed) ? (
                  <button type="button" className={dark} disabled={busy} onClick={() => void saveAndCopy()}>
                    {busy ? 'Saving…' : copied ? 'Saved · link copied ✓' : 'Save & copy link'}
                  </button>
                ) : (
                  link && (
                    <button type="button" className={btn} onClick={() => void copy()}>
                      {copied ? 'Copied ✓' : 'Copy link'}
                    </button>
                  )
                )}
              </>
            ) : (
              <>
                {canEdit && (!link || changed) && (
                  <button type="button" className={btn} disabled={busy} onClick={() => void save()}>
                    {busy ? 'Saving…' : link ? 'Save changes' : teamOnly ? 'Create link (team only)' : 'Create link'}
                  </button>
                )}
                {canEdit && !mailOff && (notEmailed > 0 || !link) && (
                  <button type="button" className={dark} disabled={busy || (!people.length && !draft.trim())} onClick={() => void send()}>
                    {busy ? 'Sending…' : `Email the link${notEmailed > 1 ? ` to ${notEmailed}` : ''}`}
                  </button>
                )}
              </>
            )}
            {link && !changed && (notEmailed === 0 || mailOff || lite) && (
              <button type="button" className={dark} onClick={close}>
                Done
              </button>
            )}
          </div>
        )}
        </div>
        {loaded && !lite && (
          <aside className="hidden min-[1180px]:flex flex-col w-[540px] border-l border-[#ECE7DF] bg-[#F6F4F0] rounded-r-2xl min-h-0" aria-label="Email preview">
            {preview}
          </aside>
        )}
      </div>
      {picking && <SharePicker center quoteId={quoteId} anchor={null} selected={parts} canProposal={!!versionId} versionNo={versionNo} onClose={() => setPicking(false)} onPick={(c) => { setPicking(false); pickParts(c); }} />}
    </div>
  );
}
