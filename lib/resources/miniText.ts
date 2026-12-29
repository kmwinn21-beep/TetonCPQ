/**
 * Light formatting for the rep's text blocks, stored as plain text: **bold**, *italic*, [a link](https://…),
 * lines starting "- " (bullets) or "1. " (numbered), and "## " (a heading). Parsed to plain data so it's rendered as
 * React elements, never as HTML.
 */

export type Inline = { t: 'text' | 'b' | 'i'; v: string } | { t: 'a'; v: string; href: string };
export type MiniBlock = { t: 'p'; inl: Inline[] } | { t: 'h'; inl: Inline[] } | { t: 'ul'; items: Inline[][] } | { t: 'ol'; items: Inline[][] };

/** http(s) and mailto links only (anything else stays as text). */
export function safeHref(u: string): string | null {
  const s = u.trim();
  if (/^mailto:[^\s]+$/i.test(s)) return s;
  try {
    const x = new URL(s);
    return x.protocol === 'https:' || x.protocol === 'http:' ? x.toString() : null;
  } catch {
    return null;
  }
}

/** A line's bold, italic and links. */
export function inlines(s: string): Inline[] {
  const out: Inline[] = [];
  const re = /\*\*([^*]+)\*\*|\*([^*\s][^*]*)\*|\[([^\]]+)\]\(([^)\s]+)\)/g;
  let at = 0;
  for (let m = re.exec(s); m; m = re.exec(s)) {
    if (m.index > at) out.push({ t: 'text', v: s.slice(at, m.index) });
    if (m[1] != null) out.push({ t: 'b', v: m[1] });
    else if (m[2] != null) out.push({ t: 'i', v: m[2] });
    else {
      const href = safeHref(m[4]);
      out.push(href ? { t: 'a', v: m[3], href } : { t: 'text', v: m[0] });
    }
    at = m.index + m[0].length;
  }
  if (at < s.length) out.push({ t: 'text', v: s.slice(at) });
  return out;
}

/** The text as paragraphs, headings and lists (a blank line ends one; lines in a paragraph stay together). */
export function miniBlocks(text: string): MiniBlock[] {
  const out: MiniBlock[] = [];
  let para: string[] = [];
  const flush = () => {
    if (para.length) out.push({ t: 'p', inl: inlines(para.join('\n')) });
    para = [];
  };
  for (const raw of text.replace(/\r\n?/g, '\n').split('\n')) {
    const line = raw.trimEnd();
    const bullet = /^\s*[-*•]\s+(.*)$/.exec(line);
    const num = /^\s*\d+[.)]\s+(.*)$/.exec(line);
    const head = /^\s*#{1,3}\s+(.*)$/.exec(line);
    if (!line.trim()) flush();
    else if (bullet || num) {
      flush();
      const t = bullet ? 'ul' : 'ol';
      const last = out[out.length - 1];
      const item = inlines((bullet ?? num)![1]);
      if (last && last.t === t) last.items.push(item);
      else out.push({ t, items: [item] });
    } else if (head) {
      flush();
      out.push({ t: 'h', inl: inlines(head[1]) });
    } else para.push(line);
  }
  flush();
  return out;
}
