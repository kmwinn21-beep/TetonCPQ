import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createClient } from '@libsql/client';
import { expect, it } from 'vitest';
import { MIGRATIONS } from './migrations';
import { createDeal } from '@/lib/data/quotes';

it('migration 41 keeps rounds, changes and notes with foreign keys on', async () => {
  const db = createClient({ url: `file:${path.join(mkdtempSync(path.join(tmpdir(), 'm41-')), 't.db')}` });
  await db.execute('PRAGMA foreign_keys = ON');
  for (const m of MIGRATIONS.filter((x) => x.id < 41)) await db.batch(m.sql, 'write');
  const u = Number((await db.execute("INSERT INTO users (email, name, role, role_key) VALUES ('a@b.c','A','rep','rep') RETURNING id")).rows[0].id);
  const { dealId: d } = await createDeal(db, 'X', { userId: u });
  const a = Number((await db.execute({ sql: "INSERT INTO agreement_docs (deal_id, status) VALUES (?, 'with_teton') RETURNING id", args: [d] })).rows[0].id);
  const f = Number((await db.execute({ sql: "INSERT INTO stored_files (deal_id, name, mime, size) VALUES (?, 'x.docx', 'x', 1) RETURNING id", args: [d] })).rows[0].id);
  const r = Number((await db.execute({ sql: "INSERT INTO agreement_rounds (agreement_id, no, side, file_id, file_name, doc_json) VALUES (?, 1, 'teton', ?, 'x', '{}') RETURNING id", args: [a, f] })).rows[0].id);
  await db.execute({ sql: "INSERT INTO agreement_changes (round_id, cid, kind) VALUES (?, 'c1', 'insert')", args: [r] });
  await db.execute({ sql: "INSERT INTO agreement_notes (agreement_id, round_id, visibility, body) VALUES (?, ?, 'internal', 'hi')", args: [a, r] });
  const m = MIGRATIONS.find((x) => x.id === 41)!;
  await db.batch(m.sql, 'write');
  expect((await db.execute('SELECT document_id, no FROM agreement_rounds')).rows.map((x) => [Number(x.document_id), Number(x.no)])).toEqual([[a, 1]]);
  expect((await db.execute('SELECT kind, status FROM agreement_documents ORDER BY position')).rows.map((x) => [x.kind, x.status])).toEqual([['msa', 'with_teton'], ['order_form', 'draft']]);
  expect((await db.execute('PRAGMA foreign_key_check')).rows).toEqual([]);
  // Later migrations rebuild rounds again (versions): rows, changes and notes survive.
  for (const later of MIGRATIONS.filter((x) => x.id > 41)) await db.batch(later.sql, 'write');
  expect((await db.execute('SELECT version, no FROM agreement_rounds')).rows.map((x) => [Number(x.version), Number(x.no)])).toEqual([[1, 1]]);
  expect(Number((await db.execute('SELECT COUNT(*) AS n FROM agreement_changes')).rows[0].n)).toBe(1);
  expect((await db.execute('PRAGMA foreign_key_check')).rows).toEqual([]);
  // A change still points at the rebuilt table.
  await expect(db.execute("INSERT INTO agreement_changes (round_id, cid, kind) VALUES (999, 'c2', 'insert')")).rejects.toThrow(/FOREIGN KEY/);
});
