/** Text comparison for agreement rounds (no Word parsing: safe to use in the browser). */
export const words = (s: string) => s.split(/(\s+)/).filter((x) => x !== '');

/** Longest-common-subsequence alignment of two token lists: pairs of [i, j] that match. */
export function lcs<T>(a: T[], b: T[], eq: (x: T, y: T) => boolean): Array<[number, number]> {
  const n = a.length;
  const m = b.length;
  if (n * m > 4_000_000) return []; // too big to compare: treat as all changed
  const dp: Uint32Array[] = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = eq(a[i], b[j]) ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const out: Array<[number, number]> = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (eq(a[i], b[j])) {
      out.push([i, j]);
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) i++;
    else j++;
  }
  return out;
}

export const norm = (s: string) => s.replace(/\s+/g, ' ').trim();

/** Word-level differences between two versions of a paragraph. */
export function wordDiff(a: string, b: string): Array<{ deleted: string; inserted: string; before: string; after: string }> {
  const x = words(a);
  const y = words(b);
  const pairs = lcs(x, y, (p, q) => p === q);
  const out: Array<{ deleted: string; inserted: string; before: string; after: string }> = [];
  let i = 0;
  let j = 0;
  const push = (i2: number, j2: number) => {
    const del = x.slice(i, i2).join('');
    const ins = y.slice(j, j2).join('');
    if (norm(del) || norm(ins)) out.push({ deleted: del.trim(), inserted: ins.trim(), before: y.slice(Math.max(0, j - 12), j).join('').slice(-80), after: y.slice(j2, j2 + 12).join('').slice(0, 80) });
  };
  for (const [pi, pj] of pairs) {
    if (pi > i || pj > j) push(pi, pj);
    i = pi + 1;
    j = pj + 1;
  }
  if (i < x.length || j < y.length) push(x.length, y.length);
  return out;
}


/**
 * Where an edit made without Track Changes sits in its paragraph's text (the paragraph as the round shows it, before
 * its own tracked insertions): the inserted words' range, or for a deletion the point the removed words were taken
 * from. Found from the words around it. `end` marks a whole removed paragraph (shown after this one); null when the
 * words around it can't be found.
 */
export function locateEdit(text: string, c: { deleted: string; inserted: string; before: string; after: string }): { start: number; end: number } | { end: true } | null {
  // Whitespace collapsed, with a map back to the original positions.
  let flat = '';
  const at: number[] = [];
  for (let i = 0; i < text.length; i++) {
    const ws = /\s/.test(text[i]);
    if (ws && flat.endsWith(' ')) continue;
    flat += ws ? ' ' : text[i];
    at.push(i);
  }
  at.push(text.length);
  const squash = (s: string) => s.replace(/\s+/g, ' ');
  const ins = norm(c.inserted);
  const before = squash(c.before).trimEnd().slice(-40);
  const after = squash(c.after).trimStart().slice(0, 40);
  if (!ins && !norm(c.before) && !norm(c.after)) return norm(c.deleted) ? { end: true } : null;
  const fits = (s: number, e: number) => flat.slice(0, s).trimEnd().endsWith(before) && flat.slice(e).trimStart().startsWith(after);
  const back = (s: number, e: number) => ({ start: at[s], end: at[e] });
  if (ins) {
    let first = -1;
    for (let i = flat.indexOf(ins); i >= 0; i = flat.indexOf(ins, i + 1)) {
      if (fits(i, i + ins.length)) return back(i, i + ins.length);
      if (first < 0) first = i;
    }
    return first >= 0 && flat.indexOf(ins, first + 1) < 0 ? back(first, first + ins.length) : null;
  }
  // A deletion: the point after the words before it (and the space after them).
  const point = (i: number) => (flat[i] === ' ' ? i + 1 : i);
  if (!before) return fits(0, 0) ? back(0, 0) : null;
  for (let i = flat.indexOf(before); i >= 0; i = flat.indexOf(before, i + 1)) {
    const p = point(i + before.length);
    if (fits(p, p)) return back(p, p);
  }
  return null;
}
