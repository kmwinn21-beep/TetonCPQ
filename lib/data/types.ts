/**
 * Settings → Types storage (type_options). Anyone signed in may add an option (saving one from a deal as permanent);
 * renaming, reordering, retiring and merging need the "Manage types" permission (checked by the routes).
 * A rename or merge is carried onto every deal's draft that uses the option; sent versions keep what they said.
 */
import type { Client } from '@libsql/client';
import { activeOf, byName, cleanMeta, cleanName, LISTS, listDef, newKey, resolveList, type ListDef, type ListKey, type OptionMeta, type StoredOption, type TypeOption, type TypesSnapshot } from '@/lib/types/lists';
import { ROI_COMPONENT_KEYS, roiTagOf, sanitizeRoiTags } from '@/lib/quote/roiTags';
import { DRAFT_LISTS, optionOf, refsOn, rewriteRefs, type Ref } from '@/lib/types/refs';
import { asStakeholder } from '@/lib/stakeholders';

const err = (message: string, status = 400) => Object.assign(new Error(message), { status });

export function defOf(k: unknown): ListDef {
  const d = listDef(String(k));
  if (!d) throw err('Unknown list');
  return d;
}

async function storedRows(db: Client, list?: ListKey): Promise<Map<ListKey, StoredOption[]>> {
  // Before migration 57 (old databases mid-upgrade, migration tests) there are only the built-ins.
  const r = await db.execute({
    sql: `SELECT o.list, o.key, o.name, o.position, o.active, o.meta_json, o.created_at, u.name AS by_name
          FROM type_options o LEFT JOIN users u ON u.id = o.created_by ${list ? 'WHERE o.list = ?' : ''}`,
    args: list ? [list] : [],
  }).catch((e: unknown) => {
    if (String(e).includes('no such table')) return { rows: [] as Array<Record<string, unknown>> };
    throw e;
  });
  const out = new Map<ListKey, StoredOption[]>();
  for (const row of r.rows) {
    const k = String(row.list) as ListKey;
    let meta: unknown = {};
    try {
      meta = JSON.parse(String(row.meta_json ?? '{}'));
    } catch {}
    out.set(k, [...(out.get(k) ?? []), { key: String(row.key), name: String(row.name), position: Number(row.position), active: Number(row.active) === 1, meta, addedBy: row.by_name == null ? null : String(row.by_name), addedAt: row.created_at == null ? null : String(row.created_at) }]);
  }
  return out;
}

/** Every list as the app sees it. */
export async function getTypes(db: Client): Promise<TypesSnapshot> {
  const rows = await storedRows(db);
  return Object.fromEntries(LISTS.map((l) => [l.key, resolveList(l, rows.get(l.key) ?? [])])) as TypesSnapshot;
}

export async function getList(db: Client, list: ListKey): Promise<TypeOption[]> {
  return resolveList(defOf(list), (await storedRows(db, list)).get(list) ?? []);
}

async function upsert(db: Client, list: ListKey, o: TypeOption, userId: number | null) {
  await db.execute({
    sql: `INSERT INTO type_options (list, key, name, position, active, meta_json, created_by) VALUES (?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT (list, key) DO UPDATE SET name = excluded.name, position = excluded.position, active = excluded.active,
            meta_json = excluded.meta_json, updated_at = datetime('now')`,
    args: [list, o.key, o.name, o.position, o.active ? 1 : 0, JSON.stringify(o.meta), userId],
  });
}

/**
 * Adds an option (or returns the one with that name, ignoring case; a retired one comes back). Anyone signed in may,
 * so a rep can save an option from a deal for everyone.
 */
export async function addOption(db: Client, list: ListKey, rawName: string, meta: unknown, userId: number | null): Promise<TypeOption> {
  const def = defOf(list);
  const name = cleanName(rawName);
  if (!name) throw err('Enter a name');
  const opts = await getList(db, list);
  const existing = byName(opts, name);
  if (existing) {
    if (!existing.active) await upsert(db, list, { ...existing, active: true }, userId);
    return { ...existing, active: true };
  }
  const o: TypeOption = { key: newKey(opts, name), name, builtin: false, active: true, position: Math.max(-1, ...opts.map((x) => x.position)) + 1, meta: cleanMeta(def, meta) };
  await upsert(db, list, o, userId);
  return o;
}

/** Name, details or active state of an option. A rename is carried onto deals' drafts. */
export async function updateOption(db: Client, list: ListKey, key: string, patch: { name?: unknown; meta?: unknown; active?: unknown }, userId: number | null): Promise<TypeOption> {
  const def = defOf(list);
  const opts = await getList(db, list);
  const o = opts.find((x) => x.key === key);
  if (!o) throw err('That option no longer exists', 404);
  const next: TypeOption = { ...o };
  if (patch.name !== undefined && !(def.fixedNames && o.builtin)) {
    const name = cleanName(patch.name);
    if (!name) throw err('Enter a name');
    const clash = byName(opts, name);
    if (clash && clash.key !== key) throw err(`“${clash.name}” already exists. Merge into it instead.`, 409);
    next.name = name;
  }
  if (patch.meta !== undefined) next.meta = { ...o.meta, ...cleanMeta(def, patch.meta) };
  if (patch.active !== undefined) {
    if (!patch.active && o.locked) throw err(`${o.name} is needed by the app and can’t be retired`);
    next.active = !!patch.active;
  }
  await upsert(db, list, next, userId);
  if (next.name !== o.name) await carryOnto(db, list, (v) => (optionOf(opts, v)?.key === key ? toRef(next) : null));
  return next;
}

