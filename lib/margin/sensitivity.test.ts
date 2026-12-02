import { describe, expect, it } from 'vitest';
import { priceBook } from '@/lib/pricing/catalog';
import { defaultDraft, newCommunity, type QuoteDraft } from '@/lib/quote/draft';
import { dealMargin, type Costs } from './dealMargin';
import { NO_WHAT_IF, PRESETS, changeCount, changeImpacts, cleanWhatIf, dealInputsFor, whatIfFromQuery, whatIfMargins, whatIfToQuery } from './sensitivity';

// Made-up round costs (the real ones live in the app's cost book, not in code).
const K: Costs = { computeUnit: 400, sensor: 100, freight: 10, installRoom: 300, installSensor: 100, survey: 2000, travel: 1000, cloud: 5, support: 5, hwReplaced: 0.1, signToInstall: 2, paymentTerms: 1, removal: 0.5, hwReusable: 0.5, targetInstallRoom: 200, targetInstallSensor: 50 };
const book = priceBook();
const draft = (pilot = true): QuoteDraft => {
  const d = defaultDraft('M SL', book, new Date(Date.UTC(2026, 10, 12)));
  d.communities = [
    { ...newCommunity(0), name: 'A', alBeds: 40, additionalSensors: 10, pilot },
    { ...newCommunity(1), name: 'B', alBeds: 20, pilot: false },
  ];
  d.schedule = { ...d.schedule, withPilot: pilot };
  return d;
};

describe('cost analysis sensitivity', () => {
  it('no changes gives the deal as it stands', () => {
    const d = draft();
    const base = dealMargin(d, book, K, 'subscription')!;
    const w = whatIfMargins(d, book, K, 'subscription', NO_WHAT_IF).all!;
    expect(w.total.margin).toBeCloseTo(base.total.margin, 6);
    expect(w.total.recoup).toBeCloseTo(base.total.recoup!, 6);
  });

  it('a cost change moves the cost side only', () => {
    const d = draft();
    const base = dealMargin(d, book, K, 'subscription')!;
    const w = whatIfMargins(d, book, K, 'subscription', { cost: { computeUnit: 500 }, deal: {} }).all!;
    expect(w.total.computeHw - base.total.computeHw).toBe(base.total.apts * 100);
    expect(w.total.revenue).toBeCloseTo(base.total.revenue, 6);
  });

  it('deal changes are priced by the engine: rate, install credit, term', () => {
    const d = draft();
    const base = dealMargin(d, book, K, 'subscription')!;
    const lower = whatIfMargins(d, book, K, 'subscription', { cost: {}, deal: { platformRate: d.commercial.platformRate - 5 } }).all!;
    expect(lower.total.recurringMonthly).toBeLessThan(base.total.recurringMonthly);
    const credit = whatIfMargins(d, book, K, 'subscription', { cost: {}, deal: { installCreditPct: 0.5 } }).all!;
    expect(credit.total.oneTime).toBeLessThan(base.total.oneTime);
    const longer = whatIfMargins(d, book, K, 'subscription', { cost: {}, deal: { termMonths: 48 } }).all!;
    expect(longer.total.revenue - base.total.revenue).toBeCloseTo(base.total.recurringMonthly * 12, 0);
  });

  it('keeps only real changes, ranks each change on its own, and round-trips through a URL', () => {
    const d = draft();
    const w = cleanWhatIf({ cost: { computeUnit: 400, sensor: 150 }, deal: { platformRate: d.commercial.platformRate, installCreditPct: 0.5 } }, K, d);
    expect(changeCount(w)).toBe(2);
    expect(Object.keys(w.cost)).toEqual(['sensor']);
    const base = dealMargin(d, book, K, 'subscription')!;
    const imp = changeImpacts(d, book, K, 'subscription', w, base);
    expect(imp.map((x) => x.side).sort()).toEqual(['cost', 'deal']);
    expect(imp.every((x) => (x.recoup ?? 0) > 0)).toBe(true);
    expect(whatIfFromQuery(new URLSearchParams(whatIfToQuery(w)))).toEqual(w);
  });

  it('pilot inputs and the credit preset only for a deal with a pilot', () => {
    expect(dealInputsFor(draft(false), 'subscription').some((x) => x.key === 'installCreditPct')).toBe(false);
    expect(dealInputsFor(draft(true), 'subscription').some((x) => x.key === 'installCreditPct')).toBe(true);
    const credit = PRESETS.find((p) => p.key === 'credit50')!;
    expect(credit.make(K, draft(false), 'subscription')).toBeNull();
    expect(PRESETS.find((p) => p.key === 'target')!.make(K, draft(), 'subscription')).toEqual({ cost: { installRoom: 200, installSensor: 50 }, deal: {} });
  });
});
