'use client';

/**
 * "What if" page: the ROI sensitivity table broken down by community, two ways.
 * - Rows (view "community"): one row per community with its gross benefit in each case; a community opens to its
 *   sources of value. The deal's totals (gross, cost, net, return on cost) stay at the bottom, as on the table by source.
 * - Columns (view "columns"): sources down the side and a column per community for one case, with each community's
 *   share of the cost of Teton (split by what it actually pays), its net and its return on cost.
 * Both use the sources the table by source shows (rows removed there drop out here too).
 * The rows can show each community's return on cost instead (fig 'roc'): its gross ÷ its share of the cost of
 * Teton in each case, opening to its gross, its cost and its net.
 */
import { useState } from 'react';
import { Collapse } from '@/components/form/fields';
import { T, useProposalText } from './EditableText';
import { RTable, RTbody } from './ProposalSections';
import type { CommunitySens, SourceRow } from '@/lib/proposal/credibility';
import type { RoiCase } from '@/lib/model/types';

export type SensCase = RoiCase | 'avg';

type Common = {
  /** The table id (shared with the table by source, so removed rows and columns carry over). */
  id: string;
  comms: Array<{ id: string; name: React.ReactNode; sub?: string; cs: CommunitySens }>;
  money: (n: number) => string;
  annualCost: number;
  costNote: React.ReactNode;
};

/** A column heading's key, so a community's column keeps its place when the community is renamed. */
function Keyed({ children }: { k: string; children: React.ReactNode }) {
  return <>{children}</>;
}

const x1 = (n: number) => `${n.toFixed(1)}×`;
const pct0 = (n: number) => `${Math.round(n * 100)}%`;

