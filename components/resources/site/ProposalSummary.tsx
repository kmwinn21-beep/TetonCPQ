'use client';

/**
 * A website room's Proposal summary: the products in scope, the headline cards, then the pilot and what follows it,
 * each as Item · Unit price · Quantity · Total. Every word and figure can be typed over in the rep's editor (kept in
 * the section's `ov`, by element); the deal's own show wherever nothing was typed. Its title-row buttons (View Full
 * Proposal, Review Agreements) are here too, so their words are typed over the same way.
 */
import { createContext, useContext } from 'react';
import type { ProposalFacts, RoomSection, SectionBodies } from '@/lib/resources/site';
import type { SiteEdit } from './SiteView';

type Ov = Record<string, string>;
type SetOv = ((k: string, v: string | null) => void) | null;
const EdCtx = createContext<{ ov: Ov; set: SetOv }>({ ov: {}, set: null });

/** An element's key from its deal wording: stable while the deal keeps that item. */
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 24) || 'x';

/** Words or a figure: as typed over, else the deal's. In the editor, click to type over it (Enter keeps, Esc undoes;
 *  emptied, it goes back to the deal's). Typed-over ones are underlined, dotted, in the editor only. */
function Ed({ k, def, className = '' }: { k: string; def: string; className?: string }) {
  const { ov, set } = useContext(EdCtx);
  const v = ov[k] ?? def;
  if (!set) return <span className={className}>{v}</span>;
  return (
    <span
      key={v}
      role="textbox"
      aria-label={`Type over “${def}”`}
      contentEditable
      suppressContentEditableWarning
      spellCheck={false}
      title={k in ov ? `Typed over. The deal says “${def}”; empty it to go back.` : 'Click to type over'}
      className={`${className} cursor-text rounded-[4px] outline-none transition-colors hover:bg-[#3F8CEA]/10 focus:bg-[#3F8CEA]/10 focus:shadow-[0_0_0_2px_#3F8CEA] ${k in ov ? 'underline decoration-dotted decoration-[#3F8CEA] underline-offset-[3px]' : ''}`}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          e.currentTarget.blur();
        } else if (e.key === 'Escape') {
          e.currentTarget.textContent = v;
          e.currentTarget.blur();
        }
      }}
      onBlur={(e) => {
        const t = (e.currentTarget.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 200);
        if (t === v) return;
        if (!t) e.currentTarget.textContent = def;
        set(k, !t || t === def ? null : t);
      }}
    >
      {v}
    </span>
  );
}

function setter(s: RoomSection, edit: SiteEdit | null): SetOv {
  if (!edit || s.type !== 'proposal') return null;
  return (k, v) => {
    const ov = { ...s.body.ov };
    if (v == null) delete ov[k];
    else ov[k] = v;
    edit.patch(s.id, { body: { ...s.body, ov } });
  };
}

/** The title row's buttons: View Full Proposal, and Review Agreements beside it (the prospect's, once there's an agreement). */
export function ProposalButtons({ s, edit, onProposal, onAgreement }: { s: RoomSection; edit: SiteEdit | null; onProposal?: () => void; onAgreement?: () => void }) {
  if (s.type !== 'proposal') return null;
  const dark = 'inline-flex h-9 flex-none items-center gap-1 whitespace-nowrap rounded-full bg-[#151517] px-4 text-[13px] font-semibold text-white';
  const light = 'inline-flex h-9 flex-none items-center gap-1 whitespace-nowrap rounded-full border border-[#D5D9DE] bg-white px-4 text-[13px] font-semibold text-teton-ink';
  const full = <Ed k="btn.full" def="View Full Proposal" className="px-0.5" />;
  const agree = <Ed k="btn.agree" def="Review Agreements" className="px-0.5" />;
  return (
    <EdCtx.Provider value={{ ov: s.body.ov, set: setter(s, edit) }}>
      {edit ? (
        <>
          <span className={dark} title="Opens the proposal for the prospect">
            {full} <span aria-hidden="true">→</span>
          </span>
          <span className={light} title="Opens the agreement for the prospect, once there is one">
            {agree} <span aria-hidden="true">→</span>
          </span>
        </>
      ) : (
        <>
          {onProposal && (
            <button type="button" onClick={onProposal} className={`${dark} transition-colors hover:bg-black`}>
              {full} <span aria-hidden="true">→</span>
            </button>
          )}
          {onAgreement && (
            <button type="button" onClick={onAgreement} className={`${light} transition-colors hover:bg-[#F7F5F1]`}>
              {agree} <span aria-hidden="true">→</span>
            </button>
          )}
        </>
      )}
    </EdCtx.Provider>
  );
}

