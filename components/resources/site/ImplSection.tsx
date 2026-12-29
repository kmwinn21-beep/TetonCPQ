'use client';

/**
 * The Implementation plan section: the deal's implementation inputs (the version the link shows) as a Gantt chart,
 * stage cards and the customer's resource allocation, between the rep's own formatted text. In the editor each piece
 * can be shown or hidden and moved, text blocks added anywhere, and the timeline and stages each have one option.
 */
import { IMPL_DEAL_BLOCKS, type ImplBlock, type ImplementationFacts, type RoomSection, type SectionBodies } from '@/lib/resources/site';
import { stageColor } from '@/components/implementation/ImplementationGantt';
import { SegGroup } from '@/components/form/SegGroup';
import { MiniText, MiniTextEditor } from './MiniText';
import type { SiteEdit } from './SiteView';
import type { SiteLive } from './LiveSections';

type Body = SectionBodies['implementation'];
type Stage = ImplementationFacts['stages'][number];
const DAY = 86_400_000;
const t = (iso: string) => Date.parse(`${iso.slice(0, 10)}T00:00:00Z`);
const md = (iso: string) => new Date(t(iso)).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const wk = (n: number) => `${n} week${n === 1 ? '' : 's'}`;
const hrs = (h: number) => `${Number.isInteger(h) ? h : h.toFixed(1)} h`;
const empty = 'rounded-2xl border border-dashed border-[#C9CDD3] px-5 py-8 text-center text-[14px] leading-relaxed text-[#5A6270]';
const head = 'mb-2 text-[11px] font-extrabold uppercase tracking-[1.4px] text-[#8A919C]';
let seq = 0;
const newId = () => `t${Date.now().toString(36)}${(seq++).toString(36)}`;

/** "Weeks 3–5", or before kick-off. */
function when(s: Stage) {
  if (s.toWeek <= 0) return 'before kick-off';
  const from = Math.max(1, s.fromWeek);
  return from === s.toWeek ? `week ${from}` : `weeks ${from}–${s.toWeek}`;
}

