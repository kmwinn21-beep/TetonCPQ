'use client';

/**
 * A website room's deal-aware sections: the mutual action plan (either side checks steps off), the proposal's totals,
 * the agreement's status, the people on the deal, questions, and the booking page. The deal's figures and people come
 * in `facts`; the rep's editor shows the same sections with what's editable (the plan's steps, the intro lines).
 */
import { ImplementationBody } from './ImplSection';
import { RoiSnapshot, type RoiLive } from './RoiSection';
import { PricingSection } from './PricingSection';
import { useState } from 'react';
import { Collapse } from '@/components/form/fields';
import { bookingEmbed, planId, type PlanPhase, type RoomFacts, type RoomSection, type SectionBodies } from '@/lib/resources/site';
import type { SiteEdit } from './SiteView';

/** A comment thread on a Questions section (the link's, with Teton's replies). */
export interface QaThread {
  id: number;
  body: string;
  createdAt: string;
  author: { name: string };
  prospect: string | null;
  block: string | null;
  replies: Array<{ id: number; body: string; createdAt: string; author: { name: string }; prospect: string | null }>;
}

/** What the live sections can do where they're shown. */
export interface SiteLive {
  facts: RoomFacts;
  /** Checks a plan step off or back on (null: this viewer can't). */
  check?: ((sectionId: number, stepId: string, done: boolean) => Promise<void>) | null;
  /** The prospect's Questions sections: the threads, and asking one (returns an error, or null). */
  qa?: { threads: QaThread[]; ask: (s: RoomSection, body: string) => Promise<string | null>; canAsk: boolean } | null;
  /** Opens the proposal tab. */
  onProposal?: () => void;
  /** Opens the Agreement tab (only once an agreement has been shared with this person). */
  onAgreement?: () => void;
  booking: string | null;
  /** The booking page's owner (the room's main contact). */
  contactName?: string | null;
  /** The editor: a section just added whose figures are still loading. */
  loading?: number | null;
  /** The editor: the deal's figures aren't shared yet, and why. */
  notes?: Partial<Record<'proposal' | 'agreement' | 'people', string>>;
  /** The editor: the version the share link shows the prospect (null: no link yet). */
  sharedVersionNo?: number | null;
  /** The editor: the deal's Implementation inputs (for the Implementation plan section). */
  inputsHref?: string | null;
  /** The ROI calculator's numbers, for the ROI snapshot. */
  roi?: RoiLive | null;
}

const btnPri = 'min-h-[42px] px-4 rounded-[11px] bg-[#151517] text-white text-[14px] font-semibold inline-flex items-center justify-center gap-2 hover:bg-black transition-colors disabled:opacity-50';
const btnSec = 'min-h-[42px] px-4 rounded-[11px] border border-[#D5D9DE] bg-white text-[14px] font-semibold inline-flex items-center justify-center gap-2 hover:bg-[#F7F5F1] transition-colors';
const field = 'min-w-0 rounded-[8px] border border-transparent bg-transparent px-2 py-1.5 outline-none hover:border-[#E3DED4] focus:border-[#3F8CEA] focus:bg-white transition-colors';
const empty = 'rounded-2xl border border-dashed border-[#C9CDD3] px-5 py-8 text-center text-[14px] leading-relaxed text-[#5A6270]';
const when = (iso: string) => {
  const d = new Date(iso.includes('T') ? iso : `${iso.replace(' ', 'T')}Z`);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
};

function Intro({ s, text, edit, placeholder }: { s: RoomSection; text: string; edit: SiteEdit | null; placeholder: string }) {
  if (edit)
    return (
      <textarea
        aria-label="Intro line"
        value={text}
        rows={2}
        maxLength={1200}
        placeholder={placeholder}
        onChange={(e) => edit.patch(s.id, { body: { ...(s.body as object), text: e.target.value } })}
        className="mb-4 w-full resize-y rounded-[10px] border border-transparent bg-[#FAF8F4] px-3 py-2 text-[14.5px] leading-relaxed text-[#2E3440] outline-none hover:border-[#E3DED4] focus:border-[#3F8CEA] focus:bg-white transition-colors"
      />
    );
  return text ? <p className="mb-4 text-[15px] leading-relaxed text-[#2E3440] whitespace-pre-wrap">{text}</p> : null;
}

