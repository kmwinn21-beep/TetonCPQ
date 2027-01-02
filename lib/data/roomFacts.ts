/**
 * What a website room's deal-aware sections show, from the deal itself: the shared proposal's totals and products,
 * where the agreement stands, the customer's people, the plan's check-offs, and (for the rep) who saw each section.
 * Only what a section on the room needs is read, and the proposal only for people who may see it.
 */
import type { Client } from '@libsql/client';
import { getVersion, getVersionLines, loadPriceBook } from './quotes';
import { dealMoney } from './markets';
import { agreementPeople, agreementSummary, prospectAccess } from './agreementDocs';
import { headerFigures } from '@/lib/quote/headerFigures';
import { buildPriceLines, lineTotal, type PriceLine } from '@/lib/pricing/lines';
import { toModelInputs } from '@/lib/quote/toModelInputs';
import { displayName } from '@/lib/proposal/names';
import { formatMoney, moneyOf, type MoneyFormat } from '@/lib/money';
import { SKU, type PriceBook } from '@/lib/pricing/catalog';
import type { QuoteDraft } from '@/lib/quote/draft';
import type { ImplementationFacts, PriceCardFact, PricingFacts, ProposalFacts, RoomFacts, RoomSection, SummaryFacts } from '@/lib/resources/site';
import { cardName } from '@/lib/proposal/names';
import { computeCapex, grossBaseRows, grossSensorRow } from '@/lib/pricing/capex';
import { bedParts } from '@/lib/proposal/offer';
import { roomCardOf } from '@/lib/pricing/roomCard';
import { runModel } from '@/lib/model';
import { pilotPlan } from '@/lib/quote/pilotGoLives';
import { normalizePlan, scheduleFor } from '@/lib/quote/implementationPlan';
import { allocationTable } from '@/lib/quote/resources';

const httpError = (message: string, status = 400) => Object.assign(new Error(message), { status });
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;

/** The proposal at a glance: headline tiles and its products (after the pilot), in the deal's money. */
export function proposalFacts(draft: QuoteDraft, book: PriceBook, lines: PriceLine[], money: MoneyFormat, versionNo: number): ProposalFacts {
  const f = headerFigures(draft, book);
  const $ = (n: number) => formatMoney(money, n);
  const tiles: ProposalFacts['tiles'] = [];
  const split = oneTimeSplit(lines, f.pilot?.months ?? 0);
  if (f.pilot) {
    // With a pilot, what it costs leads: its monthly fee over its length, and anything billed once during it.
    const total = f.pilot.total + split.pilot;
    tiles.push({
      label: 'Total pilot costs',
      value: $(Math.max(0, total)),
      sub: `${f.pilot.months}-month pilot`,
      foot: [
        { label: 'Monthly', value: $(f.pilot.months > 0 ? f.pilot.total / f.pilot.months : 0) },
        { label: 'One-Time', value: $(split.pilot) },
      ],
      main: true,
    });
  } else if (f.type === 'opex') tiles.push({ label: 'Total contract value', value: $(f.total), sub: `Over ${plural(f.termMonths, 'month')}`, main: true });
  else tiles.push({ label: 'Total', value: $(f.total), sub: 'Equipment and services', main: true });
  if (f.recurringMonthly > 0)
    tiles.push({
      label: f.type === 'capex' ? (f.pilot ? 'Monthly service (post-pilot)' : 'Monthly service') : f.pilot ? 'Monthly recurring (post-pilot)' : 'Monthly recurring',
      value: $(f.recurringMonthly),
      foot: [{ label: 'annual recurring', value: $(f.recurringMonthly * 12), after: true }],
    });
  if (f.oneTime > 0) {
    // Install and hardware add up to the card's total (hardware: everything billed once that isn't installation).
    const install = Math.min(f.oneTime, split.install);
    const equip = f.oneTime - install;
    tiles.push({
      label: 'One-time',
      value: $(f.oneTime),
      sub: equip > 0.005 && install > 0.005 ? 'Installation and hardware' : equip > 0.005 ? 'Hardware' : 'Installation',
      foot: [...(install > 0.005 ? [{ label: 'Install:', value: $(install) }] : []), ...(equip > 0.005 ? [{ label: 'Equip:', value: $(equip) }] : [])],
    });
  }

  let pilot: ProposalFacts['pilot'] = null;
  if (f.pilot) {
    const m = f.pilot.months;
    pilot = {
      months: m,
      communities: draft.communities.filter((c) => c.pilot).length,
      beds: f.pilot.beds,
      rate: f.pilot.rate > 0 ? $(f.pilot.rate) : null,
      monthly: f.pilot.total > 0 && m > 0 ? $(f.pilot.total / m) : null,
      total: $(Math.max(0, f.pilot.total)),
      then: f.recurringMonthly > 0 ? $(f.recurringMonthly) : null,
      thenFrom: m + 1,
      lines: pilotRows(draft, book, lines, money),
    };
  }

  return { tiles, lines: productRows(draft, book, lines, money), pilot, versionNo, summary: summaryFacts(draft, book, lines, money, f, tiles) };
}

