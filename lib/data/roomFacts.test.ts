import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createClient, type Client } from '@libsql/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { migrate } from '@/lib/db/migrate';
import { createDeal } from './quotes';
import { activityFor, getRoom, roomForLink, saveRoom } from './dealRooms';
import { insertSection, listSections, updateSection } from './roomSite';
import { addProspectComment, linkByToken, prospectNotifications, saveShareLink } from './shareLinks';
import { addComment, listSharedThreads } from './proposalComments';
import { addSaved, saveSection } from './savedSections';
import { setPerson } from './agreementDocs';
import { dealsPulse } from './dealPulse';
import { markSectionsSeen, productRows, proposalScope, roomFacts, sectionSeen, setPlanCheck } from './roomFacts';
import { US_MONEY } from '@/lib/money';
import { bookingEmbed, normalizeBody, newBody } from '@/lib/resources/site';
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
      // The pilot's credit on installation: a line of the same item, less than zero.
      line({ sku: 'INSTALL', billing: 'one_time', qty: 10, unitNet: -100, termMonths: null, concessionCode: 'INSTALL_CREDIT' }),
    ], US_MONEY);
    expect(rows).toEqual([
      { name: 'Teton sensor', qty: 15, monthly: '$1,425', oneTime: null, unit: '$95', per: 'unit', oneTimeNet: null, credit: null },
      { name: 'Installation', qty: 15, monthly: null, oneTime: '$1,500', unit: '$100', per: 'unit', oneTimeNet: '$500', credit: '$1,000' },
    ]);
  });
});

describe('the proposal’s scope', () => {
  const d = (ecall: string, products: string[] = []) => ({ products, communities: [], commercial: { ecall } }) as never;
  it('follows what it prices, then the deal’s products', () => {
    expect(proposalScope(d('none'), [line({ sku: 'TETON-PLATFORM', qty: 10, unitNet: 80 })])).toEqual({ mon: true, ecall: null, common: false });
    expect(proposalScope(d('none'), [line({ sku: 'BUNDLE-ECALL-INOVONICS', qty: 10, unitNet: 90 }), line({ sku: 'COMMON-AREA-MONTHLY', qty: 2, unitNet: 50 })])).toEqual({ mon: true, ecall: 'inovonics', common: true });
    expect(proposalScope(d('ble', ['ecall']), [])).toEqual({ mon: false, ecall: 'ble', common: false });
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
    // A room-only link: its proposal summary still shows (the rep put it there); no agreement started; no booking
    // page; Maria is on the link.
    const on = await kinds(true);
    expect(on.types).toContain('plan');
    expect(on.types).toContain('qa');
    expect(on.types).toContain('people');
    expect(on.types).toContain('proposal');
    expect(on.types).not.toContain('agreement');
    expect(on.types).not.toContain('booking');
    expect(on.room.facts.people).toEqual([{ name: 'Maria Santos', title: null, organization: null, signs: false }]);
    expect((await kinds(false)).types).not.toContain('qa');
    // Someone whose proposal access is off doesn't see the figures.
    await setPerson(db, deal.dealId, { kind: 'team', id: dana, name: 'Dana Lee', caps: { view: true, upload: true, review: true, people: true, finish: true, sign: true, log: true } }, { email: 'maria@abc.example', showProposal: false });
    const off = await kinds(true);
    expect(off.types).not.toContain('proposal');
    expect(off.room.facts.proposal).toBeNull();
  });
});

