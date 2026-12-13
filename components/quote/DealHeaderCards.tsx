'use client';

/**
 * The deal page's header cards (between the title and the inputs): Deal details (customer, HubSpot, the stakeholders
 * by importance, the team), Products / Proposal (pilot, one-time, recurring and deal type tiles over
 * the products table) and Scope (the summary and whether it's certified). Under them, a thin stage row with the
 * next step; Details opens the full stage stepper.
 */
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Collapse } from '@/components/form/fields';
import type { DealDetails } from '@/lib/dealDetails/shared';
import type { PriceBook } from '@/lib/pricing/catalog';
import type { QuoteDraft } from '@/lib/quote/draft';
import { headerFigures, scopeSummary } from '@/lib/quote/headerFigures';
import { proposalProducts, type ProductRow } from '@/lib/margin/products';
import { TURN_LABEL, daysSince, shortDate } from '@/lib/quote/stages';
import { useAccess } from './AccessContext';
import { useFloorPlans } from './FloorPlans';
import { openPanel } from './panelNav';
import { openShare } from './DealLinkButtons';
import type { StageData } from './DealStages';
import { DEAL_TAB_PICKED } from './DealNavigator';
import { CopyEmailButton, MailButton, STAKEHOLDER_EDIT, TypePills, useStakeholderTypes } from './Stakeholders';
import { fullName, missingOf, needsLabel, sortStakeholders } from '@/lib/stakeholders';
import { useMoney, type Money } from '@/components/money';

/** Sent when the deal details are saved (the Deal panel), and to ask the panel to start editing. */
export const DEAL_DETAILS_SAVED = 'teton:deal-details';
export const DEAL_DETAILS_EDIT = 'teton:deal-details-edit';

/** The card's money formats in the deal's money: whole, with cents when it has them, short ($1.25M / $45K). */
const cardMoney = (m: Money) => {
  const usd0 = (n: number) => m(n);
  const usdc = (n: number) => m(n, { cents: 'auto' });
  const short = (n: number) => (Math.abs(n) >= 1e4 ? m(n, { compact: true }) : usd0(n));
  const unitPrice = (u: number[]) => (u.length ? (u.length > 1 ? `${usdc(u[0])}–${usdc(u[u.length - 1])}` : usdc(u[0])) : '—');
  return { usd0, usdc, short, unitPrice };
};
const initials = (s: string) => s.trim().split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase() || '—';

type CardId = 'details' | 'products' | 'scope';
/** The cards' body height (tablet and up): the Scope card's contents through its "not certified" alert, plus a little. */
const CARD_BODY_PX = 314;
/**
 * Desktop: the three cards open and close together (open on each visit). Phone: stacked, each opens on its own,
 * all closed on each visit (nothing remembered).
 */
const CardsOpen = createContext<{ isOpen: (id: CardId) => boolean; toggle: (id: CardId) => void; phone: boolean }>({ isOpen: () => true, toggle: () => {}, phone: false });

/** The chevron at the right of each card's title row (desktop: all three; phone: this card). */
function CardsToggle({ id }: { id: CardId }) {
  const { isOpen, toggle, phone } = useContext(CardsOpen);
  const open = isOpen(id);
  const what = phone ? 'this card' : 'the deal cards';
  return (
    <button
      type="button"
      onClick={() => toggle(id)}
      aria-expanded={open}
      aria-label={open ? `Collapse ${what}` : `Expand ${what}`}
      title={open ? `Collapse ${what}` : `Expand ${what}`}
      className="-mr-1 grid h-6 w-6 flex-none place-items-center rounded-md text-[#8A919C] hover:bg-[#F1EEE8] hover:text-teton-ink max-md:-my-1.5 max-md:h-9 max-md:w-9"
    >
      <svg className={`h-3.5 w-3.5 transition-transform duration-300 motion-reduce:transition-none ${open ? 'rotate-90' : ''}`} viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
        <path fillRule="evenodd" d="M7.2 4.2a.75.75 0 011.06 0l5.25 5.25a.75.75 0 010 1.06l-5.25 5.25a.75.75 0 11-1.06-1.06L11.92 10 7.2 5.28a.75.75 0 010-1.06z" clipRule="evenodd" />
      </svg>
    </button>
  );
}

/**
 * A card's contents under its title row. (On a phone they stay hidden until the page knows it's a phone, so the cards
 * never flash open.) From tablet width up the three cards are one fixed height: anything longer scrolls inside the card
 * (no scrollbar), with a fade and a chevron to see the rest.
 */
