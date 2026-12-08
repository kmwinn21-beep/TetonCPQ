import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createClient, type Client } from '@libsql/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { migrate } from '@/lib/db/migrate';
import { createDeal } from './quotes';
import { addStakeholdersFromShare, cleanDetails, defaultCloseDate, getDealDetails, saveDealDetails, signorsOfDetails } from './dealDetails';
import { mergeOption, usageOf } from './types';

let db: Client;
let dir: string;
let dealId: number;
beforeAll(async () => {
  dir = mkdtempSync(path.join(tmpdir(), 'teton-details-'));
  db = createClient({ url: `file:${path.join(dir, 'test.db')}` });
  await migrate(db);
  const d = await createDeal(db, 'Acme');
  dealId = Number((await db.execute({ sql: 'SELECT deal_id FROM quotes WHERE id = ?', args: [d.quoteId] })).rows[0].deal_id);
});
afterAll(() => {
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

const ok = { legalEntity: ' ABC Holdings, LLC ', geography: 'Other', geographyOther: 'Ireland', hubspotUrl: 'https://app.hubspot.com/contacts/1/deal/2', signatories: [{ first: 'Jane', last: 'Smith', title: 'COO', email: 'Jane@ABC.com' }, { first: '', last: '', title: '', email: '' }], closeDate: '2027-01-06' };

describe('deal details', () => {
  it('needs a HubSpot link (a full https address) and valid signatory emails', () => {
    expect(() => cleanDetails({ ...ok, hubspotUrl: '' })).toThrow(/required/);
    expect(() => cleanDetails({ ...ok, hubspotUrl: 'hubspot.com/deal' })).toThrow(/https/);
    expect(() => cleanDetails({ ...ok, signatories: [{ first: 'A', last: 'B', title: '', email: 'nope' }] })).toThrow(/valid email/);
  });

  it('cleans what it keeps: trimmed text, empty signatories dropped, Other only with Other', () => {
    const d = cleanDetails(ok);
    expect(d).toMatchObject({ legalEntity: 'ABC Holdings, LLC', geography: 'Other', geographyOther: 'Ireland', closeDate: '2027-01-06' });
    expect(d.signatories).toEqual([{ first: 'Jane', last: 'Smith', title: 'COO', email: 'jane@abc.com', types: ['signor'] }]);
    expect(cleanDetails({ ...ok, geography: 'US' }).geographyOther).toBe('');
    expect(cleanDetails({ ...ok, geography: 'not a key!' }).geography).toBe('');
    // Whether the key is on the Geographies list is checked when saving (saveDealDetails).
  });

  it('defaults the close date to 45 days out and saves one set per deal', async () => {
    expect(defaultCloseDate(new Date(2026, 10, 22))).toBe('2027-01-06');
    expect(await getDealDetails(db, dealId)).toBeNull();
    await saveDealDetails(db, dealId, ok);
    expect(await getDealDetails(db, dealId)).toMatchObject({ legalEntity: 'ABC Holdings, LLC', hubspotUrl: ok.hubspotUrl });
  });

  it('keeps each person\'s stakeholder types (only ones on the list), and treats older signatories as signors', async () => {
    const people = [
      { first: 'Dana', last: 'Lee', title: 'COO', email: 'dana@abc.com', types: ['decision-maker', 'signor', 'made-up'] },
      { first: 'Jordan', last: 'Park', title: '', email: 'jordan@abc.com', types: [] },
    ];
    const d = await saveDealDetails(db, dealId, { ...ok, signatories: people });
    expect(d.signatories.map((p) => p.types)).toEqual([['decision-maker', 'signor'], []]);
    expect(signorsOfDetails(d).map((p) => p.first)).toEqual(['Dana']);
    // Stored without types (before stakeholders): every one of them signs.
    await db.execute({ sql: 'UPDATE deals SET details = ? WHERE id = ?', args: [JSON.stringify({ ...ok, signatories: [{ first: 'Old', last: 'Signer', title: 'CEO', email: 'old@abc.com' }] }), dealId] });
    expect((await getDealDetails(db, dealId))!.signatories[0].types).toEqual(['signor']);
  });

  it('adds people given the link who aren\'t stakeholders yet (by email), with blanks allowed', async () => {
    await saveDealDetails(db, dealId, { ...ok, signatories: [{ first: 'Dana', last: 'Lee', title: 'COO', email: 'dana@abc.com', types: ['signor'] }] });
    const r = await addStakeholdersFromShare(db, dealId, [
      { email: 'DANA@abc.com', name: 'Dana' },
      { email: 'riley@abc.com', first: 'Riley', last: 'Chen', title: '', types: ['champion'] },
      { email: 'maria@abc.com', name: 'Maria Santos' },
    ]);
    expect(r.added.map((p) => [p.first, p.last, p.title, p.types])).toEqual([['Riley', 'Chen', '', ['champion']], ['Maria', 'Santos', '', []]]);
    expect((await getDealDetails(db, dealId))!.signatories.map((p) => p.email)).toEqual(['dana@abc.com', 'riley@abc.com', 'maria@abc.com']);
    // Again: nobody new.
    expect((await addStakeholdersFromShare(db, dealId, [{ email: 'riley@abc.com', name: 'Riley' }])).added).toEqual([]);
  });

  it('works for a deal without saved details yet', async () => {
    const d2 = await createDeal(db, 'Cedar Ridge');
    const id2 = Number((await db.execute({ sql: 'SELECT deal_id FROM quotes WHERE id = ?', args: [d2.quoteId] })).rows[0].deal_id);
    const r = await addStakeholdersFromShare(db, id2, [{ email: 'sam@cedar.com', name: 'Sam' }]);
    expect(r.details?.signatories).toEqual([{ first: 'Sam', last: '', title: '', email: 'sam@cedar.com', types: [] }]);
    // Editing that person later doesn't need the HubSpot link yet; a link that is given must still be a full address.
    const sam = { first: 'Sam', last: 'Ruiz', title: 'ED', email: 'sam@cedar.com', types: ['signor'] };
    expect((await saveDealDetails(db, id2, { ...r.details, signatories: [sam] })).signatories[0].last).toBe('Ruiz');
    await expect(saveDealDetails(db, id2, { ...r.details, hubspotUrl: 'hubspot' })).rejects.toThrow(/full web address/);
  });

  it('counts and merges stakeholder types in Settings', async () => {
    await saveDealDetails(db, dealId, { ...ok, signatories: [{ first: 'Dana', last: 'Lee', title: 'COO', email: 'dana@abc.com', types: ['influencer', 'champion'] }] });
    expect((await usageOf(db, 'stakeholderTypes')).counts.influencer).toBe(1);
    await mergeOption(db, 'stakeholderTypes', { key: 'influencer' }, 'champion', null);
    expect((await getDealDetails(db, dealId))!.signatories[0].types).toEqual(['champion']);
  });
});
