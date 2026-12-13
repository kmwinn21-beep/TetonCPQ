import { describe, expect, it } from 'vitest';
import { accessOf, accessSummary, cleanMarketPatch, marketAfterGeography, marketForNewDeal, marketsOf, seesMarket, seesSeveral } from './access';

const KNOWN = ['US', 'UK', 'DK', 'NO'];

describe('market access', () => {
  it('defaults by role: reps see their home market, leaders and RevOps see all', () => {
    expect(marketsOf({ role: 'rep' })).toEqual(['US']);
    expect(marketsOf({ role: 'rep', homeMarket: 'UK' })).toEqual(['UK']);
    for (const role of ['deal_desk', 'vp_sales', 'ceo', 'admin']) expect(marketsOf({ role })).toBe('all');
    // Custom roles start like reps.
    expect(marketsOf({ role: 'r_partner' })).toEqual(['US']);
  });

  it('honours what an admin set, except that admins always see everything', () => {
    expect(marketsOf({ role: 'vp_sales', marketAccess: 'home', homeMarket: 'UK' })).toEqual(['UK']);
    expect(marketsOf({ role: 'rep', marketAccess: 'all' })).toBe('all');
    expect(marketsOf({ role: 'rep', homeMarket: 'UK', marketAccess: 'chosen', marketList: ['US', 'UK', 'bad'] })).toEqual(['UK', 'US']);
    expect(accessOf({ role: 'admin', marketAccess: 'home' })).toBe('all');
  });

  it('checks a deal’s market, treating a missing one as the default market', () => {
    expect(seesMarket({ role: 'rep' }, 'US')).toBe(true);
    expect(seesMarket({ role: 'rep' }, null)).toBe(true);
    expect(seesMarket({ role: 'rep' }, 'UK')).toBe(false);
    expect(seesMarket({ role: 'ceo' }, 'NO')).toBe(true);
  });

  it('knows who gets a market switcher', () => {
    expect(seesSeveral({ role: 'rep' }, KNOWN)).toBe(false);
    expect(seesSeveral({ role: 'rep', marketAccess: 'chosen', marketList: ['UK'] }, KNOWN)).toBe(true);
    expect(seesSeveral({ role: 'ceo' }, KNOWN)).toBe(true);
    expect(seesSeveral({ role: 'ceo' }, ['US'])).toBe(false);
  });

  it('summarises access for the Users list', () => {
    expect(accessSummary({ role: 'rep' })).toBe('US · Home only');
    expect(accessSummary({ role: 'ceo' })).toBe('US · All markets');
    expect(accessSummary({ role: 'rep', homeMarket: 'UK', marketAccess: 'chosen', marketList: ['US'] })).toBe('UK · UK, US');
  });

  it('cleans an admin’s edit', () => {
    expect(cleanMarketPatch({ homeMarket: 'UK', marketAccess: 'chosen', marketList: ['UK', 'US', 'US', 'ZZ', 4] }, KNOWN)).toEqual({ homeMarket: 'UK', marketAccess: 'chosen', marketList: ['US'] });
    expect(() => cleanMarketPatch({ homeMarket: 'ZZ' }, KNOWN)).toThrow(/home market/);
    expect(() => cleanMarketPatch({ marketAccess: 'some' }, KNOWN)).toThrow(/chosen markets/);
    expect(cleanMarketPatch({}, KNOWN)).toEqual({});
  });

  it('puts new deals in a live market', () => {
    expect(marketForNewDeal('US', ['US'])).toBe('US');
    expect(marketForNewDeal('UK', ['US'])).toBe('US');
    expect(marketForNewDeal('UK', ['US', 'UK'])).toBe('UK');
    expect(marketForNewDeal(null, ['US'])).toBe('US');
  });

  it('follows the geography only to a live market, and only before a version is saved', () => {
    expect(marketAfterGeography('US', 'UK', ['US'], 0)).toBe('US');
    expect(marketAfterGeography('US', 'UK', ['US', 'UK'], 0)).toBe('UK');
    expect(marketAfterGeography('US', 'UK', ['US', 'UK'], 1)).toBe('US');
    expect(marketAfterGeography('UK', null, ['US', 'UK'], 0)).toBe('UK');
  });
});
