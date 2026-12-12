import { describe, expect, it } from 'vitest';
import { formatMoney, formatMoneyShort, moneyOf, US_MONEY } from '@/lib/money';
import { formatMarketPrice, seedMoneyFormat } from '@/lib/pricing/markets';
import { usd } from '@/lib/format';

const NB = ' ';
const f = (code: string) => seedMoneyFormat(code);

describe('formatMoney', () => {
  it('writes US dollars exactly as usd() always has', () => {
    for (const n of [0, 5, 12.5, 999.99, 1450, -1450, 123456.78, 9_999_999]) {
      expect(formatMoney(US_MONEY, n)).toBe(usd(n));
      expect(formatMoney(US_MONEY, n, { cents: true })).toBe(usd(n, { cents: true }));
      expect(formatMoney(US_MONEY, n, { compact: true })).toBe(usd(n, { compact: true }));
    }
  });

  it('writes each market in its own format', () => {
    expect(formatMoney(f('UK'), 1450.5, { cents: true })).toBe('£1,450.50');
    expect(formatMoney(f('NO'), 1450.5, { cents: true })).toBe(`1${NB}450,50${NB}kr`);
    expect(formatMoney(f('NO'), 1450)).toBe(`1${NB}450${NB}kr`);
    expect(formatMoney(f('DE'), 1450)).toBe(`1.450${NB}€`);
    expect(formatMoney(f('DK'), 1450.5, { cents: true })).toBe(`1.450,50${NB}kr.`);
    expect(formatMoney(f('IS'), 1450.5, { cents: true })).toBe(`1.451${NB}kr.`);
    expect(formatMoney(f('CH'), 1450.5, { cents: true })).toBe(`CHF${NB}1’450.50`);
    expect(formatMoney(f('AT'), -1450)).toBe(`−€${NB}1.450`);
  });

  it('cents options, compact and short forms', () => {
    expect(formatMoney(US_MONEY, 12.5, { cents: 'auto' })).toBe('$12.50');
    expect(formatMoney(US_MONEY, 12, { cents: 'auto' })).toBe('$12');
    expect(formatMoney(US_MONEY, 12.5, { cents: 'upto' })).toBe('$12.5');
    expect(formatMoney(f('NO'), 1_234_567, { compact: true })).toBe(`1,23M${NB}kr`);
    expect(formatMoney(f('NO'), 45_000, { compact: true })).toBe(`45K${NB}kr`);
    expect(formatMoneyShort(US_MONEY, 1_250_000)).toBe('$1.3M');
    expect(formatMoneyShort(f('DE'), -450_000)).toBe(`−450K${NB}€`);
    expect(formatMoney(US_MONEY, null)).toBe('—');
    expect(formatMoney(US_MONEY, -0.2)).toBe('$0');
  });

  it('Money helpers', () => {
    const m = moneyOf(f('NO'));
    expect(m.symbol).toBe('kr');
    expect(m.one).toBe(`1${NB}kr`);
    expect(m(2500)).toBe(`2${NB}500${NB}kr`);
    expect(moneyOf(US_MONEY).one).toBe('$1');
  });

  it('price book prices keep their look', () => {
    expect(formatMarketPrice('US', 99)).toBe('$99');
    expect(formatMarketPrice('US', 12.5)).toBe('$12.5');
    expect(formatMarketPrice('UK', 70, 2)).toBe('£70.00');
    expect(formatMarketPrice('NO', 1250)).toBe(`1${NB}250${NB}kr`);
  });
});

describe('table column sums in a market', () => {
  it('reads and writes the market format', async () => {
    const { columnSum, cellNumber } = await import('@/lib/proposal/elems');
    const no = moneyOf(f('NO'));
    expect(cellNumber(`1${NB}450,50${NB}kr`, no)).toBe(1450.5);
    expect(cellNumber('1 450 kr / mo', no)).toBe(1450);
    expect(columnSum([`1${NB}450${NB}kr / mo`, `550${NB}kr / mo`], no)).toBe(`2${NB}000${NB}kr / mo`);
    expect(columnSum(['£400', '£1,250.50'], moneyOf(f('UK')))).toBe('£1,650.50');
    expect(columnSum([`1.450${NB}€`, `50${NB}€`], moneyOf(f('DE')))).toBe(`1.500${NB}€`);
  });
});
