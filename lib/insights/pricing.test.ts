import { describe, expect, it } from 'vitest';
import { bandOf, pilotFindings, pilotReport, pilotTypeOf, pricingReport, quartersTo, type DealFact } from './pricing';

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 5, 15);
const at = (daysAgo: number) => new Date(NOW - daysAgo * DAY).toISOString().replace('T', ' ').slice(0, 19);

let id = 0;
function deal(p: Partial<DealFact>): DealFact {
  id++;
  return {
    dealId: id, quoteId: id, name: `Deal ${id}`, owner: 'Dana Lee', ownerId: 1, type: 'opex',
    createdAt: at(100), wonAt: null, lostAt: null, open: false,
    tcv: 100_000, arr: 30_000, oneTime: 10_000, beds: 100, rate: 90, rateList: 100, discount: 0.1,
    pilot: null, products: [], install: null, approvals: [], saves: [], ...p,
  };
}
const pilot = (type: 'free' | 'paid' | 'full', rate: number, beds = 20, months = 3) => ({ type, rate, beds, months, givenUp: Math.max(0, 90 - rate) * beds * months });

describe('pilot types and bands', () => {
  it('reads a pilot against the full rate', () => {
    expect(pilotTypeOf(null, 90)).toBe('none');
    expect(pilotTypeOf({ rate: 0 }, 90)).toBe('free');
    expect(pilotTypeOf({ rate: 45 }, 90)).toBe('paid');
    expect(pilotTypeOf({ rate: 90 }, 90)).toBe('full');
  });
  it('puts discounts in bands', () => {
    expect([0, 0.049, 0.05, 0.149, 0.15, 0.3].map(bandOf)).toEqual(['b0', 'b0', 'b5', 'b5', 'b15', 'b25']);
  });
  it('lists the last four quarters, oldest first', () => {
    expect(quartersTo(NOW).map((q) => q.label)).toEqual(['Q3 ’25', 'Q4 ’25', 'Q1 ’26', 'Q2 ’26']);
  });
});

describe('pricing report', () => {
  const deals = [
    deal({ wonAt: at(10), createdAt: at(60), tcv: 120_000, arr: 36_000, rate: 80, discount: 0.2, install: 'waived', saves: [at(20)], approvals: [at(20)] }),
    deal({ wonAt: at(30), createdAt: at(70), tcv: 80_000, arr: 24_000, rate: 100, discount: 0, install: 'full', saves: [at(40)] }),
    deal({ type: 'capex', wonAt: at(20), createdAt: at(120), tcv: 300_000, arr: 12_000, rate: null, rateList: null, discount: 0.05 }),
    deal({ lostAt: at(15), discount: 0.22 }),
    deal({ open: true, createdAt: at(5), discount: 0.08 }),
    // Signed the year before: the previous period.
    deal({ wonAt: at(400), tcv: 50_000 }),
  ];
  const r = pricingReport(deals, { period: 'year', type: null, owner: null }, NOW);

  it('averages contract value over the term, with ARR, by deal type', () => {
    expect(r.types.opex.signed).toBe(2);
    expect(r.types.opex.tcv.avg).toBe(100_000);
    expect(r.types.opex.arr.avg).toBe(30_000);
    expect(r.types.opex.prevTcv).toBe(50_000);
    expect(r.types.capex.tcv.avg).toBe(300_000);
    expect(r.types.opex.winRate).toBeCloseTo(2 / 3);
    expect(r.types.opex.daysToSign).toBe(45);
  });
  it('compares rates with list and counts approvals', () => {
    expect(r.rate.avg).toBe(90);
    expect(r.rate.list).toBe(100);
    expect(r.rates.floor).toBe(50);
    expect(r.approval).toEqual({ needed: 1, of: 2 });
    expect(r.install).toEqual({ waived: 1, credited: 0, full: 1 });
  });
  it('plots worked deals and win rate by discount band', () => {
    expect(r.scatter.map((x) => x.outcome).sort()).toEqual(['lost', 'open', 'won', 'won', 'won']);
    const b15 = r.bands.find((b) => b.key === 'b15')!;
    expect([b15.won, b15.lost]).toEqual([1, 1]);
  });
  it('filters by deal type and owner', () => {
    expect(pricingReport(deals, { period: 'year', type: 'capex', owner: null }, NOW).signed).toBe(1);
    expect(pricingReport(deals, { period: 'year', type: null, owner: 2 }, NOW).signed).toBe(0);
  });
});

describe('pilot report', () => {
  const deals = [
    deal({ wonAt: at(10), createdAt: at(40), pilot: pilot('free', 0) }),
    deal({ wonAt: at(12), createdAt: at(42), pilot: pilot('free', 0, 50) }),
    deal({ wonAt: at(20), createdAt: at(90), pilot: pilot('paid', 45) }),
    deal({ wonAt: at(25), createdAt: at(95), pilot: pilot('paid', 45, 20, 6) }),
    deal({ wonAt: at(30), createdAt: at(80) }),
    deal({ lostAt: at(30), pilot: pilot('free', 0) }),
    deal({ wonAt: at(400), pilot: pilot('paid', 45) }),
  ];
  const r = pilotReport(deals, { period: 'year', type: null, owner: null }, NOW);

  it('counts pilots, free share and value given up', () => {
    expect(r.signed).toBe(5);
    expect(r.withPilot).toBe(4);
    expect(r.free.share).toBe(0.5);
    expect(r.free.prevShare).toBe(0);
    expect(r.paidRate.avg).toBe(45);
    expect(r.paidRate.pctOfFull).toBe(0.5);
    expect(r.givenUp.free).toBe(90 * 20 * 3 + 90 * 50 * 3);
  });
  it('compares days to sign and win rate by type', () => {
    const t = Object.fromEntries(r.byType.map((x) => [x.key, x]));
    expect(t.free.days).toBe(30);
    expect(t.paid.days).toBe(70);
    expect(t.free.winRate).toBeCloseTo(2 / 3);
    expect(t.none.won).toBe(1);
    expect(r.size.medianShare).toBe(0.2);
  });
  it('says what stands out', () => {
    const f = pilotFindings(r, (n) => `$${n}`);
    expect(f[0].strong).toBe('Free pilots sign 40 days sooner than paid ones.');
    expect(f.some((x) => x.strong.startsWith('Free pilots rose to 50%'))).toBe(true);
  });
});
