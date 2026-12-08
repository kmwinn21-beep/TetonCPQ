/**
 * A deal's stakeholders (the customer's people on Deal details): name, title, email and their stakeholder types
 * (Settings → Types → Stakeholder types; a person can have several). The list's order is the order of importance:
 * people are shown by their most important type. Signor is who signs the agreement. Client-safe.
 */
import { slug } from '@/lib/types/lists';

export interface Stakeholder {
  first: string;
  last: string;
  title: string;
  email: string;
  /** Stakeholder type keys. */
  types: string[];
}

export const SIGNOR = 'signor';

export const fullName = (p: Pick<Stakeholder, 'first' | 'last'>) => `${p.first} ${p.last}`.trim();

/** A stored person (older deals saved signatories without types: they were the signors). */
export function asStakeholder(raw: unknown): Stakeholder {
  const x = (raw && typeof raw === 'object' ? raw : {}) as Partial<Stakeholder> & { types?: unknown };
  const types = Array.isArray(x.types) ? [...new Set(x.types.map((t) => String(t)).filter((t) => /^[A-Za-z0-9][A-Za-z0-9-]{0,40}$/.test(t)))].slice(0, 12) : [SIGNOR];
  return { first: String(x.first ?? ''), last: String(x.last ?? ''), title: String(x.title ?? ''), email: String(x.email ?? ''), types };
}

/** Where a person ranks: their most important type's place in `order` (people without a type last). */
export function rankOf(p: Pick<Stakeholder, 'types'>, order: string[]): number {
  const at = p.types.map((t) => order.indexOf(t)).filter((i) => i >= 0);
  return at.length ? Math.min(...at) : order.length + (p.types.length ? 0 : 1);
}

/** People in order of importance (ties keep the order they were added), with their index in the stored list. */
export function sortStakeholders<T extends Pick<Stakeholder, 'types'>>(people: T[], order: string[]): Array<{ p: T; i: number }> {
  return people.map((p, i) => ({ p, i, r: rankOf(p, order) })).sort((a, b) => a.r - b.r || a.i - b.i).map(({ p, i }) => ({ p, i }));
}

/** A person's types, most important first. */
export const typesInOrder = (p: Pick<Stakeholder, 'types'>, order: string[]) => [...p.types].sort((a, b) => (order.indexOf(a) + 1 || 999) - (order.indexOf(b) + 1 || 999));

/** What's still blank on a person (people added from the Share dialog may have only a name and an email). */
export function missingOf(p: Stakeholder): Array<'title' | 'type' | 'email'> {
  const out: Array<'title' | 'type' | 'email'> = [];
  if (!p.title.trim()) out.push('title');
  if (!p.types.length) out.push('type');
  if (!p.email.trim()) out.push('email');
  return out;
}

/** "Needs a title", "Needs title and type". */
export function needsLabel(m: Array<'title' | 'type' | 'email'>): string {
  if (!m.length) return '';
  if (m.length === 1) return `Needs ${m[0] === 'email' ? 'an' : 'a'} ${m[0]}`;
  return `Needs ${m.slice(0, -1).join(', ')} and ${m[m.length - 1]}`;
}

export const signorsOf = <T extends Pick<Stakeholder, 'types'>>(people: T[]) => people.filter((p) => p.types.includes(SIGNOR));

/** Proposal variables: each type's most important person, e.g. {signor_first}, {decision_maker_email}. */
export const VAR_FIELDS = [
  ['first', 'first name'],
  ['last', 'last name'],
  ['title', 'title'],
  ['email', 'email'],
] as const;
export const typeToken = (typeKey: string) => slug(typeKey).replace(/-/g, '_');

export interface StakeholderVar {
  key: string;
  label: string;
  value: string;
}

/** One entry per type and field, filled from the first person (in the list's order) with that type; "—" when nobody has it. */
export function stakeholderVariables(people: Stakeholder[], types: Array<{ key: string; name: string }>): StakeholderVar[] {
  const out: StakeholderVar[] = [];
  for (const t of types) {
    const p = people.find((x) => x.types.includes(t.key));
    for (const [f, label] of VAR_FIELDS) out.push({ key: `${typeToken(t.key)}_${f}`, label: `${t.name} · ${label}`, value: p?.[f].trim() || '—' });
  }
  return out;
}

/**
 * Adds people (from a share link) who aren't stakeholders yet, matched by email. Returns the new list and who was
 * added. Names: given first and last, else the one name split at its first space.
 */
export function addMissingPeople(people: Stakeholder[], incoming: Array<{ email: string; name?: string | null; first?: string | null; last?: string | null; title?: string | null; types?: unknown }>): { people: Stakeholder[]; added: Stakeholder[] } {
  const have = new Set(people.map((p) => p.email.trim().toLowerCase()).filter(Boolean));
  const added: Stakeholder[] = [];
  for (const x of incoming) {
    const email = String(x.email ?? '').trim().toLowerCase();
    if (!email || have.has(email)) continue;
    have.add(email);
    let first = String(x.first ?? '').trim();
    let last = String(x.last ?? '').trim();
    if (!first && !last) {
      const n = String(x.name ?? '').trim();
      const at = n.indexOf(' ');
      [first, last] = at > 0 ? [n.slice(0, at), n.slice(at + 1).trim()] : [n, ''];
    }
    const types = Array.isArray(x.types) ? asStakeholder({ types: x.types }).types : [];
    added.push({ first: first.slice(0, 80), last: last.slice(0, 80), title: String(x.title ?? '').trim().slice(0, 120), email, types });
  }
  return { people: [...people, ...added].slice(0, 40), added };
}
