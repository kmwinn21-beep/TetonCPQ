import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createClient, type Client } from '@libsql/client';
import { afterAll, describe, expect, it } from 'vitest';
import { migrate } from './migrate';

describe('migrate on a cold start (seed once)', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'teton-mig-'));
  const raw = createClient({ url: `file:${path.join(dir, 'm.db')}` });
  afterAll(() => {
    raw.close();
    rmSync(dir, { recursive: true, force: true });
  });
  let calls = 0;
  const db = new Proxy(raw, {
    get(t, k) {
      const v = (t as unknown as Record<string | symbol, unknown>)[k];
      if (k === 'execute' || k === 'batch') return (...a: unknown[]) => (calls++, (v as (...x: unknown[]) => unknown).apply(t, a));
      return typeof v === 'function' ? v.bind(t) : v;
    },
  }) as Client;

  it('seeds the first time, then takes one round trip while nothing changed', async () => {
    await migrate(db);
    expect(Number((await raw.execute('SELECT COUNT(*) AS n FROM products')).rows[0].n)).toBeGreaterThan(0);
    calls = 0;
    await migrate(db);
    expect(calls).toBe(1);
  });

  it('seeds again when the seed changed (a new release)', async () => {
    await raw.execute("UPDATE _meta SET value = 'old' WHERE key = 'seed'");
    await raw.execute("DELETE FROM products WHERE sku = 'TETON-PLATFORM'");
    calls = 0;
    await migrate(db);
    expect(calls).toBeGreaterThan(1);
    expect((await raw.execute("SELECT sku FROM products WHERE sku = 'TETON-PLATFORM'")).rows).toHaveLength(1);
  });
});
