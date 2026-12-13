'use client';

/**
 * The options comparison in the business case: the deal and its scenarios side by side, in the one pagers' layout.
 * Full (three pages): the scope, what gets installed, the pilot and What's included; the line items; at a glance and
 * year by year. One page: the scope, what gets installed, the pilot and both pricing tables. Option cards and (on the
 * one page) What's included are added from the Add menu. Every product name comes from the price book.
 */
import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { count } from '@/lib/format';
import { useMoney } from '@/components/money';
import { SKU, type PriceBook } from '@/lib/pricing/catalog';
import type { QuoteDraft } from '@/lib/quote/draft';
import { COMPARE_MONTHS, COMPARE_YEARS } from '@/lib/quote/scenarios';
import { onePagerCounts, type OpRow } from '@/lib/proposal/onePager';
import { displayName } from '@/lib/proposal/names';
import { CMP_SECTIONS, cmpPageOf, moveCmpSection, addIncluded, comparisonOptions, groupsOf, moveOption, moveProduct, orderOptions, includedRows, mergedRows, removeIncluded, scenariosOf, toggleMark, type CmpOption } from '@/lib/proposal/comparison';
import { CMP_FULL, CMP_ONE } from '@/lib/proposal/layout';
import { T, useProposalText } from './EditableText';
import { RTable, RTbody } from './ProposalSections';
import { CallOut } from './CallOut';
import type { OnePagerPilot } from './OnePager';

type BlocksT = (p: { page: string; children: React.ReactNode; edge?: { up?: (id: string) => void; down?: (id: string) => void } }) => React.ReactNode;
type BT = (p: { id: string; label: string; onRemove?: () => void; view?: React.ReactNode; children: React.ReactNode }) => null;

const BUY = { subscription: 'Subscription', capex: 'Purchase' } as const;

/** A column's tint and pill: Resident Monitoring alone (mint), with Bluetooth or Inovonics E-Call. */
const tone = (o: Pick<CmpOption, 'ecall'>) => (o.ecall === 'none' ? 'rm' : o.ecall === 'inovonics' ? 'inov' : 'ble');
const col = (o: Pick<CmpOption, 'ecall'>) => `bc-op-col-${tone(o)}`;

