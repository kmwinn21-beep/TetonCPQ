/**
 * Default proposal text (lib/proposal/defaults.ts): the draft edited in Templates → Default text, published
 * revisions, and pinning each proposal version to the revision it was made with.
 */
import type { Client } from '@libsql/client';
import { cleanRichText } from '@/lib/proposal/richText';
import { countChanges, EMPTY_DEFAULTS, sanitizeDefaults, type ProposalDefaults } from '@/lib/proposal/defaults';
import { DEFAULT_LAYOUT } from '@/lib/proposal/layout';

type Exec = Pick<Client, 'execute'>;

const parse = (json: unknown): ProposalDefaults => {
  try {
    // Stored HTML was cleaned on the way in.
    return sanitizeDefaults(JSON.parse(String(json ?? '{}')), (h) => h);
  } catch {
    return structuredClone(EMPTY_DEFAULTS);
  }
};

// Published revisions never change: kept once read.
const revCache = new Map<number, ProposalDefaults>();

/** The newest published revision's number (0: nothing published, the built-in wording). */
export async function latestRev(db: Exec): Promise<number> {
  const rs = await db.execute('SELECT MAX(id) AS id FROM proposal_defaults_revs');
  return Number(rs.rows[0]?.id ?? 0) || 0;
}

/** The defaults of one revision (0 or unknown: none). */
export async function defaultsAt(db: Exec, rev: number | null | undefined): Promise<ProposalDefaults> {
  if (!rev) return structuredClone(EMPTY_DEFAULTS);
  const hit = revCache.get(rev);
  if (hit) return hit;
  const rs = await db.execute({ sql: 'SELECT data_json FROM proposal_defaults_revs WHERE id = ?', args: [rev] });
  if (!rs.rows.length) return structuredClone(EMPTY_DEFAULTS);
  const d = parse(rs.rows[0].data_json);
  revCache.set(rev, d);
  return d;
}

/** The defaults in use now (the newest revision). */
export async function publishedDefaults(db: Exec): Promise<{ rev: number; defaults: ProposalDefaults }> {
  const rev = await latestRev(db);
  return { rev, defaults: await defaultsAt(db, rev) };
}

export interface DefaultsDraft {
  defaults: ProposalDefaults;
  published: ProposalDefaults;
  rev: number;
  changes: number;
  updatedAt: string | null;
  updatedBy: string | null;
}

/** The draft being edited (the published defaults when nobody has changed anything since). */
export async function getDefaultsDraft(db: Exec): Promise<DefaultsDraft> {
  const { rev, defaults: published } = await publishedDefaults(db);
  const rs = await db.execute(`SELECT d.data_json, d.updated_at, u.name AS who FROM proposal_defaults_draft d LEFT JOIN users u ON u.id = d.updated_by WHERE d.id = 1`);
  const defaults = rs.rows.length ? parse(rs.rows[0].data_json) : structuredClone(published);
  return { defaults, published, rev, changes: countChanges(defaults, published), updatedAt: rs.rows[0] ? String(rs.rows[0].updated_at) : null, updatedBy: rs.rows[0]?.who ? String(rs.rows[0].who) : null };
}