/** The body of a deal-aware section (null: not one of them). */
export function LiveBody({ s, live, edit }: { s: RoomSection; live: SiteLive; edit: SiteEdit | null }) {
  if (live.loading === s.id && s.type !== 'plan')
    return (
      <div className="grid gap-3" role="status" aria-label="Loading from the deal">
        <div className="h-20 rounded-[16px] bg-[#F4F1EB] animate-pulse motion-reduce:animate-none" />
        <div className="h-12 rounded-[14px] bg-[#F7F5F1] animate-pulse motion-reduce:animate-none" />
        <span className="text-[12.5px] text-[#8A919C]">Loading from the deal…</span>
      </div>
    );
  switch (s.type) {
    case 'plan':
      return <Plan s={s} body={s.body} live={live} edit={edit} />;
    case 'proposal':
      return <Proposal s={s} body={s.body} live={live} edit={edit} />;
    case 'implementation':
      return <ImplementationBody s={s} body={s.body} live={live} edit={edit} />;
    case 'roi':
      return (
        <div>
          <Intro s={s} text={s.body.text} edit={edit} placeholder="A line above the numbers (optional)" />
          <RoiSnapshot s={s} body={s.body} roi={live.roi} edit={edit} />
        </div>
      );
    case 'pricing':
      return <PricingSection s={s} body={s.body} facts={live.facts.pricing} edit={edit} onProposal={live.onProposal} />;
    case 'agreement': {
      const a = live.facts.agreement;
      return (
        <div>
          <Intro s={s} text={s.body.text} edit={edit} placeholder="A line above the documents (optional)" />
          {a ? (
            <div className="grid grid-cols-[minmax(0,1fr)] gap-2.5">
              {a.docs.map((d, i) => (
                <div key={i} className="flex items-center gap-3 rounded-[14px] border border-[#EFEBE4] bg-[#FDFCFA] px-4 py-3.5">
                  <span className="w-10 h-10 rounded-[11px] grid place-items-center flex-none bg-[#F0EBFB] text-[16px]" aria-hidden="true">
                    ✍
                  </span>
                  <b className="min-w-0 flex-1 text-[14.5px] leading-snug break-words">{d.name}</b>
                  <span className={`flex-none rounded-full px-2.5 py-1 text-[12px] font-bold ${d.status === 'signed' || d.status === 'final' ? 'bg-[#E6F4EC] text-[#2F7A52]' : d.status === 'with_prospect' ? 'bg-[#FFF4D6] text-[#8A5A00]' : 'bg-[#EEF0F2] text-[#4A515C]'}`}>{d.label}</span>
                </div>
              ))}
              {a.signedAt && <p className="text-[13px] font-semibold text-[#2F7A52]">✓ Signed {when(a.signedAt)}</p>}
              {edit && <p className="text-[12px] text-[#8A919C]">In the prospect’s words, as they see it. It follows the Agreement tab.</p>}
            </div>
          ) : (
            <p className={empty}>{edit ? live.notes?.agreement ?? 'The agreement’s documents show here once you start the agreement. Until then, this section stays hidden from the prospect.' : 'Nothing here yet.'}</p>
          )}
        </div>
      );
    }
    case 'people': {
      const ppl = live.facts.people;
      return ppl.length ? (
        <div className="grid gap-3 sm:grid-cols-2">
          {ppl.map((p, i) => (
            <div key={i} className="flex items-center gap-3 rounded-[16px] border border-[#EFEBE4] p-4">
              <span className="w-11 h-11 rounded-full grid place-items-center flex-none bg-[#F1EEE8] text-[13px] font-bold text-[#4A515C]" aria-hidden="true">
                {p.name
                  .split(/\s+/)
                  .map((w) => w[0])
                  .join('')
                  .slice(0, 2)
                  .toUpperCase()}
              </span>
              <span className="min-w-0 flex-1">
                <b className="block text-[14.5px] leading-snug break-words">{p.name}</b>
                {(p.title || p.organization) && <span className="block text-[13px] leading-snug text-[#5A6270]">{[p.title, p.organization].filter(Boolean).join(' · ')}</span>}
                {p.signs && <span className="mt-1.5 inline-block rounded-full bg-[#E6F4EC] px-2 py-0.5 text-[11.5px] font-bold text-[#2F7A52]">Signs the agreement</span>}
              </span>
            </div>
          ))}
        </div>
      ) : (
        <p className={empty}>{edit ? live.notes?.people ?? 'The customer’s people show here: those on the shared link and the agreement’s people, with their titles. Add them from Share or the Agreement tab. Until then, this section stays hidden from the prospect.' : 'Nothing here yet.'}</p>
      );
    }
    case 'qa':
      return <Questions s={s} live={live} edit={edit} />;
    case 'booking': {
      const frame = bookingEmbed(live.booking);
      return (
        <div>
          <Intro s={s} text={s.body.text} edit={edit} placeholder="A line above the booking page (optional)" />
          {live.booking && frame ? (
            <>
              <div className="overflow-hidden rounded-[16px] border border-[#EFEBE4] bg-white">
                <iframe src={frame} title={s.title} loading="lazy" className="block w-full h-[640px] max-sm:h-[560px]" />
              </div>
              <a href={live.booking} target="_blank" rel="noopener noreferrer" className="mt-3 inline-block text-[13.5px] font-semibold text-[#1F5FB5] hover:underline">
                Open the booking page in a new tab →
              </a>
            </>
          ) : live.booking ? (
            <div className="flex flex-col sm:flex-row sm:items-center gap-4 rounded-[16px] border border-[#EFEBE4] bg-[#FDFCFA] p-4 sm:p-5">
              <span className="w-12 h-12 rounded-[13px] grid place-items-center flex-none bg-[#E5EEFC] text-[20px]" aria-hidden="true">
                📅
              </span>
              <span className="min-w-0 flex-1 text-[14.5px] leading-snug text-[#2E3440]">
                {live.contactName ? `Pick a time on ${live.contactName.split(/\s+/)[0]}’s calendar.` : 'Pick a time on our calendar.'}
                {edit && <span className="mt-1 block text-[12px] text-[#8A919C]">This booking site doesn’t allow showing its page inside the room, so the prospect gets a button. Calendly, HubSpot, Cal.com, SavvyCal and Google appointment pages show in place.</span>}
              </span>
              <a href={live.booking} target="_blank" rel="noopener noreferrer" className={btnPri}>
                Book a time
              </a>
            </div>
          ) : (
            <p className={empty}>{edit ? 'The main contact has no booking link, or booking is off in Your Team. Until then, this section stays hidden from the prospect.' : 'Nothing here yet.'}</p>
          )}
        </div>
      );
    }
    default:
      return null;
  }
}