function CardBody({ id, children }: { id: CardId; children: React.ReactNode }) {
  const { isOpen } = useContext(CardsOpen);
  return (
    <div className="flex flex-1 flex-col max-md:hidden max-md:group-data-[ready]/hc:flex">
      <Collapse open={isOpen(id)} className="flex-1">
        <FadeScroll>{children}</FadeScroll>
      </Collapse>
    </div>
  );
}

/** Scrolls without a scrollbar; a fade shows there's more, and the chevron moves through it (back up at the end). */
function FadeScroll({ children }: { children: React.ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState({ up: false, down: false });
  const check = useCallback(() => {
    const el = box.current;
    if (!el) return;
    const fits = el.scrollHeight <= el.clientHeight + 2;
    setMore({ up: !fits && el.scrollTop > 2, down: !fits && el.scrollTop + el.clientHeight < el.scrollHeight - 2 });
  }, []);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    check();
    const ro = new ResizeObserver(check);
    ro.observe(el);
    for (const c of Array.from(el.children)) ro.observe(c);
    return () => ro.disconnect();
  }, [check]);
  const go = () => {
    const el = box.current;
    if (!el) return;
    const behavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
    if (more.down) el.scrollBy({ top: Math.max(60, el.clientHeight - 48), behavior });
    else el.scrollTo({ top: 0, behavior });
  };
  const overflow = more.up || more.down;
  return (
    <div className="relative h-full">
      <div ref={box} onScroll={check} className="-mx-2 overflow-y-auto overscroll-contain px-2 [scrollbar-width:none] md:h-[var(--hc-body)] [&::-webkit-scrollbar]:hidden">
        <div className="flex min-h-full flex-none flex-col pb-1">{children}</div>
      </div>
      <span aria-hidden="true" className={`pointer-events-none absolute inset-x-0 top-0 h-6 bg-gradient-to-b from-white to-transparent transition-opacity duration-200 motion-reduce:transition-none ${more.up ? 'opacity-100' : 'opacity-0'}`} />
      <span aria-hidden="true" className={`pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-white via-white/85 to-transparent transition-opacity duration-200 motion-reduce:transition-none ${more.down ? 'opacity-100' : 'opacity-0'}`} />
      <button
        type="button"
        onClick={go}
        tabIndex={overflow ? 0 : -1}
        aria-hidden={!overflow}
        aria-label={more.down ? 'Show more of this card' : 'Back to the top of this card'}
        title={more.down ? 'More' : 'Back to the top'}
        className={`absolute bottom-0.5 left-1/2 grid h-7 w-7 -translate-x-1/2 place-items-center rounded-full border border-[#ECE8DF] bg-white text-[#6B7380] shadow-[0_2px_8px_rgba(21,24,29,.12)] transition-[opacity,transform] duration-200 hover:text-teton-ink motion-reduce:transition-none max-md:h-9 max-md:w-9 ${overflow ? 'opacity-100' : 'pointer-events-none opacity-0'}`}
      >
        <svg className={`h-3.5 w-3.5 transition-transform duration-200 motion-reduce:transition-none ${more.down ? '' : 'rotate-180'}`} viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
          <path fillRule="evenodd" d="M5.2 7.2a.75.75 0 011.06 0L10 10.94l3.74-3.74a.75.75 0 111.06 1.06l-4.27 4.27a.75.75 0 01-1.06 0L5.2 8.26a.75.75 0 010-1.06z" clipRule="evenodd" />
        </svg>
      </button>
    </div>
  );
}

const card = 'flex min-w-0 flex-col rounded-2xl border border-[#ECE8DF] bg-white px-4 py-3.5 transition-shadow duration-200 hover:shadow-[0_6px_18px_rgba(21,24,29,.07)] motion-reduce:transition-none';
const eyebrow = 'flex items-center gap-2 text-[10.5px] font-bold uppercase tracking-[1.2px] text-[#8A919C]';
const icon = 'grid h-6 w-6 place-items-center rounded-lg text-[12px] tracking-normal';
const linkBtn = 'ml-auto whitespace-nowrap text-[11.5px] font-semibold normal-case tracking-normal text-[#2F78C8] hover:underline';
const pill = 'inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-bold';