export function SensRows({
  id,
  comms,
  money,
  annualCost,
  costNote,
  cols,
  shown,
  selCls,
  head,
  gross,
  open: saved,
  onToggle,
  srcLabel,
  fig,
}: Common & {
  /** Each community's return on cost instead of its dollars. */
  fig?: 'roc';
  /** Case columns written (RTable drops removed ones), and the cases that count toward the average. */
  cols: RoiCase[];
  shown: RoiCase[];
  selCls: (c: RoiCase) => string;
  /** The case headings, as on the table by source. */
  head: (c: RoiCase) => React.ReactNode;
  /** The deal's gross in a case (the bottom rows). */
  gross: (c: RoiCase) => number;
  /** Communities opened to their sources (saved with the proposal). */
  open: string[];
  onToggle?: (id: string) => void;
  srcLabel: (r: SourceRow) => React.ReactNode;
}) {
  const { editable } = useProposalText();
  // Someone reading the proposal can open and close communities for themselves (the rep's choice is the start).
  const [mine, setMine] = useState<string[] | null>(null);
  const open = editable ? saved : (mine ?? saved);
  const toggle = (cid: string) => {
    if (editable) onToggle?.(cid);
    else setMine((m) => {
      const cur = m ?? saved;
      return cur.includes(cid) ? cur.filter((x) => x !== cid) : [...cur, cid];
    });
  };
  const mean = (f: (c: RoiCase) => number) => (shown.length ? shown.reduce((s, c) => s + f(c), 0) / shown.length : 0);
  const avgGross = mean(gross);
  const roc = (g: number) => (annualCost > 0 ? g / annualCost : 0);
  const ofComm = (cm: Common['comms'][number], g: number) => (cm.cs.cost > 0 ? x1(g / cm.cs.cost) : '–');
  // Return on cost: what a community's row opens to (its gross, its share of the cost, its net), in dollars.
  const rocSubs: Array<{ key: string; label: React.ReactNode; cls?: string; v: (cm: Common['comms'][number], g: number) => string }> = [
    { key: 'gross', label: <T k="bc.cr.wi.cs.gross" d="Gross annual benefit" />, v: (_cm, g) => money(g) },
    { key: 'cost', label: <T k="bc.cr.wi.cs.cost" d="Cost of Teton" />, cls: ' bc-cs-neg', v: (cm) => `−${money(cm.cs.cost)}` },
    { key: 'net', label: <T k="bc.cr.wi.cs.net" d="Net annual benefit" />, v: (cm, g) => money(g - cm.cs.cost) },
  ];
  return (
    <RTable>
      <thead>
        <tr>
          <th><T k="bc.cr.wi.comm" d="Community" /></th>
          {cols.map((c) => <th key={c} className={selCls(c)}>{head(c)}</th>)}
          <th className="bc-cr-c bc-cr-avg"><T k="bc.cr.wi.avg" d="Average" /></th>
        </tr>
      </thead>
      <RTbody id={id} name="ROI sensitivity">
        {comms.map((cm) => {
          const isOpen = open.includes(cm.id);
          return [
            <tr key={cm.id} className={`bc-cs-row${isOpen ? ' bc-cs-open' : ''}`} data-fixed>
              <td className="bc-m">
                <span className="bc-cs-name">
                  <button type="button" className="bc-cs-tog no-print" aria-expanded={isOpen} onClick={() => toggle(cm.id)} aria-label={fig ? (isOpen ? 'Hide its value and cost' : 'Show its value and cost') : isOpen ? 'Hide its sources of value' : 'Show its sources of value'} title={fig ? (isOpen ? 'Hide its value and cost' : 'Show its value and cost') : isOpen ? 'Hide its sources of value' : 'Show its sources of value'}>
                    <svg viewBox="0 0 10 10" width="9" height="9" aria-hidden="true"><path d="M3.5 2l3 3-3 3" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" /></svg>
                  </button>
                  <b>{cm.name}</b>
                </span>
                {cm.sub && <small>{cm.sub}</small>}
              </td>
              {cols.map((c) => <td key={c} className={`${selCls(c)}${fig ? ' bc-cs-x' : ''}`}>{fig ? ofComm(cm, cm.cs.v[c]) : money(cm.cs.v[c])}</td>)}
              <td className={`bc-cr-c bc-cr-avg${fig ? ' bc-cs-x' : ''}`}>{fig ? ofComm(cm, mean((c) => cm.cs.v[c])) : money(mean((c) => cm.cs.v[c]))}</td>
            </tr>,
            ...(fig ? rocSubs.map((s) => (
              <tr key={`${cm.id}-${s.key}`} className={`bc-cs-sub${isOpen ? '' : ' bc-cs-shut'}`} data-fixed>
                <td className="bc-m"><Collapse open={isOpen}><div className="bc-cs-in">{s.label}</div></Collapse></td>
                {cols.map((c) => (
                  <td key={c} className={`${selCls(c)}${s.cls ?? ''}`}><Collapse open={isOpen}><div className="bc-cs-in">{s.v(cm, cm.cs.v[c])}</div></Collapse></td>
                ))}
                <td className={`bc-cr-c bc-cr-avg${s.cls ?? ''}`}><Collapse open={isOpen}><div className="bc-cs-in">{s.v(cm, mean((c) => cm.cs.v[c]))}</div></Collapse></td>
              </tr>
            )) : cm.cs.rows.map((r) => (
              <tr key={`${cm.id}-${r.key}`} className={`bc-cs-sub${isOpen ? '' : ' bc-cs-shut'}`} data-fixed>
                <td className="bc-m"><Collapse open={isOpen}><div className="bc-cs-in">{srcLabel(r)}</div></Collapse></td>
                {cols.map((c) => (
                  <td key={c} className={selCls(c)}><Collapse open={isOpen}><div className="bc-cs-in">{money(r.v[c])}</div></Collapse></td>
                ))}
                <td className="bc-cr-c bc-cr-avg"><Collapse open={isOpen}><div className="bc-cs-in">{money(mean((c) => r.v[c]))}</div></Collapse></td>
              </tr>
            ))),
          ];
        })}
        <tr key="gross" className="bc-tot" data-pin>
          <td className="bc-m"><T k="bc.roi.gross" d="Gross Annual Benefit" /></td>
          {cols.map((c) => <td key={c} className={selCls(c)}>{money(gross(c))}</td>)}
          <td className="bc-cr-c bc-cr-avg">{money(avgGross)}</td>
        </tr>
        <tr key="cost" className="bc-cr-costrow" data-pin>
          <td className="bc-m"><T k="bc.roi.cost" d="Cost of Teton" /><small>{costNote}</small></td>
          {cols.map((c) => <td key={c} className={selCls(c)}>−{money(annualCost)}</td>)}
          <td className="bc-cr-c bc-cr-avg">−{money(annualCost)}</td>
        </tr>
        <tr key="net" className="bc-tot" data-pin>
          <td className="bc-m"><T k="bc.roi.net" d="Net Annual Benefit" /></td>
          {cols.map((c) => <td key={c} className={selCls(c)}>{money(gross(c) - annualCost)}</td>)}
          <td className="bc-cr-c bc-cr-avg">{money(avgGross - annualCost)}</td>
        </tr>
        <tr key="roc" className="bc-cr-roc" data-pin>
          <td className="bc-m"><T k="bc.cr.wi.roc" d="Return on cost" /></td>
          {cols.map((c) => (
            <td key={c} className={selCls(c)}><b>{x1(roc(gross(c)))}</b><small>{pct0(roc(gross(c)) - 1)}</small></td>
          ))}
          <td className="bc-cr-c bc-cr-avg"><b>{x1(roc(avgGross))}</b><small>{pct0(roc(avgGross) - 1)}</small></td>
        </tr>
      </RTbody>
    </RTable>
  );
}

