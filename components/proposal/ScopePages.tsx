'use client';

/**
 * Scope pages in the proposal (added from + Add → Floor plans & scope): a community's scope summary, the
 * all-communities summary, and floor plan pages. The summaries are built from the version's scope; a floor plan page
 * is the plan with its badges, drawn in the browser like the scope PDF and placed on the page as a picture.
 */
import { useEffect, useState } from 'react';
import type { CommunityDevices, DeviceTotals, ScopePlanInfo } from '@/lib/proposal/scopePages';
import type { ScopeNote } from '@/lib/data/scopePageData';
import { T } from './EditableText';
import { ScopeStamp } from '@/components/quote/ScopeApproval';
import { count } from '@/lib/format';

/** Column names: E-Call devices by the price book's card names. */
export interface DeviceNames {
  wear: string;
  wall: string;
}

const n = (v: number) => (v ? count(v) : '–');

/** The devices table: a row per room type (by community when `grouped`), common areas, spares and totals. */
export function DevicesTable({ list, names, grouped = false, total }: { list: CommunityDevices[]; names: DeviceNames; grouped?: boolean; total?: DeviceTotals & { ecallSpare: number } }) {
  const mon = list.some((d) => d.monitoring);
  const ec = list.some((d) => d.ecall);
  const perRoom = !grouped && mon;
  const cols = 3 + (perRoom ? 1 : 0) + (mon ? 2 : 0) + (ec ? 2 : 0);
  const body = (d: CommunityDevices, sub: boolean) => (
    <>
      {grouped && (
        <tr className="bc-sc-ch">
          <td colSpan={cols}>{d.name}</td>
        </tr>
      )}
      {d.rows.map((r) => (
        <tr key={`${d.id}-${r.id}`}>
          <td>
            <span className="bc-sc-dot" style={{ background: r.badge.color }}>{r.badge.initials}</span>
            {r.name}
            {!grouped && <small className="bc-sc-care">{r.care}</small>}
          </td>
          <td className="bc-r">{count(r.rooms)}</td>
          <td className="bc-r">{count(r.residents)}</td>
          {perRoom && <td className="bc-r bc-sc-sen">{r.sensorsPer ?? '–'}</td>}
          {mon && <td className="bc-r bc-sc-sen">{n(r.sensors)}</td>}
          {mon && <td className="bc-r bc-sc-edg">{n(r.edges)}</td>}
          {ec && <td className="bc-r bc-sc-ec">{n(r.wear)}</td>}
          {ec && <td className="bc-r bc-sc-ec">{n(r.wall)}</td>}
        </tr>
      ))}
      {d.areas && (
        <tr className="bc-sc-ca">
          <td>
            <span className="bc-sc-sq" />
            <T k="bc.sc.areas" d="Common areas" />
            {d.areas.count > 0 && <small className="bc-sc-care">{d.areas.count} {d.areas.count === 1 ? 'area' : 'areas'}</small>}
          </td>
          <td className="bc-r">–</td>
          <td className="bc-r">–</td>
          {perRoom && <td className="bc-r bc-sc-sen">–</td>}
          {mon && <td className="bc-r bc-sc-sen">{n(d.areas.sensors)}</td>}
          {mon && <td className="bc-r bc-sc-edg">–</td>}
          {ec && <td className="bc-r bc-sc-ec">–</td>}
          {ec && <td className="bc-r bc-sc-ec">{n(d.areas.wall)}</td>}
        </tr>
      )}
      {(d.contingency.sensors > 0 || d.contingency.ecall > 0) && (
        <tr className="bc-sc-spare">
          <td>
            <T k="bc.sc.spare" d="Contingency" />
          </td>
          <td />
          <td />
          {perRoom && <td className="bc-sc-sen" />}
          {mon && <td className="bc-r bc-sc-sen">{n(d.contingency.sensors)}</td>}
          {mon && <td className="bc-sc-edg" />}
          {ec && (
            <td className="bc-r bc-sc-ec" colSpan={2}>
              {d.contingency.ecall ? <>+{count(d.contingency.ecall)} <T k="bc.sc.spareDevices" d="spare devices" /></> : '–'}
            </td>
          )}
        </tr>
      )}
      {sub && <TotalRow label={`${d.name} total`} t={d.total} perRoom={perRoom} mon={mon} ec={ec} cls="bc-sc-sub" />}
    </>
  );
  const t = total ?? list[0]?.total;
  return (
    <div className="bc-card bc-tbl bc-sc-tbl">
      <table data-compact="">
        <thead>
          <tr>
            <th><T k="bc.sc.col.type" d="Room type" /></th>
            <th className="bc-r"><T k="bc.sc.col.rooms" d="Rooms" /></th>
            <th className="bc-r"><T k="bc.sc.col.residents" d="Residents" /></th>
            {perRoom && <th className="bc-r bc-sc-sen"><T k="bc.sc.col.perRoom" d="Sensors per room" /></th>}
            {mon && <th className="bc-r bc-sc-sen"><T k="bc.sc.col.sensors" d="Sensors" /></th>}
            {mon && <th className="bc-r bc-sc-edg"><T k="bc.sc.col.edges" d="Edge units" /></th>}
            {ec && <th className="bc-r bc-sc-ec">{names.wear}</th>}
            {ec && <th className="bc-r bc-sc-ec">{names.wall}</th>}
          </tr>
        </thead>
        <tbody>
          {list.map((d) => (
            <BodyFragment key={d.id}>{body(d, grouped)}</BodyFragment>
          ))}
          {t && <TotalRow label={grouped ? 'All communities' : 'Total'} t={t} perRoom={perRoom} mon={mon} ec={ec} cls="bc-tot" />}
        </tbody>
      </table>
    </div>
  );
}