/** The deal details (from the Deal panel's API), kept up to date when the panel saves. */
function useDealDetails(quoteId: number) {
  const [d, setD] = useState<DealDetails | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    void fetch(`/api/quotes/${quoteId}/details`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((b) => live && setD(b?.details ?? null))
      .catch(() => live && setD(null));
    const on = (e: Event) => setD((e as CustomEvent<DealDetails>).detail);
    window.addEventListener(DEAL_DETAILS_SAVED, on);
    return () => {
      live = false;
      window.removeEventListener(DEAL_DETAILS_SAVED, on);
    };
  }, [quoteId]);
  return d;
}

const editDetails = () => {
  openPanel('deal-details');
  window.dispatchEvent(new CustomEvent(DEAL_DETAILS_EDIT));
};
/** Opens the Deal panel on one person's form (-1: a new person). */
const editPerson = (i: number) => {
  openPanel('deal-details');
  window.dispatchEvent(new CustomEvent(STAKEHOLDER_EDIT, { detail: i }));
};

function DealDetailsCard({ quoteId, name }: { quoteId: number; name: string }) {
  const d = useDealDetails(quoteId);
  const acc = useAccess();
  const types = useStakeholderTypes();
  const where = d ? [d.legalEntity && d.legalEntity !== name ? d.legalEntity : '', d.geography === 'Other' ? d.geographyOther : d.geography ? `${d.geography} market` : ''].filter(Boolean) : [];
  return (
    <section className={card} aria-label="Deal details">
      <div className={eyebrow}>
        <span className={`${icon} bg-[#F1EEE8] text-[#4E5562]`} aria-hidden="true">▤</span>Deal details
        {acc.inputs && (
          <button type="button" className={linkBtn} onClick={editDetails}>
            Edit
          </button>
        )}
        {!acc.inputs && <span className="ml-auto" />}
        <CardsToggle id="details" />
      </div>
      <CardBody id="details">
      <div className="mt-2.5 flex items-center gap-3">
        <span className="grid h-10 w-10 flex-none place-items-center rounded-xl bg-[#E9F0FC] text-[14px] font-extrabold text-[#24589A]" aria-hidden="true">{initials(name)}</span>
        <div className="min-w-0">
          <b className="block truncate text-[15px] leading-tight">{name || 'Untitled customer'}</b>
          <span className="text-[12px] text-[#6B7380]">
            {where.join(' · ')}
            {d !== undefined && (
              <>
                {where.length ? ' · ' : ''}
                {d?.hubspotUrl ? (
                  <a href={d.hubspotUrl} target="_blank" rel="noreferrer" className="inline-block rounded align-[-3px] transition-opacity duration-200 hover:opacity-75 motion-reduce:transition-none" title="Open the deal in HubSpot (new tab)">
                    <HubSpotLogo />
                  </a>
                ) : (
                  <span className="inline-block align-[-3px] opacity-40 grayscale" title="No HubSpot link yet: add one with Edit">
                    <HubSpotLogo />
                  </span>
                )}
              </>
            )}
          </span>
        </div>
      </div>
      <p className="mb-1.5 mt-3 text-[10px] font-bold uppercase tracking-[1.2px] text-[#8A919C]">Stakeholders</p>
      <div className="flex flex-col gap-1.5">
        {d === undefined ? (
          <div className="h-11 animate-pulse rounded-xl bg-[#F4F1EB] motion-reduce:animate-none" />
        ) : (
          sortStakeholders(d?.signatories ?? [], types.order).map(({ p, i }, n) => {
            const nm = fullName(p);
            const miss = missingOf(p);
            const open = () => editPerson(i);
            return (
              <div
                key={`${p.email}${i}`}
                role={acc.inputs ? 'button' : undefined}
                tabIndex={acc.inputs ? 0 : undefined}
                onClick={acc.inputs ? open : undefined}
                onKeyDown={acc.inputs ? (e) => e.key === 'Enter' && open() : undefined}
                title={acc.inputs ? `Edit ${nm || 'this person'}` : undefined}
                className={`relative flex items-start gap-2.5 rounded-xl border px-2 py-1.5 transition-colors duration-150 ${miss.length ? 'border-[#F0D9A8] bg-[#FFFBF2]' : 'border-[#E4E0D6] bg-[#FBFAF7]'} ${acc.inputs ? 'cursor-pointer hover:border-[#D5D1C7] hover:bg-white' : ''}`}
              >
                {miss.length > 0 && (
                  <span className="absolute -right-1.5 -top-1.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-[#E5484D] px-1 text-[10px] font-extrabold text-white ring-2 ring-white" aria-label={`${miss.length} missing`} title={needsLabel(miss)}>
                    {miss.length}
                  </span>
                )}
                <span className="mt-0.5 grid h-7 w-7 flex-none place-items-center rounded-full text-[10px] font-extrabold text-white" style={{ background: ['#3A506B', '#6E5BD0', '#2F9E62', '#B55A1E', '#C9A227'][n % 5] }} aria-hidden="true">
                  {initials(nm)}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex min-h-[28px] items-center gap-1">
                    <span className="min-w-0 flex-1 truncate text-[12.5px] leading-tight">
                      <b>{nm || 'Unnamed'}</b> {p.title && <span className="text-[11.5px] text-[#6B7380]">{p.title}</span>}
                    </span>
                    {p.email && (
                      <>
                        <MailButton p={p} />
                        <CopyEmailButton p={p} />
                      </>
                    )}
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-1">
                    <TypePills p={p} all={types.all} order={types.order} small />
                    {miss.length > 0 && <span className="rounded-full bg-[#FFF1DC] px-1.5 py-px text-[10px] font-bold text-[#8A5A00]">{needsLabel(miss)}</span>}
                  </div>
                </div>
              </div>
            );
          })
        )}
        {d !== undefined && !(d?.signatories ?? []).length && <p className="text-[12px] text-[#8A919C]">No stakeholders yet.</p>}
        {acc.inputs && (
          <button type="button" onClick={() => editPerson(-1)} className="self-start rounded-full border border-dashed border-[#D5D1C7] px-2.5 py-1 text-[12px] font-semibold text-[#6B7380] hover:bg-[#FBFAF7]">
            + Stakeholder
          </button>
        )}
      </div>
      {acc.owner && (
        <div className="mt-auto flex items-center gap-2 pt-3 text-[12px] text-[#6B7380]">
          <span className="grid h-6 w-6 place-items-center rounded-full bg-teton-ink text-[9.5px] font-bold text-white" aria-hidden="true">{acc.owner.initials}</span>
          {acc.owner.name} · owner
          <button type="button" onClick={() => openPanel('collaborators')} className="ml-auto text-[11.5px] font-semibold text-[#2F78C8] hover:underline">
            Team →
          </button>
        </div>
      )}
      </CardBody>
    </section>
  );
}