/** Change parts of the draft ({ text, pages, blocks, categories, layout }; omitted parts are kept). */
export async function saveDefaultsDraft(db: Exec, patch: Partial<Record<keyof ProposalDefaults, unknown>>, userId: number | null): Promise<DefaultsDraft> {
  const cur = (await getDefaultsDraft(db)).defaults;
  const next = sanitizeDefaults({ ...cur, ...Object.fromEntries(Object.entries(patch).filter(([k]) => k in EMPTY_DEFAULTS)) }, cleanRichText);
  await db.execute({
    sql: `INSERT INTO proposal_defaults_draft (id, data_json, updated_by, updated_at) VALUES (1, ?, ?, datetime('now'))
          ON CONFLICT(id) DO UPDATE SET data_json = excluded.data_json, updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
    args: [JSON.stringify(next), userId],
  });
  return getDefaultsDraft(db);
}

/** Throw the draft away (back to the published defaults). */
export async function discardDefaultsDraft(db: Exec): Promise<DefaultsDraft> {
  await db.execute('DELETE FROM proposal_defaults_draft WHERE id = 1');
  return getDefaultsDraft(db);
}

async function publishData(db: Exec, data: ProposalDefaults, note: string | null, userId: number | null): Promise<number> {
  const rs = await db.execute({
    sql: 'INSERT INTO proposal_defaults_revs (data_json, note, published_by) VALUES (?, ?, ?) RETURNING id',
    args: [JSON.stringify(data), note?.trim().slice(0, 500) || null, userId],
  });
  await db.execute('DELETE FROM proposal_defaults_draft WHERE id = 1');
  return Number(rs.rows[0].id);
}

/** Publish the draft: new deals and the next version of every open deal use it. */
export async function publishDefaults(db: Exec, note: string | null, userId: number | null): Promise<number> {
  const d = await getDefaultsDraft(db);
  if (!d.changes) throw new Error('Nothing to publish');
  return publishData(db, d.defaults, note, userId);
}

/** Publish an earlier revision again. */
export async function rollbackDefaults(db: Exec, rev: number, userId: number | null): Promise<number> {
  const rs = await db.execute({ sql: 'SELECT id FROM proposal_defaults_revs WHERE id = ?', args: [rev] });
  if (!rs.rows.length && rev !== 0) throw new Error('Revision not found');
  return publishData(db, await defaultsAt(db, rev), rev ? `Rolled back to #${rev}` : 'Rolled back to the built-in wording', userId);
}

export interface DefaultsRevision {
  id: number;
  note: string | null;
  by: string | null;
  at: string;
  changes: number;
}

/** Published revisions, newest first (with how much each changed from the one before). */
export async function defaultsHistory(db: Exec): Promise<DefaultsRevision[]> {
  const rs = await db.execute(`SELECT r.id, r.note, r.published_at, u.name AS who FROM proposal_defaults_revs r LEFT JOIN users u ON u.id = r.published_by ORDER BY r.id DESC LIMIT 50`);
  const out: DefaultsRevision[] = [];
  for (let i = 0; i < rs.rows.length; i++) {
    const r = rs.rows[i];
    const id = Number(r.id);
    const prev = rs.rows[i + 1] ? Number(rs.rows[i + 1].id) : 0;
    out.push({ id, note: r.note == null ? null : String(r.note), by: r.who == null ? null : String(r.who), at: String(r.published_at), changes: countChanges(await defaultsAt(db, id), await defaultsAt(db, prev)) });
  }
  return out;
}

/**
 * Who a publish reaches: open deals (not archived) whose active version doesn't reword any of the changed text
 * (they pick the new wording up in their next version), and those that do (they keep their own).
 */
export async function publishImpact(db: Exec): Promise<{ pickUp: number; ownWording: number; changedKeys: number; elements: Array<{ kind: string; change: 'new' | 'changed' | 'builtin' }> }> {
  const d = await getDefaultsDraft(db);
  // Element starters that change: + Add uses them from now on (elements already on proposals keep their content).
  const de = d.defaults.elements as Record<string, unknown>;
  const pe = d.published.elements as Record<string, unknown>;
  const elements = [...new Set([...Object.keys(de), ...Object.keys(pe)])]
    .filter((k) => JSON.stringify(de[k]) !== JSON.stringify(pe[k]))
    .map((kind) => ({ kind, change: !de[kind] ? ('builtin' as const) : !pe[kind] ? ('new' as const) : ('changed' as const) }));
  const keys = [...new Set([...Object.keys(d.defaults.text), ...Object.keys(d.published.text)])].filter((k) => d.defaults.text[k] !== d.published.text[k]);
  const rs = await db.execute(`SELECT pt.edits_json FROM deals dl JOIN quotes q ON q.deal_id = dl.id
    LEFT JOIN proposal_text pt ON pt.quote_version_id = q.active_version_id
    WHERE dl.archived_at IS NULL AND q.active_version_id IS NOT NULL`);
  let pickUp = 0;
  let ownWording = 0;
  for (const r of rs.rows) {
    let edits: Record<string, unknown> = {};
    try {
      edits = JSON.parse(String(r.edits_json ?? '{}')) as Record<string, unknown>;
    } catch {
      /* none */
    }
    if (keys.some((k) => edits[k] != null || edits[k.split('@')[0]] != null)) ownWording++;
    else pickUp++;
  }
  return { pickUp, ownWording, changedKeys: keys.length, elements };
}

/**
 * A new version's proposal uses the newest defaults (its wording and layout carry over from the version it was based
 * on; only the defaults under them move on). A deal's first version starts from the default layout.
 */
export async function pinDefaults(db: Exec, versionId: number, userId: number | null, opts: { first?: boolean } = {}): Promise<void> {
  const { rev, defaults } = await publishedDefaults(db);
  const layout = opts.first && defaults.layout ? JSON.stringify({ ...structuredClone(DEFAULT_LAYOUT), ...defaults.layout }) : null;
  // Nothing published: the built-in wording needs no row of its own.
  if (!rev) {
    await db.execute({ sql: 'UPDATE proposal_text SET defaults_rev = NULL WHERE quote_version_id = ?', args: [versionId] });
    return;
  }
  await db.execute({
    sql: `INSERT INTO proposal_text (quote_version_id, edits_json, layout_json, defaults_rev, updated_by, updated_at) VALUES (?, '{}', ?, ?, ?, datetime('now'))
          ON CONFLICT(quote_version_id) DO UPDATE SET defaults_rev = excluded.defaults_rev`,
    args: [versionId, layout, rev || null, userId],
  });
}

/** The defaults a version's proposal was made with. */
export async function defaultsForVersion(db: Exec, versionId: number): Promise<{ rev: number; defaults: ProposalDefaults }> {
  const rs = await db.execute({ sql: 'SELECT defaults_rev FROM proposal_text WHERE quote_version_id = ?', args: [versionId] });
  const rev = Number(rs.rows[0]?.defaults_rev ?? 0) || 0;
  return { rev, defaults: await defaultsAt(db, rev) };
}