/** What the Proposal summary's elements show: every total, the lines by community, and both ways to pay. */
export function summaryFacts(draft: QuoteDraft, book: PriceBook, lines: PriceLine[], money: MoneyFormat, f: ReturnType<typeof headerFigures>, tiles: ProposalFacts['tiles']): SummaryFacts {
  const $ = (n: number) => formatMoney(money, n);
  const metrics: SummaryFacts['metrics'] = {};
  const footOf = (t: ProposalFacts['tiles'][number] | undefined) => [t?.sub, ...(t?.foot ?? []).map((x) => (x.after ? `${x.value} ${x.label}` : `${x.label} ${x.value}`))].filter(Boolean).join(' · ');
  const tile = (label: string) => tiles.find((t) => t.label === label);
  const months = f.pilot?.months ?? 0;
  if (f.pilot) {
    const t = tiles[0];
    metrics.pilot = { label: t.label, value: t.value, sub: footOf(t) };
  }
  if (f.recurringMonthly > 0) {
    const t = tiles.find((x) => !x.main && x.label !== 'One-time');
    metrics.monthly = { label: t?.label ?? 'Monthly recurring', value: $(f.recurringMonthly), sub: footOf(t) };
    metrics.annual = { label: 'Annual recurring', value: $(f.recurringMonthly * 12), sub: `12 × ${$(f.recurringMonthly)}` };
  }
  if (f.oneTime > 0) {
    const t = tile('One-time');
    // Install and hardware both: each; one of them: its name.
    const parts = t?.foot ?? [];
    metrics.onetime = { label: 'One-time costs', value: $(f.oneTime), sub: parts.length > 1 ? parts.map((x) => `${x.label.replace(/:$/, '')} ${x.value}`).join(' · ') : t?.sub ?? '' };
  }
  // The first 12 months of the cash flow: what's billed once in them, and each monthly line's months in them.
  let once12 = 0;
  let rec12 = 0;
  for (const l of lines) {
    if (l.billing === 'one_time') {
      if (l.startMonth <= 12) once12 += l.qty * l.unitNet;
    } else {
      const end = l.startMonth + (l.termMonths ?? 0) - 1;
      const m = Math.max(0, Math.min(12, end) - Math.max(1, l.startMonth) + 1);
      rec12 += m * l.qty * l.unitNet;
    }
  }
  if (once12 + rec12 > 0) metrics.firstyear = { label: 'First-year total', value: $(Math.max(0, once12 + rec12)), sub: `Recurring ${$(Math.max(0, rec12))} + one-time ${$(Math.max(0, once12))}` };
  metrics.contract = f.type === 'opex' ? { label: 'Total contract value', value: $(f.total), sub: `Over ${plural(f.termMonths, 'month')}` } : { label: 'Total', value: $(f.total), sub: 'Equipment and services' };
  // Per bed: the monitoring platform's rate once every community is live, against its list price.
  const kept = lines.filter((l) => !l.pilot && l.phase !== 'pilot' && !l.concessionCode && l.unitNet >= 0 && l.qty > 0);
  const latest = new Map<string, PriceLine>();
  for (const l of kept.filter((x) => x.billing === 'monthly')) {
    const k = `${l.communityPosition}|${l.sku}`;
    const cur = latest.get(k);
    if (!cur || l.startMonth > cur.startMonth) latest.set(k, l);
  }
  const beds = [...latest.values()].filter((l) => l.sku === SKU.platform);
  const bedQty = beds.reduce((s, l) => s + l.qty, 0);
  if (bedQty > 0) {
    const rate = beds.reduce((s, l) => s + l.qty * l.unitNet, 0) / bedQty;
    const list = Math.max(...beds.map((l) => l.unitList));
    const off = list > rate + 0.005 ? Math.round((1 - rate / list) * 100) : 0;
    metrics.perbed = { label: 'Per bed, per month', value: $(rate), sub: off > 0 ? `List ${$(list)} · ${off}% off` : `${bedQty.toLocaleString()} beds` };
  }
  // Rows: each community's latest rate of each recurring product, and its one-time charges, by product.
  const by = new Map<string, { community: string; name: string; card: string; qty: number; unit: number; monthly: number; oneTime: number }>();
  const row = (l: PriceLine) => {
    const k = `${l.communityPosition}|${l.sku}`;
    const fallback = book[l.sku]?.displayName || book[l.sku]?.name || l.description;
    const r = by.get(k) ?? { community: l.communityName, name: displayName(draft, l.sku, fallback), card: cardName(draft, l.sku, book[l.sku]?.cardName || book[l.sku]?.name || l.description), qty: 0, unit: l.unitNet, monthly: 0, oneTime: 0 };
    by.set(k, r);
    return r;
  };
  for (const l of latest.values()) {
    const r = row(l);
    r.qty += l.qty;
    r.monthly += l.qty * l.unitNet;
    r.unit = l.unitNet;
  }
  for (const l of kept.filter((x) => x.billing === 'one_time')) {
    const r = row(l);
    if (!r.monthly) {
      r.qty += l.qty;
      r.unit = l.unitNet;
    }
    r.oneTime += l.qty * l.unitNet;
  }
  const totals = { monthly: $([...by.values()].reduce((a, r) => a + r.monthly, 0)), oneTime: $([...by.values()].reduce((a, r) => a + r.oneTime, 0)) };
  const rows = [...by.values()].map((r) => ({ community: r.community, name: r.name, card: r.card, qty: r.qty, unit: $(r.unit), monthly: r.monthly ? $(r.monthly) : null, oneTime: r.oneTime ? $(r.oneTime) : null }));
  // Both ways to pay: only where the proposal offers both.
  let compare: SummaryFacts['compare'] = null;
  if (draft.presentation === 'both') {
    try {
      const o = f.type === 'opex' ? f : headerFigures({ ...draft, presentation: 'opex' }, book);
      const c = headerFigures({ ...draft, presentation: 'capex' }, book);
      if (o.recurringMonthly > 0 && c.oneTime > 0)
        compare = {
          opex: { value: `${$(o.recurringMonthly)} / month`, sub: o.oneTime > 0 ? `Plus ${$(o.oneTime)} one-time` : 'No hardware to buy' },
          capex: { value: `${$(c.oneTime)} once`, sub: c.recurringMonthly > 0 ? `Then ${$(c.recurringMonthly)} / month for software and support` : 'Equipment and services' },
          pick: 'opex',
        };
    } catch {
      compare = null;
    }
  }
  const pilotMonthly = f.pilot && months > 0 ? f.pilot.total / months : 0;
  return { money, metrics, rows, totals, nums: { monthly: f.recurringMonthly, oneTime: f.oneTime, pilotMonths: months, pilotMonthly }, compare };
}

