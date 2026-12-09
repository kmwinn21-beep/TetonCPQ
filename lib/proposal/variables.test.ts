import { describe, expect, it } from 'vitest';
import { priceBook } from '@/lib/pricing/catalog';
import { defaultDraft, newCommunity } from '@/lib/quote/draft';
import { applyChoices, choicesOf } from '@/lib/quote/products';
import { generateScenarios } from '@/lib/quote/scenarios';
import { formatVar, proposalVariables, variableValues } from './variables';

const book = priceBook();
const deal = () => {
  const d = defaultDraft('M', book, new Date(Date.UTC(2026, 10, 30)));
  d.communities = [{ ...newCommunity(0), name: 'MC', mcBeds: 22, additionalSensors: 4, pilot: true }];
  return applyChoices(d, { ...choicesOf(d), ecall: 'none' }, book);
};

describe('proposal variables', () => {
  it('unit prices, quantities, totals, inputs and each option, with live values', () => {
    const d = deal();
    const vs = proposalVariables(d, null, book, generateScenarios(d, [], { ecall: true, buy: true }));
    const by = (label: RegExp) => vs.find((v) => label.test(v.label));
    expect(by(/^Beds$/)?.value).toBe(22);
    expect(by(/Installation.*unit price/)?.value).toBe(d.commercial.installRate);
    expect(vs.some((v) => v.group === 'Totals')).toBe(true);
    expect(vs.filter((v) => v.group === 'Options').length).toBe(20); // 4 options × 5 (with a pilot, per bed per paid month too)
    expect(vs.some((v) => v.group === 'Inputs' || v.group === 'Unit prices')).toBe(true);
    // Keys are tokens text can hold, and unique.
    expect(vs.every((v) => /^v_[A-Za-z0-9_]+$/.test(v.key))).toBe(true);
    expect(new Set(vs.map((v) => v.key)).size).toBe(vs.length);
    const vals = variableValues(vs);
    expect(vals[by(/^Beds$/)!.key]).toBe('22');
  });

  it('formats: standard, compact and cents', () => {
    expect(formatVar(1250, 'usd')).toBe('$1,250');
    expect(formatVar(1250, 'usd', 'k')).toBe('$1.3K');
    expect(formatVar(1250, 'usd', 'c')).toBe('$1,250.00');
    expect(formatVar(0.5, 'pct')).toBe('50%');
    expect(formatVar(3, 'months')).toBe('3 months');
  });
});
