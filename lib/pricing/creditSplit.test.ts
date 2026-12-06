import { describe, expect, it } from 'vitest';
import { runModel } from '@/lib/model';
import { clawbackOn, defaultDraft, installCreditNetOf, installCreditPhases, newCommunity, normalizeDraft, sensorCreditNetOf, type QuoteDraft } from '@/lib/quote/draft';
import { toModelInputs } from '@/lib/quote/toModelInputs';
import { termTexts } from '@/lib/quote/terms';
import { priceBook, SKU } from './catalog';
import { buildPriceLines, lineTotal, pilotPhaseLines, postPilotLines, type PriceLine } from './lines';

const book = priceBook();

// One pilot community (every bed in the pilot) and one rollout community.
function draft(): QuoteDraft {
  const d = defaultDraft('Split SL', book, new Date(Date.UTC(2026, 10, 12)));
  d.implementation.desiredGoLive = '2027-03-01';
  d.commercial.installCreditPct = 1;
  d.commercial.sensorCreditSame = true;
  d.communities = [
    { ...newCommunity(0), name: 'Pilot', alBeds: 100, pilot: true, pilotUnits: 100, additionalSensors: 10 },
    { ...newCommunity(1), name: 'Rollout', alBeds: 80, goLiveMonth: '2027-06' },
  ];
  return d;
}
const split = (d: QuoteDraft, pilot: number, after: number) => {
  d.commercial.installCreditPct = pilot;
  d.commercial.installCreditSplit = true;
  d.commercial.installCreditAfterPct = after;
  return d;
};
const linesOf = (d: QuoteDraft) => buildPriceLines(d, toModelInputs(d), book);
const once = (ls: PriceLine[], sku?: string) => ls.filter((l) => l.billing === 'one_time' && l.communityPosition === 0 && (!sku || l.sku === sku)).reduce((s, l) => s + lineTotal(l), 0);
const modelOneTime = (d: QuoteDraft) => runModel(toModelInputs(d)).cashFlow.communities[0].installCost;

describe('separate after-pilot credits', () => {
  it('switch off: one credit, charged once (today’s behaviour)', () => {
    const d = draft();
    d.commercial.installCreditAfterPct = 0; // ignored while the switch is off
    expect(installCreditPhases(d.commercial)).toEqual({ pilot: 1, after: null });
    expect(installCreditNetOf(d.commercial)).toBe(1);
    expect(linesOf(d).some((l) => l.phase)).toBe(false);
  });

  it('100% → 0%: nothing for the pilot, the full price when it converts', () => {
    const d = split(draft(), 1, 0);
    const r = d.commercial.installRate;
    const ls = linesOf(d);
    expect(once(pilotPhaseLines(ls), SKU.install)).toBeCloseTo(0, 6);
    expect(once(postPilotLines(ls), SKU.install)).toBeCloseTo(100 * r, 6);
    expect(once(ls, SKU.install)).toBeCloseTo(100 * r, 6);
    // The model bills what the price lines add up to.
    expect(modelOneTime(d)).toBeCloseTo(once(ls), 6);
  });

  it('50% → 50%: half for the pilot and half at conversion (the price in all)', () => {
    const d = split(draft(), 0.5, 0.5);
    const r = d.commercial.installRate;
    const ls = linesOf(d);
    expect(once(pilotPhaseLines(ls), SKU.install)).toBeCloseTo(50 * r, 6);
    expect(once(postPilotLines(ls), SKU.install)).toBeCloseTo(50 * r, 6);
    expect(installCreditNetOf(d.commercial)).toBe(0);
    expect(modelOneTime(d)).toBeCloseTo(once(ls), 6);
  });

  it('50% → 25% would bill more than the price: the after-pilot credit is held at 50%', () => {
    const d = split(draft(), 0.5, 0.25);
    expect(installCreditPhases(d.commercial)).toEqual({ pilot: 0.5, after: 0.5 });
    const r = d.commercial.installRate;
    expect(once(linesOf(d), SKU.install)).toBeCloseTo(100 * r, 6);
  });

  it('75% → 50%: they pay less than the price in all', () => {
    const d = split(draft(), 0.75, 0.5);
    const r = d.commercial.installRate;
    const ls = linesOf(d);
    expect(once(pilotPhaseLines(ls), SKU.install)).toBeCloseTo(25 * r, 6);
    expect(once(postPilotLines(ls), SKU.install)).toBeCloseTo(50 * r, 6);
    expect(installCreditNetOf(d.commercial)).toBeCloseTo(0.25, 9);
  });

  it('sensors follow installation, or have their own split', () => {
    const d = split(draft(), 1, 0);
    const p = d.commercial.sensorPrice;
    expect(sensorCreditNetOf(d.commercial)).toBe(0);
    expect(once(postPilotLines(linesOf(d)), SKU.sensor)).toBeCloseTo(10 * p, 6);
    d.commercial.sensorCreditSame = false;
    d.commercial.sensorCreditPct = 0.5;
    d.commercial.sensorCreditSplit = true;
    d.commercial.sensorCreditAfterPct = 0.75;
    const ls = linesOf(d);
    expect(once(pilotPhaseLines(ls), SKU.sensor)).toBeCloseTo(5 * p, 6);
    expect(once(postPilotLines(ls), SKU.sensor)).toBeCloseTo(2.5 * p, 6);
    expect(modelOneTime(d)).toBeCloseTo(once(ls), 6);
  });

  it('no clawback while a credit is split', () => {
    const d = split(draft(), 1, 0);
    d.commercial.installClawback = true;
    expect(clawbackOn(d.commercial)).toBe(false);
    expect(linesOf(d).some((l) => l.concessionCode?.endsWith('_CLAWBACK'))).toBe(false);
  });

  it('say both charges in the lines and the Key Terms', () => {
    const d = split(draft(), 1, 0.25);
    const ls = linesOf(d);
    expect(ls.find((l) => l.concessionCode === 'INSTALL_CREDIT' && l.phase === 'pilot')?.description).toBe('Install credit (100%) during the pilot');
    expect(ls.find((l) => l.concessionCode === 'INSTALL_CREDIT' && l.phase === 'conversion')?.description).toBe('Install credit (25%) at conversion');
    expect(termTexts(d).find((t) => t.startsWith('Installation on pilot beds'))).toBe(
      'Installation on pilot beds and their additional sensors is credited 100% during the pilot; when the pilot converts, it is billed with the first service-term invoice, less a 25% credit.',
    );
    split(d, 1, 0);
    expect(termTexts(d).find((t) => t.startsWith('Installation on pilot beds'))).toContain('it is billed in full with the first service-term invoice');
  });

  it('survive saving and loading (older drafts have no split)', () => {
    const d = normalizeDraft(draft());
    expect(d.commercial.installCreditSplit).toBeUndefined();
    expect(installCreditNetOf(d.commercial)).toBe(1);
  });
});