const INSTALL_SKUS = new Set<string>([SKU.install, SKU.commonAreaSetup]);
/** Billed once: the installation part (installation and setup, less their credits), and what's billed during the pilot. */
export function oneTimeSplit(lines: PriceLine[], pilotMonths: number): { install: number; pilot: number } {
  const once = lines.filter((l) => l.billing === 'one_time');
  return {
    install: Math.max(0, once.filter((l) => INSTALL_SKUS.has(l.sku)).reduce((s, l) => s + lineTotal(l), 0)),
    pilot: Math.max(0, once.filter((l) => pilotMonths > 0 && l.startMonth <= pilotMonths).reduce((s, l) => s + lineTotal(l), 0)),
  };
}

/** What's in the pilot, community by community: each product's pilot units and monthly fee (less pilot credits). */
export function pilotRows(draft: Pick<QuoteDraft, 'names'>, book: PriceBook, lines: PriceLine[], money: MoneyFormat): NonNullable<ProposalFacts['pilot']>['lines'] {
  const by = new Map<string, { name: string; community: string; qty: number; monthly: number }>();
  // Saved lines don't keep the pilot flag: their description says it (as on the deal's header cards).
  const isPilot = (x: PriceLine) => x.pilot || x.phase === 'pilot' || (/\bpilot\b/i.test(x.description) && !/credit/i.test(x.description));
  for (const l of lines.filter((x) => isPilot(x) && x.billing === 'monthly' && x.phase !== 'conversion')) {
    const k = `${l.communityPosition}|${l.sku}`;
    const r = by.get(k) ?? { name: displayName(draft, l.sku, book[l.sku]?.displayName || book[l.sku]?.name || l.description), community: l.communityName, qty: 0, monthly: 0 };
    if (l.unitNet >= 0) r.qty += l.qty;
    r.monthly += l.qty * l.unitNet;
    by.set(k, r);
  }
  return [...by.values()].filter((r) => r.qty > 0).map((r) => ({ name: r.name, community: r.community, qty: r.qty, monthly: formatMoney(money, Math.max(0, r.monthly)) }));
}