const BodyFragment = ({ children }: { children: React.ReactNode }) => <>{children}</>;

function TotalRow({ label, t, perRoom, mon, ec, cls }: { label: string; t: DeviceTotals & { ecallSpare: number }; perRoom: boolean; mon: boolean; ec: boolean; cls: string }) {
  return (
    <tr className={cls}>
      <td>{label}</td>
      <td className="bc-r">{count(t.rooms)}</td>
      <td className="bc-r">{count(t.residents)}</td>
      {perRoom && <td className="bc-sc-sen" />}
      {mon && <td className="bc-r bc-sc-sen">{n(t.sensors)}</td>}
      {mon && <td className="bc-r bc-sc-edg">{n(t.edges)}</td>}
      {ec && <td className="bc-r bc-sc-ec">{n(t.wear)}</td>}
      {ec && <td className="bc-r bc-sc-ec">{n(t.wall)}</td>}
    </tr>
  );
}

/** The four (or fewer) figure cards over a summary. */
function Cards({ t, names, mon, ec }: { t: DeviceTotals & { ecallSpare: number }; names: DeviceNames; mon: boolean; ec: boolean }) {
  const cards: Array<[string, number, React.ReactNode, string]> = [];
  if (mon) cards.push(['sen', t.sensors, <T key="s" k="bc.sc.card.sensors" d="Sensors" />, 'bc-sc-card-sen']);
  if (mon) cards.push(['edg', t.edges, <T key="e" k="bc.sc.card.edges" d="Edge units" />, 'bc-sc-card-edg']);
  if (ec) cards.push(['wear', t.wear, names.wear, 'bc-sc-card-ec']);
  if (ec) cards.push(['wall', t.wall, names.wall, 'bc-sc-card-ec']);
  if (!cards.length) return null;
  return (
    <div className="bc-sc-cards" style={{ gridTemplateColumns: `repeat(${cards.length}, minmax(0, 1fr))` }}>
      {cards.map(([k, v, label, cls]) => (
        <div key={k} className={`bc-sc-card ${cls}`}>
          <span>{label}</span>
          <b>{count(v)}</b>
        </div>
      ))}
    </div>
  );
}

