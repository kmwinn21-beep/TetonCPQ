/**
 * Everything a proposal shows, worked out once from a saved version (inputs,
 * stored outputs, price lines), so every proposal format shows the same figures.
 */
import { pricedDraft } from '@/lib/pricing/lineup';
import { itemPrice, itemsOn } from '@/lib/pricing/items';
import { COUNT_LABEL } from '@/lib/pricing/catalog';
import type { StoredOutputs } from '@/lib/data/quotes';
import type { RoiCase } from '@/lib/model';
import { lineTotal, type PriceLine } from '@/lib/pricing/lines';
import { POLICY } from '@/lib/pricing/catalog';
import { capexFor } from '@/lib/quote/outputs';
import { hasEcall, installCreditNetOf, sensorCreditNetOf, placeOf, scopeOf, type QuoteDraft } from '@/lib/quote/draft';
import { toModelInputs } from '@/lib/quote/toModelInputs';
import { count, monthName, multiple, pct } from '@/lib/format';
import { longDate } from '@/components/implementation/ImplementationGantt';
import { pilotPlan } from '@/lib/quote/pilotGoLives';
import { allocationTable } from '@/lib/quote/resources';
import { computeFinish } from '@/lib/pricing/finish';
import { capexCashFlow } from '@/lib/pricing/capexCashFlow';
import { year1Figures } from '@/lib/quote/year1';
import { USD, type Money } from '@/lib/money';

export const CASE_LABEL: Record<RoiCase, string> = { stretch: 'Stretch', target: 'Target', base: 'Base', underperforming: 'Underperforming' };
const sum = (xs: number[]) => xs.reduce((s, x) => s + x, 0);

