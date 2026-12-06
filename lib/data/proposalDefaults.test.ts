import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createClient, type Client } from '@libsql/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { migrate } from '@/lib/db/migrate';
import { createDeal, saveVersion } from './quotes';
import { getProposalCustomization, saveProposalCustomization } from './proposalText';
import { defaultsForVersion, defaultsHistory, discardDefaultsDraft, getDefaultsDraft, latestRev, publishDefaults, publishImpact, rollbackDefaults, saveDefaultsDraft } from './proposalDefaults';
import { categoryOf, companyPages, sanitizeDefaults } from '@/lib/proposal/defaults';
import { DEFAULT_LAYOUT } from '@/lib/proposal/layout';

let db: Client;
let dir: string;
beforeAll(async () => {
  dir = mkdtempSync(path.join(tmpdir(), 'teton-defaults-'));
  db = createClient({ url: `file:${path.join(dir, 'test.db')}` });
  await migrate(db);
});
afterAll(() => {
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('default proposal text: the model', () => {
  it('keeps valid wording, names, categories and only company pages', () => {
    const d = sanitizeDefaults(
      {
        text: { 'bc.exec.lede': 'Hello {customer}' },
        pages: { execsum: { name: '  Summary   ', category: 'nope' }, terms: { category: 'cat-legal' } },
        blocks: { 'execsum/cards': 'Key figures', bogus: 'x' },
        categories: [{ id: 'intro', name: 'Introduction' }, { id: 'cat-legal', name: 'Legal' }, { id: 'intro', name: 'dupe' }],
        layout: { ...DEFAULT_LAYOUT, bcPages: ['cover', 'bcpage-co-a', 'bcpage-rep'], bcCustom: { 'bcpage-co-a': { title: 'Why Teton', html: '<p>Hi</p><script>x</script>' }, 'bcpage-rep': { title: 'A deal page', html: '' } } },
      },
      (h) => h.replace(/<script>.*<\/script>/, ''),
    );
    expect(d.text).toEqual({ 'bc.exec.lede': 'Hello {customer}' });
    expect(d.pages).toEqual({ execsum: { name: 'Summary' }, terms: { category: 'cat-legal' } });
    expect(d.blocks).toEqual({ 'execsum/cards': 'Key figures' });
    expect(d.categories.map((c) => c.name)).toEqual(['Introduction', 'Legal']);
    expect(Object.keys(d.layout!.bcCustom!)).toEqual(['bcpage-co-a']);
    expect(d.layout!.bcCustom!['bcpage-co-a'].html).toBe('<p>Hi</p>');
    expect(d.layout!.bcPages).toEqual(['cover', 'bcpage-co-a']);
    expect(categoryOf(d, 'terms')).toBe('cat-legal');
    // A standard category that was renamed away falls back to the first one.
    expect(categoryOf(d, 'roi')).toBe('intro');
    expect(companyPages(d)).toEqual([{ id: 'bcpage-co-a', title: 'Why Teton', included: true }]);
  });

  it('rejects bad wording keys, as for a deal', () => {
    expect(() => sanitizeDefaults({ text: { 'bad key!': 'x' } }, (h) => h)).toThrow(/Bad text key/);
  });

  it('stores the standard layout as none', () => {
    expect(sanitizeDefaults({ layout: DEFAULT_LAYOUT }, (h) => h).layout).toBeNull();
  });
});

describe('default proposal text: draft, publish, versions', () => {
  it('drafts, publishes, and pins each new version to the newest defaults', async () => {
    // A deal saved before anything is published: built-in wording (revision 0).
    const { quoteId } = await createDeal(db, 'Northwind Senior Living');
    const v1 = await saveVersion(db, quoteId, null, null);
    expect((await defaultsForVersion(db, v1.versionId)).rev).toBe(0);

    expect((await getDefaultsDraft(db)).changes).toBe(0);
    await saveDefaultsDraft(db, { text: { 'bc.exec.lede': 'Company wording' }, pages: { execsum: { name: 'Summary' } } }, null);
    expect((await getDefaultsDraft(db)).changes).toBe(2);
    // Nothing reaches deals until it's published.
    expect(await latestRev(db)).toBe(0);
    expect(await publishImpact(db)).toMatchObject({ pickUp: 1, ownWording: 0, changedKeys: 1 });

    const rev = await publishDefaults(db, 'First defaults', null);
    expect(rev).toBeGreaterThan(0);
    expect((await getDefaultsDraft(db)).changes).toBe(0);
    await expect(publishDefaults(db, null, null)).rejects.toThrow(/Nothing to publish/);

    // The version already made keeps the built-in wording; the next one picks the defaults up, keeping its own edits.
    expect((await defaultsForVersion(db, v1.versionId)).rev).toBe(0);
    await saveProposalCustomization(db, v1.versionId, { edits: { 'bc.other': 'Mine' } });
    const v2 = await saveVersion(db, quoteId, null, null);
    const pinned = await defaultsForVersion(db, v2.versionId);
    expect(pinned.rev).toBe(rev);
    expect(pinned.defaults.text['bc.exec.lede']).toBe('Company wording');
    expect((await getProposalCustomization(db, v2.versionId)).edits).toEqual({ 'bc.other': 'Mine' });
  });

  it('starts a new deal from the default layout (company pages included)', async () => {
    const layout = { ...DEFAULT_LAYOUT, bcPages: ['cover', 'bcpage-co-why', 'execsum'], bcCustom: { 'bcpage-co-why': { title: 'Why Teton', html: '<p>Built with operators.</p>' } } };
    await saveDefaultsDraft(db, { layout }, null);
    await publishDefaults(db, null, null);
    const { quoteId } = await createDeal(db, 'Contoso Living');
    const v = await saveVersion(db, quoteId, null, null);
    const c = await getProposalCustomization(db, v.versionId);
    expect(c.layout.bcPages).toEqual(['cover', 'bcpage-co-why', 'execsum']);
    expect(c.layout.bcCustom?.['bcpage-co-why']?.title).toBe('Why Teton');
  });

  it('discards a draft, lists history and rolls back', async () => {
    await saveDefaultsDraft(db, { text: { 'bc.x': 'Draft only' } }, null);
    await discardDefaultsDraft(db);
    expect((await getDefaultsDraft(db)).defaults.text['bc.x']).toBeUndefined();
    const before = await latestRev(db);
    const h = await defaultsHistory(db);
    expect(h[0].id).toBe(before);
    expect(h.at(-1)?.note).toBe('First defaults');
    const back = await rollbackDefaults(db, h.at(-1)!.id, null);
    expect(back).toBe(before + 1);
    expect((await getDefaultsDraft(db)).published.layout).toBeNull();
  });
});