/** A community's scope summary: cards, devices by room type, and the notes on its plans. */
export function CommunityScopeBody({ d, plans, notes, names, stamp }: { d: CommunityDevices; plans: ScopePlanInfo[]; notes: ScopeNote[] | null; names: DeviceNames; stamp: { approvedAt: string } | null }) {
  const planName = (id: number) => (plans.find((p) => p.id === id)?.name ?? 'Floor plan').replace(/\.[a-z0-9]+$/i, '');
  return (
    <>
      <p className="bc-eyebrow"><T k="bc.sc.eyebrow" d="Scope summary" /></p>
      <h1 className="bc-h1 bc-sc-h1">{d.name}</h1>
      <p className="bc-lede bc-sc-lede">
        {[d.cares.join(', '), plans.length ? `${plans.length} floor plan${plans.length === 1 ? '' : 's'}` : null, `${count(d.total.rooms)} room${d.total.rooms === 1 ? '' : 's'}`].filter(Boolean).join(' · ')}
      </p>
      {stamp ? <ScopeStamp approval={{ approvedAt: stamp.approvedAt, approvedBy: '' }} prospect className="mt-3 break-inside-avoid" /> : null}
      <Cards t={d.total} names={names} mon={d.monitoring} ec={d.ecall} />
      <p className="bc-eyebrow bc-gray"><T k="bc.sc.devices" d="Devices by room type" /></p>
      <DevicesTable list={[d]} names={names} />
      {notes && notes.length > 0 && (
        <>
          <p className="bc-eyebrow bc-gray"><T k="bc.sc.notes" d="Notes" /></p>
          <ol className="bc-sc-notes">
            {notes.map((x) => (
              <li key={x.id}>
                <span className="bc-sc-tri" style={{ borderBottomColor: x.color }} />
                <b>{x.number}</b>
                <span className="bc-sc-nplan">{planName(x.planId)}</span>
                <span className="bc-sc-nbody">{x.body}</span>
                <span className="bc-sc-nini">{x.author.initials}</span>
              </li>
            ))}
          </ol>
        </>
      )}
    </>
  );
}

/** The all-communities summary: a row per community, then devices by room type grouped by community. */
export function AllScopeBody({ list, total, names, stamp, approved }: { list: CommunityDevices[]; total: DeviceTotals & { ecallSpare: number }; names: DeviceNames; stamp: { approvedAt: string } | null; approved: boolean }) {
  const mon = list.some((d) => d.monitoring);
  const ec = list.some((d) => d.ecall);
  return (
    <>
      <p className="bc-eyebrow"><T k="bc.sc.all.eyebrow" d="Scope summary · all communities" /></p>
      <h1 className="bc-h1 bc-sc-h1"><T k="bc.sc.all.title" d="{n} communities, {rooms} rooms" v={{ n: String(list.length), rooms: count(total.rooms) }} /></h1>
      {stamp ? <ScopeStamp approval={{ approvedAt: stamp.approvedAt, approvedBy: '' }} prospect className="mt-3 break-inside-avoid" /> : null}
      <div className="bc-card bc-tbl bc-sc-tbl">
        <table data-compact="">
          <thead>
            <tr>
              <th><T k="bc.sc.col.community" d="Community" /></th>
              <th className="bc-r"><T k="bc.sc.col.rooms" d="Rooms" /></th>
              <th className="bc-r"><T k="bc.sc.col.residents" d="Residents" /></th>
              {mon && <th className="bc-r"><T k="bc.sc.col.sensors" d="Sensors" /></th>}
              {mon && <th className="bc-r"><T k="bc.sc.col.edges" d="Edge units" /></th>}
              {ec && <th className="bc-r">{names.wear}</th>}
              {ec && <th className="bc-r">{names.wall}</th>}
              <th className="bc-r"><T k="bc.sc.col.scope" d="Scope" /></th>
            </tr>
          </thead>
          <tbody>
            {list.map((d) => (
              <tr key={d.id}>
                <td className="bc-m">{d.name}</td>
                <td className="bc-r">{count(d.total.rooms)}</td>
                <td className="bc-r">{count(d.total.residents)}</td>
                {mon && <td className="bc-r">{n(d.total.sensors)}</td>}
                {mon && <td className="bc-r">{n(d.total.edges)}</td>}
                {ec && <td className="bc-r">{n(d.total.wear)}</td>}
                {ec && <td className="bc-r">{n(d.total.wall)}</td>}
                <td className="bc-r">{approved ? <span className="bc-sc-ok">✓ <T k="bc.sc.approved" d="Approved" /></span> : <span className="bc-sc-no"><T k="bc.sc.notApproved" d="Not approved" /></span>}</td>
              </tr>
            ))}
            <tr className="bc-tot">
              <td><T k="bc.sc.total" d="Total" /></td>
              <td className="bc-r">{count(total.rooms)}</td>
              <td className="bc-r">{count(total.residents)}</td>
              {mon && <td className="bc-r">{n(total.sensors)}</td>}
              {mon && <td className="bc-r">{n(total.edges)}</td>}
              {ec && <td className="bc-r">{n(total.wear)}</td>}
              {ec && <td className="bc-r">{n(total.wall)}</td>}
              <td />
            </tr>
          </tbody>
        </table>
      </div>
      <p className="bc-eyebrow bc-gray"><T k="bc.sc.devices" d="Devices by room type" /></p>
      <DevicesTable list={list} names={names} grouped total={total} />
    </>
  );
}