const BILLING: Record<ProductRow['billing'], [string, string]> = { monthly: ['Monthly', 'bg-[#E9F0FC] text-[#2F78C8]'], one_time: ['One-time', 'bg-[#F1EEE8] text-[#4E5562]'], renewal: ['Renewal', 'bg-[#EFEAFC] text-[#6E5BD0]'] };

function Tile({ label, value, unit, sub, tone }: { label: string; value: React.ReactNode; unit?: string; sub: React.ReactNode; tone?: 'opex' | 'capex' }) {
  const t = tone === 'opex' ? 'border-[1.5px] border-[#C9DEF7] bg-[#EEF6FF] [&_b]:text-[#24589A]' : tone === 'capex' ? 'border-[1.5px] border-[#DCD1F7] bg-[#F3EEFD] [&_b]:text-[#5B48B8]' : 'border border-[#F1EEE7] bg-[#FBFAF7]';
  return (
    <div className={`min-w-0 rounded-xl px-3 py-2 ${t}`}>
      <span className="block text-[10px] font-bold uppercase tracking-[1px] text-[#8A919C]">{label}</span>
      <b className="mt-0.5 block truncate text-[18px] font-extrabold tracking-tight">
        {value}
        {unit && <small className="text-[11.5px] font-semibold tracking-normal text-[#6B7380]"> {unit}</small>}
      </b>
      <span className="mt-0.5 block text-[11.5px] leading-snug text-[#6B7380]">{sub}</span>
    </div>
  );
}