/** The stages on a month timeline (calendar months, or Month 1, 2… with no dates); on phones each bar sits under its stage. */
export function ImplGantt({ f, relative }: { f: ImplementationFacts; relative: boolean }) {
  const rel = relative || !f.goLive;
  const s0 = t(f.stages[0].start);
  const end = Math.max(...f.stages.map((s) => t(s.end) + DAY));
  // Whole months from the first stage's month.
  const first = new Date(s0);
  const m0 = Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), 1);
  const months: number[] = [];
  for (let m = m0; m < end; ) {
    months.push(m);
    const d = new Date(m);
    m = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1);
  }
  const span = Math.max(DAY, (months.length ? Date.UTC(new Date(months[months.length - 1]).getUTCFullYear(), new Date(months[months.length - 1]).getUTCMonth() + 1, 1) : end) - m0);
  // Relative: the same span cut into even months from the first stage, so no dates show.
  const cols = rel ? Math.max(1, Math.ceil((end - s0) / (30.4 * DAY))) : months.length;
  const from = rel ? s0 : m0;
  const total = rel ? cols * 30.4 * DAY : span;
  const pct = (x: number) => `${Math.min(100, Math.max(0, ((x - from) / total) * 100))}%`;
  const labels = rel ? Array.from({ length: cols }, (_, i) => `Month ${i + 1}`) : months.map((m) => new Date(m).toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' }).toUpperCase());
  const grid = { gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` };
  const kick = f.stages.find((s) => s.id === 'kickoff');
  const marks = (
    <>
      {kick && <span className="text-[#3F8CEA]">▲ Kick-off{!rel ? ` · ${md(kick.start)}` : ''}</span>}
      <span className="text-[#E2665A]">Go live{!rel && f.goLive ? ` · ${md(f.goLive)}` : ''} ▲</span>
    </>
  );
  return (
    <div className="rounded-[16px] border border-[#EFEBE4] p-3 sm:p-4" role="img" aria-label={`Timeline: ${f.stages.map((s) => `${s.name}, ${wk(s.weeks)}`).join('; ')}`}>
      <div className="grid grid-cols-[minmax(0,1fr)] sm:grid-cols-[200px_minmax(0,1fr)] text-[10.5px] sm:text-[11px] font-bold tracking-wide text-[#8A919C]">
        <span className="max-sm:hidden">STAGE</span>
        <span className="grid" style={grid}>
          {labels.map((m, i) => (
            <span key={i} className="truncate border-l border-[#EFEBE4] pl-1">{m}</span>
          ))}
        </span>
      </div>
      {f.stages.map((s, i) => (
        <div key={s.id} className="grid grid-cols-[minmax(0,1fr)] sm:grid-cols-[200px_minmax(0,1fr)] items-center gap-y-1 border-t border-[#F3F0EA] py-2">
          <span className="min-w-0 pr-2">
            <b className="block truncate text-[13px]">
              {i + 1}. {s.name}
            </b>
            <span className="text-[11.5px] text-[#8A919C]">
              {wk(s.weeks)} · {when(s)}
            </span>
          </span>
          <span className="relative grid h-6" style={grid}>
            {labels.map((_, j) => (
              <span key={j} className="border-l border-[#F3F0EA]" />
            ))}
            <span className="absolute top-1 h-4 min-w-[6px] rounded-full" style={{ left: pct(t(s.start)), width: `calc(${pct(t(s.end) + DAY)} - ${pct(t(s.start))})`, background: stageColor(s.id, f.order) }} title={rel ? `${s.name}: ${wk(s.weeks)}` : `${s.name}: ${md(s.start)} – ${md(s.end)}`} />
          </span>
        </div>
      ))}
      <div className="flex justify-between gap-3 border-t border-[#F3F0EA] pt-2 text-[11.5px] font-semibold whitespace-nowrap sm:ml-[200px]">{marks}</div>
    </div>
  );
}

export function ImplStages({ f, fromKickoff }: { f: ImplementationFacts; fromKickoff: boolean }) {
  const list = f.stages.map((s, i) => ({ s, n: i + 1 })).filter(({ s }) => !fromKickoff || s.toWeek > 0);
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {list.map(({ s, n }) => (
        <div key={s.id} className="rounded-[16px] border border-[#EFEBE4] bg-[#FDFCFA] p-4">
          <span className="flex items-center gap-2.5">
            <span className="grid h-7 w-7 flex-none place-items-center rounded-full text-[12px] font-bold text-white" style={{ background: stageColor(s.id, f.order) }} aria-hidden="true">
              {n}
            </span>
            <b className="min-w-0 flex-1 text-[14.5px] leading-snug">{s.name}</b>
            <span className="flex-none rounded-full border border-[#EFEBE4] bg-white px-2 py-0.5 text-[11px] font-semibold text-[#6B7380]">{wk(s.weeks)}</span>
          </span>
          {s.description && <p className="mt-2.5 text-[13.5px] leading-snug text-[#4A5260]">{s.description}</p>}
        </div>
      ))}
    </div>
  );
}

export function ImplResources({ f }: { f: ImplementationFacts }) {
  const r = f.resources;
  return (
    <div>
      <div className="overflow-x-auto rounded-[16px] border border-[#EFEBE4]">
        <table className="w-full min-w-[560px] text-[13.5px] tabular-nums">
          <thead>
            <tr className="bg-[#FAF8F4] text-[11.5px] font-semibold text-[#5A6270]">
              <th className="min-w-[180px] px-4 py-2.5 text-left">Role</th>
              {r.stages.map((s) => (
                <th key={s.id} className="px-2 py-2.5 text-right whitespace-nowrap">
                  <span className="inline-flex items-center gap-1.5">
                    <i className="h-2 w-2 rounded-sm" style={{ background: stageColor(s.id, f.order) }} aria-hidden="true" />
                    {s.name}
                  </span>
                </th>
              ))}
              <th className="px-4 py-2.5 text-right">Total</th>
            </tr>
          </thead>
          <tbody>
            {r.rows.map((x, i) => (
              <tr key={i} className="border-t border-[#F3F0EA]">
                <td className="px-4 py-2.5">
                  <b className="font-semibold">{x.role}</b>
                  {x.description && <span className="block max-w-[260px] text-[11.5px] leading-snug text-[#8A919C]">{x.description}</span>}
                </td>
                {r.stages.map((s) => (
                  <td key={s.id} className={`px-2 py-2.5 text-right whitespace-nowrap ${x.hours[s.id] ? '' : 'text-[#C6CAD0]'}`}>
                    {x.hours[s.id] ? hrs(x.hours[s.id]) : '—'}
                  </td>
                ))}
                <td className="px-4 py-2.5 text-right font-bold whitespace-nowrap">{hrs(x.total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-[12px] text-[#8A919C]">Estimated hours from your team. Teton’s implementation and customer success team leads each stage.</p>
    </div>
  );
}

function Switch({ on, onClick, label }: { on: boolean; onClick: () => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} onClick={onClick} className="flex min-h-[36px] items-center gap-2 rounded-[8px] px-1.5 text-[12.5px] font-semibold text-[#4A515C]">
      <span className="max-sm:sr-only">{on ? 'Shown' : 'Hidden'}</span>
      <span className={`relative h-5 w-[34px] rounded-full transition-colors duration-200 motion-reduce:transition-none ${on ? 'bg-[#3FA672]' : 'bg-[#C9CDD3]'}`}>
        <span className={`absolute left-0 top-[3px] h-[14px] w-[14px] rounded-full bg-white transition-transform duration-200 motion-reduce:transition-none ${on ? 'translate-x-[17px]' : 'translate-x-[3px]'}`} />
      </span>
    </button>
  );
}

function Seg<V extends string>({ value, options, onChange, label }: { value: V; options: Array<[V, string]>; onChange: (v: V) => void; label: string }) {
  return (
    <SegGroup label={label} className="inline-flex rounded-[9px] bg-[#F1EEE8] p-[2px]" thumbClass="bg-white rounded-[7px] shadow-sm">
      {options.map(([v, l]) => (
        <button key={v} type="button" role="radio" aria-checked={value === v} onClick={() => onChange(v)} className={`relative z-[1] h-8 rounded-[7px] px-2.5 text-[12px] font-semibold whitespace-nowrap transition-colors duration-200 ${value === v ? 'text-teton-ink' : 'text-[#6B7380]'}`}>
          {l}
        </button>
      ))}
    </SegGroup>
  );
}

const iconBtn = 'grid h-9 w-9 flex-none place-items-center rounded-[9px] text-[#6B7380] transition-colors hover:bg-[#F4F1EB] hover:text-teton-ink disabled:opacity-30 disabled:hover:bg-transparent';

/** One piece as the prospect sees it (null: nothing to show). */
function Piece({ b, f, body }: { b: ImplBlock; f: ImplementationFacts | null; body: Body }) {
  if (b.kind === 'text') return b.text.trim() ? <MiniText text={b.text} /> : null;
  if (!f) return null;
  const def = IMPL_DEAL_BLOCKS.find((x) => x.kind === b.kind)!;
  const inner = b.kind === 'gantt' ? <ImplGantt f={f} relative={body.dates === 'relative'} /> : b.kind === 'stages' ? <ImplStages f={f} fromKickoff={body.fromKickoff} /> : f.resources.rows.length ? <ImplResources f={f} /> : null;
  return inner ? (
    <div>
      <p className={head}>{def.head}</p>
      {inner}
    </div>
  ) : null;
}

export function ImplementationBody({ s, body, live, edit }: { s: RoomSection; body: Body; live: SiteLive; edit: SiteEdit | null }) {
  const f = live.facts.implementation ?? null;
  if (!edit) {
    return (
      <div className="flex flex-col gap-6">
        {body.blocks.map((b) => (
          <Piece key={b.id} b={b} f={f} body={body} />
        ))}
      </div>
    );
  }
  const set = (p: Partial<Body>) => edit.patch(s.id, { body: { ...body, ...p } });
  const setBlock = (id: string, p: Partial<ImplBlock>) => set({ blocks: body.blocks.map((b) => (b.id === id ? { ...b, ...p } : b)) });
  const move = (i: number, by: -1 | 1) => {
    const next = [...body.blocks];
    const [x] = next.splice(i, 1);
    next.splice(i + by, 0, x);
    set({ blocks: next });
  };
  const addText = (at = body.blocks.length) => set({ blocks: [...body.blocks.slice(0, at), { id: newId(), kind: 'text', hidden: false, text: '' }, ...body.blocks.slice(at)] });
  const deal = (k: ImplBlock['kind']) => body.blocks.find((b) => b.kind === k);
  return (
    <div>
      {/* Where it comes from. */}
      <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-[12px] border border-[#DCE7F8] bg-[#F4F8FE] px-3 py-2.5 text-[12.5px] leading-snug text-[#2F4A6E]">
        <span className="min-w-0 flex-1">
          {f ? (
            live.sharedVersionNo != null && live.sharedVersionNo !== f.versionNo ? (
              <>
                Showing {f.draft ? 'your draft, ' : ''}v{f.versionNo}. The prospect sees <b>v{live.sharedVersionNo}</b>, the version the link shares, until you share this one.
              </>
            ) : (
              <>
                From <b>Deal inputs → Implementation</b>
                {f.draft ? `, your draft (v${f.versionNo})` : ` in v${f.versionNo}${live.sharedVersionNo != null ? ', the version the link shows' : ''}`}. Change the stages or hours there and this follows.
                {!f.goLive && ' No go-live date yet, so the timeline reads Month 1, 2….'}
              </>
            )
          ) : (
            'The timeline, stages and hours show here once the deal has implementation stages. Your text shows either way.'
          )}
        </span>
        {live.inputsHref && (
          <a href={live.inputsHref} className="whitespace-nowrap font-semibold text-[#1F5FB5] hover:underline">
            Edit in deal inputs ↗
          </a>
        )}
      </div>
      {/* What shows. */}
      <div className="mb-4 flex flex-wrap items-center gap-2 text-[12.5px]" role="group" aria-label="What this section shows">
        <span className="font-semibold text-[#5A6270]">Show:</span>
        {IMPL_DEAL_BLOCKS.map((d) => {
          const b = deal(d.kind);
          const on = !!b && !b.hidden;
          return (
            <button key={d.kind} type="button" aria-pressed={on} onClick={() => b && setBlock(b.id, { hidden: on })} className={`inline-flex h-9 items-center gap-1.5 rounded-full px-3 font-semibold transition-colors duration-200 motion-reduce:transition-none ${on ? 'bg-[#151517] text-white' : 'border border-[#D5D9DE] bg-white text-[#5A6270] hover:text-teton-ink'}`}>
              {on ? '✓' : '+'} {d.name}
            </button>
          );
        })}
        <button type="button" onClick={() => addText()} className="inline-flex h-9 items-center rounded-full border border-dashed border-[#BFC5CD] px-3 font-semibold text-[#5A6270] hover:border-[#8A919C] hover:text-teton-ink">
          + Text
        </button>
      </div>
      <div className="flex flex-col gap-3">
        {body.blocks.map((b, i) => {
          const def = IMPL_DEAL_BLOCKS.find((x) => x.kind === b.kind);
          const name = def ? (b.kind === 'gantt' ? 'Timeline (Gantt)' : b.kind === 'resources' ? 'Resource allocation' : def.name) : 'Text';
          return (
            <div key={b.id} className={`rounded-[16px] border p-3 transition-colors duration-200 sm:p-4 ${b.hidden ? 'border-dashed border-[#D9D4CA] bg-[#FBF8F3]' : 'border-[#E8E4DC] bg-white'}`}>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
                <b className="text-[13px]">{name}</b>
                <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${def ? 'bg-[#EEF4FD] text-[#1F5FB5]' : 'bg-[#F1EEE8] text-[#6B7380]'}`}>{def ? 'From deal inputs' : 'Your text'}</span>
                <span className="flex-1" />
                {b.kind === 'gantt' && (
                  <Seg
                    label="Timeline dates"
                    value={body.dates}
                    options={[
                      ['dates', 'Dates'],
                      ['relative', 'Month 1, 2…'],
                    ]}
                    onChange={(dates) => set({ dates })}
                  />
                )}
                {b.kind === 'stages' && (
                  <Seg
                    label="Which stages"
                    value={body.fromKickoff ? 'kick' : 'all'}
                    options={[
                      ['all', 'All stages'],
                      ['kick', 'From kick-off'],
                    ]}
                    onChange={(v) => set({ fromKickoff: v === 'kick' })}
                  />
                )}
                <Switch on={!b.hidden} onClick={() => setBlock(b.id, { hidden: !b.hidden })} label={`Show ${name.toLowerCase()} to the prospect`} />
                <button type="button" className={iconBtn} disabled={i === 0} onClick={() => move(i, -1)} aria-label={`Move ${name.toLowerCase()} up`}>
                  ↑
                </button>
                <button type="button" className={iconBtn} disabled={i === body.blocks.length - 1} onClick={() => move(i, 1)} aria-label={`Move ${name.toLowerCase()} down`}>
                  ↓
                </button>
                {b.kind === 'text' && (
                  <button type="button" className={iconBtn} onClick={() => set({ blocks: body.blocks.filter((x) => x.id !== b.id) })} aria-label="Remove this text">
                    ✕
                  </button>
                )}
              </div>
              <div className={`mt-3 transition-opacity duration-200 motion-reduce:transition-none ${b.hidden ? 'pointer-events-none max-h-[120px] overflow-hidden opacity-40' : ''}`} aria-hidden={b.hidden || undefined}>
                {b.kind === 'text' ? (
                  <MiniTextEditor value={b.text} onChange={(text) => setBlock(b.id, { text })} label="Text" placeholder="Anything to add: what you need from them, who does what, the next step…" />
                ) : !f ? (
                  <p className={empty}>Nothing from the deal yet.</p>
                ) : b.kind === 'gantt' ? (
                  <ImplGantt f={f} relative={body.dates === 'relative'} />
                ) : b.kind === 'stages' ? (
                  <ImplStages f={f} fromKickoff={body.fromKickoff} />
                ) : f.resources.rows.length ? (
                  <ImplResources f={f} />
                ) : (
                  <p className={empty}>No roles on the deal yet. Add them in Deal inputs → Implementation; until then this stays hidden from the prospect.</p>
                )}
              </div>
            </div>
          );
        })}
        <button type="button" onClick={() => addText()} className="min-h-[46px] rounded-[14px] border border-dashed border-[#D5D9DE] text-[13px] font-semibold text-[#5A6270] transition-colors hover:border-[#8A919C] hover:text-teton-ink">
          + Add text here
        </button>
      </div>
    </div>
  );
}