/** The proposal's products after the pilot: each community's latest rate of each recurring product, and one-time charges, by product. */
export function productRows(draft: Pick<QuoteDraft, 'names'>, book: PriceBook, lines: PriceLine[], money: MoneyFormat): ProposalFacts['lines'] {
  const $ = (n: number) => formatMoney(money, n);
  const kept = lines.filter((l) => !l.pilot && l.phase !== 'pilot' && !l.concessionCode && l.unitNet >= 0 && l.qty > 0);
  const latest = new Map<string, PriceLine>();
  for (const l of kept.filter((x) => x.billing === 'monthly')) {
    const k = `${l.communityPosition}|${l.sku}`;
    const cur = latest.get(k);
    if (!cur || l.startMonth > cur.startMonth) latest.set(k, l);
  }
  const by = new Map<string, { name: string; qty: number; monthly: number; oneTime: number }>();
  const row = (l: PriceLine) => {
    const name = displayName(draft, l.sku, book[l.sku]?.displayName || book[l.sku]?.name || l.description);
    const r = by.get(l.sku) ?? { name, qty: 0, monthly: 0, oneTime: 0 };
    by.set(l.sku, r);
    return r;
  };
  for (const l of latest.values()) {
    const r = row(l);
    r.qty += l.qty;
    r.monthly += l.qty * l.unitNet;
  }
  for (const l of kept.filter((x) => x.billing === 'one_time')) {
    const r = row(l);
    if (!r.monthly) r.qty += l.qty;
    r.oneTime += l.qty * l.unitNet;
  }
  return [...by.values()].map((r) => ({ name: r.name, qty: r.qty, monthly: r.monthly ? $(r.monthly) : null, oneTime: r.oneTime ? $(r.oneTime) : null }));
}

const perOf = (book: PriceBook, sku: string): string => {
  const p = book[sku];
  if (p?.per && p.per !== 'flat') return p.per;
  return p?.pricingModel?.startsWith('per_bed') ? 'bed' : 'unit';
};

