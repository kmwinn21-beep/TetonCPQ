import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createClient, type Client } from '@libsql/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { migrate } from '@/lib/db/migrate';
import { createDeal, getQuoteEditor, saveDraft } from './quotes';
import { addOption, getList, getTypes, mergeOption, reorderList, updateOption, usageOf } from './types';

let db: Client;
let dir: string;
let quoteId: number;
beforeAll(async () => {
  dir = mkdtempSync(path.join(tmpdir(), 'teton-types-'));
  db = createClient({ url: `file:${path.join(dir, 'test.db')}` });
  await migrate(db);
  ({ quoteId } = await createDeal(db, 'Acme Senior Living', { now: new Date(Date.UTC(2026, 10, 12)) }));
  const { draft } = (await getQuoteEditor(db, quoteId))!;
  draft.roiTags = { fallsHospitalization: { depts: ['Clinical', 'Quality'], type: 'Cost Avoidance' } };
  draft.roiCustom = { depts: ['Quality'], types: [] };
  draft.resources = [{ id: 'r1', role: 'IT', custom: false, stages: {} }];
  await saveDraft(db, quoteId, draft);
});
afterAll(() => {
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

const draftOf = async () => (await getQuoteEditor(db, quoteId))!.draft;

describe('Settings → Types', () => {
  it('starts with the built-ins, Care Staff its own department', async () => {
    const t = await getTypes(db);
    expect(t.departments.map((o) => o.name)).toContain('Care Staff');
    expect(t.careSettings.every((o) => o.locked)).toBe(true);
    expect(t.archiveReasons.find((o) => o.key === 'duplicate')?.meta.countsAs).toBe('not_counted');
  });

  it('adds options once (ignoring case) and lists what deals made', async () => {
    const a = await addOption(db, 'roiTypes', ' Compliance  Readiness ', { color: 'teal', bogus: 1 }, null);
    expect(a).toMatchObject({ name: 'Compliance Readiness', builtin: false, meta: { color: 'teal' } });
    expect((await addOption(db, 'roiTypes', 'compliance readiness', {}, null)).key).toBe(a.key);
    const u = await usageOf(db, 'departments');
    expect(u.counts.clinical).toBe(1);
    expect(u.madeOnDeals).toEqual([{ name: 'Quality', deals: [{ id: expect.any(Number), name: 'Acme Senior Living' }] }]);
  });

  it('carries a rename onto drafts and keeps built-ins found by their first name', async () => {
    await updateOption(db, 'departments', 'clinical', { name: 'Clinical Care' }, null);
    expect((await draftOf()).roiTags?.fallsHospitalization?.depts).toEqual(['Clinical Care', 'Quality']);
    await expect(updateOption(db, 'departments', 'sales', { name: 'revenue' }, null)).rejects.toThrow(/already exists/);
    await expect(updateOption(db, 'careSettings', 'il', { active: false }, null)).rejects.toThrow(/can’t be retired/);
  });

  it('merges a name made on deals into an option', async () => {
    const { moved } = await mergeOption(db, 'departments', { name: 'quality' }, 'operations', null);
    expect(moved).toBe(1);
    const d = await draftOf();
    expect(d.roiTags?.fallsHospitalization?.depts).toEqual(['Clinical Care', 'Operations']);
    expect((await usageOf(db, 'departments')).madeOnDeals).toEqual([]);
  });

  it('merges an option away and reorders', async () => {
    await mergeOption(db, 'roles', { key: 'it' }, 'facilities-director', null);
    expect((await draftOf()).resources[0].role).toBe('Facilities Director');
    expect((await getList(db, 'roles')).find((o) => o.key === 'it')?.active).toBe(false);
    const keys = (await getList(db, 'personas')).map((o) => o.key).reverse();
    expect((await reorderList(db, 'personas', keys, null)).map((o) => o.key)).toEqual(keys);
  });
});