export function buildProposalData(draft: QuoteDraft, outputs: StoredOutputs, lines: PriceLine[], fmt: Money = USD) {
  // Prices as the deal is priced (items its line-up takes away are free).
  draft = pricedDraft(draft);
  const inputs = toModelInputs(draft);
  const start = inputs.schedule.startDate;
  const kp = outputs.kpis;
  const cf = outputs.cashFlow;
  const rc = outputs.roiCase;
  const sel = outputs.annual[rc].totals;
  const capex = capexFor(outputs, draft);
  const showOpex = draft.presentation !== 'capex';
  const showCapex = draft.presentation === 'capex' || draft.presentation === 'both';
  // Year 1 figures, payback and the waterfall follow the equipment purchase whenever the proposal shows it
  // (the same rule as the business case): equipment paid at install, then software & services monthly.
  const capexCf = draft.presentation !== 'opex' ? capexCashFlow(cf, capex) : null;
  const perUnit = year1Figures(draft, outputs);
  const capexAnnualCost = capex.ownershipMonths > 0 ? capex.ownershipTotal / (capex.ownershipMonths / 12) : 0;
  const year1 = capexCf
    ? { investment: capexCf.investment12, net: capexCf.net12, gross: capexCf.grossReturn12, payback: capexCf.discountedPaybackMonth, runRate: sel.annualRoi - capexAnnualCost, stabilizedReturn: capexAnnualCost > 0 ? sel.annualRoi / capexAnnualCost : 0, discountedNet: capexCf.discountedNet }
    : { investment: kp.totalInvestment12, net: kp.netBenefit12, gross: kp.grossReturnPerDollar12, payback: kp.discountedPaybackMonth, runRate: kp.runRateAnnualNetBenefit, stabilizedReturn: sel.annualRoi - kp.runRateAnnualNetBenefit > 0 ? sel.annualRoi / (sel.annualRoi - kp.runRateAnnualNetBenefit) : 0, discountedNet: cf.discountedNet };
  // Priced beds (beds with no product are left out; E-Call-only beds count).
  const ecallOn = draft.commercial.ecall !== 'none';
  const units = draft.communities.reduce((s, dc) => s + scopeOf(dc, ecallOn).priced, 0);
  const anyPilot = cf.communities.some((c) => c.inPilot);
  // The pilot phase ends when the last pilot site converts to the service term.
  const pilotEndMonth = anyPilot ? Math.max(...cf.communities.filter((c) => c.inPilot).map((c) => c.firstPostPilotMonth - 1)) : null;
  const term = POLICY.serviceTermMonths;
  // Any pilot credit (installation or additional sensors): the one-time figures are then after credits.
  const credit = Math.max(installCreditNetOf(draft.commercial), sensorCreditNetOf(draft.commercial));

  const oneTime = sum(lines.filter((l) => l.billing === 'one_time').map(lineTotal));
  const pilotMonthly = sum(lines.filter((l) => l.billing === 'monthly' && l.description.includes('pilot')).map((l) => l.qty * l.unitNet));
  const serviceMonthly = sum(
    lines.filter((l) => l.billing === 'monthly' && !l.description.includes('pilot') && !l.description.includes('introductory')).map((l) => l.qty * l.unitNet),
  );
  const termTotal = sum(lines.map(lineTotal));

  // One row per community: monthly once in service, pilot / intro monthly, one-time net of credits.
  const isPilotLine = (l: PriceLine) => l.billing === 'monthly' && l.description.includes('— pilot');
  const isIntroLine = (l: PriceLine) => l.billing === 'monthly' && l.description.includes('introductory');
  const perCommunity = draft.communities.map((dc, i) => {
    const ls = lines.filter((l) => l.communityPosition === i);
    const cc = cf.communities[i];
    const pilotLines = ls.filter(isPilotLine);
    const introLines = ls.filter(isIntroLine);
    // During the intro term, the intro platform and SNF lines replace the regular ones; other monthly lines (e-call) still apply.
    const introMonthly = introLines.length
      ? sum(introLines.map((l) => l.qty * l.unitNet)) + sum(ls.filter((l) => l.billing === 'monthly' && !isPilotLine(l) && !isIntroLine(l) && !l.description.startsWith('Teton subscription') && !l.description.startsWith('Skilled nursing beds')).map((l) => l.qty * l.unitNet))
      : null;
    const coverage = dc.coverage === 'full_facility' ? 'Full facility' : 'Resident rooms';
    const sc = scopeOf(dc, ecallOn);
    const hasEcall = sc.ecall > 0;
    return {
      key: dc.id,
      name: inputs.communities[i].name,
      pilot: cc.inPilot,
      // Under the name in the community tables: "Louisville, KY".
      detail: placeOf(dc),
      /** Coverage and E-Call, for places that describe the community's scope. */
      scope: [coverage, hasEcall ? 'E-Call' : null].filter(Boolean).join(' · '),
      units: sc.priced,
      // Care-type mix under the total, e.g. "AL 10 · MC 19" (zeros left out).
      mix: (
        [
          ['IL', sc.pricedByCare.il],
          ['AL', sc.pricedByCare.al],
          ['MC', sc.pricedByCare.mc],
          ['SNF', sc.pricedByCare.snf],
        ] as const
      )
        .filter(([, n]) => (Number(n) || 0) > 0)
        .map(([t, n]) => `${t} ${count(Number(n))}`)
        .join(' · '),
      goLive: monthName(start, cc.goLiveMonth),
      pilotUntil: cc.inPilot ? monthName(start, cc.firstPostPilotMonth - 1) : null,
      monthly: sum(ls.filter((l) => l.billing === 'monthly' && !isPilotLine(l) && !isIntroLine(l)).map((l) => l.qty * l.unitNet)),
      pilotMonthly: pilotLines.length ? sum(pilotLines.map((l) => l.qty * l.unitNet)) : null,
      introMonthly,
      introMonths: introLines[0]?.termMonths ?? 0,
      oneTime: sum(ls.filter((l) => l.billing === 'one_time').map(lineTotal)),
      credit: -sum(ls.filter((l) => l.concessionCode?.startsWith('INSTALL_CREDIT') || l.concessionCode?.startsWith('SENSOR_CREDIT')).map(lineTotal)),
    };
  });

  // Per-bed rates, stated once. List price shown only where the rate is discounted.
  const k = draft.commercial;
  const firstLine = (pred: (l: PriceLine) => boolean) => lines.find(pred);
  const listOf = (pred: (l: PriceLine) => boolean, mult = 1) => {
    const l = firstLine(pred);
    return l ? l.unitList / mult : null;
  };
  const anyFull = draft.communities.some((dc) => dc.coverage === 'full_facility');
  const platformList =
    listOf((l) => l.description === 'Teton subscription') ?? listOf((l) => l.description === 'Teton subscription, full-facility coverage', k.fullFacilityMultiplier);
  const installList =
    listOf((l) => l.description === 'Installation & implementation') ?? listOf((l) => l.description === 'Installation & implementation, full-facility coverage', k.fullFacilityMultiplier);
  const ecallList = listOf((l) => l.description.startsWith('E-Call (') );
  const money = (n: number) => fmt(n, { cents: !Number.isInteger(n) });
  const rateSummary: Array<{ key: string; label: string; value: string; list?: string }> = [
    { key: 'rate.subscription', label: 'Teton subscription', value: `${money(k.platformRate)}/bed/mo`, list: platformList != null && platformList > k.platformRate ? money(platformList) : undefined },
    ...(k.ecall !== 'none' && draft.communities.some((dc) => hasEcall(dc))
      ? [{ key: 'rate.ecall', label: `E-Call (${k.ecall === 'ble' ? 'Bluetooth' : 'Inovonics'})`, value: `${money(k.ecallRate)}/bed/mo`, list: ecallList != null && ecallList > k.ecallRate ? money(ecallList) : undefined }]
      : []),
    { key: 'rate.install', label: 'Installation', value: `${money(k.installRate)}/bed one-time`, list: installList != null && installList > k.installRate ? money(installList) : undefined },
    ...(anyFull ? [{ key: 'rate.fullFacility', label: 'Full-facility coverage', value: `${k.fullFacilityMultiplier}× subscription and install` }] : []),
    // Items priced from their own details, sold with the subscription.
    ...itemsOn(draft, 'subscription').map((it) => {
      const p = itemPrice(draft, it.sku, it.spec);
      const unit = COUNT_LABEL[it.spec.counted].replace(/^per /, '/').replace(/^one per /, '/').replace(/ \(.*\)$/, '');
      const when = it.spec.billing === 'monthly' ? '/mo' : it.spec.billing === 'years' ? ` every ${it.spec.everyYears ?? 1} years` : ' one-time';
      return { key: `rate.item.${it.sku}`, label: it.spec.name, value: `${money(p)}${unit}${when}`, list: it.spec.list > p ? money(it.spec.list) : undefined };
    }),
  ];

  // Values that can appear inside editable sentences. They render from the stored version and can't be retyped.
  const capRate = pct(inputs.valuation.capRate, 1);
  const costOfMoney = pct(inputs.cfo.annualDiscountRate, 1);
  const caseName = CASE_LABEL[rc];
  const pilotLength = `${inputs.schedule.pilotLengthMonths}-month`;
  const termLength = `${term}-month`;

  const outcomes: Array<{ key: string; value: string; label: string; v?: Record<string, string> }> = [
    { key: 'roi.outcome.realigned', value: count(sel.residentsRealigned), label: 'residents realigned to the right level of care' },
    { key: 'roi.outcome.falls', value: count(sel.costlyFallsPrevented), label: 'costly falls prevented' },
    { key: 'roi.outcome.noi', value: fmt(sel.annualNetNoiImpact, { compact: true }), label: 'annual net operating income impact' },
    { key: 'roi.outcome.valuation', value: fmt(sel.valuationImpact, { compact: true }), label: 'Asset Value Impact (one year @ {capRate} Cap)', v: { capRate } },
  ];

  // `fig` / `noteKey`: on an equipment purchase the figures (and their notes) are different numbers, so they get their own keys.
  const cx = !!capexCf;
  const cards: Array<{ key: string; label: string; value: string; note: string; v?: Record<string, string>; fig?: string; noteKey?: string }> = [
    cx
      ? capex.pilotFees
        ? { key: 'card.investment', label: 'Total Investment — Year 1', value: fmt(year1.investment), note: 'The one-time equipment purchase, paid at install. Pilot fees ({pilot}) and software & services ({software} a month) are counted in the net benefit.', v: { software: fmt(capex.softwareMonthly), pilot: fmt(capex.pilotFees) }, fig: 'bc.capex.investment.value', noteKey: 'card.investment.note.capexPilot' }
        : { key: 'card.investment', label: 'Total Investment — Year 1', value: fmt(year1.investment), note: 'The one-time equipment purchase, paid at install. Software & services ({software} a month) are counted in the net benefit.', v: { software: fmt(capex.softwareMonthly) }, fig: 'bc.capex.investment.value', noteKey: 'card.investment.note.capex' }
      : { key: 'card.investment', label: 'Total Investment — Year 1', value: fmt(year1.investment), note: 'Everything paid to Teton in the first 12 months: installation plus monthly subscription.' },
    { key: 'card.net', label: 'Net Benefit — Year 1', value: fmt(year1.net), note: 'How much better off your communities are in year one after paying for everything.', fig: cx ? 'bc.capex.net.value' : undefined },
    {
      key: 'card.gross',
      label: `Gross Return per ${fmt.one} Invested (Year 1)`,
      value: multiple(year1.gross),
      note: `Stabilized return per ${fmt.one} invested: {stabilized}, once every community is live and fully ramped.`,
      v: { stabilized: multiple(year1.stabilizedReturn, 1) },
      fig: cx ? 'bc.capex.gross.value' : undefined,
    },
    {
      key: 'card.payback',
      label: 'Discounted Payback',
      value: year1.payback ? `Month ${year1.payback}` : `Beyond month ${kp.horizonMonths}`,
      note: 'When the program has paid for itself and stays paid for, using your {costOfMoney} cost of money.',
      v: { costOfMoney },
      fig: cx ? 'bc.capex.payback.value' : undefined,
    },
    cx
      ? { key: 'card.runRate', label: 'Stabilized Annual Net Benefit', value: fmt(year1.runRate), note: 'The yearly value once every community is live and fully ramped, after the annual cost of Teton (four-year cost of ownership ÷ 4).', fig: 'bc.capex.runRate.value', noteKey: 'card.runRate.note.capex' }
      : { key: 'card.runRate', label: 'Stabilized Annual Net Benefit', value: fmt(year1.runRate), note: 'The yearly value once every community is live and fully ramped, after subscription fees.' },
    {
      key: 'card.perUnit',
      label: 'Net Benefit per Unit per Month',
      value: fmt(perUnit.perOccupiedUnitMonth),
      note: 'Per occupied apartment once fully ramped ({perUnit} per unit across all {units}).',
      v: { perUnit: fmt(perUnit.perUnitMonth), units: `${count(inputs.cfo.portfolioUnits)} units` },
      fig: cx ? 'bc.capex.perUnit.value' : undefined,
    },
  ];

  const benefits: Array<[string, string, string]> = [
    ['roi.benefit.care', 'Recaptured care revenue', fmt(sel.recapturedCareRevenue)],
    ['roi.benefit.falls', 'Fall cost avoidance', fmt(sel.fallCostAvoidance)],
    ['roi.benefit.los', 'Revenue from longer length of stay', fmt(sel.revenueFromLosIncrease)],
    ['roi.benefit.staffing', 'Night shift savings', fmt(sel.nightShiftSavings)],
    ['roi.benefit.moveIn', 'Move-in impact', fmt(sel.moveInImpact)],
    ['roi.benefit.tech', 'Tech replacement', fmt(sel.techReplacement)],
  ];

  const c = inputs.client;
  const assumptions: Array<[string, string, string]> = [
    ['assume.occupancy', 'Occupancy', pct(c.occupancy)],
    ['assume.rent', 'Average rent / resident / month', fmt(c.avgRent)],
    ['assume.care', 'Care revenue / resident / month', fmt(c.careRevenuePerResident)],
    ['assume.locUplift', 'Care revenue uplift per level-of-care step', `${fmt(c.locGapUpliftPerTierStep)} / month`],
    ['assume.falls', 'Falls per resident per year', String(c.fallsPerResidentYear)],
    ['assume.hospitalization', 'Falls leading to hospitalization', pct(c.pctFallsHospitalization)],
    ['assume.hospitalCost', 'Cost per hospitalization', fmt(c.costPerHospitalization)],
    ['assume.discharge', 'Falls leading to discharge', pct(c.pctFallsDischarge)],
    ['assume.los', 'Length-of-stay protected per avoided discharge', `${c.losIncreaseMonths} months`],
    ['assume.moveIns', 'Move-ins per month (share of occupied)', pct(c.moveInRatePerMonth)],
    ['assume.nightRatio', 'Night staffing ratio (residents per staff)', String(c.nightResidentToStaffRatio)],
    ['assume.wage', 'Night staff hourly wage', fmt(c.nightHourlyWage, { cents: true })],
    ['assume.discountRate', 'Your discount rate', pct(inputs.cfo.annualDiscountRate)],
    ['assume.benefitStart', 'Benefits start after go-live', `${inputs.schedule.roiStartDelayMonths} months, ramping over ${inputs.schedule.rampMonths}`],
  ];

  const ecallFreeInPilot = draft.commercial.ecall !== 'none' && draft.commercial.ecallPilotRate === 0;
  const nCommunities = inputs.communities.length;

  // Implementation plan for pilot sites (only shown when the deal has pilot communities).
  const pilots = pilotPlan(draft, start, cf.communities.map((c) => c.goLiveMonth));
  // The customer's estimated resource allocation (its own section, shown once a role is named).
  const hasResources = allocationTable(draft.resources ?? [], draft.implementationPlan).rows.length > 0;
  const pilotDates = pilots.map((g) => longDate(g.goLive));
  const pilotDatesText = pilotDates.length <= 1 ? pilotDates.join('') : `${pilotDates.slice(0, -1).join(', ')} and ${pilotDates[pilotDates.length - 1]}`;
  // "a Mar 1, 2027" / "an Apr 1, 2027" for one date; "Feb 1, 2027 and Mar 1, 2027" for several.
  const goLivePhrase = pilotDates.length === 1 ? `${/^(Apr|Aug|Oct)/.test(pilotDatesText) ? 'an' : 'a'} ${pilotDatesText}` : pilotDatesText;

  // Concealed installation finish: an optional add-on range, outside the equipment price and the ROI.
  const finish = computeFinish(draft);

  return { year1, perUnit, capexCf, finish, inputs, start, kp, cf, rc, sel, capex, showOpex, showCapex, units, anyPilot, pilotEndMonth, term, credit, oneTime, pilotMonthly, serviceMonthly, termTotal, perCommunity, k, anyFull, money, rateSummary, capRate, costOfMoney, caseName, pilotLength, termLength, outcomes, cards, benefits, assumptions, ecallFreeInPilot, nCommunities, pilots, hasResources, pilotDates, pilotDatesText, goLivePhrase };
}

export type ProposalData = ReturnType<typeof buildProposalData>;
