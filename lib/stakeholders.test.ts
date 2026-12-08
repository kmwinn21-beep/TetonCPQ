import { describe, expect, it } from 'vitest';
import { addMissingPeople, asStakeholder, missingOf, needsLabel, rankOf, sortStakeholders, stakeholderVariables, typesInOrder, type Stakeholder } from './stakeholders';

const order = ['signor', 'decision-maker', 'influencer', 'champion', 'user'];
const p = (first: string, types: string[], title = 'T', email = `${first.toLowerCase()}@x.com`): Stakeholder => ({ first, last: 'L', title, email, types });

describe('stakeholders', () => {
  it('ranks people by their most important type, untyped last, ties in the order added', () => {
    const people = [p('Uma', ['user']), p('Nia', []), p('Dana', ['influencer', 'signor']), p('Ian', ['influencer']), p('Max', ['decision-maker'])];
    expect(sortStakeholders(people, order).map((x) => x.p.first)).toEqual(['Dana', 'Max', 'Ian', 'Uma', 'Nia']);
    expect(sortStakeholders(people, order).map((x) => x.i)).toEqual([2, 4, 3, 0, 1]);
    expect(rankOf(p('Q', ['gone']), order)).toBe(order.length);
    expect(typesInOrder(p('Dana', ['user', 'signor']), order)).toEqual(['signor', 'user']);
  });

  it('says what is missing', () => {
    expect(missingOf(p('A', ['user']))).toEqual([]);
    expect(needsLabel(missingOf(p('A', [], '')))).toBe('Needs title and type');
    expect(needsLabel(missingOf(p('A', ['user'], '')))).toBe('Needs a title');
    expect(needsLabel(['email'])).toBe('Needs an email');
  });

  it('reads older signatories (no types) as signors and drops bad type keys', () => {
    expect(asStakeholder({ first: 'A', last: 'B', title: '', email: 'a@b.com' }).types).toEqual(['signor']);
    expect(asStakeholder({ types: ['user', 'user', 'bad key!'] }).types).toEqual(['user']);
  });

  it('fills variables from each type’s most important person', () => {
    const v = stakeholderVariables([p('Dana', ['signor']), p('Max', ['decision-maker', 'signor'])], [{ key: 'signor', name: 'Signor' }, { key: 'decision-maker', name: 'Decision Maker' }, { key: 'user', name: 'User' }]);
    const m = Object.fromEntries(v.map((x) => [x.key, x.value]));
    expect(m.signor_first).toBe('Dana');
    expect(m.decision_maker_email).toBe('max@x.com');
    expect(m.user_first).toBe('—');
    expect(v.find((x) => x.key === 'decision_maker_title')?.label).toBe('Decision Maker · title');
  });

  it('adds new people by email, splitting a single name at the first space', () => {
    const r = addMissingPeople([p('Dana', ['signor'])], [{ email: 'DANA@x.com' }, { email: 'm@x.com', name: 'Maria de la Cruz' }, { email: 'm@x.com', name: 'again' }]);
    expect(r.added).toEqual([{ first: 'Maria', last: 'de la Cruz', title: '', email: 'm@x.com', types: [] }]);
    expect(r.people).toHaveLength(2);
  });
});
