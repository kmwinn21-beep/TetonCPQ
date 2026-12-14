import { describe, expect, it } from 'vitest';
import { areaOfPath, isArea } from './areas';
import { daysBetween, daysLabel, insights, rangeOf, stat, type UsageReport } from './report';

describe('areas', () => {
  it('maps addresses to what they count as', () => {
    expect(areaOfPath('/quotes/12')).toEqual({ area: 'deal', quoteId: 12 });
    expect(areaOfPath('/quotes/12/results?x=1')).toEqual({ area: 'results', quoteId: 12 });
    expect(areaOfPath('/quotes/12/margin-report')).toEqual({ area: 'margin', quoteId: 12 });
    expect(areaOfPath('/proposal/40')).toEqual({ area: 'proposal', versionId: 40 });
    expect(areaOfPath('/deals')?.area).toBe('deals');
    expect(areaOfPath('/settings/commission')?.area).toBe('settings');
    expect(areaOfPath('/admin/users')?.area).toBe('settings');
    expect(areaOfPath('/usage')).toBeNull();
    expect(areaOfPath('/profile')).toBeNull();
    expect(isArea('agreement')).toBe(true);
    expect(isArea('nope')).toBe(false);
  });
});

describe('stats', () => {
  it('works out medians and averages, and labels days', () => {
    expect(stat([])).toEqual({ n: 0, median: null, avg: null });
    expect(stat([5, 1, 3])).toEqual({ n: 3, median: 3, avg: 3 });
    expect(stat([1, 2, 3, 10])).toMatchObject({ median: 2.5, avg: 4 });
    expect(daysBetween('2026-01-01 00:00:00', '2026-01-03 12:00:00')).toBe(2.5);
    expect(daysBetween('2026-01-03', '2026-01-01')).toBeNull();
    expect(daysLabel(0.2)).toBe('5 hrs');
    expect(daysLabel(1.2)).toBe('1 day');
    expect(daysLabel(18.6)).toBe('19 days');
    expect(rangeOf('year')).toBe('year');
    expect(rangeOf('bad')).toBe('30d');
  });
});

const s = (n: number, median: number | null) => ({ n, median, avg: median });
function base(): UsageReport {
  return {
    range: '30d',
    from: '',
    to: '',
    active: { now: 5, prev: 4, spark: [0, 0, 0, 0, 0, 0] },
    activeOf: 6,
    proposals: { now: 0, prev: 0, spark: [0, 0, 0, 0, 0, 0] },
    signed: { now: 0, prev: 0, spark: [0, 0, 0, 0, 0, 0] },
    waiting: { now: 0, over3: 0 },
    cycle: { measures: [], deals: [] },
    stages: [],
    steps: [],
    stalled: [],
    proposalRooms: { open: 0, withRoom: 0, without: [] },
    handoffs: [],
    features: [],
    heat: [],
    people: [],
    links: { emailed: 0, opened: 0 },
    logSince: '2026-01-01 00:00:00',
  };
}

describe('worth a look', () => {
  it('says nothing when nothing stands out', () => {
    expect(insights(base())).toEqual([]);
  });

  it('finds the deal room gap, the slow step, a slow handoff, unopened links, stalled deals and rare features', () => {
    const r = base();
    r.cycle.measures = [{ key: 'quote', label: 'Quote → Sign', all: s(8, 40), room: s(5, 34), none: s(3, 52), prev: s(0, null) }];
    r.proposalRooms = { open: 11, withRoom: 4, without: [{ dealId: 1, quoteId: 1, name: 'Maple Grove', owner: 'Dana Lee', stage: 'Proposal', days: 3 }] };
    r.stages = [
      { id: 'quote', label: 'Quote', count: 3, median: 4 },
      { id: 'agreement', label: 'Agreement', count: 4, median: 19 },
    ];
    r.steps = [
      { id: 'redlines', label: 'Redlines', count: 2, median: 9 },
      { id: 'final', label: 'Final', count: 1, median: 2 },
    ];
    r.handoffs = [
      { key: 'scope', label: 'Scope approval', who: 'RevOps', done: 4, median: 3.4, avg: 3.4, waiting: 2, over3: 1 },
      { key: 'counter', label: 'Countersignature', who: 'Countersigner', done: 3, median: 0.3, avg: 0.3, waiting: 0, over3: 0 },
    ];
    r.links = { emailed: 10, opened: 4 };
    r.stalled = ['Maria Santos', 'Maria Santos', 'Jordan Park'].map((owner, i) => ({ dealId: i, quoteId: i, name: `Deal ${i}`, owner, stage: 'Quote', days: 30 }));
    r.features = [
      { key: 'deal', label: 'Deal inputs', people: 5, uses: 90 },
      { key: 'matrix', label: 'Decision matrix', people: 0, uses: 0 },
    ];
    const out = insights(r);
    expect(out).toHaveLength(5);
    expect(out[0]).toMatchObject({ strong: 'Deals with a shared deal room sign 18 days sooner', text: ', but only 4 of the 11 deals now in Proposal have one.' });
    expect(out[1].strong).toBe('Redlines is where Agreement waits');
    expect(out[2]).toMatchObject({ strong: 'Scope approval takes 3 days' });
    expect(out[2].text).toContain('every other handoff takes under a day');
    expect(out[3].strong).toBe('Prospects opened 40% of the links emailed');
    expect(out[4]).toMatchObject({ strong: '3 deals haven’t moved in 21+ days.', text: ' 2 are Maria Santos’s.' });
  });
});
