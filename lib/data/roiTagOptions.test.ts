import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createClient, type Client } from '@libsql/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { migrate } from '@/lib/db/migrate';
import { addRoiTagOption, listRoiTagOptions } from './roiTagOptions';

let db: Client;
let dir: string;
beforeAll(async () => {
  dir = mkdtempSync(path.join(tmpdir(), 'teton-roitags-'));
  db = createClient({ url: `file:${path.join(dir, 'test.db')}` });
  await migrate(db);
});
afterAll(() => {
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('permanent ROI tag options', () => {
  it('saves, lists and de-duplicates', async () => {
    expect(await listRoiTagOptions(db)).toEqual({ depts: [], types: [] });
    expect(await addRoiTagOption(db, 'dept', '  Quality ', null)).toBe('Quality');
    expect(await addRoiTagOption(db, 'dept', 'quality', null)).toBe('Quality');
    // A standard option is never saved again.
    expect(await addRoiTagOption(db, 'dept', 'finance', null)).toBe('Finance');
    expect(await addRoiTagOption(db, 'type', 'Compliance Readiness', null)).toBe('Compliance Readiness');
    expect(await listRoiTagOptions(db)).toEqual({ depts: ['Quality'], types: ['Compliance Readiness'] });
  });
  it('rejects empty names and unknown kinds', async () => {
    await expect(addRoiTagOption(db, 'dept', '   ', null)).rejects.toThrow('Enter a name');
    await expect(addRoiTagOption(db, 'x' as never, 'A', null)).rejects.toThrow();
  });
});