/** New order: the keys in order (any missing keep their place after these). */
export async function reorderList(db: Client, list: ListKey, keys: unknown, userId: number | null): Promise<TypeOption[]> {
  if (!Array.isArray(keys)) throw err('Send the new order');
  const opts = await getList(db, list);
  const order = [...keys.map(String).filter((k) => opts.some((o) => o.key === k)), ...opts.map((o) => o.key).filter((k) => !keys.includes(k))];
  for (const [i, k] of order.entries()) {
    const o = opts.find((x) => x.key === k)!;
    if (o.position !== i) await upsert(db, list, { ...o, position: i }, userId);
  }
  return getList(db, list);
}

/**
 * Merges `from` into `into`: every deal using `from` (or, for an option made on deals, using that name) switches to
 * `into`; then `from` goes (an added option is removed, a built-in is retired).
 */
export async function mergeOption(db: Client, list: ListKey, from: { key?: string; name?: string }, intoKey: string, userId: number | null): Promise<{ moved: number }> {
  const opts = await getList(db, list);
  const into = opts.find((o) => o.key === intoKey);
  if (!into) throw err('Pick what to merge into');
  const src = from.key ? opts.find((o) => o.key === from.key) : null;
  if (from.key && !src) throw err('That option no longer exists', 404);
  if (src?.key === into.key) throw err('Pick a different option to merge into');
  if (src?.locked) throw err(`${src.name} is needed by the app and can’t be merged away`);
  const name = from.name ? cleanName(from.name).toLowerCase() : '';
  if (!src && !name) throw err('Pick what to merge');
  const match = (v: string) => (src ? optionOf(opts, v)?.key === src.key : !optionOf(opts, v) && v.trim().toLowerCase() === name);
  const moved = await carryOnto(db, list, (v) => (match(v) ? toRef(into) : null));
  if (src) {
    if (src.builtin) await upsert(db, list, { ...src, active: false }, userId);
    else await db.execute({ sql: 'DELETE FROM type_options WHERE list = ? AND key = ?', args: [list, src.key] });
  }
  return { moved };
}

const toRef = (o: TypeOption): Ref => ({ key: o.key, name: o.name, builtin: o.builtin });

/** Applies a rewrite to whatever stores this list. Returns how many deals (or templates) changed. */
async function carryOnto(db: Client, list: ListKey, pick: (value: string) => Ref | null): Promise<number> {
  let n = 0;
  if (DRAFT_LISTS.includes(list)) {
    const r = await db.execute("SELECT id, inputs_json FROM quote_versions WHERE status = 'draft'");
    for (const row of r.rows) {
      let d: unknown;
      try {
        d = JSON.parse(String(row.inputs_json));
      } catch {
        continue;
      }
      if (rewriteRefs(list, d, pick)) {
        await db.execute({ sql: 'UPDATE quote_versions SET inputs_json = ? WHERE id = ?', args: [JSON.stringify(d), row.id] });
        n++;
      }
    }
  } else if (list === 'geographies') {
    for (const row of (await db.execute('SELECT id, details FROM deals WHERE details IS NOT NULL')).rows) {
      try {
        const d = JSON.parse(String(row.details)) as { geography?: string };
        const next = d.geography ? pick(d.geography) : null;
        if (next && next.key !== d.geography) {
          d.geography = next.key;
          await db.execute({ sql: 'UPDATE deals SET details = ? WHERE id = ?', args: [JSON.stringify(d), row.id] });
          n++;
        }
      } catch {}
    }
  } else if (list === 'stakeholderTypes') {
    // Each person's types (keys) on Deal details; a merge can leave the same type twice.
    for (const row of (await db.execute('SELECT id, details FROM deals WHERE details IS NOT NULL')).rows) {
      try {
        const d = JSON.parse(String(row.details)) as { signatories?: Array<{ types?: string[] }> };
        let changed = false;
        for (const p of d.signatories ?? []) {
          if (!Array.isArray(p.types)) continue;
          const next = [...new Set(p.types.map((t) => pick(t)?.key ?? t))];
          if (JSON.stringify(next) !== JSON.stringify(p.types)) (p.types = next), (changed = true);
        }
        if (changed) {
          await db.execute({ sql: 'UPDATE deals SET details = ? WHERE id = ?', args: [JSON.stringify(d), row.id] });
          n++;
        }
      } catch {}
    }
  } else if (list === 'archiveReasons') {
    for (const row of (await db.execute('SELECT id, archive_reason FROM deals WHERE archive_reason IS NOT NULL')).rows) {
      const next = pick(String(row.archive_reason));
      if (next && next.key !== row.archive_reason) {
        await db.execute({ sql: 'UPDATE deals SET archive_reason = ? WHERE id = ?', args: [next.key, row.id] });
        n++;
      }
    }
  } else if (list === 'personas') {
    for (const row of (await db.execute("SELECT id, persona FROM bc_templates WHERE persona <> ''")).rows) {
      const next = pick(String(row.persona));
      if (next && next.name !== row.persona) {
        await db.execute({ sql: 'UPDATE bc_templates SET persona = ? WHERE id = ?', args: [next.name, row.id] });
        n++;
      }
    }
  }
  return n;
}