/**
 * The deal's unit prices, one card per price book item: the subscription's from its price lines (each community's
 * rate after the pilot; pilot lines and credits left out), the purchase's from the equipment pricing. Names are each
 * item's card name; wording from its Deal room card.
 */
export function pricingFacts(draft: QuoteDraft, book: PriceBook, lines: PriceLine[], money: MoneyFormat, versionNo: number): PricingFacts {
  const card = (sku: string, fallback: string, x: { rate: number; rateMax: number; per?: string; recurring: boolean; qty: number | null; list?: number | null }): PriceCardFact => {
    const p = book[sku];
    const per = x.per ?? perOf(book, sku);
    const t = roomCardOf(p, sku, per, x.recurring);
    const list = x.list !== undefined ? x.list : p && p.pricingModel !== 'multiplier' && p.list > 0 ? p.list : null;
    return { key: sku, name: cardName(draft, sku, p?.cardName || p?.name || fallback), rate: x.rate, rateMax: x.rateMax, list, per, recurring: x.recurring, qty: x.qty, eyebrow: t.eyebrow, note: t.note, desc: t.desc, groups: t.groups };
  };
  const opex: PriceCardFact[] = [];
  if (draft.presentation !== 'capex') {
    const kept = lines.filter((l) => !l.pilot && l.phase !== 'pilot' && !l.concessionCode && l.unitNet >= 0 && l.qty > 0);
    // Monthly: each community's latest rate (after any intro rate); once: every charge.
    const latest = new Map<string, PriceLine>();
    for (const l of kept.filter((x) => x.billing === 'monthly')) {
      const k = `${l.communityPosition}|${l.sku}`;
      const cur = latest.get(k);
      if (!cur || l.startMonth > cur.startMonth) latest.set(k, l);
    }
    const by = new Map<string, { sku: string; desc: string; recurring: boolean; min: number; max: number; list: number; qty: number }>();
    for (const l of [...latest.values(), ...kept.filter((x) => x.billing === 'one_time')]) {
      const r = by.get(l.sku) ?? { sku: l.sku, desc: l.description, recurring: l.billing === 'monthly', min: l.unitNet, max: l.unitNet, list: 0, qty: 0 };
      r.min = Math.min(r.min, l.unitNet);
      r.max = Math.max(r.max, l.unitNet);
      r.list = Math.max(r.list, l.unitList);
      r.qty += l.qty;
      by.set(l.sku, r);
    }
    for (const r of by.values()) opex.push(card(r.sku, r.desc, { rate: r.min, rateMax: r.max, recurring: r.recurring, qty: r.qty, list: r.list > 0 ? r.list : null }));
    // Recurring first, then one-time (each in the price lines' order).
    opex.sort((a, b) => Number(b.recurring) - Number(a.recurring));
  }
  const capex: PriceCardFact[] = [];
  if (draft.presentation === 'capex' || draft.presentation === 'both') {
    try {
      const c = computeCapex(draft);
      const ino = draft.commercial.ecall === 'inovonics';
      const upfront = c.softwareBilling === 'upfront';
      const parts = bedParts(draft);
      // The price before any pilot conversion credit: the highest per unit.
      for (const g of grossBaseRows(c)) {
        const sku = g.key === 'none' ? SKU.capexBase : g.key === 'ecallonly' ? (ino ? SKU.capexEcallInstallInovonics : SKU.capexEcallInstallBle) : g.key === 'inovonics' ? SKU.capexBaseInovonics : SKU.capexBaseBle;
        capex.push(card(sku, g.key === 'ecallonly' ? 'E-Call installation' : 'Base package', { rate: g.maxPer, rateMax: g.maxPer, per: g.key === 'ecallonly' ? 'bed' : 'room', recurring: false, qty: g.units }));
      }
      const sen = grossSensorRow(c);
      if (sen) capex.push(card(SKU.capexSensor, 'Additional sensors', { rate: sen.maxPer, rateMax: sen.maxPer, per: 'sensor', recurring: false, qty: sen.units }));
      const monBeds = parts.mon + parts.both;
      if (monBeds > 0) {
        const rate = upfront ? c.pricing.softwareUpfront ?? 480 : c.pricing.softwareRate;
        capex.unshift(card(upfront ? SKU.capexSoftwareUpfront : SKU.capexSoftware, 'Software & services', { rate, rateMax: rate, per: 'bed', recurring: !upfront, qty: monBeds }));
      }
      if (parts.ecall > 0) {
        const rate = upfront ? c.pricing.ecallSoftwareUpfront ?? 240 : c.pricing.ecallSoftware ?? 5;
        capex.push(card(upfront ? SKU.capexEcallSoftwareUpfront : SKU.capexEcallSoftware, 'E-Call software', { rate, rateMax: rate, per: 'bed', recurring: !upfront, qty: parts.ecall }));
      }
      for (const it of c.items ?? []) {
        if (capex.some((x) => x.key === it.sku) || it.qty <= 0) continue;
        capex.push(card(it.sku, it.name, { rate: it.perUnit, rateMax: it.perUnit, recurring: it.billing === 'monthly', qty: it.qty, list: it.list > 0 ? it.list : null }));
      }
    } catch {
      // No equipment pricing for this deal: the purchase side stays empty.
    }
  }
  return { opex, capex, money, versionNo };
}