describe('around the room', () => {
  const planOf = async () => {
    const s = await insertSection(db, deal.quoteId, { pageId: 'overview', type: 'plan', title: 'Plan for {customer}', body: newBody('plan') }, dana);
    return { id: s.id, steps: normalizeBody('plan', (await listSections(db, deal.dealId)).find((x) => x.id === s.id)!.body).phases.flatMap((p) => p.steps) };
  };

  it('tells the owner when a prospect checks a step off (not their own team, and not once it’s unchecked)', async () => {
    const { id, steps } = await planOf();
    const mine = async () => (await prospectNotifications(db, dana, deal.quoteId)).filter((n) => n.kind === 'prospect_plan');
    await setPlanCheck(db, deal.dealId, id, steps[0].id, true, { name: 'Dana Lee', userId: dana });
    expect(await mine()).toEqual([]);
    await setPlanCheck(db, deal.dealId, id, steps[1].id, true, { name: 'Jordan Park', email: 'jordan@abc.example' }, { notify: dana });
    expect((await mine()).map((n) => [n.who, n.plan])).toEqual([['Jordan Park', { step: 'Internal review', title: 'Plan for {customer}' }]]);
    await setPlanCheck(db, deal.dealId, id, steps[1].id, false, { name: 'Jordan Park' });
    expect(await mine()).toEqual([]);
  });

  it('shows section views and check-offs on the Activity tab', async () => {
    const { id, steps } = await planOf();
    await markSectionsSeen(db, deal.dealId, 'jamie@abc.example', [id]);
    await setPlanCheck(db, deal.dealId, id, steps[2].id, true, { name: 'Jamie Kim', email: 'jamie@abc.example' });
    const a = await activityFor(db, deal.quoteId);
    expect(a.site?.sections.some((x) => x.key === `s${id}` && x.title === 'Plan for Maple Grove')).toBe(true);
    expect(a.site?.seen[`s${id}|jamie@abc.example`]).toBeTruthy();
    expect(a.site?.checks[0]).toMatchObject({ by: 'Jamie Kim', step: 'Pick the pilot communities' });
    expect(a.people.some((p) => p.email === 'jamie@abc.example')).toBe(true);
  });

  it('counts a prospect’s check-off in Insights, not the team’s', async () => {
    const { id, steps } = await planOf();
    await setPlanCheck(db, deal.dealId, id, steps[3].id, true, { name: 'Riley Chen', email: 'riley@abc.example' });
    await setPlanCheck(db, deal.dealId, id, steps[4].id, true, { name: 'Dana Lee', userId: dana });
    const p = await dealsPulse(db, [{ dealId: deal.dealId, quoteId: deal.quoteId, customerName: 'Maple Grove' }]);
    const mine = p.feed.filter((f) => f.id.startsWith('pc-'));
    expect(mine.map((f) => f.text)).toContain(`checked off “${steps[3].text}”`);
    expect(mine.map((f) => f.text)).not.toContain(`checked off “${steps[4].text}”`);
  });

  it('a saved plan is a copy without its check-offs', async () => {
    const { id, steps } = await planOf();
    await setPlanCheck(db, deal.dealId, id, steps[0].id, true, { name: 'Maria Santos', email: 'maria@abc.example' });
    const saved = await saveSection(db, deal.quoteId, id, { name: 'Pilot plan' }, { id: dana, role: 'rep' });
    const other = await createDeal(db, 'Cedar Ridge', { userId: dana });
    await saveRoom(db, other.quoteId, { style: 'website', enabled: true });
    const made = await addSaved(db, other.quoteId, saved.id, { pageId: 'overview' }, { id: dana, role: 'rep' });
    const facts = await roomFacts(db, made.sections, { dealId: other.dealId, versionId: null, proposal: false, teamEmails: new Set() });
    expect(made.sections.find((x) => x.id === made.id)?.type).toBe('plan');
    expect(facts.checks).toEqual({});
  });

  it('switching to classic and back keeps the sections and their check-offs', async () => {
    const before = (await listSections(db, deal.dealId)).map((x) => x.id);
    const checks = (await roomFacts(db, await listSections(db, deal.dealId), { dealId: deal.dealId, versionId: null, proposal: false, teamEmails: new Set() })).checks;
    await saveRoom(db, deal.quoteId, { style: 'classic' });
    await saveRoom(db, deal.quoteId, { style: 'website' });
    expect((await getRoom(db, deal.dealId, dana)).style).toBe('website');
    const after = await listSections(db, deal.dealId);
    expect(after.map((x) => x.id)).toEqual(before);
    expect((await roomFacts(db, after, { dealId: deal.dealId, versionId: null, proposal: false, teamEmails: new Set() })).checks).toEqual(checks);
  });

  it('a question asked in the room gets the team’s answer back there', async () => {
    const qa = await insertSection(db, deal.quoteId, { pageId: 'resources', type: 'qa' }, dana);
    const made = await saveShareLink(db, deal.quoteId, { content: 'room', emails: ['Riley Chen <riley@abc.example>'] }, dana);
    const l = (await linkByToken(db, made.token))!;
    const q = await addProspectComment(db, l, { email: 'riley@abc.example', name: 'Riley Chen' }, { block: `qa:${qa.id}`, label: 'Questions and answers', body: 'Does the sensor record video?' });
    expect((await prospectNotifications(db, dana, deal.quoteId)).some((n) => n.kind === 'prospect_comment' && n.commentId === q)).toBe(true);
    await addComment(db, l.versionId, { parentId: q, body: 'No: depth and motion only.' }, { id: dana, name: 'Dana Lee', role: 'rep' });
    const t = (await listSharedThreads(db, l.versionId, l.id)).find((x) => x.id === q)!;
    expect(t.block).toBe(`qa:${qa.id}`);
    expect(t.replies.map((r) => [r.author.name, r.prospect, r.body])).toEqual([['Dana Lee', null, 'No: depth and motion only.']]);
  });
});

describe('booking pages in the room', () => {
  it('frames the scheduling sites that allow it, and only those', () => {
    expect(bookingEmbed('https://calendly.com/dana-lee/30min')).toBe('https://calendly.com/dana-lee/30min?hide_gdpr_banner=1');
    expect(bookingEmbed('https://meetings.hubspot.com/dana-lee')).toBe('https://meetings.hubspot.com/dana-lee?embed=true');
    expect(bookingEmbed('https://cal.com/dana-lee')).toBe('https://cal.com/dana-lee');
    expect(bookingEmbed('https://calendar.google.com/calendar/appointments/schedules/abc')).toBe('https://calendar.google.com/calendar/appointments/schedules/abc?gv=true');
    expect(bookingEmbed('https://outlook.office365.com/owa/calendar/Teton@abc/bookings/')).toBeNull();
    expect(bookingEmbed('http://calendly.com/dana')).toBeNull();
    expect(bookingEmbed('not a url')).toBeNull();
    expect(bookingEmbed(null)).toBeNull();
  });
});
