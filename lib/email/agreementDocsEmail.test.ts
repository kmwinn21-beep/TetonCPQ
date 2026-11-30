import { describe, expect, it } from 'vitest';
import { agreementDocsEmail } from './templates';

const base = { baseUrl: 'https://x.test', url: 'https://x.test/p/tok?tab=agreement', first: 'Dana', repName: 'Kevin Winn', dealName: 'Heritage Communities' };

describe('agreement document emails', () => {
  it('documents sent: names both documents, the two ways to respond, and the rep’s edits', () => {
    const m = agreementDocsEmail({ ...base, kind: 'sent', docs: [{ name: 'Master Services Agreement', round: 1, detail: 'Round 1 · ready for your review', answered: true }, { name: 'Order Form', round: 1, detail: 'Round 1 · ready for your review', answered: true }] });
    expect(m.subject).toBe('Your agreement with Teton is ready to review: MSA and Order Form');
    expect(m.text).toMatch(/^Hi Dana, Kevin sent the Master Services Agreement and the Order Form for your review\. Each one moves on its own/);
    expect(m.html).toContain('Two ways to respond');
    const e = agreementDocsEmail({ ...base, kind: 'sent', docs: [{ name: 'Order Form', round: 1, detail: 'x' }], intro: 'Hello {first name}!', subject: 'Custom', note: 'Call me <3' });
    expect(e.subject).toBe('Custom');
    expect(e.text).toMatch(/^Hello Dana!/);
    expect(e.html).toContain('Call me &lt;3');
  });

  it('Teton responded: the tally, not-accepted changes with the shared note, and the other documents', () => {
    const m = agreementDocsEmail({
      ...base,
      kind: 'responded',
      docs: [
        { name: 'Master Services Agreement', round: null, detail: 'Still with Teton', answered: false },
        { name: 'Order Form', round: 3, detail: 'Round 3', pill: { text: 'Prospect Review', tone: 'turn' }, tally: { accepted: 3, rejected: 1, edits: 1 }, notAccepted: [{ text: 'sixty (60)', note: 'We can do net 45.' }], answered: true },
      ],
    });
    expect(m.subject).toBe('Teton responded to your Order Form changes');
    expect(m.text).toContain('3 accepted, 1 not accepted, 1 Teton edit');
    expect(m.text).toContain('Not accepted: sixty (60) (Kevin’s note: “We can do net 45.”)');
    expect(m.text).toContain('Master Services Agreement: Still with Teton');
    expect(m.html).toContain('Accept Teton’s Order Form');
  });
});
