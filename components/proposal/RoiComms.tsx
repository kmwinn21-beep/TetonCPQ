'use client';

/**
 * The communities the ROI analysis covers (Measuring success and What if pages): the options panel's page tab picks
 * them, and a line under the page title names them when it isn't every community.
 */
import { useContext, useState } from 'react';
import { createPortal } from 'react-dom';
import { Collapse } from '@/components/form/fields';
import { CommentPageContext } from './Comments';
import { T, useProposalText } from './EditableText';
import { InPanelCtx, InspRow, InspSeg, InspToggle, useInspector } from './Inspector';
import { joinNames } from '@/lib/proposal/roiScope';

export type RoiComm = { id: string; name: string; sub?: string };

/** "Based on Maple Grove and Cedar Ridge (2 of 3 communities)." under the page title, when it isn't every community. */
export function RoiScopeLine({ comms, mask }: { comms: RoiComm[]; mask: boolean[] | null }) {
  const { layout } = useProposalText();
  if (!mask || layout.bcRoiCommsLine === false) return null;
  const names = comms.filter((_, i) => mask[i]).map((c) => c.name);
  return (
    <p className="bc-cr-scope">
      <T k="bc.cr.scope" d="Based on {names} ({n} of {total} communities)." v={{ names: joinNames(names), n: String(names.length), total: String(comms.length) }} />
    </p>
  );
}

/** The picker, in the options panel's page tab (Display) while this page is selected. */
export function RoiCommsPicker({ comms }: { comms: RoiComm[] }) {
  const insp = useInspector();
  const inPanel = useContext(InPanelCtx);
  const page = useContext(CommentPageContext);
  const { layout, setLayout, editable } = useProposalText();
  const [warn, setWarn] = useState(false);
  if (!editable || comms.length < 2) return null;
  const ids = layout.bcRoiComms?.filter((id) => comms.some((c) => c.id === id));
  const pick = !!ids?.length;
  const on = (id: string) => !pick || ids!.includes(id);
  const set = (next: string[] | undefined) => setLayout((l) => ({ ...l, bcRoiComms: next?.length ? next : undefined }));
  const toggle = (id: string) => {
    const cur = comms.filter((c) => on(c.id)).map((c) => c.id);
    const next = cur.includes(id) ? cur.filter((x) => x !== id) : comms.filter((c) => c.id === id || cur.includes(c.id)).map((c) => c.id);
    if (!next.length) return setWarn(true);
    setWarn(false);
    set(next);
  };
  const chosen = comms.filter((c) => on(c.id)).length;
  const body = (
    <div data-layout-field="bcRoiComms" className="pb-1">
      <InspRow label="Communities in the ROI" sub={pick ? `${chosen} of ${comms.length}` : `All ${comms.length}`}>
        <InspSeg
          label="Communities in the ROI"
          options={[['all', 'All'], ['pick', 'Choose']] as const}
          value={pick ? 'pick' : 'all'}
          onChange={(v) => {
            setWarn(false);
            set(v === 'all' ? undefined : comms.map((c) => c.id));
          }}
        />
      </InspRow>
      <Collapse open={pick}>
        <div className="mt-1 space-y-0.5" role="group" aria-label="Communities in the ROI">
          {comms.map((c) => {
            const yes = on(c.id);
            return (
              <button key={c.id} type="button" role="checkbox" aria-checked={yes} onClick={() => toggle(c.id)} className="w-full flex items-center gap-2.5 min-h-[38px] px-1.5 rounded-lg text-left hover:bg-teton-almost-white">
                <span className={`w-4 h-4 flex-shrink-0 rounded-[4px] border-[1.5px] flex items-center justify-center transition-colors duration-150 motion-reduce:transition-none ${yes ? 'bg-teton-ink border-teton-ink' : 'border-[#B9BEC5] bg-white'}`}>
                  {yes && <svg viewBox="0 0 10 10" width="9" height="9" aria-hidden="true"><path d="M2 5.2l2 2 4-4.4" fill="none" stroke="#fff" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" /></svg>}
                </span>
                <span className="min-w-0 text-[13px] font-medium text-teton-ink">
                  {c.name}
                  {c.sub && <small className="block text-[11px] font-normal text-teton-ui-gray truncate">{c.sub}</small>}
                </span>
              </button>
            );
          })}
          {warn && <p className="text-[11.5px] text-[#C2412D] px-1.5">Keep at least one community.</p>}
        </div>
        <InspRow label="Name them under the title">
          <InspToggle on={layout.bcRoiCommsLine !== false} label="Name the communities under the page title" onChange={(v) => setLayout((l) => ({ ...l, bcRoiCommsLine: v ? undefined : false }))} />
        </InspRow>
      </Collapse>
      <p className="text-[11px] leading-snug text-teton-ui-gray mt-1">
        Return by ROI type, the stress tests, ROI sensitivity and the ROI calculator show the return for {pick ? 'these communities only, against their share of the cost of Teton' : 'every community, including any added later'}. Pricing pages always cover every community.
      </p>
    </div>
  );
  if (inPanel) return body;
  const pageSel = insp.on && insp.sel?.tab === 'page' && !!page && insp.sel.page === page.id;
  return pageSel && insp.pageDisplay ? createPortal(body, insp.pageDisplay) : null;
}
