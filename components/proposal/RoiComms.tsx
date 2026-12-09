'use client';

/**
 * The communities and products the ROI analysis covers (Measuring success and What if pages): the options panel's page
 * tab picks them, and a line under the page title names them when it isn't all of them.
 */
import { useContext, useState } from 'react';
import { createPortal } from 'react-dom';
import { Collapse } from '@/components/form/fields';
import { CommentPageContext } from './Comments';
import { T, useProposalText } from './EditableText';
import { InPanelCtx, InspRow, InspSeg, InspToggle, useInspector } from './Inspector';
import { joinNames, withRoiChoice } from '@/lib/proposal/roiScope';
import { bcPagesOf } from '@/lib/proposal/bcPages';
import { useDocs } from './Documents';
import { RoiProductChecks, optionalNames, productsCount, type RoiProductsInfo } from './RoiProducts';

const ROI_PAGES = ['success', 'whatif'];
const PAGE_NAME: Record<string, string> = { success: 'Measuring success', whatif: 'What if' };

export type RoiComm = { id: string; name: string; sub?: string };

/**
 * "Based on Maple Grove and Cedar Ridge (2 of 3 communities)." under the page title, when it isn't every community;
 * with products left out, it names the ones in and says the others are in the pricing, not in this return.
 */
export function RoiScopeLine({ comms, mask, prod }: { comms: RoiComm[]; mask: boolean[] | null; prod?: { inc: string; out: string; verb: string } | null }) {
  const { layout } = useProposalText();
  const comm = !!mask && layout.bcRoiCommsLine !== false;
  if (!comm && !prod) return null;
  const names = mask ? comms.filter((_, i) => mask[i]).map((c) => c.name) : [];
  const cv = { names: joinNames(names), n: String(names.length), total: String(comms.length) };
  return (
    <p className="bc-cr-scope">
      {!prod ? (
        <T k="bc.cr.scope" d="Based on {names} ({n} of {total} communities)." v={cv} />
      ) : comm ? (
        <T k="bc.cr.scope.both" d="Based on {names} ({n} of {total} communities) · {products}. {out} {verb} in the pricing, not in this return." v={{ ...cv, products: prod.inc, out: prod.out, verb: prod.verb }} />
      ) : (
        <T k="bc.cr.scope.products" d="Based on {products}. {out} {verb} in the pricing, not in this return." v={{ products: prod.inc, out: prod.out, verb: prod.verb }} />
      )}
    </p>
  );
}

/** The picker, in the options panel's page tab (Display) while this page is selected. */
export function RoiCommsPicker({ comms, products }: { comms: RoiComm[]; products?: RoiProductsInfo }) {
  const insp = useInspector();
  const inPanel = useContext(InPanelCtx);
  const page = useContext(CommentPageContext);
  const { layout, setLayout, editable } = useProposalText();
  const docs = useDocs();
  const [warn, setWarn] = useState(false);
  const showComms = comms.length > 1;
  const prods = products?.optional.length ? products : null;
  if (!editable || (!showComms && !prods)) return null;
  // One choice for the whole version: the Proposal and every document (the open document's own copy too).
  const apply = (v: Parameters<typeof withRoiChoice>[1]) => {
    if (docs?.setProposal) docs.setProposal((l) => withRoiChoice(l, v));
    if (!docs?.setProposal || docs.open) setLayout((l) => withRoiChoice(l, v));
  };
  const where = docs
    ? [{ name: 'Proposal', pages: docs.proposalPages }, ...docs.docs.map((d) => ({ name: d.name, pages: bcPagesOf(d.layout) }))]
        .map((w) => ({ name: w.name, pages: ROI_PAGES.filter((p) => w.pages.includes(p)) }))
        .filter((w) => w.pages.length)
    : [];
  const ids = layout.bcRoiComms?.filter((id) => comms.some((c) => c.id === id));
  const pick = !!ids?.length;
  const on = (id: string) => !pick || ids!.includes(id);
  const set = (next: string[] | undefined) => apply({ ids: next?.length ? next : undefined, line: layout.bcRoiCommsLine === false ? false : undefined });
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
      {showComms && (
      <>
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
          <InspToggle on={layout.bcRoiCommsLine !== false} label="Name the communities under the page title" onChange={(v) => apply({ ids: pick ? ids : undefined, line: v ? undefined : false })} />
        </InspRow>
      </Collapse>
      </>
      )}
      {prods && (
        <div className={showComms ? 'mt-2.5' : ''}>
          <InspRow label="Products in the ROI" sub={productsCount(prods)} />
          <RoiProductChecks className="mt-1 space-y-0.5" p={prods} onChange={(out) => apply({ out: out.length ? out : undefined })} />
        </div>
      )}
      {where.length > 1 || (where.length === 1 && where[0].pages.length > 1) ? (
        <div className="mt-2 rounded-lg border border-[#DCE6F5] bg-[#F3F6FB] px-2.5 py-2 text-[11px] leading-snug text-[#4B5563]">
          <p>
            One choice {prods ? <>of {showComms ? 'communities ' : ''}<b className="font-semibold text-teton-ink">{showComms ? 'and ' : ''}products</b> </> : ''}for every ROI page in v{docs?.versionNo}. Changing it here changes all of them:
          </p>
          <ul className="mt-1">
            {where.map((w) => (
              <li key={w.name} className="flex justify-between gap-2 border-t border-dashed border-[#E3E8F0] first:border-t-0 py-0.5">
                <b className="font-semibold text-teton-ink truncate">{w.name}</b>
                <span className="flex-none">{w.pages.map((p) => PAGE_NAME[p]).join(' · ')}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <p className="text-[11px] leading-snug text-teton-ui-gray mt-1">
        {showComms && <>Return by ROI type, the stress tests and ROI sensitivity show the return for {pick ? 'these communities only, against their share of the cost of Teton' : 'every community, including any added later'}. Pricing pages always cover every community. </>}
        {prods && <>{prods.names.monitoring} is always in the ROI; {optionalNames(prods)} can be left out (their installation and devices go with them). Pricing pages still show every product. </>}
        The ROI calculator has its own choice in the deal room.
      </p>
    </div>
  );
  if (inPanel) return body;
  const pageSel = insp.on && insp.sel?.tab === 'page' && !!page && insp.sel.page === page.id;
  return pageSel && insp.pageDisplay ? createPortal(body, insp.pageDisplay) : null;
}
