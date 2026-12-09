'use client';

/**
 * The products in the ROI, as checkboxes (the options panel, the deal room calculator's settings and the prospect's
 * calculator): Resident Monitoring always ticked and locked, then E-Call and common area sensors, whichever the deal has.
 */
import type { RoiProduct } from '@/lib/proposal/roiProducts';

export type RoiProductsInfo = { optional: RoiProduct[]; out: RoiProduct[]; names: Record<'monitoring' | RoiProduct, string> };

const Tick = () => (
  <svg viewBox="0 0 10 10" width="9" height="9" aria-hidden="true">
    <path d="M2 5.2l2 2 4-4.4" fill="none" stroke="#fff" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

function Box({ name, sub, yes, locked, onClick }: { name: string; sub?: string; yes: boolean; locked?: boolean; onClick?: () => void }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={yes}
      aria-disabled={locked || !onClick || undefined}
      onClick={locked ? undefined : onClick}
      className={`w-full flex items-center gap-2.5 min-h-[38px] px-1.5 rounded-lg text-left ${locked || !onClick ? 'cursor-default' : 'hover:bg-teton-almost-white'}`}
    >
      <span className={`w-4 h-4 flex-shrink-0 rounded-[4px] border-[1.5px] flex items-center justify-center transition-colors duration-150 motion-reduce:transition-none ${yes ? (locked ? 'bg-[#8A919C] border-[#8A919C]' : 'bg-teton-ink border-teton-ink') : 'border-[#B9BEC5] bg-white'}`}>
        {yes && <Tick />}
      </span>
      <span className="min-w-0 text-[13px] font-medium text-teton-ink">
        {name}
        {sub && <small className="block text-[11px] font-normal text-teton-ui-gray">{sub}</small>}
      </span>
    </button>
  );
}

/** The checkboxes. Without onChange: read only. */
export function RoiProductChecks({ p, onChange, className = '' }: { p: RoiProductsInfo; onChange?: (out: RoiProduct[]) => void; className?: string }) {
  const flip = (k: RoiProduct) => onChange?.(p.optional.filter((x) => (x === k ? !p.out.includes(x) : p.out.includes(x))));
  return (
    <div className={className} role="group" aria-label="Products in the ROI">
      <Box name={p.names.monitoring} sub="Always in · every ROI benefit comes from it" yes locked />
      {p.optional.map((k) => (
        <Box key={k} name={p.names[k]} yes={!p.out.includes(k)} onClick={onChange ? () => flip(k) : undefined} />
      ))}
    </div>
  );
}

/** "All 3" / "2 of 3". */
export const productsCount = (p: RoiProductsInfo) => (p.out.length ? `${1 + p.optional.length - p.out.length} of ${1 + p.optional.length}` : `All ${1 + p.optional.length}`);

/** "E-Call and Common area sensors" (the ones that can be left out). */
export const optionalNames = (p: RoiProductsInfo) => {
  const n = p.optional.map((k) => p.names[k]);
  return n.length > 1 ? `${n.slice(0, -1).join(', ')} and ${n[n.length - 1]}` : n[0] ?? '';
};