const ECALL = { ble: 'Bluetooth', inovonics: 'Inovonics' } as const;

type Row = { k: string; item: string; sub: string; unit: string; per: string; qty: string; total: string; note: string | null };

export function ProposalSummary({ s, body, f, edit, footer }: { s: RoomSection; body: SectionBodies['proposal']; f: ProposalFacts; edit: SiteEdit | null; footer?: React.ReactNode }) {
  const set = setter(s, edit);
  const months = f.pilot?.months ?? 0;
  const pilotRows: Row[] = (f.pilot?.items ?? []).map((it, _, all) => {
    const one = all.length === 1;
    return {
      k: `p.${slug(it.name)}`,
      item: one ? 'Monthly Fees' : it.name,
      sub: one ? `${it.name} · ${months}-month pilot` : `${months}-month pilot`,
      unit: it.unit ?? '—',
      per: `per ${it.per}, per month`,
      qty: it.qty.toLocaleString(),
      total: `${it.monthly} / mo`,
      note: null,
    };
  });
  const monthlyCount = f.lines.filter((l) => l.monthly).length;
  const postRows: Row[] = f.lines.map((l) => {
    const k = `a.${slug(l.name)}`;
    const per = l.per ?? 'unit';
    if (l.monthly) {
      const one = monthlyCount === 1;
      return {
        k,
        item: one ? 'Monthly Fees' : l.name,
        sub: [one ? l.name : null, f.pilot ? `after the ${months}-month pilot` : null].filter(Boolean).join(' · '),
        unit: l.unit ?? '—',
        per: `per ${per}, per month`,
        qty: l.qty.toLocaleString(),
        total: `${l.monthly} / mo`,
        note: l.oneTime ? `+ ${l.oneTimeNet ?? l.oneTime} one-time` : null,
      };
    }
    return { k, item: l.name, sub: 'One-time', unit: l.unit ?? '—', per: `per ${per}, one-time`, qty: l.qty.toLocaleString(), total: l.oneTimeNet ?? l.oneTime ?? '—', note: l.credit ? `after ${l.credit} pilot credit` : null };
  });
  const size = f.pilot
    ? [`${months} month${months === 1 ? '' : 's'}`, f.pilot.communities ? `${f.pilot.communities} communit${f.pilot.communities === 1 ? 'y' : 'ies'}` : null, f.pilot.beds ? `${f.pilot.beds.toLocaleString()} beds` : null].filter(Boolean).join(' · ')
    : '';
  const sc = f.scope;
  const pills = sc
    ? [
        { k: 'mon', img: '/whereabouts_bed_edge.webp', name: 'Resident Monitoring', on: sc.mon },
        { k: 'ecall', img: '/E-Call_Icon.png', name: `E-Call (${sc.ecall ? ECALL[sc.ecall] : 'Bluetooth or Inovonics'})`, on: !!sc.ecall },
        { k: 'common', img: '/out_of_view_commonarea.webp', name: 'Common Areas', on: sc.common },
      ]
    : [];
  return (
    <EdCtx.Provider value={{ ov: body.ov, set }}>
      <div>
        {sc && (
          <div className="mb-4">
            <p className="mb-2 text-[11.5px] font-extrabold uppercase tracking-[1.4px] text-[#8A919C]">
              <Ed k="scope" def="Products in scope" />
            </p>
            {/* One width for all (the longest's, or what fits), each filled but for a little padding at its right. */}
            <div className="grid gap-2.5 sm:inline-grid sm:max-w-full sm:grid-flow-col sm:auto-cols-fr">
              {pills.map((p) => (
                <div key={p.k} className={`flex min-w-0 items-center gap-3 rounded-[14px] py-2 pl-2 pr-4 ${p.on ? 'border border-[#CFE0F7] bg-[#EEF4FD]' : 'border border-dashed border-[#D9D4CA] bg-[#F6F4F0]'}`}>
                  <span className={`grid h-[46px] w-[46px] flex-none place-items-center rounded-[11px] ${p.on ? 'bg-white' : 'bg-[#EFECE6]'}`} aria-hidden="true">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={p.img} alt="" className={`max-h-[40px] max-w-[40px] ${p.on ? '' : 'opacity-45 grayscale'}`} />
                  </span>
                  <b className={`min-w-0 text-[14px] font-semibold leading-snug ${p.on ? 'text-[#1F3F70]' : 'text-[#9AA0A8]'}`}>
                    <Ed k={`scope.${p.k}`} def={p.name} />
                    <span className="sr-only">{p.on ? ' (in this proposal)' : ' (not in this proposal)'}</span>
                  </b>
                  {p.on && (
                    <span className="ml-auto pl-1.5 font-bold text-[#2F7BEA]" aria-hidden="true">
                      ✓
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
        <div className={`grid gap-3 ${f.tiles.length >= 3 ? 'sm:grid-cols-3' : f.tiles.length === 2 ? 'sm:grid-cols-2' : ''}`}>
          {f.tiles.map((t) => {
            const tk = `t.${slug(t.label)}`;
            return (
              <div key={t.label} className={`flex flex-col rounded-[16px] p-4 sm:p-5 ${t.main ? 'bg-[#151517] text-white' : 'border border-[#EFEBE4] bg-[#FDFCFA]'}`}>
                <span className={`block text-[12.5px] font-semibold ${t.main ? 'text-[#B4B8BD]' : 'text-[#5A6270]'}`}>
                  <Ed k={`${tk}.l`} def={t.label} />
                </span>
                <b className="mt-1 block text-[24px] sm:text-[26px] font-bold tracking-[-.02em] tabular-nums">
                  <Ed k={`${tk}.v`} def={t.value} />
                </b>
                {t.sub && (
                  <span className={`block text-[12.5px] ${t.main ? 'text-[#8A8F96]' : 'text-[#8A919C]'}`}>
                    <Ed k={`${tk}.s`} def={t.sub} />
                  </span>
                )}
                {/* Every card's divider sits at its bottom, so the rows under them line up across the cards. */}
                {t.foot && t.foot.length > 0 && (
                  <span className="mt-auto block pt-2">
                    <span className={`flex flex-wrap gap-x-3 gap-y-1 border-t pt-2 text-[12.5px] tabular-nums ${t.main ? 'border-white/10 text-[#B4B8BD]' : 'border-[#EFEBE4] text-[#5A6270]'}`}>
                      {t.foot.map((x, j) => {
                        const v = (
                          <b className={`font-semibold ${t.main ? 'text-white' : 'text-teton-ink'}`}>
                            <Ed k={`${tk}.f${j}v`} def={x.value} />
                          </b>
                        );
                        const l = <Ed k={`${tk}.f${j}l`} def={x.label} />;
                        return (
                          <span key={x.label}>
                            {x.after ? v : l} {x.after ? l : v}
                          </span>
                        );
                      })}
                    </span>
                  </span>
                )}
              </div>
            );
          })}
        </div>
        {f.pilot && (
          <div className="mt-4 rounded-[18px] border border-[#CFE8D8] bg-[#F4FAF6] p-4 sm:p-5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="grid h-8 w-8 place-items-center rounded-[10px] bg-white text-[15px] text-[#2F7A52]" aria-hidden="true">
                ⚑
              </span>
              <b className="text-[15.5px]">
                <Ed k="p.title" def="The pilot" />
              </b>
              <span className="ml-auto rounded-full bg-white px-2.5 py-1 text-[12px] font-semibold text-[#2F7A52]">
                <Ed k="p.size" def={size} />
              </span>
            </div>
            {body.lines && pilotRows.length > 0 && <Table rows={pilotRows} tone="pilot" />}
          </div>
        )}
        {body.lines && postRows.length > 0 && (
          <>
            {f.pilot && (
              <p className="mt-5 text-[11.5px] font-extrabold uppercase tracking-[1.4px] text-[#8A919C]">
                <Ed k="post" def="Post-Pilot" />
              </p>
            )}
            <div className={f.pilot ? 'mt-2' : 'mt-4'}>
              <Table rows={postRows} tone="plain" />
            </div>
          </>
        )}
        {footer}
      </div>
    </EdCtx.Provider>
  );
}

/** Item · Unit price · Quantity · Total; on a phone, each item stacks (its total at the right). */
function Table({ rows, tone }: { rows: Row[]; tone: 'pilot' | 'plain' }) {
  const box = tone === 'pilot' ? 'mt-4 rounded-[14px] border border-[#DDEEE3] bg-white' : 'rounded-[14px] border border-[#EFEBE4]';
  const headBg = tone === 'pilot' ? 'bg-[#F7FBF8]' : 'bg-[#FAF8F4]';
  const line = tone === 'pilot' ? 'border-[#EEF6F0]' : 'border-[#F3F0EA]';
  const item = (r: Row) => (
    <>
      <b className="block font-semibold">
        <Ed k={`${r.k}.i`} def={r.item} />
      </b>
      {r.sub && (
        <span className="block text-[12px] text-[#8A919C]">
          <Ed k={`${r.k}.s`} def={r.sub} />
        </span>
      )}
    </>
  );
  const unit = (r: Row) => (
    <>
      <Ed k={`${r.k}.u`} def={r.unit} /> <Ed k={`${r.k}.p`} def={r.per} className="text-[#8A919C]" />
    </>
  );
  const total = (r: Row) => (
    <>
      <b className="font-bold">
        <Ed k={`${r.k}.t`} def={r.total} />
      </b>
      {r.note && (
        <span className="block text-[11.5px] font-normal text-[#8A919C]">
          <Ed k={`${r.k}.n`} def={r.note} />
        </span>
      )}
    </>
  );
  return (
    <div className={`${box} overflow-hidden`}>
      <table className="w-full text-[14px] max-sm:hidden">
        <thead>
          <tr className={`${headBg} text-[12px] font-semibold text-[#5A6270]`}>
            <th className="px-4 py-2.5 text-left font-semibold">
              <Ed k="h.item" def="Item" />
            </th>
            <th className="px-3 py-2.5 text-right font-semibold">
              <Ed k="h.unit" def="Unit price" />
            </th>
            <th className="px-3 py-2.5 text-right font-semibold">
              <Ed k="h.qty" def="Quantity" />
            </th>
            <th className="px-4 py-2.5 text-right font-semibold">
              <Ed k="h.total" def="Total" />
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.k} className={`border-t ${line} align-top`}>
              <td className="px-4 py-2.5">{item(r)}</td>
              <td className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums">{unit(r)}</td>
              <td className="px-3 py-2.5 text-right tabular-nums">
                <Ed k={`${r.k}.q`} def={r.qty} />
              </td>
              <td className="whitespace-nowrap px-4 py-2.5 text-right tabular-nums">{total(r)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <ul className="text-[14px] sm:hidden">
        {rows.map((r, i) => (
          <li key={r.k} className={`px-4 py-3 ${i ? `border-t ${line}` : ''}`}>
            <div className="flex items-start gap-3">
              <div className="min-w-0 flex-1">{item(r)}</div>
              <div className="text-right tabular-nums">{total(r)}</div>
            </div>
            <p className="mt-1 text-[12.5px] tabular-nums text-[#5A6270]">
              {unit(r)} · <Ed k="h.qty" def="Quantity" /> <Ed k={`${r.k}.q`} def={r.qty} />
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}
