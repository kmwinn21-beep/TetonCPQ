/**
 * The cost book in the database: published versions (cost_book_versions) and the draft an editor is working on
 * (price_book_settings 'costbook.draft'). Deals' margins use the latest published version.
 */
import type { Client } from '@libsql/client';
import { normalizeCostInputs, type CostInputs } from '@/lib/margin/costBook';

const DRAFT_KEY = 'costbook.draft';

export interface CostBookVersion {
  versionNo: number;
  inputs: CostInputs;
  note: string | null;
  publishedAt: string;
  publishedBy: string | null;
}
export interface CostBookState {
  live: CostBookVersion | null;
  /** The draft (unpublished changes), or null when there are none. */
  draft: { inputs: CostInputs; updatedAt: string; updatedBy: string | null } | null;
  history: Array<Omit<CostBookVersion, 'inputs'> & { changed: string[] }>;
}

const toVersion = (r: Record<string, unknown>): CostBookVersion => ({
  versionNo: Number(r.version_no),
  inputs: normalizeCostInputs(JSON.parse(String(r.inputs_json))),
  note: r.note == null ? null : String(r.note),
  publishedAt: String(r.published_at),
  publishedBy: r.name == null ? null : String(r.name),
});

/** The cost book in effect (latest published), or null before the first publish. */
export async function liveCostBook(db: Client): Promise<CostBookVersion | null> {
  const r = (await db.execute('SELECT v.*, u.name FROM cost_book_versions v LEFT JOIN users u ON u.id = v.published_by ORDER BY v.version_no DESC LIMIT 1')).rows[0];
  return r ? toVersion(r as Record<string, unknown>) : null;
}

export async function costBookState(db: Client): Promise<CostBookState> {
  const rows = (await db.execute('SELECT v.*, u.name FROM cost_book_versions v LEFT JOIN users u ON u.id = v.published_by ORDER BY v.version_no DESC')).rows.map((r) => toVersion(r as Record<string, unknown>));
  const d = (await db.execute({ sql: 'SELECT value, updated_at, updated_by FROM price_book_settings WHERE key = ?', args: [DRAFT_KEY] })).rows[0];
  let draft: CostBookState['draft'] = null;
  if (d?.value) {
    const who = d.updated_by == null ? null : String((await db.execute({ sql: 'SELECT name FROM users WHERE id = ?', args: [Number(d.updated_by)] })).rows[0]?.name ?? '') || null;
    draft = { inputs: normalizeCostInputs(JSON.parse(String(d.value))), updatedAt: String(d.updated_at ?? ''), updatedBy: who };
  }
  const history = rows.map((v, i) => {
    const prev = rows[i + 1]?.inputs;
    const changed = prev ? (Object.keys(v.inputs) as Array<keyof CostInputs>).filter((k) => v.inputs[k].value !== prev[k].value || v.inputs[k].source !== prev[k].source) : (Object.keys(v.inputs) as Array<keyof CostInputs>).filter((k) => v.inputs[k].value != null);
    const { inputs: _inputs, ...rest } = v;
    return { ...rest, changed };
  });
  return { live: rows[0] ?? null, draft, history };
}

/** Save the draft (the editor's working copy). */
export async function saveCostDraft(db: Client, inputs: unknown, userId: number | null): Promise<void> {
  const clean = normalizeCostInputs(inputs);
  await db.execute({
    sql: "INSERT INTO price_book_settings (key, value, updated_at, updated_by) VALUES (?, ?, datetime('now'), ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at, updated_by = excluded.updated_by",
    args: [DRAFT_KEY, JSON.stringify(clean), userId],
  });
}

export async function discardCostDraft(db: Client): Promise<void> {
  await db.execute({ sql: 'DELETE FROM price_book_settings WHERE key = ?', args: [DRAFT_KEY] });
}

/** Put the draft into effect as the next version. */
export async function publishCostBook(db: Client, userId: number | null, note: unknown): Promise<CostBookVersion> {
  const s = await costBookState(db);
  if (!s.draft) throw Object.assign(new Error('There are no changes to publish'), { status: 400 });
  const next = (s.live?.versionNo ?? 0) + 1;
  const text = String(note ?? '').replace(/\s+/g, ' ').trim().slice(0, 200) || null;
  await db.execute({ sql: 'INSERT INTO cost_book_versions (version_no, inputs_json, note, published_by) VALUES (?, ?, ?, ?)', args: [next, JSON.stringify(s.draft.inputs), text, userId] });
  await discardCostDraft(db);
  return (await liveCostBook(db))!;
}
