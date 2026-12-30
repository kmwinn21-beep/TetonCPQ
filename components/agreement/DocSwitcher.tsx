'use client';

/**
 * The agreement's documents (MSA, Order Form, any added), one button each with a status dot and pill; the chosen one
 * gets the sliding selection. Teton and the prospect see their own words for whose turn it is. On phones the pills
 * drop and the dots carry the state.
 */
import { SegGroup } from '@/components/form/SegGroup';
import type { DocMeta } from '@/lib/data/agreementDocs';

type Side = 'team' | 'prospect';

export function docState(d: DocMeta, side: Side): { label: string; tone: 'turn' | 'other' | 'done' | 'idle' | 'wait' } {
  if (d.skipped) return { label: 'Not needed', tone: 'idle' };
  // The prospect's side: an upload not sent to Teton yet.
  if (side === 'prospect' && d.pending && d.status === 'with_prospect') {
    if (d.pending === 'mine') return { label: 'Review requested', tone: 'turn' };
    if (d.pending === 'review') return { label: 'In review', tone: 'wait' };
    if (d.pending === 'returned') return { label: 'Sent back', tone: 'turn' };
    return { label: 'Draft', tone: 'turn' };
  }
  if (d.status === 'signed') return { label: 'Signed', tone: 'done' };
  if (d.status === 'final') return { label: '✓ Final', tone: 'done' };
  // Teton's round is uploaded and waiting to go out.
  if (side === 'team' && d.ready) return { label: 'Ready to send', tone: 'wait' };
  if (d.status === 'draft' || !d.started) return { label: side === 'team' ? 'Not sent' : 'Coming', tone: 'idle' };
  const mine = (d.status === 'with_teton') === (side === 'team');
  // Who's reviewing (the same words on both sides); the colour says whether it's the viewer's turn.
  return { label: d.status === 'with_teton' ? 'Teton Review' : 'Prospect Review', tone: mine ? 'turn' : 'other' };
}

const DOT = { turn: 'bg-[#E8664A]', other: 'bg-[#3F8CEA]', done: 'bg-[#1F6B3A]', idle: 'bg-[#C9C2B6]', wait: 'bg-[#B5762A]' };
const PILL = { turn: 'bg-[#FDE3DD] text-[#B23A26]', other: 'bg-[#E8F1FD] text-[#1F5FB5]', done: 'bg-[#E3F4E8] text-[#1F6B3A]', idle: 'bg-[#F1EEE8] text-teton-ui-gray', wait: 'bg-[#FFF3D6] text-[#8A5A00]' };

/** A short name for the switcher ("Master Services Agreement" → "MSA"). */
export const shortName = (d: Pick<DocMeta, 'kind' | 'name'>) => (d.kind === 'msa' && /^master services agreement$/i.test(d.name) ? 'MSA' : d.name);

export function DocSwitcher({ docs, current, onPick, side, dark = false }: { docs: DocMeta[]; current: number | null; onPick: (id: number) => void; side: Side; dark?: boolean }) {
  if (docs.length < 2) return null;
  return (
    <SegGroup label="Documents" thumbClass={dark ? 'bg-white' : 'bg-white border border-[#E7E2D9]'} className={`flex max-sm:w-full gap-1 rounded-xl p-1 overflow-x-auto ${dark ? 'bg-white/10' : 'bg-[#EDE8DF]'}`}>
      {docs.map((d) => {
        const s = docState(d, side);
        const on = d.id === current;
        return (
          <button
            key={d.id}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onPick(d.id)}
            title={`${d.name}: ${s.label}${d.skipNote ? ` (${d.skipNote})` : ''}`}
            className={`max-sm:flex-1 min-h-[36px] inline-flex items-center justify-center gap-1.5 px-3 rounded-lg text-[12.5px] font-semibold whitespace-nowrap transition-colors duration-200 motion-reduce:transition-none ${on ? 'text-teton-ink' : dark ? 'text-white/80 hover:text-white' : 'text-teton-dark-gray hover:text-teton-ink'} ${d.skipped ? 'opacity-60' : ''}`}
          >
            <span aria-hidden="true" className={`h-2 w-2 rounded-full shrink-0 ${DOT[s.tone]}`} />
            <span className={d.skipped ? 'line-through decoration-1' : ''}>{shortName(d)}</span>
            <span className={`max-sm:hidden rounded-full px-1.5 py-px text-[10.5px] font-bold ${PILL[s.tone]}`}>{s.label}</span>
          </button>
        );
      })}
    </SegGroup>
  );
}

/** The document that needs this side first: their turn, then the one furthest from final. */
export function docNeedingYou(docs: DocMeta[], side: Side): number | null {
  const needed = docs.filter((d) => !d.skipped);
  const rank = (d: DocMeta) => (side === 'team' && d.ready ? 0 : { turn: 0, idle: 1, wait: 2, other: 2, done: 3 }[docState(d, side).tone]);
  return [...needed].sort((a, b) => rank(a) - rank(b) || a.position - b.position)[0]?.id ?? docs[0]?.id ?? null;
}