function ProductsCard({ draft, book, onPricing }: { draft: QuoteDraft; book: PriceBook; onPricing: () => void }) {
  const { usd0, usdc, short, unitPrice } = cardMoney(useMoney());
  const f = useMemo(() => {
    try {
      return headerFigures(draft, book);
    } catch {
      return null;
    }
  }, [draft, book]);
  const rows = useMemo(() => (f ? proposalProducts(draft, book, f.basis) : []), [draft, book, f]);
  const th = 'border-b border-[#ECE8DF] px-2 py-1.5 text-[10px] font-bold uppercase tracking-[1.2px] text-[#8A919C]';
  const td = 'whitespace-nowrap border-b border-[#F1EEE7] px-2 py-2 align-top';
  return (
    <section className={card} aria-label="Products / Proposal">
      <div className={eyebrow}>
        <span className={`${icon} bg-[#EFEAFC] text-[#6E5BD0]`} aria-hidden="true">▦</span>Products / Proposal
        <button type="button" className={linkBtn} onClick={onPricing}>
          Pricing →
        </button>
        <CardsToggle id="products" />
      </div>
      <CardBody id="products">
      {f ? (
        <>
          <div className="mt-3 grid grid-cols-2 gap-2 md:grid-cols-4">
            <Tile
              label="Pilot"
              value={f.pilot ? usdc(f.pilot.rate) : 'None'}
              unit={f.pilot ? '/ bed / mo' : undefined}
              sub={f.pilot ? <>{f.pilot.total > 0 ? `${usd0(f.pilot.total)} upfront` : 'Free pilot'}<br />{f.pilot.beds.toLocaleString()} beds × {f.pilot.months} mo</> : 'No pilot on this deal'}
            />
            <Tile label="One-time" value={usd0(f.oneTime)} sub={f.type === 'capex' ? 'Equipment and anything paid upfront' : 'Installation and setup, after credits'} />
            <Tile label="Recurring" value={usd0(f.recurringMonthly)} unit="/ mo" sub={`${short(f.recurringTotal)} over ${f.termMonths} mo`} />
            <Tile label="Deal type" value={f.type === 'capex' ? 'Capex' : 'Opex'} tone={f.type} sub={f.type === 'capex' ? <>Equipment purchase<br />{f.termMonths}-mo ownership</> : <>Subscription<br />billed monthly</>} />
          </div>
          <div className="-mx-2 mt-2 overflow-x-auto px-2">
            <table className="w-full min-w-[480px] border-collapse text-[13px] tabular-nums">
              <thead>
                <tr>
                  <th className={`${th} text-left`}>Product</th>
                  <th className={`${th} text-left`}>Billing</th>
                  <th className={`${th} text-right`}>Bldgs</th>
                  <th className={`${th} text-right`}>Qty</th>
                  <th className={`${th} text-right`}>Unit price</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={`${r.sku}|${r.billing}`}>
                    <td className={`${td} whitespace-normal font-bold`}>{r.name}</td>
                    <td className={td}>
                      <span className={`inline-block rounded-full px-2 py-px text-[10.5px] font-bold ${BILLING[r.billing][1]}`}>{BILLING[r.billing][0]}</span>
                    </td>
                    <td className={`${td} text-right`}>{r.communities}</td>
                    <td className={`${td} text-right`}>{r.qty.toLocaleString()}</td>
                    <td className={`${td} text-right`}>
                      {unitPrice(r.termUnits.length ? r.termUnits : r.units)}
                      {r.billing === 'monthly' && r.units.length > 0 && <span className="text-[#8A919C]"> / mo</span>}
                      {r.termUnits.length > 0 && r.pilotUnits.length > 0 && (
                        <span className="block text-[10.5px] text-[#8A919C]">
                          {unitPrice(r.pilotUnits)} / mo during pilot
                        </span>
                      )}
                      {r.termUnits.length > 1 && <span className="block text-[10.5px] text-[#8A919C]">varies by community</span>}
                    </td>
                  </tr>
                ))}
                {!rows.length && (
                  <tr>
                    <td colSpan={5} className="px-2 py-4 text-center text-[12.5px] text-[#8A919C]">
                      No products priced yet: add communities and products below.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <div className="mt-auto flex flex-wrap items-center gap-2 pt-2.5">
            <span className="ml-auto text-[13px] font-extrabold">
              {usd0(f.total)} <small className="text-[11.5px] font-medium text-[#6B7380]">over the {f.pilot ? 'pilot and ' : ''}{f.type === 'capex' ? 'ownership period' : 'term'}</small>
            </span>
          </div>
        </>
      ) : (
        <p className="mt-3 text-[12.5px] text-[#8A919C]">The figures will show once the deal’s inputs are complete.</p>
      )}
      </CardBody>
    </section>
  );
}