// ------------------------------------------------------------------ the mutual action plan

function Plan({ s, body, live, edit }: { s: RoomSection; body: SectionBodies['plan']; live: SiteLive; edit: SiteEdit | null }) {
  const [shut, setShut] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const checks = live.facts.checks;
  const done = (id: string) => checks[`${s.id}:${id}`];
  const all = body.phases.flatMap((p) => p.steps);
  const n = all.filter((x) => done(x.id)).length;
  const pct = all.length ? Math.round((n / all.length) * 100) : 0;
  const setPhases = (phases: PlanPhase[]) => edit?.patch(s.id, { body: { phases } });
  const upPhase = (pi: number, p: Partial<PlanPhase>) => setPhases(body.phases.map((x, i) => (i === pi ? { ...x, ...p } : x)));
  const toggle = async (stepId: string) => {
    if (!live.check) return;
    setBusy(stepId);
    try {
      await live.check(s.id, stepId, !done(stepId));
    } finally {
      setBusy(null);
    }
  };
  return (
    <div>
      {all.length > 0 && (
        <div className="mb-4 flex items-center gap-3">
          <div className="h-2 flex-1 overflow-hidden rounded-full bg-[#EEEAE2]" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Plan progress">
            <div className="h-full rounded-full bg-[#66C995] transition-[width] duration-300 motion-reduce:transition-none" style={{ width: `${pct}%` }} />
          </div>
          <span className="flex-none text-[13px] font-semibold text-[#5A6270]">
            {n} of {all.length} done
          </span>
        </div>
      )}
      <div className="grid grid-cols-[minmax(0,1fr)] gap-2.5">
        {body.phases.map((p, pi) => {
          const d = p.steps.filter((x) => done(x.id)).length;
          const finished = p.steps.length > 0 && d === p.steps.length;
          const isShut = shut[p.id] ?? true;
          const next = p.steps.find((x) => !done(x.id));
          const pill = finished ? ['Done', 'bg-[#E6F4EC] text-[#2F7A52]'] : d ? ['In progress', 'bg-[#FFF4D6] text-[#8A5A00]'] : ['Not started', 'bg-[#EEF0F2] text-[#4A515C]'];
          return (
            <div key={p.id} className="rounded-[16px] border border-[#EFEBE4] bg-[#FDFCFA]">
              <div className="flex items-center gap-2 px-3 sm:px-4 py-2.5">
                <button type="button" onClick={() => setShut({ ...shut, [p.id]: !isShut })} aria-expanded={!isShut} aria-controls={`plan-${s.id}-${p.id}`} aria-label={`${isShut ? 'Open' : 'Close'} ${p.name || 'this phase'}`} className="w-9 h-9 -ml-1 grid place-items-center rounded-lg text-[#5A6270] hover:bg-[#F1EEE8]">
                  <span className={`inline-block transition-transform duration-300 motion-reduce:transition-none ${isShut ? '-rotate-90' : ''}`} aria-hidden="true">
                    ▾
                  </span>
                </button>
                <div className="min-w-0 flex-1">
                  {edit ? (
                    <input aria-label="Phase name" value={p.name} maxLength={60} placeholder="Phase name" onChange={(e) => upPhase(pi, { name: e.target.value })} className={`${field} w-full text-[15px] font-bold`} />
                  ) : (
                    <b className="block text-[15px] break-words">{p.name}</b>
                  )}
                  {/* Closed: the next step still to do, so the plan reads at a glance. */}
                  <Collapse open={isShut && !!next?.text}>
                    <span className={`block truncate text-[12.5px] text-[#5A6270] ${edit ? 'px-2' : ''}`}>
                      Next: {[next?.text, next?.owner, next?.due].filter(Boolean).join(' · ')}
                    </span>
                  </Collapse>
                </div>
                <span className="flex-none text-[12.5px] text-[#8A919C] max-sm:hidden">
                  {d} of {p.steps.length}
                </span>
                <span className={`flex-none rounded-full px-2.5 py-1 text-[11.5px] font-bold ${pill[1]}`}>{pill[0]}</span>
                {edit && (
                  <button type="button" onClick={() => setPhases(body.phases.filter((_, i) => i !== pi))} aria-label={`Delete ${p.name || 'this phase'}`} title="Delete this phase" className="w-9 h-9 grid place-items-center rounded-lg text-[#8A919C] hover:text-[#B4442C] hover:bg-[#FDF0EE]">
                    ✕
                  </button>
                )}
              </div>
              <Collapse open={!isShut} id={`plan-${s.id}-${p.id}`}>
                <div className="border-t border-[#EFEBE4] px-2 sm:px-3 py-1.5">
                  {p.steps.map((x, si) => {
                    const c = done(x.id);
                    const upStep = (v: Partial<typeof x>) => upPhase(pi, { steps: p.steps.map((y, j) => (j === si ? { ...y, ...v } : y)) });
                    return (
                      <div key={x.id} className={`flex flex-wrap items-center gap-x-2 gap-y-0.5 rounded-[10px] px-1 py-1.5 ${si ? 'border-t border-[#F3F0EA]' : ''}`}>
                        <button
                          type="button"
                          role="checkbox"
                          aria-checked={!!c}
                          aria-label={`${c ? 'Mark not done' : 'Mark done'}: ${x.text || 'step'}`}
                          disabled={!live.check || busy === x.id}
                          onClick={() => void toggle(x.id)}
                          className={`w-9 h-9 flex-none grid place-items-center rounded-[10px] disabled:cursor-default ${live.check ? 'hover:bg-[#F1EEE8]' : ''}`}
                        >
                          <span className={`w-[22px] h-[22px] rounded-[7px] grid place-items-center border-2 text-[13px] text-white transition-colors duration-200 motion-reduce:transition-none ${c ? 'border-[#3FA672] bg-[#3FA672]' : 'border-[#C9CDD3] bg-white'}`} aria-hidden="true">
                            {c ? '✓' : ''}
                          </span>
                        </button>
                        {edit ? (
                          <>
                            <input aria-label="Step" value={x.text} maxLength={200} placeholder="What happens" onChange={(e) => upStep({ text: e.target.value })} className={`${field} flex-1 basis-[180px] text-[14.5px]`} />
                            <input aria-label="Who" value={x.owner} maxLength={60} placeholder="Who" onChange={(e) => upStep({ owner: e.target.value })} className={`${field} w-[120px] max-sm:w-[100px] max-sm:ml-11 text-[13px] text-[#5A6270]`} />
                            <input aria-label="When" value={x.due} maxLength={40} placeholder="When" onChange={(e) => upStep({ due: e.target.value })} className={`${field} w-[96px] max-sm:w-[80px] text-[13px] text-[#5A6270]`} />
                            <button type="button" onClick={() => upPhase(pi, { steps: p.steps.filter((_, j) => j !== si) })} aria-label={`Delete the step ${x.text}`} className="max-sm:ml-auto w-9 h-9 flex-none grid place-items-center rounded-lg text-[#8A919C] hover:text-[#B4442C] hover:bg-[#FDF0EE]">
                              ✕
                            </button>
                          </>
                        ) : (
                          <>
                            <span className={`min-w-0 flex-1 basis-[160px] text-[14.5px] leading-snug break-words ${c ? 'text-[#8A919C] line-through decoration-[#C9CDD3]' : ''}`}>{x.text}</span>
                            <span className="flex flex-none items-center gap-3 text-[13px] text-[#5A6270] max-sm:ml-11 max-sm:w-full">
                              {x.owner && <span>{x.owner}</span>}
                              {x.due && <span className="font-semibold text-[#4A515C]">{x.due}</span>}
                            </span>
                          </>
                        )}
                        {c && <span className="w-full pl-11 text-[11.5px] text-[#2F7A52]">✓ {c.by} · {when(c.at)}</span>}
                      </div>
                    );
                  })}
                  {edit && (
                    <button type="button" onClick={() => upPhase(pi, { steps: [...p.steps, { id: planId('s'), text: '', owner: '', due: '' }] })} disabled={p.steps.length >= 40} className="m-1 min-h-[36px] px-2.5 rounded-lg text-[13px] font-semibold text-[#5A6270] hover:bg-[#F1EEE8] hover:text-teton-ink">
                      + Add step
                    </button>
                  )}
                  {!edit && !p.steps.length && <p className="px-2 py-2 text-[13px] text-[#8A919C]">No steps yet.</p>}
                </div>
              </Collapse>
            </div>
          );
        })}
      </div>
      {edit && (
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <button type="button" onClick={() => setPhases([...body.phases, { id: planId('p'), name: 'New phase', steps: [{ id: planId('s'), text: '', owner: '', due: '' }] }])} disabled={body.phases.length >= 12} className={btnSec}>
            + Add phase
          </button>
          <span className="text-[12px] leading-snug text-[#8A919C]">Anyone on the link can check steps off, and so can you. {'{customer}'} is the customer’s name.</span>
        </div>
      )}
      {!edit && !body.phases.length && <p className="text-[14px] text-[#5A6270]">Nothing here yet.</p>}
    </div>
  );
}

