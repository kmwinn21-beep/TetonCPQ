/** What a share link can carry (no server code: the Share menu uses it too). */
/** The parts a link can share: each one ticked in Share is a tab for the prospect. */
export type SharePart = 'proposal' | 'room' | 'calc' | 'matrix';
export const SHARE_PARTS: readonly SharePart[] = ['proposal', 'room', 'calc', 'matrix'];
export type ShareParts = Record<SharePart, boolean>;
export const NO_PARTS: ShareParts = { proposal: false, room: false, calc: false, matrix: false };
export const partsList = (p: ShareParts): SharePart[] => SHARE_PARTS.filter((k) => p[k]);
/** Parts from a list ('proposal', 'room', …) or a comma-separated string; null when there are none. */
export function parseParts(v: unknown): ShareParts | null {
  const list = Array.isArray(v) ? v : typeof v === 'string' ? v.split(',') : [];
  const out = { ...NO_PARTS };
  for (const x of list) if ((SHARE_PARTS as readonly unknown[]).includes(String(x).trim())) out[String(x).trim() as SharePart] = true;
  return partsList(out).length ? out : null;
}