function ScopeCard({ draft, stage, canApprove, onApprove }: { draft: QuoteDraft; stage: StageData | null; canApprove: boolean; onApprove: () => void }) {
  const fp = useFloorPlans();
  const s = useMemo(() => scopeSummary(draft), [draft]);
  const sc = stage?.detail.scoping;
  const approval = sc?.approval ?? null;
  const withPlans = new Set((fp?.plans ?? []).map((p) => p.communityId)).size;
  const total = draft.communities.length;
  const started = withPlans > 0 || (sc?.plans ?? 0) > 0 || !!approval;
  const openScope = () => openPanel('floor-plans');
  const stat = (n: number | null, label: string) => (
    <div className="rounded-xl border border-[#F1EEE7] bg-[#FBFAF7] px-2.5 py-1.5">
      <b className="block text-[16px] font-extrabold tabular-nums">{n == null ? '—' : n.toLocaleString()}</b>
      <span className="text-[11px] text-[#6B7380]">{label}</span>
    </div>
  );
  return (
    <section className={card} aria-label="Scope" data-card="scope">
      <div className={eyebrow}>
        <span className={`${icon} bg-[#E3F4EA] text-[#2f9e62]`} aria-hidden="true">⌗</span>Scope
        <button type="button" className={linkBtn} onClick={openScope}>
          Floor plans →
        </button>
        <CardsToggle id="scope" />
      </div>
      <CardBody id="scope">
      {!started ? (
        <div className="mt-2.5 flex flex-1 flex-col items-center justify-center gap-1.5 rounded-xl border-[1.5px] border-dashed border-[#E4C98F] bg-[repeating-linear-gradient(135deg,#FFFBF2_0_10px,#FFF7E8_10px_20px)] px-3.5 py-4 text-center text-[12.5px] text-[#7A4B00]">
          <span className="grid h-9 w-9 place-items-center rounded-xl border border-[#F3DFB3] bg-white text-[17px]" aria-hidden="true">🗺</span>
          <b className="text-[13.5px] text-[#5c3a00]">Scoping hasn’t started</b>
          <span>
            {s.rooms > 0 ? `${s.rooms.toLocaleString()} rooms and ${s.beds.toLocaleString()} beds come from the deal inputs` : 'Rooms, sensors and E-Call units come from the deal inputs'} until the floor plans are scoped.
          </span>
          <button type="button" onClick={openScope} className="mt-1 rounded-lg bg-teton-ink px-3 py-1.5 text-[12px] font-semibold text-white">
            Start scoping
          </button>
        </div>
      ) : (
        <>
          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            <span className="text-[21px] font-extrabold tracking-tight">{s.rooms.toLocaleString()} rooms</span>
            {approval && !approval.stale ? <span className={`${pill} bg-[#E3F4EA] text-[#23774A]`}>✓ Certified</span> : <span className={`${pill} bg-[#FFF4D6] text-[#8A5A00]`}>Not certified</span>}
          </div>
          <div className="mt-2.5 grid grid-cols-2 gap-1.5">
            {stat(s.sensors, 'Sensors')}
            {stat(s.ecallDevices, 'E-Call devices')}
            {stat(s.commonAreaSensors, 'Common area sensors')}
            {stat(s.edge, 'Edge units')}
          </div>
          <div className="mt-2.5 text-[12px] text-[#6B7380]">
            Floor plans · <b className="text-teton-ink">{withPlans} of {total}</b> {total === 1 ? 'community' : 'communities'}
            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-[#ECE8DF]">
              <i className="block h-full rounded-full bg-[#2f9e62] transition-[width] duration-300 motion-reduce:transition-none" style={{ width: `${total ? Math.round((withPlans / total) * 100) : 0}%` }} />
            </div>
          </div>
          {approval && !approval.stale ? (
            <div className="mt-2.5 flex items-center gap-2.5 rounded-xl border border-[#BFE3CC] bg-[#F2FAF5] px-2.5 py-2 text-[12px] text-[#23774A]">
              <span className="grid h-7 w-7 flex-none place-items-center rounded-full bg-[#2f9e62] text-[13px] font-extrabold text-white" aria-hidden="true">✓</span>
              <div>
                <b className="block text-[12.5px] text-[#1d5f3b]">Approved by {approval.approvedBy} · {shortDate(approval.approvedAt)}</b>
                The proposal’s counts match this scope.
              </div>
            </div>
          ) : (
            <div className="mt-2.5 flex items-center gap-2.5 rounded-xl border-[1.5px] border-dashed border-[#E2A23B] bg-[#FFFAEE] px-2.5 py-2 text-[12px] text-[#7A4B00]">
              <span className="grid h-7 w-7 flex-none place-items-center rounded-full border-[1.5px] border-dashed border-[#E2A23B] bg-white text-[13px] font-extrabold text-[#C27A12]" aria-hidden="true">?</span>
              <div className="min-w-0 flex-1">
                <b className="block text-[12.5px] text-[#5c3a00]">Scope not certified</b>
                {approval?.stale ? 'Counts changed after it was approved.' : 'The scope hasn’t been approved yet.'}
              </div>
              {canApprove && (
                <button type="button" onClick={onApprove} className="flex-none rounded-lg bg-teton-ink px-2.5 py-1.5 text-[11.5px] font-semibold text-white">
                  {approval ? 'Re-approve' : 'Approve'}
                </button>
              )}
            </div>
          )}
        </>
      )}
      </CardBody>
    </section>
  );
}

/** The thin stage row: the five steps, the current one's status, and the next step. */
/** What to do next at this stage, with the button that does it (shared by the stage pill). */
function stageNext(st: StageData, onApprove: () => void, openAgreement: () => void): { text: string; button?: { label: string; on: () => void } } | null {
  const v = st.view;
  const cur = v.stages[v.current];
  const sc = st.detail.scoping;
  const ag = st.detail.agreement;
  if (v.won) return { text: 'Deal won' };
  if (cur?.id === 'quote') return { text: 'scope the floor plans', button: { label: 'Floor plans', on: () => openPanel('floor-plans') } };
  if (cur?.id === 'scoping') {
    const verb = sc.approval?.stale ? 're-approve the scope' : 'approve the scope';
    if (sc.plans === 0 && !sc.approval) return { text: 'scope the floor plans', button: { label: 'Floor plans', on: () => openPanel('floor-plans') } };
    return st.caps.approveScope ? { text: verb, button: { label: sc.approval?.stale ? 'Re-approve scope' : 'Approve scope', on: onApprove } } : { text: `${verb} (Deal Desk)` };
  }
  if (cur?.id === 'proposal') return st.detail.proposal.sentAt ? { text: 'wait for the agreement request', button: { label: 'Agreement', on: openAgreement } } : { text: 'share the proposal', button: { label: 'Share…', on: openShare } };
  if (cur?.id === 'agreement') return ag.turn === 'prospect' ? { text: 'with the prospect', button: { label: 'Agreement', on: openAgreement } } : { text: 'review the agreement', button: { label: 'Open agreement', on: openAgreement } };
  return null;
}

/**
 * The deal's stage as a compact pill (dots, stage, how long) with the next step beside it.
 * The pill opens the stage details, which the page shows under the header (open / onToggle).
 */
export function StagePill({ st, open, onToggle, onApprove, openAgreement }: { st: StageData | null; open: boolean; onToggle: () => void; onApprove: () => void; openAgreement: () => void }) {
  if (!st) return <div className="h-[30px] w-[260px] max-w-full animate-pulse rounded-full border border-[#ECE8DF] bg-white motion-reduce:animate-none" />;
  const v = st.view;
  const cur = v.stages[v.current];
  const sc = st.detail.scoping;
  const ag = st.detail.agreement;
  const days = daysSince(cur?.at);
  const sub =
    cur?.id === 'scoping'
      ? sc.approval ? (sc.approval.stale ? 'Re-approve scope' : 'Scope approved') : sc.plans > 0 ? 'Scoping' : null
      : cur?.id === 'agreement' && ag.turn ? TURN_LABEL[ag.turn] : null;
  const next = stageNext(st, onApprove, openAgreement);
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5 text-[13px]">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        aria-controls="deal-stage-details"
        title={open ? 'Hide the stage details' : 'Stage details'}
        className="flex max-w-full min-w-0 items-center gap-2 rounded-full border border-[#ECE8DF] bg-white py-1 pl-2.5 pr-2.5 hover:border-[#D5D1C7] max-sm:min-h-[36px]"
      >
        <ol className="flex flex-none items-center gap-[3px]" aria-label={`Stage ${v.current + 1} of ${v.stages.length}`}>
          {v.stages.map((s, i) => {
            const done = s.state === 'done' || (v.won && i <= v.current);
            const now = s.state === 'now' && !v.won;
            return (
              <li
                key={s.id}
                title={s.label}
                aria-current={now ? 'step' : undefined}
                className={`h-[7px] rounded-full ${now ? 'w-[18px] bg-teton-ink' : 'w-[7px]'} ${done ? 'bg-[#2f9e62]' : now ? '' : s.state === 'skipped' ? 'border border-dashed border-[#C9C4B8]' : 'bg-[#DCD8CF]'}`}
              />
            );
          })}
        </ol>
        <span className="truncate font-semibold text-teton-ink">{v.won ? 'Won' : cur?.label}</span>
        {!v.won && sub && <span className={`${pill} bg-[#E9F0FC] text-[#2F78C8]`}>{sub}</span>}
        {!v.won && days != null && <span className="whitespace-nowrap text-[#8A919C]">{days === 0 ? 'today' : `${days} day${days === 1 ? '' : 's'}`}</span>}
        <span className={`text-[10px] text-[#8A919C] transition-transform duration-200 motion-reduce:transition-none ${open ? 'rotate-180' : ''}`} aria-hidden="true">▾</span>
      </button>
      {next && (
        <span className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1">
          <span className="text-[#7A4B00]">
            {v.won ? <b className="text-[#23774A]">🎉 Deal won</b> : <>{next.button ? '⚠ ' : ''}<b>Next:</b> {next.text}</>}
          </span>
          {next.button && (
            <button type="button" onClick={next.button.on} className="whitespace-nowrap font-semibold text-[#2F78C8] hover:underline max-sm:py-1.5">
              {next.button.label} →
            </button>
          )}
        </span>
      )}
    </div>
  );
}