/** A version's unit prices for List pricing (null: no version). */
export async function versionPricing(db: Client, dealId: number, versionId: number): Promise<PricingFacts | null> {
  const v = await getVersion(db, versionId);
  if (!v) return null;
  const draft = v.status === 'draft';
  const money = await dealMoney(db, dealId);
  const book = (await loadPriceBook(db, money.code)).book;
  let lines = draft || !v.outputs ? [] : await getVersionLines(db, v.id, v.inputs.communities.map((c) => c.name || 'Unnamed community'));
  if (!lines.length) lines = buildPriceLines(v.inputs, toModelInputs(v.inputs), book, undefined, moneyOf(money));
  return { ...pricingFacts(v.inputs, book, lines, money, v.versionNo), ...(draft ? { draft: true } : {}) };
}

/** A version's proposal facts (null: no figures saved). */
export async function versionProposal(db: Client, dealId: number, versionId: number): Promise<ProposalFacts | null> {
  const v = await getVersion(db, versionId);
  // A draft (the rep's work in progress) has no saved figures: it's priced from its inputs as they are now.
  const draft = v?.status === 'draft';
  if (!v || (!draft && !v.outputs)) return null;
  const money = await dealMoney(db, dealId);
  const book = (await loadPriceBook(db, money.code)).book;
  let lines = draft ? [] : await getVersionLines(db, v.id, v.inputs.communities.map((c) => c.name || 'Unnamed community'));
  if (!lines.length) lines = buildPriceLines(v.inputs, toModelInputs(v.inputs), book, undefined, moneyOf(money));
  return { ...proposalFacts(v.inputs, book, lines, money, v.versionNo), ...(draft ? { draft: true } : {}) };
}

/**
 * A version's implementation plan, as the Implementation plan section shows it: the stages scheduled back from the
 * first pilot go-live (the business case's dates), and the customer's hours by role and stage. With no go-live date
 * yet, the stages still show, on a timeline of Month 1, 2… (goLive null). Null: no version, or no stage has a length.
 */
