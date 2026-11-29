/** Matching PDFs dropped together to the agreement's documents, by file name. */
const norm = (s: string) => ` ${s.toLowerCase().replace(/\.pdf$/, '').replace(/[^a-z0-9]+/g, ' ').trim()} `;

/** Which document a file is, from its name (null when it can't tell). */
export function guessDoc(fileName: string, docs: Array<{ id: number; name: string; kind: string }>): number | null {
  const n = norm(fileName);
  const scores = docs.map((d) => {
    const nm = norm(d.name).trim();
    const words = nm.split(' ').filter(Boolean);
    const initials = words.map((w) => w[0]).join('');
    let s = 0;
    if (n.includes(` ${nm} `)) s += 10;
    if (initials.length >= 2 && n.includes(` ${initials} `)) s += 6;
    if (d.kind === 'msa' && /\b(msa|master)\b/.test(n)) s += 4;
    if (d.kind === 'order_form' && /\border\b/.test(n)) s += 4;
    if (d.kind === 'baa' && /\b(baa|business associate)\b/.test(n)) s += 4;
    if (d.kind === 'sow' && /\b(sow|statement of work)\b/.test(n)) s += 4;
    for (const w of words) if (w.length > 3 && n.includes(` ${w} `)) s += 1;
    return s;
  });
  const best = Math.max(0, ...scores);
  // Unclear: nothing matches, a tie, or the name strongly matches more than one document ("MSA and Order Form.pdf").
  const strong = scores.filter((x) => x >= 6).length;
  if (!best || scores.filter((x) => x === best).length > 1 || strong > 1) return null;
  return docs[scores.indexOf(best)].id;
}