export function DealHeaderCards({ quoteId, name, draft, book, stage, canApprove, onApprove, onPricing }: { quoteId: number; name: string; draft: QuoteDraft; book: PriceBook; stage: StageData | null; canApprove: boolean; onApprove: () => void; onPricing: () => void }) {
  // Not remembered: every visit starts with the cards open on a desktop, and all closed on a phone.
  const [open, setOpen] = useState(true);
  const [phone, setPhone] = useState(false);
  const [ready, setReady] = useState(false);
  const [phoneOpen, setPhoneOpen] = useState<CardId[]>([]);
  useLayoutEffect(() => {
    const mq = window.matchMedia('(max-width: 767px)');
    const on = () => setPhone(mq.matches);
    on();
    setReady(true);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  const ctx = useMemo(
    () => ({
      phone,
      isOpen: (id: CardId) => (phone ? phoneOpen.includes(id) : open),
      toggle: (id: CardId) => (phone ? setPhoneOpen((xs) => (xs.includes(id) ? xs.filter((x) => x !== id) : [...xs, id])) : setOpen((o) => !o)),
    }),
    [phone, phoneOpen, open],
  );
  // Picking an input tab closes the cards, to give the inputs room.
  useEffect(() => {
    const close = () => (setOpen(false), setPhoneOpen([]));
    window.addEventListener(DEAL_TAB_PICKED, close);
    return () => window.removeEventListener(DEAL_TAB_PICKED, close);
  }, []);
  return (
    <CardsOpen.Provider value={ctx}>
    <div data-ready={ready ? '' : undefined} style={{ '--hc-body': `${CARD_BODY_PX}px` } as React.CSSProperties} className="group/hc grid gap-3 md:grid-cols-2 xl:grid-cols-[minmax(0,3fr)_minmax(0,6fr)_minmax(0,3.1fr)] md:[&>section:nth-child(2)]:order-3 md:[&>section:nth-child(2)]:col-span-2 xl:[&>section:nth-child(2)]:order-none xl:[&>section:nth-child(2)]:col-span-1">
      <DealDetailsCard quoteId={quoteId} name={name} />
      <ProductsCard draft={draft} book={book} onPricing={onPricing} />
      <ScopeCard draft={draft} stage={stage} canApprove={canApprove} onApprove={onApprove} />
    </div>
    </CardsOpen.Provider>
  );
}

/** The HubSpot wordmark (public/HubSpot-Logo.png), cropped to the letters: the file has wide empty margins. */
function HubSpotLogo() {
  return (
    <span className="relative block h-[15px] w-[53px] overflow-hidden">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/HubSpot-Logo.png" alt="HubSpot" className="absolute left-[-2.4px] top-[-8.4px] h-[32.5px] w-auto max-w-none" />
    </span>
  );
}