export function implementationFacts(draft: QuoteDraft, versionNo: number, isDraft = false): ImplementationFacts | null {
  const plan = normalizePlan(draft.implementationPlan);
  let goLive: string | null = null;
  try {
    const inputs = toModelInputs(draft);
    const r = runModel(inputs);
    goLive = pilotPlan(draft, inputs.schedule.startDate ?? null, r.cashFlow.communities.map((c) => c.goLiveMonth))[0]?.goLive ?? null;
  } catch {
    goLive = pilotPlan(draft, null, [])[0]?.goLive ?? null;
  }
  // No date yet: any date lays the stages out; the section shows them as Month 1, 2….
  const sched = scheduleFor(goLive ?? '2030-01-07', plan);
  const stages = sched.stages.filter((s) => s.weeks > 0).map(({ id, name, description, weeks, start, end, fromWeek, toWeek }) => ({ id, name, description, weeks, start, end, fromWeek, toWeek }));
  if (!stages.length) return null;
  const t = allocationTable(draft.resources ?? [], plan);
  return {
    versionNo,
    ...(isDraft ? { draft: true } : {}),
    goLive,
    kickoff: goLive ? (stages.find((s) => s.id === 'kickoff')?.start ?? null) : null,
    stages,
    order: plan.order,
    resources: { stages: t.stages, rows: t.rows.map((r) => ({ role: r.role, description: r.description, hours: r.hours, total: r.total })), stageTotals: t.stageTotals, total: t.total },
  };
}

/** A version's implementation facts (null: none). */
export async function versionImplementation(db: Client, versionId: number): Promise<ImplementationFacts | null> {
  const v = await getVersion(db, versionId);
  return v ? implementationFacts(v.inputs, v.versionNo, v.status === 'draft') : null;
}

export interface FactsFor {
  dealId: number;
  /** The version whose proposal is shown (the link's), or null. */
  versionId: number | null;
  /** The proposal may be shown (the viewer may see it, and the link isn't room-only). */
  proposal: boolean;
  /** Teton's people, left out of the customer's. */
  teamEmails: ReadonlySet<string>;
  /** The rep's view: who saw each section. */
  seen?: boolean;
}

/** The facts the room's sections need. */
export async function roomFacts(db: Client, sections: RoomSection[], o: FactsFor): Promise<RoomFacts> {
  const has = (t: RoomSection['type']) => sections.some((s) => s.type === t);
  const plans = sections.filter((s) => s.type === 'plan').map((s) => s.id);
  // Each part only when a section needs it, all at once.
  const [proposal, agreement, people, checks, seen, implementation, pricing] = await Promise.all([
    has('proposal') && o.proposal && o.versionId ? versionProposal(db, o.dealId, o.versionId).catch(() => null) : null,
    has('agreement') ? agreementSummary(db, o.dealId) : null,
    has('people') ? agreementPeople(db, o.dealId) : [],
    plans.length ? db.execute({ sql: `SELECT section_id, step_id, done_by, done_at FROM room_plan_checks WHERE deal_id = ? AND section_id IN (${plans.map(() => '?').join(',')})`, args: [o.dealId, ...plans] }) : null,
    o.seen ? sectionSeen(db, o.dealId) : undefined,
    has('implementation') && o.versionId ? versionImplementation(db, o.versionId).catch(() => null) : null,
    // Unit prices are proposal figures: only for people who may see the proposal.
    has('pricing') && o.proposal && o.versionId ? versionPricing(db, o.dealId, o.versionId).catch(() => null) : null,
  ]);
  const out: RoomFacts = {
    proposal,
    agreement,
    people: people.filter((p) => p.name && !o.teamEmails.has(p.email)).map((p) => ({ name: p.name!, title: p.title, organization: p.organization, signs: p.signatory })),
    checks: {},
    ...(has('implementation') ? { implementation } : {}),
    ...(has('pricing') ? { pricing } : {}),
  };
  for (const x of checks?.rows ?? []) out.checks[`${x.section_id}:${x.step_id}`] = { by: String(x.done_by), at: String(x.done_at) };
  if (seen) out.seen = seen;
  return out;
}

/** Whether a prospect on a link may see its proposal's figures. */
export async function linkShowsProposal(db: Client, l: { dealId: number; content: string }, who: { email: string; team: boolean }): Promise<boolean> {
  // A Proposal summary in the room is the rep's choice to show its totals, even on a link that shares only the room
  // (no proposal tab). People whose proposal access is off still don't see it.
  return who.team || (await prospectAccess(db, l.dealId, who.email)).showProposal;
}