// ------------------------------------------------------------------ the proposal at a glance

function Proposal({ s, body, live, edit }: { s: RoomSection; body: SectionBodies['proposal']; live: SiteLive; edit: SiteEdit | null }) {
  const f = live.facts.proposal;
  if (!f) return <p className={empty}>{edit ? live.notes?.proposal ?? 'The shared proposal’s totals show here once the link shares a version with figures. Until then, this section stays hidden from the prospect.' : 'Nothing here yet.'}</p>;
  return (
    <div>
      <div className={`grid gap-3 ${f.tiles.length >= 3 ? 'sm:grid-cols-3' : f.tiles.length === 2 ? 'sm:grid-cols-2' : ''}`}>
        {f.tiles.map((t) => (
          <div key={t.label} className={`flex flex-col rounded-[16px] p-4 sm:p-5 ${t.main ? 'bg-[#151517] text-white' : 'border border-[#EFEBE4] bg-[#FDFCFA]'}`}>
            <span className={`block text-[12.5px] font-semibold ${t.main ? 'text-[#B4B8BD]' : 'text-[#5A6270]'}`}>{t.label}</span>
            <b className="mt-1 block text-[24px] sm:text-[26px] font-bold tracking-[-.02em] tabular-nums">{t.value}</b>
            {t.sub && <span className={`block text-[12.5px] ${t.main ? 'text-[#8A8F96]' : 'text-[#8A919C]'}`}>{t.sub}</span>}
            {/* Every card's divider sits at its bottom, so the rows under them line up across the cards. */}
            {t.foot && t.foot.length > 0 && (
              <span className="mt-auto block pt-2">
                <span className={`flex flex-wrap gap-x-3 gap-y-1 border-t pt-2 text-[12.5px] tabular-nums ${t.main ? 'border-white/10 text-[#B4B8BD]' : 'border-[#EFEBE4] text-[#5A6270]'}`}>
                  {t.foot.map((x) => {
                    const v = <b className={`font-semibold ${t.main ? 'text-white' : 'text-teton-ink'}`}>{x.value}</b>;
                    return (
                      <span key={x.label}>
                        {x.after ? v : x.label} {x.after ? x.label : v}
                      </span>
                    );
                  })}
                </span>
              </span>
            )}
          </div>
        ))}
      </div>
      {f.pilot && <PilotPanel p={f.pilot} lines={body.lines} />}
      {body.lines && f.lines.length > 0 && f.pilot && <p className="mt-5 text-[11.5px] font-extrabold uppercase tracking-[1.4px] text-[#8A919C]">After the pilot</p>}
      {body.lines && f.lines.length > 0 && (
        <div className={`${f.pilot ? 'mt-2' : 'mt-4'} overflow-x-auto rounded-[14px] border border-[#EFEBE4]`}>
          <table className="w-full min-w-[420px] text-[14px]">
            <thead>
              <tr className="bg-[#FAF8F4] text-left text-[12px] font-semibold text-[#5A6270]">
                <th className="px-4 py-2.5">Product</th>
                <th className="px-3 py-2.5 text-right">Qty</th>
                <th className="px-3 py-2.5 text-right">Monthly</th>
                <th className="px-4 py-2.5 text-right">One-time</th>
              </tr>
            </thead>
            <tbody>
              {f.lines.map((l, i) => (
                <tr key={i} className="border-t border-[#F3F0EA]">
                  <td className="px-4 py-2.5 font-semibold">{l.name}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{l.qty.toLocaleString()}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{l.monthly ?? '—'}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums">{l.oneTime ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="mt-4 flex flex-wrap items-center gap-3">
        {!edit && live.onProposal && (
          <button type="button" onClick={live.onProposal} className={btnPri}>
            View Full Proposal →
          </button>
        )}
        {!edit && live.onAgreement && (
          <button type="button" onClick={live.onAgreement} className={btnSec}>
            Review Agreements →
          </button>
        )}
        {edit && live.sharedVersionNo != null && live.sharedVersionNo !== f.versionNo ? (
          <span className="rounded-[10px] bg-[#FFF4D6] px-2.5 py-1.5 text-[12.5px] leading-snug text-[#8A5A00]">
            Showing {f.draft ? 'your draft, ' : ''}v{f.versionNo}. The prospect sees v{live.sharedVersionNo}, the version the link shares, until you share this one.
          </span>
        ) : (
          <span className="text-[12.5px] text-[#8A919C]">{f.draft ? `From your draft, v${f.versionNo}. It updates as you change the deal.` : `From proposal v${f.versionNo}. It updates when the proposal does.`}</span>
        )}
        {edit && (
          <button type="button" role="switch" aria-checked={body.lines} onClick={() => edit.patch(s.id, { body: { lines: !body.lines } })} className="ml-auto flex items-center gap-2 min-h-[36px] text-[13px] font-semibold text-[#4A515C]">
            Show products
            <span className={`relative w-[34px] h-5 rounded-full transition-colors duration-200 motion-reduce:transition-none ${body.lines ? 'bg-[#3FA672]' : 'bg-[#C9CDD3]'}`}>
              <span className={`absolute left-0 top-[3px] h-[14px] w-[14px] rounded-full bg-white transition-transform duration-200 motion-reduce:transition-none ${body.lines ? 'translate-x-[17px]' : 'translate-x-[3px]'}`} />
            </span>
          </button>
        )}
      </div>
    </div>
  );
}

/** The pilot: its length and size, what it costs, and (with the products shown) what's in it at each community. */
function PilotPanel({ p, lines }: { p: NonNullable<NonNullable<SiteLive['facts']['proposal']>['pilot']>; lines: boolean }) {
  // Its fee, total and what follows are in the cards above; the panel keeps its size, rate and what's in it.
  const size = [
    `${p.months} month${p.months === 1 ? '' : 's'}`,
    p.communities ? `${p.communities} communit${p.communities === 1 ? 'y' : 'ies'}` : null,
    p.beds ? `${p.beds.toLocaleString()} beds` : null,
    p.rate ? `${p.rate} per bed, per month` : null,
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <div className="mt-4 rounded-[18px] border border-[#CFE8D8] bg-[#F4FAF6] p-4 sm:p-5">
      <div className="flex flex-wrap items-center gap-2">
        <span className="w-8 h-8 rounded-[10px] grid place-items-center bg-white text-[#2F7A52] text-[15px]" aria-hidden="true">
          ⚑
        </span>
        <b className="text-[15.5px]">The pilot</b>
        <span className="rounded-full bg-white px-2.5 py-1 text-[12px] font-semibold text-[#2F7A52]">{size}</span>
      </div>
      {lines && p.lines.length > 0 && (
        <>
          <p className="mt-4 text-[11.5px] font-extrabold uppercase tracking-[1.4px] text-[#4F7A60]">In the pilot</p>
          <div className="mt-2 overflow-x-auto rounded-[14px] border border-[#DDEEE3] bg-white">
            <table className="w-full min-w-[420px] text-[14px]">
              <thead>
                <tr className="bg-[#F7FBF8] text-left text-[12px] font-semibold text-[#5A6270]">
                  <th className="px-4 py-2.5">Community</th>
                  <th className="px-3 py-2.5">Product</th>
                  <th className="px-3 py-2.5 text-right">Qty</th>
                  <th className="px-4 py-2.5 text-right">Monthly</th>
                </tr>
              </thead>
              <tbody>
                {p.lines.map((l, i) => (
                  <tr key={i} className="border-t border-[#EEF6F0]">
                    <td className="px-4 py-2.5 font-semibold">{l.community}</td>
                    <td className="px-3 py-2.5">{l.name}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{l.qty.toLocaleString()}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{l.monthly}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ questions

function Questions({ s, live, edit }: { s: RoomSection; live: SiteLive; edit: SiteEdit | null }) {
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const text = s.type === 'qa' ? s.body.text : '';
  const qa = live.qa;
  const threads = (qa?.threads ?? []).filter((t) => t.block === `qa:${s.id}`);
  const ask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!qa || !q.trim()) return;
    setBusy(true);
    setErr(null);
    const bad = await qa.ask(s, q.trim());
    setBusy(false);
    if (bad) setErr(bad);
    else setQ('');
  };
  return (
    <div>
      <Intro s={s} text={text} edit={edit} placeholder="A line above the question box (optional)" />
      {edit ? (
        <p className="rounded-[14px] border border-dashed border-[#C9CDD3] px-4 py-4 text-[13.5px] leading-relaxed text-[#5A6270]">
          The prospect types a question here. You’re told right away, and you answer it from the deal’s comments: your answer shows here for everyone on the link. Shown only when the link takes comments.
        </p>
      ) : (
        <>
          {qa?.canAsk && (
            <form onSubmit={(e) => void ask(e)} className="flex flex-col sm:flex-row gap-2">
              <input value={q} onChange={(e) => setQ(e.target.value)} maxLength={4000} placeholder="Ask a question" aria-label="Ask a question" className="min-w-0 flex-1 h-[44px] rounded-[11px] border border-[#D5D9DE] bg-white px-3.5 text-[14.5px] outline-none focus:border-[#3F8CEA]" />
              <button type="submit" disabled={busy || !q.trim()} className={btnPri}>
                {busy ? 'Sending…' : 'Ask'}
              </button>
            </form>
          )}
          {err && <p role="alert" className="mt-2 text-[13px] text-[#B4442C]">{err}</p>}
          <div className="mt-4 grid gap-3" aria-live="polite">
            {threads.map((t) => {
              const answers = t.replies.filter((r) => !r.prospect);
              return (
                <div key={t.id} className="rounded-[16px] border border-[#EFEBE4] bg-[#FDFCFA] p-4">
                  <span className="block text-[12px] text-[#8A919C]">
                    {t.author.name} · {when(t.createdAt)}
                  </span>
                  <b className="mt-1 block text-[15px] leading-snug whitespace-pre-wrap break-words">{t.body}</b>
                  {answers.length ? (
                    answers.map((a) => (
                      <div key={a.id} className="mt-3 rounded-[12px] border-l-[3px] border-[#66C995] bg-white px-3.5 py-2.5">
                        <span className="block text-[12.5px] font-bold">{a.author.name}</span>
                        <p className="mt-0.5 text-[14px] leading-relaxed text-[#2E3440] whitespace-pre-wrap break-words">{a.body}</p>
                      </div>
                    ))
                  ) : (
                    <span className="mt-2 inline-block rounded-full bg-[#FFF4D6] px-2.5 py-1 text-[11.5px] font-bold text-[#8A5A00]">Waiting on Teton</span>
                  )}
                </div>
              );
            })}
            {!threads.length && <p className="text-[13.5px] text-[#8A919C]">No questions yet.</p>}
          </div>
        </>
      )}
    </div>
  );
}
