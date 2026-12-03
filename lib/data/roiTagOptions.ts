/** Custom departments and ROI types saved for everyone (anyone signed in may add one). */
import type { Client } from '@libsql/client';
import { STD_DEPARTMENTS, STD_ROI_TYPES, cleanTagName, findOption, type TagKind } from '@/lib/quote/roiTags';

export type RoiTagOptions = { depts: string[]; types: string[] };

export async function listRoiTagOptions(db: Client): Promise<RoiTagOptions> {
  const r = await db.execute(`SELECT kind, name FROM roi_tag_options ORDER BY created_at, id`);
  const out: RoiTagOptions = { depts: [], types: [] };
  for (const row of r.rows) (row.kind === 'dept' ? out.depts : out.types).push(String(row.name));
  return out;
}

/** Saves a permanent option and returns its name as stored (an existing one with the same name, ignoring case, is reused). */
export async function addRoiTagOption(db: Client, kind: TagKind, raw: string, userId: number | null): Promise<string> {
  if (kind !== 'dept' && kind !== 'type') throw new Error('Unknown option kind');
  const name = cleanTagName(raw);
  if (!name) throw new Error('Enter a name');
  const saved = await listRoiTagOptions(db);
  const existing = findOption(name, kind === 'dept' ? [STD_DEPARTMENTS, saved.depts] : [STD_ROI_TYPES, saved.types]);
  if (existing) return existing;
  await db.execute({ sql: `INSERT OR IGNORE INTO roi_tag_options (kind, name, created_by) VALUES (?, ?, ?)`, args: [kind, name, userId] });
  return name;
}
