'use client';

/**
 * A website room's ROI snapshot: the ROI calculator's Measuring success and ROI scenarios, view only, with a button
 * that takes the prospect to the calculator. It shows their own numbers once they've changed some (unless the rep
 * picks Teton's case). In the rep's editor: what it includes, whose numbers and the button's words.
 */
import { SegGroup } from '@/components/form/SegGroup';
import { CalcSections } from '@/components/roiCalc/RoiCalcPage';
import type { CalcPage } from '@/lib/roiCalc/page';
import { ROI_LABEL, type RoomSection, type SectionBodies } from '@/lib/resources/site';
import type { SiteEdit } from './SiteView';

/** The calculator's numbers where the snapshot shows. */
export interface RoiLive {
  /** Teton's case (null: it can't be worked out here; `note` says why). */
  base: CalcPage | null;
  /** This prospect's numbers (null: none, or the rep's editor). */
  mine?: CalcPage | null;
  /** Opens the calculator (the prospect's ROI calculator tab, or its card in the editor). */
  open?: () => void;
  note?: string | null;
}

const Calc = () => (
  <svg viewBox="0 0 20 20" className="h-4 w-4 flex-none" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
    <rect x="4" y="2.5" width="12" height="15" rx="2" />
    <path d="M7 6h6M7 10h.01M10 10h.01M13 10h.01M7 13h.01M10 13h.01M13 13h.01" strokeLinecap="round" strokeWidth="2" />
  </svg>
);
const btn = 'inline-flex min-h-[42px] items-center justify-center gap-2 rounded-full bg-[#151517] px-4 text-[14px] font-semibold text-white transition-colors hover:bg-black disabled:opacity-60';

function Switch({ on, onClick, label, disabled = false }: { on: boolean; onClick: () => void; label: string; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={on} disabled={disabled} onClick={onClick} className="flex min-h-[36px] items-center gap-2 rounded-[8px] px-1.5 text-[12.5px] font-semibold text-[#4A515C] disabled:opacity-40">
      {label}
      <span className={`relative h-5 w-[34px] rounded-full transition-colors duration-200 motion-reduce:transition-none ${on ? 'bg-[#3FA672]' : 'bg-[#C9CDD3]'}`}>
        <span className={`absolute left-0 top-[3px] h-[14px] w-[14px] rounded-full bg-white transition-transform duration-200 motion-reduce:transition-none ${on ? 'translate-x-[17px]' : 'translate-x-[3px]'}`} />
      </span>
    </button>
  );
}

/** Where the snapshot's button lands: Measuring success glows for a moment once the calculator shows. */
export function glowMeasuring() {
  let tries = 0;
  const find = () => {
    const el = document.querySelector<HTMLElement>('[data-calc-part="measuring"]');
    if (!el) {
      if (++tries < 80) setTimeout(find, 100);
      return;
    }
    el.classList.add('calc-add-glow');
    setTimeout(() => el.classList.remove('calc-add-glow'), 3000);
  };
  setTimeout(find, 120);
}

export function RoiSnapshot({ s, body, roi, edit }: { s: RoomSection; body: SectionBodies['roi']; roi: RoiLive | null | undefined; edit: SiteEdit | null }) {
  const set = (p: Partial<SectionBodies['roi']>) => edit?.patch(s.id, { body: { ...body, ...p } });
  const base = roi?.base ?? null;
  const mine = body.numbers === 'theirs' ? roi?.mine ?? null : null;
  const n = mine ? mine.changed + mine.prodChanges.length : 0;
  const pg = n && mine ? mine : base;
  const label = body.label || ROI_LABEL;
  const open = roi?.open;
  const button = (
    <button type="button" onClick={open} disabled={!open} className={btn}>
      <Calc />
      {label} <span aria-hidden="true">→</span>
    </button>
  );
  return (
    <div>
      {edit && (
        <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-[14px] border border-[#EFEBE4] bg-[#FAF8F4] px-3 py-2">
          <Switch label="Measuring success" on={body.measuring} onClick={() => set({ measuring: !body.measuring })} />
          <Switch label="ROI scenarios" on={body.scenarios} onClick={() => set({ scenarios: !body.scenarios })} />
          <Switch label="Scenario table" on={body.table && body.scenarios} disabled={!body.scenarios} onClick={() => set({ table: !body.table })} />
          <SegGroup label="Whose numbers" className="inline-flex rounded-[9px] bg-[#EEEAE2] p-[2px]" thumbClass="bg-white rounded-[7px] shadow-sm">
            {(
              [
                ['theirs', 'Their numbers'],
                ['teton', 'Teton’s case'],
              ] as const
            ).map(([v, l]) => (
              <button key={v} type="button" role="radio" aria-checked={body.numbers === v} onClick={() => set({ numbers: v })} className={`relative z-[1] h-8 rounded-[7px] px-2.5 text-[12px] font-semibold whitespace-nowrap transition-colors duration-200 ${body.numbers === v ? 'text-teton-ink' : 'text-[#6B7380]'}`}>
                {l}
              </button>
            ))}
          </SegGroup>
          <label className="flex min-w-0 flex-1 basis-[220px] items-center gap-2 text-[12.5px] font-semibold text-[#4A515C]">
            Button
            <input value={body.label} maxLength={40} onChange={(e) => set({ label: e.target.value })} placeholder={ROI_LABEL} aria-label="The button’s words" className="min-w-0 flex-1 rounded-[8px] border border-[#E3DED4] bg-white px-2 py-1.5 text-[13px] font-normal text-teton-ink outline-none focus:border-[#3F8CEA]" />
          </label>
          <p className="basis-full px-1.5 text-[11.5px] leading-snug text-[#8A919C]">
            {body.numbers === 'theirs' ? 'Each prospect sees their own numbers once they’ve changed some in the calculator; until then, Teton’s case.' : 'Always Teton’s case, whatever they change in the calculator.'} The numbers come from the calculator: change them there.
          </p>
        </div>
      )}
      {!pg ? (
        <p className="rounded-2xl border border-dashed border-[#C9CDD3] px-5 py-8 text-center text-[14px] leading-relaxed text-[#5A6270]">{edit ? roi?.note ?? 'Loading the calculator…' : roi?.note ?? 'Loading your numbers…'}</p>
      ) : (
        <>
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-semibold ${n ? 'bg-[#E5EEFC] text-[#1F5FB5]' : 'bg-[#F1EEE8] text-[#5A6270]'}`}>
              <span className={`h-1.5 w-1.5 rounded-full ${n ? 'bg-[#2F7BEA]' : 'bg-[#8A919C]'}`} aria-hidden="true" />
              {n ? `Showing your numbers · ${n} changed` : `Teton’s ${pg.caseName} case`}
            </span>
            {(body.measuring || body.scenarios) && <span className="ml-auto max-sm:hidden">{button}</span>}
          </div>
          <CalcSections pg={pg} measuring={body.measuring} scenarios={body.scenarios} table={body.table ? 'wide' : false} changed={n > 0} label="Your numbers" tag={false} />
          <div className="mt-4 flex flex-col items-stretch gap-3 rounded-[14px] border border-dashed border-[#D9D4CA] bg-white px-4 py-3 text-center sm:flex-row sm:items-center sm:text-left">
            <span className="flex-1 text-[13.5px] leading-snug text-[#5A6270]">{n ? 'Change any of your numbers in the calculator, and see how each line is worked out.' : 'Want to try your own numbers? The calculator shows how each line is worked out.'}</span>
            {button}
          </div>
        </>
      )}
    </div>
  );
}
