'use client';

/**
 * Products shown (proposal toolbar): which products the business case presents. Auto follows the deal; a deal whose
 * parts are priced separately (some communities monitoring only, some E-Call only) can show one part. Mixes the deal
 * doesn't price are greyed out. Under it, the Proposal check: anything in the proposal that differs from the deal.
 */
import { useEffect, useRef, useState } from 'react';
import { SegGroup } from '@/components/form/SegGroup';
import { useProposalText } from './EditableText';
import { MIX_SHORT, MIXES, type Mix } from '@/lib/proposal/offer';
import { bcPageTitle } from '@/lib/proposal/bcPages';

export interface MixSummary {
  own: Mix;
  views: Mix[];
}

export function ProductsShown({ mix }: { mix: MixSummary }) {
  const text = useProposalText();
  const [open, setOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const close = () => {
    setLeaving(true);
    setTimeout(() => {
      setOpen(false);
      setLeaving(false);
    }, 150);
  };
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => !box.current?.contains(e.target as Node) && close();
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && close();
    document.addEventListener('mousedown', away);
    window.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', away);
      window.removeEventListener('keydown', esc);
    };
  }, [open]);

  const l = text.layout;
  const chosen: Mix | 'auto' = l.bcMix && mix.views.includes(l.bcMix) ? l.bcMix : 'auto';
  const shown: Mix = chosen === 'auto' ? mix.own : chosen;
  const set = (v: Mix | 'auto') => text.setLayout((x) => ({ ...x, bcMix: v === 'auto' || v === mix.own ? undefined : v }));
  const checks = proposalChecks(mix, l);
  const warn = checks.filter((c) => c.tone !== 'ok').length;

  return (
    <div ref={box} className="relative">
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => (open ? close() : setOpen(true))}
        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium border border-white/30 hover:bg-white/10 whitespace-nowrap"
        title="Which products the proposal shows, and the proposal check"
      >
        <span className="hidden sm:inline lg:hidden xl:inline" data-hide-at="1">Products:</span>
        <span data-hide-at="3">{chosen === 'auto' ? `Auto · ${MIX_SHORT[shown]}` : MIX_SHORT[shown]}</span>
        {warn > 0 && <span className="rounded-full bg-[#F5B841] px-1.5 text-[11px] font-bold text-teton-ink">{warn}</span>}
        <svg className={`w-3 h-3 transition-transform duration-200 motion-reduce:transition-none ${open ? 'rotate-180' : ''}`} viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
          <path fillRule="evenodd" d="M5.2 7.2a.75.75 0 011.06 0L10 10.94l3.74-3.74a.75.75 0 111.06 1.06l-4.27 4.27a.75.75 0 01-1.06 0L5.2 8.26a.75.75 0 010-1.06z" clipRule="evenodd" />
        </svg>
      </button>
      {open && (
        <div
          role="dialog"
          aria-label="Products shown"
          className={`absolute left-0 lg:left-auto lg:right-0 top-full mt-1.5 z-50 whitespace-normal text-left w-[min(360px,calc(100vw-24px))] rounded-xl bg-white text-teton-ink shadow-[0_14px_34px_rgba(0,0,0,.25)] p-3 ${leaving ? 'opacity-0 scale-[.98] transition duration-150' : '[animation:fadeScale_.15s_ease-out]'} motion-reduce:[animation:none] motion-reduce:transition-none`}
        >
          <p className="text-[9.5px] font-extrabold uppercase tracking-[1px] text-teton-ui-gray">Products shown</p>
          <SegGroup label="Products shown" thumbClass="bg-teton-ink" className="mt-1.5 flex rounded-lg bg-[#F1EEE8] p-0.5 text-[12.5px]">
            {(['auto', ...MIXES.filter((m) => m !== mix.own)] as const).map((v) => {
              const priced = v === 'auto' || mix.views.includes(v);
              const on = chosen === v || (chosen === 'auto' && v === 'auto');
              return (
                <button
                  key={v}
                  type="button"
                  aria-pressed={on}
                  disabled={!priced}
                  onClick={() => set(v)}
                  title={priced ? undefined : `Not in this deal's pricing. To show ${v === 'mon' ? 'Resident Monitoring' : v === 'ecall' ? 'E-Call' : 'both products'}, add it in Products & pricing.`}
                  className={`flex-1 min-h-[34px] px-2 rounded-md whitespace-nowrap transition-colors duration-200 ${on ? 'text-white font-semibold' : priced ? 'text-[#4E5562] hover:text-teton-ink' : 'text-[#B4AFA6] cursor-not-allowed'}`}
                >
                  {v === 'auto' ? `Auto · ${MIX_SHORT[mix.own]}` : MIX_SHORT[v]}
                </button>
              );
            })}
          </SegGroup>
          <p className="mt-1.5 text-[11.5px] leading-snug text-teton-ui-gray">
            {mix.views.length > 1
              ? 'Each part of this deal is priced on its own, so the proposal can show one part. Pages can also be set one by one in the options panel.'
              : mix.own === 'both'
                ? 'Rooms with both products are one bundle price, so the proposal shows them together.'
                : `This deal prices ${mix.own === 'ecall' ? 'E-Call' : 'Resident Monitoring'} only. Add a product in Products & pricing to show it.`}
          </p>
          <p className="mt-3 text-[9.5px] font-extrabold uppercase tracking-[1px] text-teton-ui-gray">Proposal check</p>
          <ul className="mt-1">
            {checks.map((c, i) => (
              <li key={i} className="flex gap-2 border-t border-[#F3F0EA] py-1.5 text-[12.5px] leading-snug first:border-t-0">
                <span className={`mt-1.5 h-2 w-2 flex-none rounded-full ${c.tone === 'ok' ? 'bg-[#1F6B3A]' : c.tone === 'info' ? 'bg-[#5B3FA8]' : 'bg-[#C98A00]'}`} aria-hidden="true" />
                <span className="min-w-0 flex-1">
                  {c.text}
                  {c.fix && (
                    <button type="button" className="ml-1 font-semibold text-teton-blue underline underline-offset-2" onClick={() => text.setLayout(c.fix!)}>
                      {c.fixLabel}
                    </button>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

type Layout = ReturnType<typeof useProposalText>['layout'];
interface Check {
  tone: 'ok' | 'info' | 'warn';
  text: string;
  fix?: (l: Layout) => Layout;
  fixLabel?: string;
}

/** Anything in the proposal that differs from the deal, and what's checked. */
export function proposalChecks(mix: MixSummary, l: Layout): Check[] {
  const out: Check[] = [];
  const shown: Mix = l.bcMix && mix.views.includes(l.bcMix) ? l.bcMix : mix.own;
  if (shown !== mix.own) out.push({ tone: 'info', text: `Showing the ${MIX_SHORT[shown]} part of the deal: totals are that part only.`, fix: (x) => ({ ...x, bcMix: undefined }), fixLabel: 'Show all' });
  const pages = Object.entries(l.bcPageMix ?? {}).filter(([, m]) => mix.views.includes(m) && m !== shown);
  for (const [id, m] of pages) {
    out.push({
      tone: 'warn',
      text: `${bcPageTitle(id)} shows ${MIX_SHORT[m]}; the rest of the proposal shows ${MIX_SHORT[shown]}.`,
      fix: (x) => {
        const next = { ...(x.bcPageMix ?? {}) };
        delete next[id];
        return { ...x, bcPageMix: Object.keys(next).length ? next : undefined };
      },
      fixLabel: 'Match',
    });
  }
  if (shown === 'ecall')
    out.push(
      l.bcEcRoi
        ? { tone: 'warn', text: 'ROI pages are shown on an E-Call-only proposal (E-Call has no ROI benefits).', fix: (x) => ({ ...x, bcEcRoi: undefined }), fixLabel: 'Hide them' }
        : { tone: 'ok', text: 'ROI, four cases and cash flow are off: E-Call only has no ROI benefits.' },
    );
  if (shown === 'both' && mix.views.length === 1) out.push({ tone: 'ok', text: 'Bundle rooms are one price: no Resident Monitoring / E-Call split.' });
  out.push({ tone: 'ok', text: 'Unit prices, software and device names come from the deal’s pricing.' });
  return out;
}
