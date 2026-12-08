'use client';

/**
 * Small parts for a deal's stakeholders, shared by the Deal details card, the Deal panel and the Share dialog: the type
 * pills (Settings → Types → Stakeholder types, in their colours), the type toggles, the ✉ pop-up (a mailto: link) and
 * the ⧉ copy button.
 */
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { COLORS, type TypeOption } from '@/lib/types/lists';
import { useTypes } from '@/lib/types/client';
import { fullName, typesInOrder, type Stakeholder } from '@/lib/stakeholders';

/** Ask the Deal panel to open one person's form (their index in the stored list). */
export const STAKEHOLDER_EDIT = 'teton:stakeholder-edit';

/** Every stakeholder type in order of importance (retired ones too, so people keep theirs), and the active ones to pick. */
export function useStakeholderTypes(): { all: TypeOption[]; active: TypeOption[]; order: string[] } {
  const all = useTypes().stakeholderTypes;
  return { all, active: all.filter((o) => o.active), order: all.map((o) => o.key) };
}

export function TypePill({ o, small = false }: { o: TypeOption | undefined; small?: boolean }) {
  if (!o) return null;
  const [ink, tint] = COLORS[o.meta.color ?? 'slate'];
  // The first type (Signor) reads strongest: filled.
  const solid = o.key === 'signor';
  return (
    <span className={`inline-flex items-center whitespace-nowrap rounded-full font-bold ${small ? 'px-1.5 py-px text-[10px]' : 'px-2 py-0.5 text-[10.5px]'}`} style={solid ? { background: ink, color: '#fff' } : { background: tint, color: ink }}>
      {o.name}
    </span>
  );
}

/** A person's type pills, most important first. */
export function TypePills({ p, all, order, small }: { p: Pick<Stakeholder, 'types'>; all: TypeOption[]; order: string[]; small?: boolean }) {
  return (
    <>
      {typesInOrder(p, order).map((k) => (
        <TypePill key={k} o={all.find((o) => o.key === k)} small={small} />
      ))}
    </>
  );
}

/** Pick any number of types: each a toggle whose fill slides in. */
export function TypeToggles({ value, options, onChange, size = 'md' }: { value: string[]; options: TypeOption[]; onChange: (next: string[]) => void; size?: 'sm' | 'md' }) {
  return (
    <div className="flex flex-wrap gap-1.5" role="group" aria-label="Stakeholder type">
      {options.map((o) => {
        const on = value.includes(o.key);
        const [ink, tint] = COLORS[o.meta.color ?? 'slate'];
        return (
          <button
            key={o.key}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(on ? value.filter((k) => k !== o.key) : [...value, o.key])}
            className={`inline-flex items-center gap-1 rounded-full border font-semibold transition-[background-color,color,border-color] duration-200 motion-reduce:transition-none ${size === 'sm' ? 'min-h-[30px] px-2.5 text-[11.5px]' : 'min-h-[34px] px-3 text-[12px]'}`}
            style={on ? { background: tint, color: ink, borderColor: ink } : { background: '#fff', color: '#4E5562', borderColor: '#E4E0D6' }}
          >
            <span className={`inline-block overflow-hidden transition-[width,opacity] duration-200 motion-reduce:transition-none ${on ? 'w-3 opacity-100' : 'w-0 opacity-0'}`} aria-hidden="true">
              ✓
            </span>
            {o.name}
          </button>
        );
      })}
    </div>
  );
}

const iconBtn = 'grid h-7 w-7 flex-none place-items-center rounded-lg text-[#8A919C] transition-colors duration-150 hover:bg-[#F1EEE8] hover:text-teton-ink max-md:h-9 max-md:w-9';

async function copyText(s: string) {
  try {
    await navigator.clipboard.writeText(s);
    return true;
  } catch {
    window.prompt('Copy the email address:', s);
    return false;
  }
}

