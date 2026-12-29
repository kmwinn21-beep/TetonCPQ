import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createClient, type Client } from '@libsql/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { migrate } from '@/lib/db/migrate';
import { createDeal, getQuoteEditor, saveDraft, saveVersion } from './quotes';
import { newCommunity } from '@/lib/quote/draft';
import { insertSection, listSections, updateSection } from './roomSite';
import { roomForLink, saveRoom } from './dealRooms';
import { linkByToken, saveShareLink } from './shareLinks';
import { implementationFacts, roomFacts } from './roomFacts';
import { fillBody, newBody, normalizeBody } from '@/lib/resources/site';

let db: Client;
let dir: string;
let dana = 0;
let deal: { quoteId: number; dealId: number };
let v1 = 0;

beforeAll(async () => {
  dir = mkdtempSync(path.join(tmpdir(), 'teton-impl-'));
  db = createClient({ url: `file:${path.join(dir, 'test.db')}` });
  await migrate(db);
  dana = Number((await db.execute({ sql: "INSERT INTO users (email, name, role) VALUES ('dana@example.com', 'Dana Lee', 'rep') RETURNING id", args: [] })).rows[0].id);
  deal = await createDeal(db, 'Maple Grove', { userId: dana });
  const ed = (await getQuoteEditor(db, deal.quoteId))!;
  const d = ed.draft;
  await saveDraft(db, deal.quoteId, {
    ...d,
    communities: [{ ...newCommunity(0), id: 'c1', name: 'Site A', alBeds: 100, pilot: true }],
    schedule: { ...d.schedule, withPilot: true, pilotLengthMonths: 3 },
    implementation: { ...d.implementation, desiredGoLive: '2027-06-01' },
    resources: [{ id: 'r-it', role: 'IT lead', custom: true, description: 'Network and devices', stages: { implementation: { hours: 6, note: '' }, kickoff: { hours: 1, note: '' } } }],
  });
  v1 = (await saveVersion(db, deal.quoteId, 'one')).versionId;
  await saveRoom(db, deal.quoteId, { style: 'website', enabled: true });
});
afterAll(() => {
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('Implementation plan section', () => {
  it('starts with intro text, then the timeline, stages and resources; keeps each deal piece once', () => {
    const b = newBody('implementation');
    expect(b.blocks.map((x) => x.kind)).toEqual(['text', 'gantt', 'stages', 'resources']);
    expect(b.dates).toBe('dates');
    const n = normalizeBody('implementation', { blocks: [{ id: 'g', kind: 'gantt' }, { id: 'g2', kind: 'gantt' }, { id: 'x', kind: 'evil' }, { id: 't', kind: 'text', text: 'Hi {customer}', hidden: true }], dates: 'relative', fromKickoff: true });
    expect(n.blocks.map((x) => [x.id, x.kind, x.hidden])).toEqual([
      ['g', 'gantt', false],
      ['t', 'text', true],
      ['stages', 'stages', true],
      ['resources', 'resources', true],
    ]);
    expect(n).toMatchObject({ dates: 'relative', fromKickoff: true });
    const s = { id: 1, pageId: 'p', position: 0, type: 'implementation' as const, title: '', hidden: false, body: n, updatedAt: '' };
    expect((fillBody(s, 'Maple Grove').body as typeof n).blocks[1].text).toBe('Hi Maple Grove');
  });

  it('schedules the stages back from the pilot go-live, with the customer’s hours', async () => {
    const ed = (await getQuoteEditor(db, deal.quoteId))!;
    const f = implementationFacts(ed.draft, 1)!;
    expect(f.goLive).toBe('2027-06-01');
    expect(f.stages.length).toBeGreaterThan(2);
    expect(f.stages[0].start < '2027-06-01').toBe(true);
    expect(f.stages[0].id).toBe('evaluation');
    expect(f.kickoff).toBe(f.stages.find((s) => s.id === 'kickoff')?.start);
    expect(f.resources.rows).toEqual([expect.objectContaining({ role: 'IT lead', total: 7 })]);
    // The facts come from the version asked for.
    const facts = await roomFacts(db, await listSections(db, deal.dealId), { dealId: deal.dealId, versionId: v1, proposal: false, teamEmails: new Set<string>() });
    expect(facts.implementation).toBeUndefined();
  });

  it('shows the prospect only the pieces the rep shows, from the version the link shares', async () => {
    const made = await insertSection(db, deal.quoteId, { pageId: 'overview', type: 'implementation' }, dana);
    const sec = made.sections.find((x) => x.id === made.id)!;
    if (sec.type !== 'implementation') throw new Error('type');
    const blocks = sec.body.blocks.map((b) => (b.kind === 'stages' ? { ...b, hidden: true } : b));
    await updateSection(db, deal.quoteId, made.id, { body: { ...sec.body, blocks: [...blocks, { id: 'empty', kind: 'text', hidden: false, text: '  ' }] } });
    const link = await saveShareLink(db, deal.quoteId, { content: 'both', versionId: v1, emails: ['Maria Santos <maria@abc.example>'] }, dana);
    const l = (await linkByToken(db, link.token))!;
    const room = (await roomForLink(db, l, null, { who: { email: 'maria@abc.example', team: false } }))!;
    const s = room.roomSections.find((x) => x.id === made.id)!;
    if (s.type !== 'implementation') throw new Error('type');
    expect(s.body.blocks.map((b) => b.kind)).toEqual(['text', 'gantt', 'resources']);
    expect(room.facts.implementation?.versionNo).toBe(1);
    expect(room.facts.implementation?.goLive).toBe('2027-06-01');
  });
});
