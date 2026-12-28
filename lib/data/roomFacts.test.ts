import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createClient, type Client } from '@libsql/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { migrate } from '@/lib/db/migrate';
import { createDeal } from './quotes';
import { roomForLink, saveRoom } from './dealRooms';
import { insertSection, listSections, updateSection } from './roomSite';
import { linkByToken, saveShareLink } from './shareLinks';
import { markSectionsSeen, productRows, roomFacts, sectionSeen, setPlanCheck } from './roomFacts';
import { US_MONEY } from '@/lib/money';
import { normalizeBody, newBody } from '@/lib/resources/site';
import type { PriceLine } from '@/lib/pricing/lines';
import type { PriceBook } from '@/lib/pricing/catalog';

let db: Client;
let dir: string;
let dana = 0;
let deal: { quoteId: number; dealId: number };

beforeAll(async () => {
  dir = mkdtempSync(path.join(tmpdir(), 'teton-facts-'));
  db = createClient({ url: `file:${path.join(dir, 'test.db')}` });
  await migrate(db);
  dana = Number((await db.execute({ sql: "INSERT INTO users (email, name, role) VALUES ('dana@example.com', 'Dana Lee', 'rep') RETURNING id", args: [] })).rows[0].id);
  deal = await createDeal(db, 'Maple Grove', { userId: dana });
  await saveRoom(db, deal.quoteId, { style: 'website', enabled: true });
});
afterAll(() => {
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

const line = (p: Partial<PriceLine>): PriceLine => ({ communityPosition: 0, communityName: 'A', sku: 'SENSOR', description: 'Sensor', qty: 1, unitList: 10, unitNet: 10, billing: 'monthly', startMonth: 1, termMonths: 36, concessionCode: null, ...p });

describe('the proposal’s products', () => {
  it('sums each community’s latest rate, leaves out the pilot and credits, and uses the display name', () => {
    const book = { SENSOR: { name: 'Sensor', displayName: 'Teton sensor' }, INSTALL: { name: 'Install' } } as unknown as PriceBook;
    const rows = productRows({ names: { items: { INSTALL: { name: 'Install', display: 'Installation' } } } } as never, book, [
      line({ qty: 10, unitNet: 50, pilot: true, startMonth: 1 }),
      line({ qty: 10, unitNet: 80, startMonth: 1 }),
      line({ qty: 10, unitNet: 95, startMonth: 13 }),
      line({ communityPosition: 1, qty: 5, unitNet: 95, startMonth: 4 }),
      line({ qty: 10, unitNet: -20, concessionCode: 'X' }),
      line({ sku: 'INSTALL', billing: 'one_time', qty: 15, unitNet: 100, termMonths: null }),
    ], US_MONEY);
    expect(rows).toEqual([
      { name: 'Teton sensor', qty: 15, monthly: '$1,425', oneTime: null },
      { name: 'Installation', qty: 15, monthly: null, oneTime: '$1,500' },
    ]);
  });
});

describe('the plan, the room’s people and who saw what', () => {
  it('keeps plan steps when the rep edits, and either side can check them off', async () => {
    const s = await insertSection(db, deal.quoteId, { pageId: 'overview', type: 'plan', body: newBody('plan') }, dana);
    const plan = (await listSections(db, deal.dealId)).find((x) => x.id === s.id)!;
    expect(plan.type).toBe('plan');
    const body = normalizeBody('plan', plan.body);
    expect(body.phases.map((p) => p.name)).toEqual(['Evaluate', 'Pilot', 'Decide']);
    const step = body.phases[1].steps[0];
    let checks = await setPlanCheck(db, deal.dealId, s.id, step.id, true, { name: 'Maria Santos', email: 'maria@abc.example' });
    expect(checks[`${s.id}:${step.id}`].by).toBe('Maria Santos');
    // The rep renames the step: it's still checked.
    body.phases[1].steps[0] = { ...step, text: 'Pick one to three pilot communities' };
    await updateSection(db, deal.quoteId, s.id, { body });
    const facts = await roomFacts(db, await listSections(db, deal.dealId), { dealId: deal.dealId, versionId: null, proposal: false, teamEmails: new Set() });
    expect(Object.keys(facts.checks)).toEqual([`${s.id}:${step.id}`]);
    await expect(setPlanCheck(db, deal.dealId, s.id, 'nope', true, { name: 'Maria Santos' })).rejects.toThrow('Step not found');
    checks = await setPlanCheck(db, deal.dealId, s.id, step.id, false, { name: 'Dana Lee' });
    expect(checks).toEqual({});
  });

  it('records the sections someone saw, once each, for the editor’s “Seen by”', async () => {
    const s = await insertSection(db, deal.quoteId, { pageId: 'overview', type: 'text', body: { body: 'Notes' } }, dana);
    await markSectionsSeen(db, deal.dealId, 'Maria@abc.example', [s.id, s.id, 999999]);
    await markSectionsSeen(db, deal.dealId, 'maria@abc.example', [s.id]);
    expect((await sectionSeen(db, deal.dealId))[s.id]).toEqual(['maria@abc.example']);
  });

  it('shows the prospect only the deal-aware sections that have something for them', async () => {
    for (const type of ['proposal', 'agreement', 'people', 'qa', 'booking'] as const) await insertSection(db, deal.quoteId, { pageId: 'resources', type }, dana);
    const kinds = async (allowComments: boolean) => {
      const made = await saveShareLink(db, deal.quoteId, { content: 'room', emails: ['Maria Santos <maria@abc.example>'], allowComments }, dana);
      const l = (await linkByToken(db, made.token))!;
      const room = (await roomForLink(db, l, null, { who: { email: 'maria@abc.example', team: false } }))!;
      return { types: room.roomSections.map((x) => x.type), room };
    };
    // A room-only link: no proposal; no agreement started; no booking page; Maria is on the link.
    const on = await kinds(true);
    expect(on.types).toContain('plan');
    expect(on.types).toContain('qa');
    expect(on.types).toContain('people');
    expect(on.types).not.toContain('proposal');
    expect(on.types).not.toContain('agreement');
    expect(on.types).not.toContain('booking');
    expect(on.room.facts.people).toEqual([{ name: 'Maria Santos', title: null, organization: null, signs: false }]);
    expect((await kinds(false)).types).not.toContain('qa');
  });
});