const Icon = ({ k }: { k: 's' | 'e' | 'dv' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {k === 's' && <><circle cx="12" cy="12" r="8" /><circle cx="12" cy="12" r="3" fill="currentColor" /></>}
    {k === 'e' && <><rect x="5" y="4" width="14" height="16" rx="3" /><circle cx="12" cy="12" r="3" /></>}
    {k === 'dv' && <><path d="M12 3v9" /><circle cx="12" cy="16" r="4" /></>}
  </svg>
);

export function ComparisonPage({
  id,
  draft,
  book,
  customer,
  community,
  quoteDate,
  pilot,
  Blocks,
  B,
}: {
  id: string;
  draft: QuoteDraft;
  book: PriceBook;
  customer: string;
  community: string;
  quoteDate: string;
  pilot: OnePagerPilot | null;
  Blocks: BlocksT;
  B: BT;
}) {
  const money = useMoney();
  const exact = (n: number) => money(n, { cents: 'auto' });
  const per = (r: OpRow) => (r.min === r.max ? exact(r.min) : `${exact(r.min)}–${exact(r.max)}`);
  const { layout, setLayout, editable } = useProposalText();
  const scenarios = scenariosOf(draft, layout);
  const all = useMemo(() => comparisonOptions(draft, scenarios, book), [draft, scenarios, book]);
  // The rep's column order (each product's columns stay together under its pill).
  const opts = useMemo(() => orderOptions(all, layout.bcCmpOrder), [all, layout.bcCmpOrder]);
  const products = groupsOf(opts).map((g) => g.ecall);
  const setOrder = (order: string[]) => setLayout((l) => ({ ...l, bcCmpOrder: order }));
  // Editing only: arrows to move a column (or a product's columns) left or right. Never printed.
  const mover = (label: string, canLeft: boolean, canRight: boolean, go: (dir: -1 | 1) => void) =>
    editable && (canLeft || canRight) ? (
      <span data-edit-ui className="no-print bc-opt-mv">
        <button type="button" disabled={!canLeft} onClick={() => go(-1)} title={`Move ${label} left`} aria-label={`Move ${label} left`}>‹</button>
        <button type="button" disabled={!canRight} onClick={() => go(1)} title={`Move ${label} right`} aria-label={`Move ${label} right`}>›</button>
      </span>
    ) : null;
  const productMover = (e: (typeof products)[number], name: string) => {
    const i = products.indexOf(e);
    return mover(`${name} columns`, i > 0, i < products.length - 1, (dir) => setOrder(moveProduct(opts, e, dir)));
  };
  const optionMover = (o: CmpOption) => {
    const i = opts.indexOf(o);
    return mover(`the ${BUY[o.buy].toLowerCase()} column`, opts[i - 1]?.ecall === o.ecall, opts[i + 1]?.ecall === o.ecall, (dir) => setOrder(moveOption(opts, o.id, dir)));
  };
  const one = id === CMP_ONE;
  const k = (s: string) => `bc.cmp.${s}`;
  const subs = opts.filter((o) => o.buy === 'subscription');
  const caps = opts.filter((o) => o.buy === 'capex');
  const ecOpt = opts.find((o) => o.ecall !== 'none');
  const mixedEc = !!ecOpt && opts.some((o) => o.ecall === 'none');
  const mixedBuy = subs.length > 0 && caps.length > 0;

  // ---------- Pills over the columns (one per product, spanning its options) ----------
  const pillRow = (list: CmpOption[], lead: number, span: 1 | 2) => (
    <tr className="bc-op-pills">
      {Array.from({ length: lead }, (_, i) => <td key={i} />)}
      {groupsOf(list).map((g, i) => (
        <td key={i} colSpan={g.span * span} className={col(g)}>
          <span className={`bc-sys bc-sys-${tone(g)}`}>
            {/* One wording per product, shared by every table and the option cards. */}
            <T k={`bc.cmp.pill.${g.ecall}`} d={g.product} />
          </span>
          {productMover(g.ecall, g.product)}
        </td>
      ))}
    </tr>
  );

  // ---------- Top: who it's for ----------
  const prodWords = mixedEc ? `${opts.find((o) => o.ecall === 'none')!.product} or ${ecOpt!.product}` : opts[0]?.product ?? '';
  const top = (
    <div className="bc-op-top">
      <div className="min-w-0">
        <p className="bc-eyebrow"><T k={k('eyebrow')} d="Budgetary quote · options" /></p>
        <h1 className="bc-h1"><T k={k('title')} d={mixedEc ? `${prodWords}: the options compared` : `${prodWords}: ${mixedBuy ? 'subscription or purchase' : 'the options compared'}`} /></h1>
        <p className="bc-lede">
          <T
            k={k(one ? 'lede.one' : 'lede')}
            d={`Budgetary pricing for {beds} beds, shown ${mixedEc ? `with and without E-Call` : `as ${opts.length} options`}${mixedBuy ? ', each as a subscription or an equipment purchase' : ''}.${pilot ? ` Every option starts with the same ${pilot.months}-month pilot.` : ''}`}
            v={{ beds: count(opts[0]?.fig.beds ?? 0) }}
          />
        </p>
      </div>
      <div className="bc-card bc-op-pf">
        <p className="bc-op-pfh"><T k="bc.op.pf" d="Prepared for" /></p>
        <RTable lockColumns>
          <RTbody id={`${id}-pf`} name="Prepared for · Options comparison">
            <tr key="customer"><td>Customer</td><td>{customer}</td></tr>
            <tr key="community"><td>Community</td><td>{community}</td></tr>
            <tr key="date"><td>Quote date</td><td>{quoteDate}</td></tr>
          </RTbody>
        </RTable>
      </div>
    </div>
  );

  // ---------- Project scope ----------
  const n = onePagerCounts(draft);
  const nEc = ecOpt ? onePagerCounts(ecOpt.draft) : null;
  const strip: Array<{ k: 's' | 'e' | 'dv'; v: number; label: string; sub?: string }> = [
    { k: 's', v: n.sensors, label: 'Sensors' },
    { k: 'e', v: n.edges, label: 'Edge units' },
    ...(nEc && nEc.devices > 0 ? [{ k: 'dv' as const, v: nEc.devices, label: 'E-Call devices', sub: mixedEc ? 'with E-Call only' : undefined }] : []),
  ];
  const scope = (
    <B id="scope" label="Project scope">
      <p className="bc-eyebrow bc-gray"><T k={k('scope')} d="Project scope" /></p>
      <div className="bc-sitetot bc-op-strip" style={{ gridTemplateColumns: `repeat(${strip.length}, minmax(0, 1fr))` }}>
        {strip.map((it) => (
          <div key={it.k} className={`bc-sitetot-c bc-sitetot-${it.k}`}>
            <div className="bc-sitetot-top">
              <span className="bc-sitetot-ic" aria-hidden="true"><Icon k={it.k} /></span>
              <b className="bc-sitetot-v"><CallOut k={`${id}.n.${it.k}`}>{count(it.v)}</CallOut></b>
              <span className="bc-sitetot-k">
                <T k={`bc.cmp.n.${it.k}`} d={it.label} />
                {it.sub && <small className="bc-opt-sub"><T k={`bc.cmp.n.${it.k}.sub`} d={it.sub} /></small>}
              </span>
            </div>
          </div>
        ))}
      </div>
    </B>
  );

  // ---------- What gets installed ----------
  const ino = ecOpt?.ecall === 'inovonics';
  const hw = (h: 'sensor' | 'edge' | 'dev') => {
    const src = h === 'sensor' ? '/Teton_Sensor.png' : h === 'edge' ? '/Teton_ComputeUnit.png' : ino ? '/Inovonics_Pullcord.png' : '/Bluetooth_Pendant.png';
    // The E-Call device: the system's worn device, by its price book name.
    const name = h === 'sensor' ? 'Teton Sensor' : h === 'edge' ? 'Teton Edge Unit' : displayName(draft, ino ? SKU.ecallInoPendant : SKU.ecallBleWearable, ino ? 'Teton Inovonics pendant' : 'Teton Bluetooth pendant');
    const desc = h === 'sensor' ? 'Ceiling, one per room' : h === 'edge' ? 'Wall, one per room' : mixedEc ? 'with E-Call only' : 'Worn or wall-mounted';
    return (
      // Name and description are editable wording (the device's name starts as its price book display name).
      <figure key={h} className={`bc-op-hw ${h === 'dev' ? 'bc-op-hw-fit' : ''}`}>
        <div className="bc-op-hwi">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={src} alt={name} />
        </div>
        <figcaption>
          <b><T k={h === 'dev' ? `bc.cmp.hw.dev.${ino ? 'inov' : 'ble'}` : `bc.site.hw.${h}`} d={name} /></b>
          <span><T k={`bc.cmp.hw.${h}.desc`} d={desc} /></span>
        </figcaption>
      </figure>
    );
  };
  const installed = (
    <B id="installed" label="What gets installed">
      <p className="bc-eyebrow bc-gray"><T k={k('installed')} d="What gets installed" /></p>
      <div className={`bc-op-hws ${ecOpt ? 'bc-opt-hws' : 'bc-op-hws-2'}`}>
        {hw('sensor')}
        {hw('edge')}
        {ecOpt && <span className="bc-op-hwplus" aria-hidden="true">+</span>}
        {ecOpt && hw('dev')}
      </div>
    </B>
  );

  // ---------- The pilot ----------
  const samePilot = opts.every((o) => Math.abs(o.fig.pilot - (opts[0]?.fig.pilot ?? 0)) < 0.5);
  const pilotBlock = pilot ? (
    <B id="pilot" label="The pilot">
      <p className="bc-eyebrow bc-gray"><T k={k(samePilot ? 'pilot.all' : 'pilot')} d={samePilot ? 'The pilot · {months} months · every option' : 'The pilot · {months} months'} v={{ months: String(pilot.months) }} /></p>
      <div className="bc-card bc-op-pcost">
        <div>
          <span><T k="bc.op.p.install" d="Installation" /></span>
          <b><CallOut k={`${id}.pilot.install`}>{money(pilot.install)}</CallOut></b>
          <small><T k="bc.op.p.install.sub" d={pilot.installNote} /></small>
        </div>
        <div>
          <span><T k="bc.op.p.fees" d="Monthly fees" /></span>
          <b><CallOut k={`${id}.pilot.fees`}>{pilot.monthly > 0 ? `${exact(pilot.monthly)} / mo` : money(0)}</CallOut></b>
          <small><T k="bc.op.p.fees.sub" d="during the pilot" /></small>
        </div>
        <div className="bc-op-pcost-tot">
          <span><T k="bc.op.p.total" d="Total pilot cost" /></span>
          <b><CallOut k={`${id}.pilot.total`}>{money(pilot.total)}</CallOut></b>
          <small><T k="bc.op.p.total.sub" d={pilot.total > 0 ? 'everything paid during the pilot' : 'no one-time or monthly fees'} /></small>
        </div>
      </div>
    </B>
  ) : null;

  // ---------- What's included: a column per option; every mark switches; rows added and removed ----------
  const incl = includedRows(draft, layout);
  const included = (onRemove?: () => void) => (
    <B id="included" label="What's included" onRemove={onRemove}>
      <p className="bc-eyebrow bc-gray"><T k={k('included')} d="What's included" /></p>
      <div className="bc-card bc-tbl bc-op-tbl bc-opt-incl">
        <table>
          <thead>
            {pillRow(opts, 1, 1)}
            <tr>
              <th className="bc-op-sech"><T k={k('included.head')} d="Included" /></th>
              {opts.map((o) => (
                <th key={o.id} className={`bc-ctr ${col(o)}`}>{BUY[o.buy]}{optionMover(o)}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {incl.map((r) => (
              <tr key={r.id}>
                <td className="bc-m">
                  {editable && (
                    <button type="button" data-edit-ui className="no-print bc-opt-rx" title="Remove row" aria-label="Remove row" onClick={() => setLayout((l) => removeIncluded(draft, l, r.id))}>
                      ×
                    </button>
                  )}
                  <T k={`bc.cmp.incl.${r.id}`} d={r.text} />
                  {editable && r.added && <span data-edit-ui className="no-print bc-opt-added">added</span>}
                </td>
                {opts.map((o) => {
                  const on = !!r.marks[o.key];
                  return (
                    <td key={o.id} className={`bc-ctr ${col(o)}`}>
                      {editable ? (
                        <button type="button" className={`bc-opt-mk ${on ? 'bc-opt-on' : ''}`} aria-pressed={on} title={`Switch for ${o.name}`} onClick={() => setLayout((l) => toggleMark(draft, l, r.id, o.key))}>
                          {on ? '✓' : '–'}
                        </button>
                      ) : (
                        <span className={`bc-opt-mk ${on ? 'bc-opt-on' : ''}`}>{on ? '✓' : '–'}</span>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {editable && (
        <div data-edit-ui className="no-print bc-opt-addrow">
          <button type="button" onClick={() => setLayout((l) => addIncluded(draft, l, `add-${Date.now().toString(36)}`))}>
            + Add a row
          </button>
          {layout.bcCmpIncl && (
            <button type="button" onClick={() => setLayout((l) => ({ ...l, bcCmpIncl: undefined }))}>
              Standard rows
            </button>
          )}
          <small>Click any ✓ or – to switch it for that option. Rows, wording and marks are yours to edit; none of this shows in the PDF.</small>
        </div>
      )}
    </B>
  );

  // ---------- Line items: a subscription table and a purchase table, each with its options' columns ----------
  const lineTable = (list: CmpOption[], kind: 's' | 'p') => {
    if (!list.length) return null;
    const rows = mergedRows(list);
    const once = rows.filter((r) => r.by.some((x) => x?.kind === 'once'));
    const monthly = rows.filter((r) => !once.includes(r));
    const anyUp = list.some((o) => o.table.upfront > 0.005);
    const cells = (r: (typeof rows)[number]) =>
      list.map((o, i) => {
        const x = r.by[i];
        if (!x) return <Fragment key={o.id}><td key={`${o.id}u`} className={`bc-r ${col(o)}`}>–</td><td key={`${o.id}t`} className={`bc-r ${col(o)}`}>–</td></Fragment>;
        return (
          <Fragment key={o.id}>
            <td key={`${o.id}u`} className={`bc-r ${col(o)}`}>{per(x)}</td>
            <td key={`${o.id}t`} className={`bc-r bc-op-strong ${col(o)}`}>
              {exact(x.total)}
              {x.kind === 'monthly' && <small> / mo</small>}
            </td>
          </Fragment>
        );
      });
    const line = (r: (typeof rows)[number]) => (
      <tr key={r.key}>
        <td className="bc-m">
          {r.label}
          {r.note && <small className="bc-op-note"><T k={`bc.op.note.${r.key}`} d={r.note} /></small>}
        </td>
        <td className="bc-r">{r.qty == null ? '' : count(r.qty)}</td>
        {cells(r)}
      </tr>
    );
    const total = (key: string, label: string, v: (o: CmpOption) => number, mo: boolean) => (
      <tr key={key} className="bc-op-tot">
        <td><T k={k(`${kind}.${key}`)} d={label} /></td>
        <td />
        {list.map((o) => (
          <Fragment key={o.id}>
            <td key={`${o.id}u`} className={col(o)} />
            <td key={`${o.id}t`} className={`bc-r bc-op-big ${col(o)}`}>
              {money(v(o))}
              {mo && <small> / mo</small>}
            </td>
          </Fragment>
        ))}
      </tr>
    );
    const heading = kind === 's' ? 'Subscription (OpEx)' : 'Purchase (CapEx)';
    return (
      <div className={`bc-card bc-tbl bc-op-tbl bc-opt-tbl ${list.length >= 3 ? 'bc-opt-many' : ''}`}>
        <RTable lockColumns>
          <thead>
            {pillRow(list, 2, 2)}
            <tr>
              <th className="bc-op-sech"><T k={k(`${kind}.head`)} d={heading} /></th>
              <th className="bc-r"><T k="bc.op.qty" d="Qty" /></th>
              {list.map((o) => (
                <Fragment key={o.id}>
                  <th key={`${o.id}u`} className={`bc-r ${col(o)}`}><T k="bc.op.unit" d="Unit" /></th>
                  <th key={`${o.id}t`} className={`bc-r ${col(o)}`}><T k="bc.op.total" d="Total" /></th>
                </Fragment>
              ))}
            </tr>
          </thead>
          <RTbody id={`${id}-${kind}`} name={`${heading} · Options comparison`}>
            {kind === 's'
              ? [...monthly.map(line), ...once.map(line), total('tmo', 'Total per month', (o) => o.table.monthly, true), ...(anyUp ? [total('tup', 'Due at installation', (o) => o.table.upfront, false)] : [])]
              : [...once.map(line), total('tup', 'Total upfront', (o) => o.table.upfront, false), ...monthly.map(line)]}
          </RTbody>
        </RTable>
      </div>
    );
  };
  const pricingTables = (
    <>
      {lineTable(subs, 's')}
      {subs.length > 0 && caps.length > 0 && (
        <div className="bc-op-or" aria-hidden="true">
          <span><T k="bc.op.or" d="or" /></span>
        </div>
      )}
      {lineTable(caps, 'p')}
    </>
  );

  // ---------- At a glance and year by year ----------
  const optionHead = (label: string, head: string) => (
    <thead>
      {pillRow(opts, 1, 1)}
      <tr>
        <th className="bc-op-sech"><T k={k(head)} d={label} /></th>
        {opts.map((o) => (
          <th key={o.id} className={`bc-r ${col(o)}`}>{BUY[o.buy]}{optionMover(o)}</th>
        ))}
      </tr>
    </thead>
  );
  const valueRow = (key: string, label: React.ReactNode, v: (o: CmpOption) => number, tot = false) => (
    <tr key={key} className={tot ? 'bc-op-tot' : ''}>
      <td className="bc-m">{label}</td>
      {opts.map((o) => (
        <td key={o.id} className={`bc-r ${tot ? 'bc-op-big' : ''} ${col(o)}`}>{money(v(o))}</td>
      ))}
    </tr>
  );
  const pm = opts[0]?.fig.pilotMonths ?? 0;
  const yv = { years: String(COMPARE_YEARS), months: String(pm + COMPARE_MONTHS), paid: String(COMPARE_MONTHS) };
  // With a pilot, every option is compared over the pilot plus four full years at the monthly price.
  const totalLabel = (key: string) => (pm > 0 ? <T k={k(`${key}.pilot`)} d="Pilot + {years} years" v={yv} /> : <T k={k(key)} d="Over {years} years" v={yv} />);
  const glance = (
    <B id="glance" label="At a glance">
      <p className="bc-eyebrow bc-gray"><T k={k('glance')} d="At a glance" /></p>
      <div className="bc-card bc-tbl bc-op-tbl bc-opt-tbl">
        <RTable lockColumns>
          {optionHead('Option', 'glance.head')}
          <RTbody id={`${id}-glance`} name="At a glance · Options comparison">
            {[
              ...(pm > 0 ? [valueRow('pilot', <T k={k('g.pilot')} d="The pilot, {months} months" v={{ months: String(pm) }} />, (o) => o.fig.pilot)] : []),
              valueRow('upfront', <T k={k('g.upfront')} d="Due at installation" />, (o) => o.fig.upfront),
              valueRow('monthly', <T k={k('g.monthly')} d={pm > 0 ? 'Per month after the pilot' : 'Per month'} />, (o) => o.fig.monthly),
              valueRow(
                'total',
                <>
                  {totalLabel('g.total')}
                  {pm > 0 && <small className="bc-op-note"><T k={k('g.total.months')} d="{months} months" v={yv} /></small>}
                </>,
                (o) => o.fig.total,
                true,
              ),
              valueRow('perbed', pm > 0 ? <T k={k('g.perbed.pilot')} d="Per bed per month, over the {months} months" v={yv} /> : <T k={k('g.perbed')} d="Per bed per month, over {years} years" v={yv} />, (o) => o.fig.perBedMonth),
              ...(pm > 0 ? [valueRow('perbedpaid', <T k={k('g.perbed.paid')} d="Per bed per month, over the {paid} paid months" v={yv} />, (o) => o.fig.perBedPaidMonth)] : []),
            ]}
          </RTbody>
        </RTable>
      </div>
    </B>
  );
  const years = (
    <B id="years" label="Year by year">
      <p className="bc-eyebrow bc-gray"><T k={k('years')} d="Year by year · total paid to date" /></p>
      <div className="bc-card bc-tbl bc-op-tbl bc-opt-tbl">
        <RTable lockColumns>
          {optionHead('End of', 'years.head')}
          <RTbody id={`${id}-years`} name="Year by year · Options comparison">
            {(opts[0]?.fig.schedule ?? []).map((r, i, all) =>
              valueRow(
                r.kind === 'pilot' ? 'pilot' : `y${r.year}`,
                <>
                  {r.kind === 'pilot' ? <T k={k('y.pilot')} d="Pilot" /> : <T k={k(`y.${r.year}`)} d={`Year ${r.year}`} />}
                  {/* With a pilot, the years run by month number from the pilot's first month. */}
                  {pm > 0 && <small className="bc-op-note"><T k={k('y.months')} d="months {from}–{to}" v={{ from: String(r.from), to: String(r.to) }} /></small>}
                </>,
                (o) => o.fig.schedule[i]?.paid ?? 0,
                i === all.length - 1,
              ),
            )}
          </RTbody>
        </RTable>
      </div>
      <p className="bc-op-fn"><T k={k(pm > 0 ? 'years.fn.pilot' : 'years.fn')} d={`Each total adds the pilot, what's due at installation, and the months after the pilot at the monthly price${pm > 0 ? ', counted from the first month of the pilot' : ''}. A subscription spreads the cost evenly and keeps the equipment Teton's; a purchase front-loads it, then costs less each month.`} /></p>
    </B>
  );

  // ---------- Select an option (off until added) ----------
  const select = layout.bcCmpSelect ? (
    <B id="select" label="Select an option" onRemove={() => setLayout((l) => ({ ...l, bcCmpSelect: undefined }))}>
      <p className="bc-eyebrow bc-gray"><T k={k('select')} d="Select an option" /></p>
      <div className="bc-opt-cards" style={{ gridTemplateColumns: `repeat(${Math.min(4, opts.length)}, minmax(0, 1fr))` }}>
        {opts.map((o) => (
          <div key={o.id} className={`bc-opt-card bc-opt-card-${tone(o)}`}>
            <p className="bc-op-ot">
              <span className="bc-op-cb" aria-hidden="true" />
              <span className="min-w-0"><T k={`bc.cmp.pill.${o.ecall}`} d={o.product} /><span className="bc-opt-buy"> · {BUY[o.buy]}</span></span>
            </p>
            <div className="bc-opt-cr"><b><CallOut k={`${id}.sel.${o.id}.up`}>{money(o.fig.upfront)}</CallOut></b><small><T k="bc.op.upfront" d="upfront" /></small></div>
            <div className="bc-opt-cr"><b><CallOut k={`${id}.sel.${o.id}.mo`}>{exact(o.fig.monthly)}</CallOut></b><small><T k="bc.op.permonth" d="per month" /></small></div>
            <div className="bc-opt-cf"><span>{totalLabel('sel.total')}</span><b>{money(o.fig.total)}</b></div>
          </div>
        ))}
      </div>
    </B>
  ) : null;

  const fine = (
    <B id="fine" label="Fine print">
      <p className="bc-op-fine">
        <T k={k('fine')} d="Budgetary estimate for planning, based on the scope above. Not a binding order; final pricing is confirmed in a formal quote. Quantities are confirmed at the site survey. Taxes not included." />
      </p>
    </B>
  );

  // The one page, while editing: say so when it runs over one sheet (tables never split; the rest moves to a second).
  const root = useRef<HTMLDivElement>(null);
  const [over, setOver] = useState(false);
  useEffect(() => {
    const page = root.current?.closest<HTMLElement>('.bc-page');
    if (!editable || !page || typeof ResizeObserver === 'undefined') return;
    const check = () => {
      // Editing controls don't print: leave them out of the height.
      const ui = [...page.querySelectorAll<HTMLElement>('.bc-opt-addrow, .bc-opt-over')].reduce((s, e) => s + e.getBoundingClientRect().height + 6, 0);
      // At the sheet's own width only (phones stack the page, so it's taller there anyway).
      const r = page.getBoundingClientRect();
      setOver(r.width >= 8 * 96 && r.height - ui > 11 * 96 + 2);
    };
    const ro = new ResizeObserver(check);
    ro.observe(page);
    check();
    return () => ro.disconnect();
  }, [one, editable]);

  const hint =
    editable && opts.length < 2 ? (
      <p data-edit-ui className="no-print bc-opt-hint">Only the deal is shown. Add scenarios from Options in the toolbar to compare.</p>
    ) : null;

  // ---------- The full comparison: each section on the page it's placed on (moved between pages with ↑ / ↓) ----------
  const lineItems = (
    <B id="pricing" label="Line items">
      <p className="bc-eyebrow bc-gray"><T k={k('p2.section')} d="Line items" /></p>
      {pricingTables}
      <p className="bc-op-fn"><T k={k('p2.fn')} d="Subscription: the equipment stays Teton's, billed after the pilot. Purchase: title passes at installation, with software and services each month for the ownership period." /></p>
    </B>
  );
  const fullSections: Record<string, React.ReactNode> = { scope, installed, pilot: pilotBlock, included: included(), pricing: lineItems, glance, years, select, fine };
  const present = CMP_SECTIONS.map((x) => x.id).filter((x) => fullSections[x]);
  const at = (CMP_FULL as readonly string[]).indexOf(id);
  const edge = {
    ...(at > 0 ? { up: (sec: string) => setLayout((l) => moveCmpSection(l, sec, -1, present)) } : {}),
    ...(at >= 0 && at < CMP_FULL.length - 1 ? { down: (sec: string) => setLayout((l) => moveCmpSection(l, sec, 1, present)) } : {}),
  };
  const overNote = editable && over ? <p data-edit-ui className="no-print bc-opt-over">This page runs over one sheet. Move or remove a section{one ? ', or a few rows of What’s included,' : ''} to keep it on one page.</p> : null;
  if (!one) {
    const mine = present.filter((x) => cmpPageOf(layout, x) === id).map((x) => fullSections[x]);
    const head =
      id === 'cmp-1' ? top : id === 'cmp-2' ? (
        <>
          <p className="bc-eyebrow"><T k={k('p2.eyebrow')} d={pilot ? 'Pricing after the pilot' : 'Pricing'} /></p>
          <h1 className="bc-h1 bc-opt-h1"><T k={k('p2.title')} d="The line items behind each option" /></h1>
        </>
      ) : (
        <>
          <p className="bc-eyebrow"><T k={k('p3.eyebrow')} d="Comparing the options" /></p>
          <h1 className="bc-h1 bc-opt-h1">{pm > 0 ? <T k={k('p3.title.pilot')} d="What each option costs over the pilot and {years} years" v={yv} /> : <T k={k('p3.title')} d="What each option costs over the same {years} years" v={yv} />}</h1>
        </>
      );
    return (
      <div ref={root} className={`bc-op bc-opt ${pilot ? 'bc-op-withpilot' : ''}`}>
        {head}
        {hint}
        {overNote}
        <Blocks page={id} edge={edge}>
          {mine}
        </Blocks>
      </div>
    );
  }
  // Page 1 of the full version, or the one page.
  return (
    <div ref={root} className={`bc-op bc-opt ${one ? 'bc-op-dense' : ''} ${one && (layout.bcCmpInclOne || layout.bcCmpSelect) ? 'bc-opt-tight' : ''} ${pilot ? 'bc-op-withpilot' : ''}`}>
      {top}
      {hint}
      {overNote}
      <Blocks page={id}>
        {scope}
        {installed}
        {pilotBlock}
        {one ? (
          <B id="pricing" label="Pricing">
            <p className="bc-eyebrow bc-gray"><T k={k(pilot ? 'pricing.after' : 'pricing')} d={pilot ? 'Pricing after the pilot' : 'Pricing'} /></p>
            {pricingTables}
          </B>
        ) : (
          included()
        )}
        {one && layout.bcCmpInclOne ? included(() => setLayout((l) => ({ ...l, bcCmpInclOne: undefined }))) : null}
        {one ? select : null}
        {one ? fine : null}
      </Blocks>
    </div>
  );
}
