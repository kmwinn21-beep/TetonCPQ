import { describe, expect, it } from 'vitest';
import { pricingFacts } from '@/lib/data/roomFacts';
import { US_MONEY } from '@/lib/money';
import type { PriceLine } from '@/lib/pricing/lines';
import type { PriceBook } from '@/lib/pricing/catalog';
import { normalizeBody } from './site';
import { discountText, pricingBodyOf, pricingCards } from './pricing';
import { parseIncluded, includedText } from '@/lib/pricing/roomCard';

const line = (p: Partial<PriceLine>): PriceLine => ({ communityPosition: 0, communityName: 'A', sku: 'TETON-PLATFORM', description: 'Platform', qty: 1, unitList: 31.5, unitNet: 27.9, billing: 'monthly', startMonth: 1, termMonths: 36, concessionCode: null, ...p });
const book = {
  'TETON-PLATFORM': { sku: 'TETON-PLATFORM', name: 'Teton subscription', cardName: 'AI Resident Monitoring', pricingModel: 'per_bed_month', list: 31.5, description: '', per: 'bed' },
  'TETON-INSTALL': { sku: 'TETON-INSTALL', name: 'Installation', pricingModel: 'per_bed_once', list: 180, description: '', per: 'bed', roomCard: { eyebrow: 'Setup', note: 'Per bed, once', desc: 'We install it.', groups: [{ head: '', items: ['Survey'] }] } },
} as unknown as PriceBook;

describe('List pricing', () => {
  const facts = pricingFacts({ presentation: 'opex' } as never, book, [
    line({ qty: 10, unitNet: 0, pilot: true }),
    line({ qty: 100 }),
    line({ communityPosition: 1, qty: 20 }),
    line({ qty: 10, unitNet: -5, concessionCode: 'PILOT' }),
    line({ sku: 'TETON-INSTALL', description: 'Installation', billing: 'one_time', qty: 120, unitList: 180, unitNet: 150, termMonths: null }),
  ], US_MONEY, 3);

  it('makes one card per item from the deal’s rates after the pilot, with list prices and the price book’s words', () => {
    expect(facts.capex).toEqual([]);
    expect(facts.opex.map((c) => [c.key, c.name, c.rate, c.list, c.qty, c.recurring, c.eyebrow])).toEqual([
      ['TETON-PLATFORM', 'AI Resident Monitoring', 27.9, 31.5, 120, true, 'Subscription'],
      ['TETON-INSTALL', 'Installation', 150, 180, 120, false, 'Setup'],
    ]);
    expect(facts.opex[1].groups).toEqual([{ head: '', items: ['Survey'] }]);
  });

  it('shows the deal’s cards, the rep’s own, and what they typed over, in their order', () => {
    const body = pricingBodyOf({ cards: [{ id: 'x', key: null, o: { name: 'Clinical onboarding', rate: 2500 } }, { id: 'i', key: 'TETON-INSTALL', o: { rate: 135 } }] });
    const cards = pricingCards(body, facts, 'opex');
    expect(cards.map((c) => [c.name, c.rate, c.qty])).toEqual([
      ['Clinical onboarding', 2500, ''],
      ['Installation', 135, '120 beds in scope'],
      ['AI Resident Monitoring', 27.9, '120 beds in scope'],
    ]);
    expect([...cards[1].custom]).toEqual(['rate']);
    // Hidden: left out (the editor still lists it).
    const hid = pricingBodyOf({ cards: [{ id: 'm', key: 'TETON-PLATFORM', hidden: true, o: {} }] });
    expect(pricingCards(hid, facts, 'opex').map((c) => c.name)).toEqual(['Installation']);
    expect(pricingCards(hid, facts, 'opex', true)).toHaveLength(2);
  });

  it('words the discount as a percentage or an amount, and none at list', () => {
    const b = pricingBodyOf({});
    expect(discountText({ rate: 150, rateMax: 150, list: 180 }, b)).toBe('17% discount');
    expect(discountText({ rate: 150, rateMax: 150, list: 180 }, { ...b, discountAs: 'usd' }, US_MONEY)).toBe('$30 discount');
    expect(discountText({ rate: 180, rateMax: 180, list: 180 }, b)).toBeNull();
    expect(discountText({ rate: 2500, rateMax: 2500, list: null }, b)).toBeNull();
  });

  it('saves settings with defaults, and included lines typed in one box', () => {
    const b = normalizeBody('pricing', { perRow: 7, discountAs: 'usd', switcher: true, side: 'capex', cards: [{ id: 'a', key: 'X' }, { id: 'b', key: 'X' }] });
    expect([b.perRow, b.discountAs, b.switcher, b.side, b.cards.length, b.eyebrow, b.button]).toEqual([4, 'usd', true, 'capex', 1, 'Pricing', 'View Full Proposal']);
    const g = parseIncluded('Care:\n- Fall alerts\n\nExit alerts\nYour team:\nStaff app');
    expect(g).toEqual([{ head: 'Care', items: ['Fall alerts', 'Exit alerts'] }, { head: 'Your team', items: ['Staff app'] }]);
    expect(includedText(g)).toBe('Care:\nFall alerts\nExit alerts\nYour team:\nStaff app');
  });
});