export function SensColumns({
  id,
  comms,
  money,
  annualCost,
  costNote,
  rows,
  at,
  srcLabel,
  some = false,
}: Common & {
  /** Only some of the deal's communities are shown (the last column totals these, not every community). */
  some?: boolean;
  /** The sources shown (in the table by source's order). */
  rows: SourceRow[];
  /** A source's (or a community's) figure in the case shown. */
  at: (v: Record<RoiCase, number>) => number;
  srcLabel: (r: SourceRow) => React.ReactNode;
}) {
  const val = (cm: Common['comms'][number], key: string) => {
    const r = cm.cs.rows.find((x) => x.key === key);
    return r ? at(r.v) : 0;
  };
  const gross = comms.map((cm) => at(cm.cs.v));
  const all = gross.reduce((s, g) => s + g, 0);
  const roc = (g: number, cost: number) => (cost > 0 ? g / cost : 0);
  return (
    <RTable>
      <thead>
        <tr>
          <th><T k="bc.cr.wi.src" d="Source of value" /></th>
          {comms.map((cm) => (
            <th key={cm.id} className="bc-cr-c">
              <Keyed k={`bc.cr.wi.cc.${cm.id}`}>{cm.name}</Keyed>
              {cm.sub && <small className="bc-cs-thsub">{cm.sub}</small>}
            </th>
          ))}
          <th className="bc-cr-c bc-cr-avg">{some ? <T k="bc.cr.wi.these" d="Total" /> : <T k="bc.cr.wi.all" d="All communities" />}</th>
        </tr>
      </thead>
      <RTbody id={id} name="ROI sensitivity" reorder>
        {rows.map((r) => (
          <tr key={r.key}>
            <td className="bc-m">{srcLabel(r)}</td>
            {comms.map((cm) => <td key={cm.id} className="bc-cr-c">{money(val(cm, r.key))}</td>)}
            <td className="bc-cr-c bc-cr-avg">{money(at(r.v))}</td>
          </tr>
        ))}
        <tr key="gross" className="bc-tot" data-pin>
          <td className="bc-m"><T k="bc.roi.gross" d="Gross Annual Benefit" /></td>
          {comms.map((cm, i) => <td key={cm.id} className="bc-cr-c">{money(gross[i])}</td>)}
          <td className="bc-cr-c bc-cr-avg">{money(all)}</td>
        </tr>
        <tr key="cost" className="bc-cr-costrow" data-pin>
          <td className="bc-m"><T k="bc.roi.cost" d="Cost of Teton" /><small>{costNote}</small></td>
          {comms.map((cm) => <td key={cm.id} className="bc-cr-c">−{money(cm.cs.cost)}</td>)}
          <td className="bc-cr-c bc-cr-avg">−{money(annualCost)}</td>
        </tr>
        <tr key="net" className="bc-tot" data-pin>
          <td className="bc-m"><T k="bc.roi.net" d="Net Annual Benefit" /></td>
          {comms.map((cm, i) => <td key={cm.id} className="bc-cr-c">{money(gross[i] - cm.cs.cost)}</td>)}
          <td className="bc-cr-c bc-cr-avg">{money(all - annualCost)}</td>
        </tr>
        <tr key="roc" className="bc-cr-roc" data-pin>
          <td className="bc-m"><T k="bc.cr.wi.roc" d="Return on cost" /></td>
          {comms.map((cm, i) => {
            const m = roc(gross[i], cm.cs.cost);
            return <td key={cm.id} className="bc-cr-c"><b>{x1(m)}</b><small>{pct0(m - 1)}</small></td>;
          })}
          <td className="bc-cr-c bc-cr-avg"><b>{x1(roc(all, annualCost))}</b><small>{pct0(roc(all, annualCost) - 1)}</small></td>
        </tr>
      </RTbody>
    </RTable>
  );
}
