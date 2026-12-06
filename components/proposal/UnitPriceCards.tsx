'use client';

/**
 * Unit price cards (business case investment and pilot pages): the price per unit they actually pay, after the
 * pilot credits, from the price lines (so the card always agrees with the table under it). With "Show discount" on,
 * the original price sits beside it, crossed out, with a pill naming the credit. Wording is editable (T), the price
 * can be replaced (CallOut), and the pill, the crossed-out price and the credit line can each be removed (V).
 */
import type { PriceLine } from '@/lib/pricing/lines';
import { netOneTime } from '@/lib/proposal/costMath';
import { T } from './EditableText';
import { CallOut } from './CallOut';
import { V } from './ProposalSections';

export interface UnitPrice {
  /** The price they pay per unit: one figure, or a range where some sites aren't credited. */
  now: string;
  /** The original price (crossed out when the discount is shown); null when nothing is taken off. */
  was: string | null;
  /** The pill: "50% pilot credit" / "50% at pilot sites". */
  tag: string | null;
  /** The line under the card: "After the 50% pilot credit". */
  credit: string | null;
  qty: number;
  total: number;
}

/** A one-time charge's unit price, net of the pilot credits taken off it. */
export function unitPriceOf(lines: PriceLine[], pick: (l: PriceLine) => boolean, money: (n: number) => string, fallback: number): UnitPrice {
  const rows = netOneTime(lines).filter((r) => pick(r.line));
  if (!rows.length) return { now: money(fallback), was: null, tag: null, credit: null, qty: 0, total: 0 };
  const net = rows.map((r) => r.line.unitNet - r.creditPer);
  const lo = Math.min(...net);
  const hi = Math.max(...net);
  const list = Math.max(...rows.map((r) => r.line.unitNet));
  const credited = rows.filter((r) => r.creditPer > 0);
  const pcts = Array.from(new Set(credited.map((r) => Math.round((r.creditPer / r.line.unitNet) * 100))));
  const some = credited.length > 0 && credited.length < rows.length;
  const pct = pcts.length === 1 ? `${pcts[0]}%` : null;
  // Credits on the charge billed when the pilot converts (a separate after-pilot credit): not a pilot credit.
  if (credited.length && credited.every((r) => r.line.phase === 'conversion'))
    return {
      now: lo === hi ? money(lo) : `${money(lo)}–${money(hi)}`,
      was: money(list),
      tag: some ? `${pct ?? 'Credit'} at pilot sites` : `${pct ?? ''} credit`.trim(),
      credit: some ? `${pct ?? 'A'} credit at pilot sites, when the pilot converts` : pct ? `After the ${pct} credit at conversion` : 'After the credits at conversion',
      qty: rows.reduce((s, r) => s + r.line.qty, 0),
      total: rows.reduce((s, r) => s + r.line.qty * (r.line.unitNet - r.creditPer), 0),
    };
  return {
    now: lo === hi ? money(lo) : `${money(lo)}–${money(hi)}`,
    was: credited.length ? money(list) : null,
    tag: credited.length ? (some ? `${pct ?? 'Credit'} at pilot sites` : `${pct ?? ''} pilot credit`.trim()) : null,
    credit: credited.length ? (some ? `${pct ?? 'A'} credit at pilot sites` : pct ? `After the ${pct} pilot credit` : 'After the pilot credits') : null,
    qty: rows.reduce((s, r) => s + r.line.qty, 0),
    total: rows.reduce((s, r) => s + r.line.qty * (r.line.unitNet - r.creditPer), 0),
  };
}

/** One dark unit card. `k`: the wording keys' prefix (e.g. "bc.opunit.install"); `ck`: the call-out key. */
export function UnitCard({ k, ck, name, price, freq, desc, descVars, showDiscount, figure }: { k: string; ck: string; name: string; price: UnitPrice; freq: string; desc: string; descVars?: Record<string, string>; showDiscount: boolean; figure: string }) {
  return (
    <div className="bc-dark">
      <span className="bc-unit-k"><T k={k} d={name} /></span>
      <b className="bc-unit-p">
        {showDiscount && price.was && (
          <V k={`${k}.was`} label={`${name}: original price`}>
            <s className="bc-unit-was">{price.was}</s>
          </V>
        )}
        <CallOut k={ck}><V k={`${k}.value`} label={figure}>{price.now}</V></CallOut>
        {showDiscount && price.tag && (
          <V k={`${k}.tag`} label={`${name}: discount pill`}>
            <span className="bc-unit-tag"><T k={`${k}.tag`} d={price.tag} /></span>
          </V>
        )}
      </b>
      <span className="bc-unit-f"><T k={`${k}.freq`} d={freq} /></span>
      <span className="bc-unit-e"><T k={`${k}.desc`} d={desc} v={descVars} /></span>
      {price.credit && (
        <V k={`${k}.credit`} label={`${name}: credit line`}>
          <span className="bc-unit-c"><T k={`${k}.credit`} d={price.credit} /></span>
        </V>
      )}
    </div>
  );
}