/** ✉: a small pop-up with the address as a mailto: link (and Copy). */
export function MailButton({ p }: { p: Stakeholder }) {
  const [open, setOpen] = useState(false);
  const [shown, setShown] = useState(false);
  const [copied, setCopied] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  const pop = useRef<HTMLSpanElement>(null);
  // On the page (not inside the card, which scrolls and clips): placed under the button, kept on screen.
  const [at, setAt] = useState<{ top: number; left: number } | null>(null);
  const place = () => {
    const r = ref.current?.getBoundingClientRect();
    if (!r) return;
    const w = Math.min(250, window.innerWidth - 32);
    setAt({ top: r.bottom + 6, left: Math.max(16, Math.min(r.right - w, window.innerWidth - w - 16)) });
  };
  // Keep the pop-up on screen while it fades out.
  useEffect(() => {
    if (open) return setShown(true);
    const t = setTimeout(() => setShown(false), 150);
    return () => clearTimeout(t);
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && !pop.current?.contains(e.target as Node) && setOpen(false);
    const key = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    const away = () => setOpen(false);
    document.addEventListener('pointerdown', down);
    document.addEventListener('keydown', key);
    window.addEventListener('scroll', away, true);
    window.addEventListener('resize', away);
    return () => {
      document.removeEventListener('pointerdown', down);
      document.removeEventListener('keydown', key);
      window.removeEventListener('scroll', away, true);
      window.removeEventListener('resize', away);
    };
  }, [open]);
  const name = fullName(p) || 'them';
  return (
    <span ref={ref} className="relative flex-none" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
      <button type="button" className={`${iconBtn} ${open ? 'bg-[#F1EEE8] text-teton-ink' : ''}`} aria-label={`Email ${name}`} aria-haspopup="dialog" aria-expanded={open} title="Email" onClick={() => (place(), setOpen((o) => !o))}>
        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="3" y="5" width="18" height="14" rx="2" />
          <path d="m4 7 8 6 8-6" />
        </svg>
      </button>
      {shown && at && createPortal(
        <span
          ref={pop}
          role="dialog"
          aria-label={`Email ${name}`}
          style={{ top: at.top, left: at.left }}
          onClick={(e) => e.stopPropagation()}
          className={`fixed z-[95] block w-[250px] max-w-[calc(100vw-32px)] rounded-xl border border-[#ECE8DF] bg-white p-3 text-left shadow-[0_12px_32px_rgba(21,24,29,.16)] transition-[opacity,transform] duration-150 motion-reduce:transition-none ${open ? 'translate-y-0 opacity-100 [animation:fadeIn_.15s_ease-out] motion-reduce:[animation:none]' : '-translate-y-1 opacity-0'}`}
        >
          <span className="block text-[10px] font-bold uppercase tracking-[1.2px] text-[#8A919C]">Email {name}</span>
          <a href={`mailto:${p.email}`} className="mt-1 block break-all text-[13px] font-semibold text-[#2F78C8] underline" onClick={() => setOpen(false)}>
            {p.email}
          </a>
          <span className="mt-1.5 block text-[11.5px] text-[#6B7380]">
            Opens your email app ·{' '}
            <button type="button" className="font-semibold text-[#2F78C8] hover:underline" onClick={() => void copyText(p.email).then((ok) => ok && (setCopied(true), setTimeout(() => setCopied(false), 1500)))}>
              {copied ? '✓ Copied' : 'Copy'}
            </button>
          </span>
        </span>,
        document.body,
      )}
    </span>
  );
}

/** ⧉: copies the address, with "✓ Email copied" for a moment. */
export function CopyEmailButton({ p }: { p: Stakeholder }) {
  const [copied, setCopied] = useState(false);
  return (
    <span className="relative flex-none" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
      <button
        type="button"
        className={`${iconBtn} ${copied ? '!text-[#2E9E5B]' : ''}`}
        aria-label={`Copy ${p.email}`}
        title="Copy email"
        onClick={() =>
          void copyText(p.email).then((ok) => {
            if (!ok) return;
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          })
        }
      >
        {copied ? (
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M5 12.5l4.5 4.5L19 7.5" />
          </svg>
        ) : (
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <rect x="8" y="8" width="12" height="12" rx="2" />
            <path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" />
          </svg>
        )}
      </button>
      <span
        role="status"
        className={`pointer-events-none absolute right-[calc(100%+4px)] top-1/2 z-40 -translate-y-1/2 whitespace-nowrap rounded-md bg-teton-ink px-2 py-1 text-[11px] font-semibold text-white shadow transition-[opacity,transform] duration-150 motion-reduce:transition-none ${copied ? 'translate-x-0 opacity-100' : 'translate-x-1 opacity-0'}`}
      >
        {copied ? '✓ Email copied' : ''}
      </span>
    </span>
  );
}
