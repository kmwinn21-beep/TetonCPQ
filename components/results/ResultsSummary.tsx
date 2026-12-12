'use client';

/**
 * View Results, Summary tab: the numbers a rep says to the prospect, in the order they'd say them. Scope, what
 * they pay (the pilot, after the pilot, buying instead), the headline returns with a line on how to say each, the
 * communities, then the value, charts and implementation folded. Every headline number opens its formula (ƒ).
 */
import { useState } from 'react';
import { Collapse } from '@/components/form/fields';
import { count } from '@/lib/format';
import { useMoney } from '@/components/money';
import { lineTotal, type PriceLine } from '@/lib/pricing/lines';
import { SKU } from '@/lib/pricing/catalog';
import type { CapexResult } from '@/lib/pricing/capex';
import { monitors, type QuoteDraft } from '@/lib/quote/draft';
import { normalizeAllowance } from '@/lib/quote/roomTypes';
import { scopeByCommunity } from '@/lib/proposal/scopeByCommunity';

const sum = (xs: number[]) => xs.reduce((s, x) => s + x, 0);

/** A titled card that folds open (animated); closed by default. */
export function Fold({ title, sub, children, defaultOpen = false, id }: { title: React.ReactNode; sub?: React.ReactNode; children: React.ReactNode; defaultOpen?: boolean; id: string }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className="card !p-0 overflow-hidden">
      <button type="button" className="w-full flex flex-wrap items-center gap-x-2 gap-y-0.5 px-4 sm:px-5 py-3.5 text-left" aria-expanded={open} aria-controls={id} onClick={() => setOpen((o) => !o)}>
        <svg aria-hidden="true" viewBox="0 0 20 20" className={`h-4 w-4 shrink-0 text-teton-ui-gray transition-transform duration-300 motion-reduce:transition-none ${open ? 'rotate-90' : ''}`}><path d="M7 5l6 5-6 5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
        <span className="text-base font-semibold">{title}</span>
        {sub && <span className="ml-auto text-xs text-teton-ui-gray">{sub}</span>}
      </button>
      <Collapse open={open} id={id}>
        <div className="px-4 sm:px-5 pb-4">{children}</div>
      </Collapse>
    </section>
  );
}

/** The ƒ beside a number: opens its formula. */
export function Fx({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`How is ${label} calculated?`}
      title="How is this calculated?"
      className="ml-1.5 inline-flex h-[18px] w-[18px] items-center justify-center rounded-[5px] bg-[#F3F1EC] align-[1px] font-serif text-[11px] italic font-semibold text-[#8A9098] opacity-100 sm:opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity hover:text-teton-ink"
    >
      ƒ
    </button>
  );
}

function Row({ label, sub, value, tone, strong, onFx }: { label: React.ReactNode; sub?: React.ReactNode; value: React.ReactNode; tone?: 'credit' | 'muted' | 'warn'; strong?: boolean; onFx?: () => void }) {
  return (
    <div className={`group flex items-baseline justify-between gap-3 px-4 py-2 text-[13.5px] ${strong ? 'border-t-2 border-teton-ink font-semibold' : 'border-t border-[#F1EEE7]'}`}>
      <span className={strong ? 'text-teton-ink' : 'text-[#3A3F47]'}>
        {label}
        {sub && <small className="block text-[11.5px] font-normal text-teton-ui-gray">{sub}</small>}
      </span>
      <span className={`whitespace-nowrap text-right tabular-nums font-semibold ${tone === 'credit' ? 'text-[#2F8F5B] font-medium' : tone === 'muted' ? 'text-teton-ui-gray font-normal' : tone === 'warn' ? 'text-[#B23A26]' : ''}`}>
        {value}
        {onFx && <Fx onClick={onFx} label={typeof label === 'string' ? label : 'this'} />}
      </span>
    </div>
  );
}

function Block({ title, sub, children }: { title: string; sub?: string; children: React.ReactNode }) {
  return (
    <section className="card !p-0 overflow-hidden pb-1.5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 px-4 pt-3.5 pb-2">
        <h3 className="text-[15px] font-semibold">{title}</h3>
        {sub && <span className="text-xs text-teton-ui-gray">{sub}</span>}
      </div>
      {children}
    </section>
  );
}

export interface Headline {
  id: string;
  label: string;
  value: string;
  say: string;
  negative?: boolean;
  /** Leaders only: the figure in USD at the market's rate. */
  usd?: string;
}