/** The frame a floor plan page fills (CSS px inside the page's margins): the picture is drawn to fit it. */
const FRAME: [number, number] = [688, 870];

// Plan pages draw one at a time: pdf.js shares one worker, and a document closing while another opens breaks it.
let queue: Promise<unknown> = Promise.resolve();
const oneAtATime = <T,>(job: () => Promise<T>): Promise<T> => {
  const run = queue.then(job, job);
  queue = run.catch(() => undefined);
  return run;
};

/** A floor plan page: the plan with its badges (and notes), trimmed and fitted to the page, drawn in the browser. */
export function PlanPageBody({ args, title }: { args: Omit<import('@/lib/client/scopePdf').ScopeArgs, 'onlyPage' | 'fit'> & { onlyPage: number }; title: string }) {
  const [img, setImg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const key = JSON.stringify(args);
  useEffect(() => {
    let gone = false;
    setImg(null);
    setError(null);
    oneAtATime(async () => {
      if (gone) return;
      const { planPagePdf } = await import('@/lib/client/scopePdf');
      const bytes = await planPagePdf({ ...args, fit: [FRAME[0] * 0.75, FRAME[1] * 0.75] });
      const { pdfjs } = await import('@/lib/client/pdf');
      const doc = await (await pdfjs()).getDocument({ data: bytes, isEvalSupported: false, enableXfa: false }).promise;
      if (doc.numPages < 1) throw new Error('That page isn’t in the floor plan any more');
      const page = await doc.getPage(1);
      // Sharp enough to print: about 3× the frame.
      const vp = page.getViewport({ scale: 3 / 0.75 });
      const c = document.createElement('canvas');
      c.width = Math.ceil(vp.width);
      c.height = Math.ceil(vp.height);
      const ctx = c.getContext('2d')!;
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, c.width, c.height);
      await page.render({ canvasContext: ctx, viewport: vp }).promise;
      await doc.destroy();
      const url = c.toDataURL('image/png');
      if (!gone) setImg(url);
    }).catch((e: unknown) => !gone && setError(e instanceof Error ? e.message : 'Couldn’t draw the floor plan'));
    return () => {
      gone = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return (
    <div className="bc-sc-plan" data-scope-drawing={img || error ? undefined : ''}>
      {img ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={img} alt={title} />
      ) : (
        <div className="bc-sc-wait">{error ? `Couldn’t draw ${title}: ${error}` : `Drawing ${title}…`}</div>
      )}
    </div>
  );
}
