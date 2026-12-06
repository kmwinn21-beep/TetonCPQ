import { describe, expect, it } from 'vitest';
import { runModel } from '@/lib/model';
import { defaultDraft, installCreditKeptOf, newCommunity, normalizeDraft, sensorCreditKeptOf, type QuoteDraft } from '@/lib/quote/draft';
import { toModelInputs } from '@/lib/quote/toModelInputs';
import { termTexts } from '@/lib/quote/terms';
import { priceBook } from './catalog';
import { buildPriceLines, lineTotal } from './lines';

const book = priceBook();

function draft(): QuoteDraft {
  const d = defaultDraft('Split SL', book, new Date(Date.UTC(2026, 10, 12)));
  d.implementation.desiredGoLive = '2027-03-01';
  d.commercial.installCreditPct = 1;
  d.commercial.sensorCreditSame = true;
  d.communities = [
    { ...newCommunity(0), name: 'Pilot', alBeds: 100, pilot: true, pilotUnits: 60, additionalSensors: 10 },
    { ...newCommunity(1), name: 'Rollout', alBeds: 80, goLiveMonth: '2027-06' },
  ];
  return d;
}
const oneTime = (d: QuoteDraft) => buildPriceLines(d, toModelInputs(d), book).filter((l) => l.billing === 'one_time').reduce((s, l) => s + lineTotal(l), 0);
const modelOneTime = (d: QuoteDraft) => runModel(toModelInputs(d)).cashFlow.communities.reduce((s, c) => s + c.installCost, 0);

describe('separate after-pilot credits', () => {
  it('keep the pilot credit when the switch is off (today’s behaviour)', () => {
    const d = draft();
    d.commercial.installCreditAfterPct = 0; // ignored while the switch is off
    expect(installCreditKeptOf(d.commercial)).toBe(1);
    expect(sensorCreditKeptOf(d.commercial)).toBe(1);
  });

  it('bill the difference at conversion: installation and sensors following it', () => {
    const off = draft();
    const on = draft();
    on.commercial.installCreditSplit = true;
    on.commercial.installCreditAfterPct = 0.5;
    expect(installCreditKeptOf(on.commercial)).toBe(0.5);
    // "Same as installation" follows installation's after-pilot credit too.
    expect(sensorCreditKeptOf(on.commercial)).toBe(0.5);
    const extra = 60 * on.commercial.installRate * 0.5 + 10 * on.commercial.sensorPrice * 0.5;
    expect(oneTime(on) - oneTime(off)).toBeCloseTo(extra, 6);
    // The model bills the same as the price lines.
    expect(modelOneTime(on) - modelOneTime(off)).toBeCloseTo(extra, 6);
  });

  it('let sensors have their own split, capped at the pilot credit', () => {
    const d = draft();
    d.commercial.sensorCreditSame = false;
    d.commercial.sensorCreditPct = 0.5;
    d.commercial.sensorCreditSplit = true;
    d.commercial.sensorCreditAfterPct = 1; // more than the pilot credit: capped
    expect(sensorCreditKeptOf(d.commercial)).toBe(0.5);
    d.commercial.sensorCreditAfterPct = 0;
    expect(sensorCreditKeptOf(d.commercial)).toBe(0);
    expect(installCreditKeptOf(d.commercial)).toBe(1);
    const sensor = buildPriceLines(d, toModelInputs(d), book).filter((l) => l.concessionCode?.startsWith('SENSOR_CREDIT'));
    expect(sensor).toHaveLength(0);
  });

  it('say both credits in the line and the Key Terms', () => {
    const d = draft();
    d.commercial.installCreditSplit = true;
    d.commercial.installCreditAfterPct = 0.5;
    const credit = buildPriceLines(d, toModelInputs(d), book).find((l) => l.concessionCode === 'INSTALL_CREDIT')!;
    expect(credit.description).toBe('Install credit (50%) after the pilot (100% during it)');
    expect(credit.unitNet).toBe(-d.commercial.installRate * 0.5);
    expect(termTexts(d).find((t) => t.startsWith('Installation credit'))).toBe(
      'Installation credit of 100% on pilot beds and their additional sensors during the pilot; 50% is kept when the pilot converts. The rest is billed with the first service-term invoice.',
    );
  });

  it('survive saving and loading (older drafts have no split)', () => {
    const d = normalizeDraft(draft());
    expect(d.commercial.installCreditSplit).toBeUndefined();
    expect(installCreditKeptOf(d.commercial)).toBe(1);
  });
});
