/**
 * The pages and features the Usage dashboard counts. Pure and browser-safe.
 *
 * Pages are counted from the address (see areaOfPath); features that open inside a page (the share dialog, the
 * agreement workspace…) are counted where they open (lib/usage/track.ts).
 */

export const AREAS = [
  { key: 'deals', label: 'Deals list' },
  { key: 'deal', label: 'Deal inputs' },
  { key: 'proposal', label: 'Proposal preview' },
  { key: 'share', label: 'Share links' },
  { key: 'room', label: 'Deal room builder' },
  { key: 'agreement', label: 'Agreement workspace' },
  { key: 'roi', label: 'ROI calculator' },
  { key: 'matrix', label: 'Decision matrix' },
  { key: 'plans', label: 'Floor plans' },
  { key: 'tasks', label: 'Tasks' },
  { key: 'results', label: 'Results' },
  { key: 'margin', label: 'Margin report' },
  { key: 'library', label: 'Content library' },
  { key: 'catalog', label: 'Price book' },
  { key: 'templates', label: 'Templates' },
  { key: 'commission', label: 'Commission calculator' },
  { key: 'settings', label: 'Settings' },
] as const;
export type AreaKey = (typeof AREAS)[number]['key'];

const KEYS = new Set<string>(AREAS.map((a) => a.key));
export const isArea = (v: unknown): v is AreaKey => typeof v === 'string' && KEYS.has(v);
export const areaLabel = (k: string) => AREAS.find((a) => a.key === k)?.label ?? k;

/** Where an address points: the area, and the deal (by quote id) or proposal version it's about. Null: not counted. */
export function areaOfPath(path: string): { area: AreaKey; quoteId?: number; versionId?: number } | null {
  const p = path.split(/[?#]/)[0].replace(/\/+$/, '') || '/';
  let m: RegExpMatchArray | null;
  if ((m = p.match(/^\/quotes\/(\d+)\/results$/))) return { area: 'results', quoteId: Number(m[1]) };
  if ((m = p.match(/^\/quotes\/(\d+)\/margin-report$/))) return { area: 'margin', quoteId: Number(m[1]) };
  if ((m = p.match(/^\/quotes\/(\d+)$/))) return { area: 'deal', quoteId: Number(m[1]) };
  if ((m = p.match(/^\/proposal\/(\d+)$/))) return { area: 'proposal', versionId: Number(m[1]) };
  if (p === '/deals' || p === '/') return { area: 'deals' };
  if (p.startsWith('/library')) return { area: 'library' };
  if (p.startsWith('/catalog')) return { area: 'catalog' };
  if (p.startsWith('/templates')) return { area: 'templates' };
  if (p.startsWith('/commission')) return { area: 'commission' };
  if (p.startsWith('/settings') || p.startsWith('/admin')) return { area: 'settings' };
  return null;
}