/** Who has seen each section: their names (else emails), most recent first. */
export async function sectionSeen(db: Client, dealId: number): Promise<Record<number, string[]>> {
  const r = await db.execute({
    sql: `SELECT v.section_id, v.email, (SELECT e.name FROM share_link_emails e JOIN share_links l ON l.id = e.link_id WHERE l.deal_id = v.deal_id AND lower(e.email) = v.email AND e.name IS NOT NULL LIMIT 1) AS name
          FROM room_section_views v WHERE v.deal_id = ? ORDER BY v.last_at DESC`,
    args: [dealId],
  });
  const out: Record<number, string[]> = {};
  for (const x of r.rows) (out[Number(x.section_id)] ??= []).push(x.name ? String(x.name) : String(x.email));
  return out;
}

/** A prospect had these sections in view. */
export async function markSectionsSeen(db: Client, dealId: number, email: string, ids: unknown): Promise<void> {
  const want = [...new Set((Array.isArray(ids) ? ids : []).map(Number).filter((n) => Number.isInteger(n) && n > 0))].slice(0, 60);
  if (!want.length) return;
  const ok = await db.execute({ sql: `SELECT id FROM room_sections WHERE deal_id = ? AND deleted_at IS NULL AND id IN (${want.map(() => '?').join(',')})`, args: [dealId, ...want] });
  const who = email.trim().toLowerCase();
  if (!ok.rows.length) return;
  await db.batch(
    ok.rows.map((x) => ({
      sql: `INSERT INTO room_section_views (section_id, deal_id, email) VALUES (?, ?, ?) ON CONFLICT (section_id, email) DO UPDATE SET last_at = datetime('now')`,
      args: [Number(x.id), dealId, who],
    })),
    'write',
  );
}

/** Checks a plan step off (or back on). by: the name shown beside it. */
export async function setPlanCheck(db: Client, dealId: number, sectionId: number, stepId: unknown, done: boolean, by: { name: string; email?: string | null; userId?: number | null }, opts: { /** A prospect checked it: tell the deal's owner. */ notify?: number | null } = {}): Promise<RoomFacts['checks']> {
  const s = await db.execute({ sql: "SELECT body FROM room_sections WHERE id = ? AND deal_id = ? AND type = 'plan' AND deleted_at IS NULL", args: [sectionId, dealId] });
  if (!s.rows.length) throw httpError('Plan not found', 404);
  const step = String(stepId ?? '');
  const phases = (JSON.parse(String(s.rows[0].body || '{}')) as { phases?: Array<{ steps?: Array<{ id?: string }> }> }).phases ?? [];
  if (!phases.some((p) => (p.steps ?? []).some((x) => x.id === step))) throw httpError('Step not found', 404);
  if (done) {
    const r = await db.execute({
      sql: `INSERT INTO room_plan_checks (section_id, step_id, deal_id, done_by, done_email, user_id) VALUES (?, ?, ?, ?, ?, ?)
            ON CONFLICT (section_id, step_id) DO NOTHING RETURNING rowid`,
      args: [sectionId, step, dealId, by.name.slice(0, 80), by.email?.toLowerCase() ?? null, by.userId ?? null],
    });
    if (opts.notify != null && r.rows.length)
      await db.execute({ sql: "INSERT OR IGNORE INTO user_notifications (user_id, deal_id, kind, task_id) VALUES (?, ?, 'prospect_plan', ?)", args: [opts.notify, dealId, Number(r.rows[0].rowid)] });
  } else await db.execute({ sql: 'DELETE FROM room_plan_checks WHERE section_id = ? AND step_id = ?', args: [sectionId, step] });
  const r = await db.execute({ sql: 'SELECT step_id, done_by, done_at FROM room_plan_checks WHERE section_id = ?', args: [sectionId] });
  return Object.fromEntries(r.rows.map((x) => [`${sectionId}:${x.step_id}`, { by: String(x.done_by), at: String(x.done_at) }]));
}

