'use client';

/** The rep's formatted text (lib/resources/miniText): shown, and edited with a small toolbar over a text box. */
import { useLayoutEffect, useRef } from 'react';
import { miniBlocks, type Inline } from '@/lib/resources/miniText';

function Inl({ x }: { x: Inline[] }) {
  return (
    <>
      {x.map((p, i) =>
        p.t === 'b' ? (
          <b key={i} className="font-semibold">{p.v}</b>
        ) : p.t === 'i' ? (
          <i key={i}>{p.v}</i>
        ) : p.t === 'a' ? (
          <a key={i} href={p.href} target="_blank" rel="noopener noreferrer" className="font-medium text-[#1F5FB5] underline underline-offset-2">{p.v}</a>
        ) : (
          <span key={i}>{p.v}</span>
        ),
      )}
    </>
  );
}

export function MiniText({ text }: { text: string }) {
  return (
    <div className="space-y-3 text-[15px] leading-relaxed text-[#2E3440] break-words">
      {miniBlocks(text).map((b, i) => {
        if (b.t === 'h') return <h3 key={i} className="pt-1 text-[16.5px] font-bold tracking-[-.01em] text-teton-ink"><Inl x={b.inl} /></h3>;
        if (b.t === 'p') return <p key={i} className="whitespace-pre-wrap"><Inl x={b.inl} /></p>;
        const items = b.items.map((it, j) => <li key={j}><Inl x={it} /></li>);
        return b.t === 'ul' ? <ul key={i} className="list-disc space-y-1 pl-5 marker:text-[#8A919C]">{items}</ul> : <ol key={i} className="list-decimal space-y-1 pl-5 marker:text-[#8A919C]">{items}</ol>;
      })}
    </div>
  );
}

type Tool = { label: string; title: string; cls?: string; run: (v: string, a: number, b: number) => { v: string; a: number; b: number } };
/** Wraps the selection (or a placeholder word, selected) in marks. */
const wrap = (mark: string, ph: string) => (v: string, a: number, b: number) => {
  const sel = v.slice(a, b) || ph;
  return { v: v.slice(0, a) + mark + sel + mark + v.slice(b), a: a + mark.length, b: a + mark.length + sel.length };
};
/** Starts each selected line with a prefix (or takes it off when they all have it). */
const lines = (pre: (i: number) => string, test: RegExp) => (v: string, a: number, b: number) => {
  const s = v.lastIndexOf('\n', a - 1) + 1;
  const e0 = v.indexOf('\n', b);
  const e = e0 < 0 ? v.length : e0;
  const ls = v.slice(s, e).split('\n');
  const off = ls.every((l) => test.test(l));
  const next = ls.map((l, i) => (off ? l.replace(test, '') : pre(i) + l.replace(/^\s*([-*•]|\d+[.)]|#{1,3})\s+/, ''))).join('\n');
  return { v: v.slice(0, s) + next + v.slice(e), a: s, b: s + next.length };
};
const TOOLS: Tool[] = [
  { label: 'B', title: 'Bold', cls: 'font-bold', run: wrap('**', 'bold text') },
  { label: 'I', title: 'Italic', cls: 'italic', run: wrap('*', 'italic text') },
  { label: '•', title: 'Bulleted list', run: lines(() => '- ', /^\s*[-*•]\s+/) },
  { label: '1.', title: 'Numbered list', run: lines((i) => `${i + 1}. `, /^\s*\d+[.)]\s+/) },
  { label: 'H', title: 'Heading', cls: 'font-bold', run: lines(() => '## ', /^\s*#{1,3}\s+/) },
  {
    label: '🔗',
    title: 'Link',
    run: (v, a, b) => {
      const label = v.slice(a, b) || 'link text';
      const ins = `[${label}](https://)`;
      // The cursor lands after "https://", ready for the address.
      return { v: v.slice(0, a) + ins + v.slice(b), a: a + label.length + 3, b: a + ins.length - 1 };
    },
  },
];

export function MiniTextEditor({ value, onChange, label, placeholder }: { value: string; onChange: (v: string) => void; label: string; placeholder: string }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const sel = useRef<[number, number] | null>(null);
  // Grows with its text.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.max(76, el.scrollHeight + 2)}px`;
    if (sel.current) {
      el.setSelectionRange(...sel.current);
      sel.current = null;
    }
  }, [value]);
  const apply = (t: Tool) => {
    const el = ref.current;
    if (!el) return;
    const r = t.run(value, el.selectionStart, el.selectionEnd);
    sel.current = [r.a, r.b];
    onChange(r.v.slice(0, 4000));
    el.focus();
  };
  return (
    <div>
      <div role="toolbar" aria-label={`Format ${label.toLowerCase()}`} className="mb-1.5 flex flex-wrap items-center gap-0.5 rounded-[10px] border border-[#E8E4DC] bg-[#FBF8F3] p-1">
        {TOOLS.map((t) => (
          <button key={t.title} type="button" title={t.title} aria-label={t.title} onMouseDown={(e) => e.preventDefault()} onClick={() => apply(t)} className={`grid h-9 min-w-9 place-items-center rounded-[7px] px-2 text-[13.5px] text-[#4A5260] transition-colors hover:bg-white hover:text-teton-ink ${t.cls ?? ''}`}>
            {t.label}
          </button>
        ))}
        <span className="ml-auto hidden px-2 text-[11.5px] text-[#9AA1AB] sm:inline">**bold** · *italic* · - bullet · 1. number · ## heading</span>
      </div>
      <textarea
        ref={ref}
        aria-label={label}
        value={value}
        maxLength={4000}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        className="block w-full resize-none overflow-hidden rounded-[10px] border border-[#E3DED4] bg-white px-3 py-2.5 text-[14.5px] leading-relaxed text-[#2E3440] outline-none transition-colors focus:border-[#3F8CEA] focus:ring-2 focus:ring-[#3F8CEA]/20"
      />
    </div>
  );
}