export interface Usage {
  /** Deals (templates, for personas) using each option, by key. */
  counts: Record<string, number>;
  /** Names used on deals that aren't options: made for one deal ("Made on deals"). */
  madeOnDeals: Array<{ name: string; deals: Array<{ id: number; name: string }> }>;
}

/** Where each value of a list is used: [value, deal id, deal name][]. */
async function uses(db: Client, list: ListKey): Promise<Array<[string, number, string]>> {
  const out: Array<[string, number, string]> = [];
  if (DRAFT_LISTS.includes(list)) {
    const r = await db.execute(
      `SELECT d.id, d.customer_name, v.inputs_json FROM quote_versions v JOIN quotes q ON q.id = v.quote_id JOIN deals d ON d.id = q.deal_id WHERE v.status = 'draft'`,
    );
    for (const row of r.rows) {
      let d: unknown;
      try {
        d = JSON.parse(String(row.inputs_json));
      } catch {
        continue;
      }
      const refs = refsOn(list, d);
      // Components without saved tags (or old group tags that carry over) use the suggested ones.
      if (list === 'departments' || list === 'roiTypes') {
        const tags = sanitizeRoiTags((d as { roiTags?: unknown }).roiTags);
        for (const k of ROI_COMPONENT_KEYS) if (!tags?.[k]) refs.push(...(list === 'departments' ? roiTagOf(undefined, k).depts : [roiTagOf(undefined, k).type ?? '']).filter(Boolean));
      }
      for (const v of new Set(refs.map((x) => x.trim()))) out.push([v, Number(row.id), String(row.customer_name)]);
      // Options a rep made for this deal only, even when nothing uses them yet.
      if (list === 'departments' || list === 'roiTypes') {
        const c = (d as { roiCustom?: { depts?: unknown; types?: unknown } }).roiCustom;
        const names = list === 'departments' ? c?.depts : c?.types;
        if (Array.isArray(names)) for (const v of names) if (typeof v === 'string') out.push([v, Number(row.id), String(row.customer_name)]);
      }
    }
  } else if (list === 'geographies') {
    for (const row of (await db.execute('SELECT id, customer_name, details FROM deals WHERE details IS NOT NULL')).rows) {
      try {
        const g = (JSON.parse(String(row.details)) as { geography?: string }).geography;
        if (g) out.push([g, Number(row.id), String(row.customer_name)]);
      } catch {}
    }
  } else if (list === 'stakeholderTypes') {
    for (const row of (await db.execute('SELECT id, customer_name, details FROM deals WHERE details IS NOT NULL')).rows) {
      try {
        const people = (JSON.parse(String(row.details)) as { signatories?: unknown[] }).signatories ?? [];
        for (const t of new Set(people.flatMap((p) => asStakeholder(p).types))) out.push([t, Number(row.id), String(row.customer_name)]);
      } catch {}
    }
  } else if (list === 'archiveReasons') {
    for (const row of (await db.execute('SELECT id, customer_name, archive_reason FROM deals WHERE archive_reason IS NOT NULL')).rows) out.push([String(row.archive_reason), Number(row.id), String(row.customer_name)]);
  } else if (list === 'personas') {
    for (const row of (await db.execute("SELECT id, name, persona FROM bc_templates WHERE persona <> ''")).rows) out.push([String(row.persona), Number(row.id), String(row.name)]);
  }
  return out;
}

export async function usageOf(db: Client, list: ListKey): Promise<Usage> {
  const opts = await getList(db, list);
  const counts: Record<string, Set<number>> = {};
  const made = new Map<string, { name: string; deals: Map<number, string> }>();
  for (const [v, id, name] of await uses(db, list)) {
    const o = optionOf(opts, v);
    if (o) (counts[o.key] ??= new Set()).add(id);
    else if (list !== 'personas') {
      const k = v.toLowerCase();
      const m = made.get(k) ?? { name: v, deals: new Map() };
      m.deals.set(id, name);
      made.set(k, m);
    }
  }
  return {
    counts: Object.fromEntries(Object.entries(counts).map(([k, s]) => [k, s.size])),
    madeOnDeals: [...made.values()].map((m) => ({ name: m.name, deals: [...m.deals].map(([id, name]) => ({ id, name })) })).sort((a, b) => b.deals.length - a.deals.length || a.name.localeCompare(b.name)),
  };
}

/** Active options' names (for server-side checks, e.g. a geography or archive reason must be one of them). */
export async function activeKeys(db: Client, list: ListKey): Promise<string[]> {
  const t = await getList(db, list);
  return t.filter((o) => o.active).map((o) => o.key);
}

export type { OptionMeta };
export { activeOf };