interface Props {
  draft: QuoteDraft;
  lines: PriceLine[];
  inPilot: boolean[];
  pilotMonths: number;
  capex: Omit<CapexResult, 'trace'>;
  /** The deal's market sells equipment purchase (else no "Or buy it"). */
  purchase?: boolean;
  /** Subscription totals over the purchase's ownership period (to compare). */
  opexTotal: number;
  headlines: Headline[];
  secondary: Array<{ label: string; value: string }>;
  communities: Array<{ name: string; goLive: string; annualBenefit: number }>;
  caseName: string;
  show: (id: string) => void;
  folds: React.ReactNode;
}

export function ResultsSummary({ draft, lines, inPilot, pilotMonths, capex, opexTotal, headlines, secondary, communities, caseName, show, folds, purchase = true }: Props) {
  const money = useMoney();
  const exact = (n: number) => money(n, { cents: 'auto' });
  const scope = scopeByCommunity(draft);
  const t = scope.total;
  const ecallOn = draft.commercial.ecall !== 'none';
  const allowances = Array.from(new Set(draft.communities.filter((c) => monitors(c)).map((c) => Math.round(normalizeAllowance(c.sensorAllowancePct) * 1000) / 10)));
  const careMix = scope.careCols.map((c) => `${count(t.units[c.key] ?? 0)} ${c.label}`).join(' · ');

  // ---- What they pay ----
  const pilotPos = new Set(inPilot.map((p, i) => (p ? i : -1)).filter((i) => i >= 0));
  const atPilot = lines.filter((l) => pilotPos.has(l.communityPosition));
  const notPilot = lines.filter((l) => !pilotPos.has(l.communityPosition));
  const once = (ls: PriceLine[]) => ls.filter((l) => l.billing === 'one_time');
  const isCredit = (l: PriceLine) => l.unitNet < 0;
  const gross = (ls: PriceLine[], f: (l: PriceLine) => boolean) => once(ls).filter((l) => f(l) && !isCredit(l));
  const credit = (ls: PriceLine[], f: (l: PriceLine) => boolean) => -sum(once(ls).filter((l) => f(l) && isCredit(l)).map(lineTotal));
  const isInstall = (l: PriceLine) => l.sku === SKU.install;
  const isSensor = (l: PriceLine) => l.sku === SKU.sensor;
  const isOther = (l: PriceLine) => !isInstall(l) && !isSensor(l);
  const qty = (ls: PriceLine[]) => sum(ls.map((l) => l.qty));
  const per = (ls: PriceLine[]) => {
    const u = Array.from(new Set(ls.map((l) => l.unitNet)));
    return u.length === 1 ? exact(u[0]) : `${exact(Math.min(...u))}–${exact(Math.max(...u))}`;
  };
  const pct = (cr: number, g: number) => (g > 0 && cr > 0 ? `, less ${Math.round((cr / g) * 100)}% pilot credit` : '');
  const pInsG = gross(atPilot, isInstall);
  const pSenG = gross(atPilot, isSensor);
  const pOthG = gross(atPilot, isOther);
  const pInsT = sum(pInsG.map(lineTotal));
  const pSenT = sum(pSenG.map(lineTotal));
  const pOthT = sum(pOthG.map(lineTotal));
  const pInsC = credit(atPilot, isInstall);
  const pSenC = credit(atPilot, isSensor);
  const pOthC = credit(atPilot, isOther);
  const pilotFeeLines = atPilot.filter((l) => l.billing === 'monthly' && l.description.includes('pilot'));
  const pilotMonthly = sum(pilotFeeLines.map((l) => l.qty * l.unitNet));
  const pilotFees = sum(pilotFeeLines.map(lineTotal));
  const pilotBeds = qty(pilotFeeLines.filter((l) => l.sku === SKU.platform || l.sku === SKU.snf));
  const pilotTotal = pInsT - pInsC + pSenT - pSenC + pOthT - pOthC + pilotFees;

  const monthly = lines.filter((l) => l.billing === 'monthly' && !l.description.includes('pilot') && !l.description.includes('introductory'));
  const subLines = monthly.filter((l) => l.sku === SKU.platform);
  const snfLines = monthly.filter((l) => l.sku === SKU.snf && l.unitNet > 0);
  const ecLines = monthly.filter((l) => l.sku === SKU.ecallBle || l.sku === SKU.ecallInovonics);
  const otherMonthly = monthly.filter((l) => !subLines.includes(l) && !snfLines.includes(l) && !ecLines.includes(l));
  const intro = lines.filter((l) => l.billing === 'monthly' && l.description.includes('introductory'));
  const monthlyTotal = sum(monthly.map((l) => l.qty * l.unitNet));
  const goLiveOnce = sum(once(notPilot).map(lineTotal));
  const clawback = -sum(lines.filter((l) => l.concessionCode?.endsWith('_CLAWBACK')).map(lineTotal));
  const term = subLines[0]?.termMonths ?? monthly[0]?.termMonths ?? null;

  const years = capex.ownershipMonths / 12;
  const swMonthly = capex.softwareBilling === 'upfront' ? 0 : sum(capex.communities.map((c) => c.softwareMonthly));
  const vsSub = capex.ownershipTotal - opexTotal;
  const anyPilot = pilotPos.size > 0;

  return (
    <div className="space-y-4">
      {/* Scope */}
      <section className="card !p-0 overflow-hidden">
        <div className="flex flex-wrap items-baseline justify-between gap-2 px-4 pt-3.5">
          <h3 className="text-[15px] font-semibold">Scope</h3>
          <span className="text-xs text-teton-ui-gray">{draft.communities.length} {draft.communities.length === 1 ? 'community' : 'communities'}</span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-y-3 px-1 pt-2 pb-3.5 [&>div]:px-3 [&>div]:border-l [&>div]:border-[#F1EEE7] [&>div:first-child]:border-l-0">
          <div><b className="block text-xl font-semibold tabular-nums">{count(t.beds)}</b><span className="text-xs text-teton-ui-gray">Residents / beds</span>{careMix && <small className="block text-[11px] text-[#8A9098]">{careMix}</small>}</div>
          <div><b className="block text-xl font-semibold tabular-nums">{count(t.totalUnits)}</b><span className="text-xs text-teton-ui-gray">Rooms</span>{t.beds > t.totalUnits && <small className="block text-[11px] text-[#8A9098]">{count(t.beds - t.totalUnits)} residents share</small>}</div>
          {t.sensors && <div><b className="block text-xl font-semibold tabular-nums">{count(t.sensors.total)}</b><span className="text-xs text-teton-ui-gray">Sensors</span><small className="block text-[11px] text-[#8A9098]">{count(t.sensors.included)} incl. · {count(t.sensors.additional)} addl.{t.sensors.commonArea ? ` · ${count(t.sensors.commonArea)} CA` : ''}</small></div>}
          {t.edge != null && <div><b className="block text-xl font-semibold tabular-nums">{count(t.edge)}</b><span className="text-xs text-teton-ui-gray">Edge units</span><small className="block text-[11px] text-[#8A9098]">one per room</small></div>}
          {ecallOn && t.devices != null && <div><b className="block text-xl font-semibold tabular-nums">{count(t.devices)}</b><span className="text-xs text-teton-ui-gray">E-Call {draft.commercial.ecall === 'inovonics' ? 'pull-cords' : 'pendants'}</span></div>}
          {t.sensors && <div><b className="block text-xl font-semibold tabular-nums">{allowances.map((a) => `${a}%`).join(' / ')}</b><span className="text-xs text-teton-ui-gray">Allowance</span><small className="block text-[11px] text-[#8A9098]">for site conditions</small></div>}
        </div>
      </section>

      {/* What they pay */}
      <div className={`grid gap-4 ${purchase ? 'lg:grid-cols-[1.15fr_1fr_1fr]' : 'lg:grid-cols-2'}`}>
        {anyPilot ? (
          <Block title="The pilot" sub={`${pilotMonths} months · ${pilotPos.size} ${pilotPos.size === 1 ? 'community' : 'communities'}${pilotBeds ? ` · ${count(pilotBeds)} beds` : ''}`}>
            {pInsG.length > 0 && <Row label="Installation" sub={`${count(qty(pInsG))} × ${per(pInsG)}${pct(pInsC, pInsT)}`} value={money(pInsT - pInsC)} />}
            {pSenG.length > 0 && <Row label="Additional sensors" sub={`${count(qty(pSenG))} × ${per(pSenG)}${pct(pSenC, pSenT)}`} value={money(pSenT - pSenC)} />}
            {pOthG.length > 0 && <Row label="Other one-time" sub={`Setup, E-Call devices and items${pct(pOthC, pOthT)}`} value={money(pOthT - pOthC)} />}
            <Row label="Pilot fees" sub={`${money(pilotMonthly)} / mo × ${pilotMonths} months`} value={money(pilotFees)} />
            <Row label="Total pilot cost" value={money(pilotTotal)} strong />
          </Block>
        ) : (
          <Block title="Getting started" sub="No pilot">
            <Row label="One-time at go-live" sub="Installation, sensors and setup" value={money(goLiveOnce)} />
            <Row label="Total one-time" value={money(goLiveOnce)} strong />
          </Block>
        )}
        <Block title="After the pilot" sub={term ? `${term}-month term` : undefined}>
          {subLines.length > 0 && <Row label="Subscription" sub={`${count(qty(subLines))} beds × ${per(subLines)}`} value={`${money(sum(subLines.map((l) => l.qty * l.unitNet)))} / mo`} />}
          {snfLines.length > 0 && <Row label="Skilled nursing" sub={`${count(qty(snfLines))} beds × ${per(snfLines)}`} value={`${money(sum(snfLines.map((l) => l.qty * l.unitNet)))} / mo`} />}
          {ecLines.length > 0 && <Row label="E-Call" sub={`${count(qty(ecLines))} × ${per(ecLines)}`} value={`${money(sum(ecLines.map((l) => l.qty * l.unitNet)))} / mo`} />}
          {otherMonthly.length > 0 && <Row label="Other monthly" sub="Common areas, items" value={`${money(sum(otherMonthly.map((l) => l.qty * l.unitNet)))} / mo`} />}
          {intro.length > 0 && <Row label="Introductory rate first" sub={`${intro[0].termMonths ?? 0} months at ${per(intro)}`} value={`${money(sum(intro.map((l) => l.qty * l.unitNet)))} / mo`} tone="muted" />}
          <Row label="Monthly once in service" value={`${money(monthlyTotal)} / mo`} strong />
          {anyPilot && goLiveOnce > 0 && <Row label="One-time at other communities" sub="At their go-live" value={money(goLiveOnce)} />}
          {clawback > 0 && <Row label="Credits repaid if they don’t convert" sub="Clawback" value={money(clawback)} tone="credit" />}
        </Block>
        {purchase && (
          <Block title="Or buy it" sub={`${years}-year cost of ownership`}>
          <Row label="Equipment, one-time" sub={`${count(sum(capex.communities.flatMap((c) => (c.parts ?? []).filter((p) => p.monitoring).map((p) => p.beds))))} base packages + ${count(capex.sensors)} sensors`} value={money(capex.equipment)} />
          {capex.softwareBilling === 'upfront' ? (
            <Row label="Software & services, upfront" value={money(capex.software)} />
          ) : (
            <Row label="Software & services" sub={`${count(sum(capex.communities.map((c) => c.beds)))} beds`} value={`${money(swMonthly)} / mo`} />
          )}
          <Row label={`${years}-year cost of ownership`} value={money(capex.ownershipTotal)} strong />
          <Row label={`vs subscription over ${years} years`} value={`${vsSub > 0 ? '+' : vsSub < 0 ? '−' : ''}${money(Math.abs(vsSub))}`} tone={vsSub > 0 ? 'warn' : 'credit'} />
        </Block>
        )}
      </div>

      {/* Headline returns */}
      <section className="card !p-0 overflow-hidden">
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 [&>div]:border-[#F1EEE7] max-lg:[&>div]:border-t sm:max-lg:[&>div:nth-child(-n+2)]:border-t-0 max-sm:[&>div:first-child]:border-t-0 lg:[&>div]:border-l lg:[&>div:first-child]:border-l-0 sm:max-lg:[&>div:nth-child(even)]:border-l">
          {headlines.map((h) => (
            <div key={h.id} className="group px-4 py-4">
              <p className="text-xs font-medium text-teton-ui-gray">{h.label}<Fx onClick={() => show(h.id)} label={h.label} /></p>
              <p className={`text-[26px] font-semibold tracking-tight tabular-nums mt-0.5 ${h.negative ? 'inline-block bg-teton-red/30 rounded px-1' : ''}`}>{h.value}</p>
              <p className="text-[12.5px] text-[#3A3F47] mt-1 leading-snug">{h.say}</p>
              {h.usd && <p className="text-[11.5px] text-[#8A919C] mt-1 tabular-nums" title="Leaders only: reps and prospects never see a conversion">{h.usd}</p>}
            </div>
          ))}
        </div>
        <div className="flex flex-wrap border-t border-[#F1EEE7] [&>div]:flex-[1_1_180px] [&>div]:px-4 [&>div]:py-2.5 [&>div]:border-l [&>div]:border-[#F1EEE7] [&>div:first-child]:border-l-0">
          {secondary.map((s) => (
            <div key={s.label} className="text-[12.5px] text-teton-ui-gray">{s.label}<b className="block text-[15px] font-semibold text-teton-ink tabular-nums">{s.value}</b></div>
          ))}
        </div>
      </section>

      {/* By community */}
      <section className="card !p-0 overflow-hidden">
        <div className="flex flex-wrap items-baseline justify-between gap-2 px-4 pt-3.5 pb-1">
          <h3 className="text-[15px] font-semibold">By community</h3>
          <span className="text-xs text-teton-ui-gray">One-time after credits · monthly once in service · annual benefit ({caseName})</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-[13px] tabular-nums">
            <thead className="text-[11px] text-teton-ui-gray">
              <tr className="border-b border-[#ECE8DF]">
                {['Community', 'Beds', 'Go-live', 'Installation', 'Addl. sensors', 'One-time due', 'Monthly', 'Annual benefit'].map((h, i) => (
                  <th key={h} className={`font-semibold py-2 px-3 whitespace-nowrap ${i === 0 ? 'text-left pl-4' : 'text-right'} ${i === 7 ? 'pr-4' : ''}`}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {(() => {
                const rows = communities.map((c, i) => {
                  const ls = lines.filter((l) => l.communityPosition === i);
                  const ins = sum(once(ls).filter(isInstall).map(lineTotal));
                  const sen = sum(once(ls).filter(isSensor).map(lineTotal));
                  const all = sum(once(ls).map(lineTotal));
                  const mo = sum(ls.filter((l) => l.billing === 'monthly' && !l.description.includes('pilot') && !l.description.includes('introductory')).map((l) => l.qty * l.unitNet));
                  return { ...c, pilot: inPilot[i], beds: scope.rows.find((r) => r.id === draft.communities[i]?.id)?.beds ?? 0, ins, sen, all, mo };
                });
                const tot = { beds: sum(rows.map((r) => r.beds)), ins: sum(rows.map((r) => r.ins)), sen: sum(rows.map((r) => r.sen)), all: sum(rows.map((r) => r.all)), mo: sum(rows.map((r) => r.mo)), ab: sum(rows.map((r) => r.annualBenefit)) };
                return (
                  <>
                    {rows.map((r, i) => (
                      <tr key={i} className="border-t border-[#F1EEE7]">
                        <td className="py-2 px-3 pl-4 font-medium whitespace-nowrap">{r.name}{r.pilot && <span className="badge-green ml-2">pilot</span>}</td>
                        <td className="py-2 px-3 text-right">{count(r.beds)}</td>
                        <td className="py-2 px-3 text-right whitespace-nowrap">{r.goLive}</td>
                        <td className="py-2 px-3 text-right">{money(r.ins)}</td>
                        <td className="py-2 px-3 text-right">{money(r.sen)}</td>
                        <td className="py-2 px-3 text-right">{money(r.all)}</td>
                        <td className="py-2 px-3 text-right">{money(r.mo)}</td>
                        <td className="py-2 px-3 pr-4 text-right">{money(r.annualBenefit)}</td>
                      </tr>
                    ))}
                    {rows.length > 1 && (
                      <tr className="border-t-2 border-teton-ink font-semibold">
                        <td className="py-2 px-3 pl-4">Total</td>
                        <td className="py-2 px-3 text-right">{count(tot.beds)}</td>
                        <td />
                        <td className="py-2 px-3 text-right">{money(tot.ins)}</td>
                        <td className="py-2 px-3 text-right">{money(tot.sen)}</td>
                        <td className="py-2 px-3 text-right">{money(tot.all)}</td>
                        <td className="py-2 px-3 text-right">{money(tot.mo)}</td>
                        <td className="py-2 px-3 pr-4 text-right">{money(tot.ab)}</td>
                      </tr>
                    )}
                  </>
                );
              })()}
            </tbody>
          </table>
        </div>
      </section>

      {folds}
    </div>
  );
}
