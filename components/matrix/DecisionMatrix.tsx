'use client';

import './matrix.css';
import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { SegGroup } from '@/components/form/SegGroup';
import { Collapse } from '@/components/form/fields';
import { DeleteDialog, PhoneSelectBar, UndoToast } from './CriteriaDelete';
import {
  LABELS,
  LONG,
  MAX_VENDORS,
  VCOL,
  catCalc,
  catColor,
  categoryWins,
  cell,
  comps,
  fmt,
  heat,
  initials,
  laneY,
  lanes,
  liveRows,
  newId,
  pct,
  progress,
  scoresOn,
  teamDisagreements,
  totals,
  vab,
  vcol,
  vendorSplits,
  vname,
  type MxCat,
  type MxPerson,
  type MxRow,
  type MxScores,
  type MxSetup,
  type MxShare,
  type MxState,
  type MxVendor,
  type Totals,
} from '@/lib/matrix/model';

export interface MatrixApi {
  saveSetup: (s: MxSetup) => Promise<void>;
  saveMine: (p: { scores?: MxScores; share?: MxShare }) => Promise<void>;
}

export const SHARE: Record<MxShare, { i: string; t: string; d: string }> = {
  anon: { i: '🕶', t: 'Anonymized', d: 'Your scores, shown as “Evaluator N”. Vendors show as Vendor 1, 2, 3…' },
  hidden: { i: '🔒', t: 'Private', d: 'Teton sees that you’re scoring, not your scores.' },
};
const today = () => new Date().toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' });
const sc = (x: number) => (Number.isInteger(x) ? String(x) : x.toFixed(1));
const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, s.lastIndexOf(' ', n - 1) > n * 0.6 ? s.lastIndexOf(' ', n - 1) : n - 1)}…` : s);
const Chev = () => (
  <svg className="chev" width={16} height={16} viewBox="0 0 16 16" aria-hidden="true">
    <path d="M3 6l5 5 5-5" fill="none" stroke="currentColor" strokeWidth={1.8} />
  </svg>
);

type Ctx = { s: MxSetup; people: MxPerson[]; rep: boolean };

function Chip({ c, v, sm }: { c: Ctx; v: MxVendor; sm?: boolean }) {
  return (
    <span className={`vchip ${v.base ? 'base' : ''} ${sm ? 'sm' : ''}`} style={{ '--vc': vcol(c.s, v) } as React.CSSProperties}>
      {vab(c.s, v)}
    </span>
  );
}
const pinit = (p: MxPerson) => (p.anon ? `E${p.name.replace(/\D/g, '')}` : initials(p.name));

/**
 * The vendor decision matrix: Set up (shared), Score (each person's own) and Results. `api` null: read only (Teton's
 * view, with the prospect's sharing choices already applied by the server).
 */
export function DecisionMatrix({ initial, api }: { initial: MxState; api: MatrixApi | null }) {
  const [s, setS] = useState(initial.setup);
  const [people, setPeople] = useState(initial.people);
  const rep = initial.rep || !api;
  const me = people.find((p) => p.me) ?? null;
  const visible = people.filter((p) => !p.hidden);
  const [tab, setTab] = useState<'setup' | 'score' | 'results'>(rep ? 'results' : 'score');
  const [scoreView, setScoreView] = useState(me?.id ?? visible[0]?.id ?? '');
  const [resView, setResView] = useState('all');
  const [openCats, setOpenCats] = useState<Set<string>>(() => new Set(initial.setup.cats.slice(0, 1).map((c) => c.id)));
  const [openRes, setOpenRes] = useState<Set<string>>(() => new Set());
  const [printing, setPrinting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const c: Ctx = { s, people, rep };

  // Saving: a short pause after the last change, the setup first (scores point at its criteria).
  const pend = useRef<{ setup: MxSetup | null; mine: { scores?: MxScores; share?: MxShare } | null }>({ setup: null, mine: null });
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const flush = async () => {
    if (!api) return;
    const { setup, mine } = pend.current;
    pend.current = { setup: null, mine: null };
    try {
      if (setup) await api.saveSetup(setup);
      if (mine) await api.saveMine(mine);
      setErr(null);
    } catch (e) {
      setErr((e as Error).message || 'Couldn’t save');
    }
    if (!pend.current.setup && !pend.current.mine) setBusy(false);
  };
  const schedule = () => {
    setBusy(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), 450);
  };
  const flushRef = useRef(flush);
  flushRef.current = flush;
  useEffect(
    () => () => {
      clearTimeout(timer.current);
      void flushRef.current();
    },
    [],
  );
  const setup = (fn: (x: MxSetup) => MxSetup) =>
    setS((x) => {
      const n = fn(x);
      pend.current.setup = n;
      schedule();
      return n;
    });
  const setMine = (patch: { scores?: (x: MxScores) => MxScores; share?: MxShare }) => {
    if (!me) return;
    const scores = patch.scores ? patch.scores(me.scores) : undefined;
    setPeople((ps) => ps.map((p) => (p.me ? { ...p, ...(scores ? { scores } : {}), ...(patch.share ? { share: patch.share } : {}) } : p)));
    pend.current.mine = { ...pend.current.mine, ...(scores ? { scores } : {}), ...(patch.share ? { share: patch.share } : {}) };
    schedule();
  };

  // Print: the results on their own (in a layer straight under <body>), then back.
  useEffect(() => {
    if (!printing) return;
    const done = () => setPrinting(false);
    addEventListener('afterprint', done);
    const t = requestAnimationFrame(() => requestAnimationFrame(() => window.print()));
    return () => {
      cancelAnimationFrame(t);
      removeEventListener('afterprint', done);
    };
  }, [printing]);

  const prog = progress(s, people.find((p) => p.id === scoreView));
  const scorer = people.find((p) => p.id === scoreView);
  return (
    <div className="dm">
      <div className="app">
        <div className="top">
          <div className="brand">
            <div className="mark" aria-hidden="true">
              T
            </div>
            <div>
              <h2>{s.title || 'Vendor decision matrix'}</h2>
              <p>
                {s.org} · {people.length} {people.length === 1 ? 'person' : 'people'} scoring
              </p>
            </div>
          </div>
          <div className="acts">
            {rep ? (
              <>
                <span className="tag" style={{ padding: '6px 10px' }}>
                  Viewing as Teton · read only
                </span>
                {initial.masked && (
                  <span className="tag an" style={{ padding: '6px 10px' }}>
                    🕶 Vendor names hidden by the prospect
                  </span>
                )}
              </>
            ) : (
              <>
                <span className={`saved ${busy ? 'busy' : ''}`} role="status">
                  <i />
                  <span>{err ? 'Not saved' : busy ? 'Saving…' : 'Saved'}</span>
                </span>
                {me && <SharePicker me={me} index={people.indexOf(me)} onPick={(v) => setMine({ share: v })} />}
                {me && (
                  <span className="me">
                    <span className="av" style={{ background: me.c }}>
                      {initials(me.name)}
                    </span>
                    {me.name}
                  </span>
                )}
              </>
            )}
            <button type="button" className="btn pri" onClick={() => setPrinting(true)}>
              Print results
            </button>
          </div>
        </div>
        {err && (
          <div className="banner" style={{ margin: '12px 20px 0', background: '#FCECEA', color: '#9B3B32' }} role="alert">
            {err}. Your last change may not have saved; try again in a moment.
          </div>
        )}
        <div className="tabsbar">
          <SegGroup className="seg" thumbClass="bg-white shadow-sm rounded-[9px]" label="Decision matrix steps">
            {(['setup', 'score', 'results'] as const).map((t, i) => (
              <button key={t} type="button" role="radio" aria-checked={tab === t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>
                <em>{i + 1}</em>
                {t === 'setup' ? 'Set up' : t === 'score' ? 'Score' : 'Results'}
              </button>
            ))}
          </SegGroup>
          {scorer && (
            <div className="prog">
              <span>
                {scorer.me && !rep ? 'You have' : `${scorer.name} has`} entered {prog.done} of {prog.need} scores
              </span>
              <span className="bar">
                <i style={{ width: `${prog.need ? (prog.done / prog.need) * 100 : 0}%` }} />
              </span>
            </div>
          )}
        </div>
        {tab === 'setup' && (
          <section className="pane panein" key="setup">
            <SetupPane c={c} ro={rep} setup={setup} />
          </section>
        )}
        {tab === 'score' && (
          <section className="pane panein" key="score">
            <ScorePane c={c} ro={rep} me={me} view={scoreView} setView={setScoreView} open={openCats} setOpen={setOpenCats} setup={setup} setMine={setMine} masked={initial.masked} goSetup={() => setTab('setup')} />
          </section>
        )}
        {tab === 'results' && (
          <section className="pane panein" key="results">
            <ResultsPane c={c} view={resView} setView={setResView} open={openRes} setOpen={setOpenRes} masked={initial.masked} />
          </section>
        )}
      </div>
      {printing &&
        createPortal(
          <div className="dm dm-print">
            <ResultsPane c={c} view={resView} setView={setResView} open={openRes} setOpen={setOpenRes} masked={initial.masked} print />
          </div>,
          document.body,
        )}
    </div>
  );
}

/* ---------------- "Teton sees" ---------------- */

function SharePicker({ me, index, onPick }: { me: MxPerson; index: number; onPick: (v: MxShare) => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const off = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', off);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', off);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);
  const o = SHARE[me.share];
  return (
    <div className="shwrap" ref={ref}>
      <button type="button" className="shbtn" data-s={me.share} aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="ic">{o.i}</span>
        <span>
          Teton sees<small>{o.t}</small>
        </span>
        <svg width={14} height={14} viewBox="0 0 16 16" aria-hidden="true">
          <path d="M3 6l5 5 5-5" fill="none" stroke="currentColor" strokeWidth={1.8} />
        </svg>
      </button>
      <div className={`pop ${open ? 'open' : ''}`} role="dialog" aria-label="What Teton sees" {...((open ? {} : { inert: '' }) as Record<string, string>)}>
        <p className="eyebrow">What your Teton rep sees of your scores</p>
        <div role="radiogroup">
          {(Object.keys(SHARE) as MxShare[]).map((k) => (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={me.share === k}
              className={`opt ${me.share === k ? 'on' : ''}`}
              onClick={() => {
                onPick(k);
                setTimeout(() => setOpen(false), 260);
              }}
            >
              <span className="rad" />
              <span className="oi">{SHARE[k].i}</span>
              <span>
                <b>{SHARE[k].t}</b>
                <small>{SHARE[k].d}</small>
                {k === 'anon' && (
                  <span className="eg">
                    <span className="av" style={{ background: '#8A929C' }}>
                      E{index + 1}
                    </span>
                    <small>Evaluator {index + 1}</small>
                  </span>
                )}
              </span>
            </button>
          ))}
        </div>
        <p className="pnote">Your team always sees everyone’s scores. You can change this anytime.</p>
      </div>
    </div>
  );
}

function ShareTag({ p }: { p: MxPerson }) {
  return p.share === 'anon' ? <span className="tag an">🕶 Anonymized for Teton</span> : <span className="tag">🔒 Private from Teton</span>;
}

/* ---------------- set up ---------------- */

function SetupPane({ c, ro, setup }: { c: Ctx; ro: boolean; setup: (fn: (x: MxSetup) => MxSetup) => void }) {
  const { s, people } = c;
  const wsum = s.cats.reduce((a, x) => a + x.w, 0);
  const vendorList = useRef<HTMLDivElement>(null);
  const catList = useRef<HTMLDivElement>(null);
  const [focusLast, setFocusLast] = useState<'v' | 'c' | null>(null);
  useEffect(() => {
    if (focusLast === 'v') [...(vendorList.current?.querySelectorAll<HTMLInputElement>('.vrow .in:not(.ab)') ?? [])].pop()?.focus();
    if (focusLast === 'c') [...(catList.current?.querySelectorAll<HTMLInputElement>('.crow .in') ?? [])].pop()?.select();
    setFocusLast(null);
  }, [focusLast]);
  const setVendor = (id: string, p: Partial<MxVendor>) => setup((x) => ({ ...x, vendors: x.vendors.map((v) => (v.id === id ? { ...v, ...p } : v)) }));
  const setCat = (id: string, p: Partial<MxCat>) => setup((x) => ({ ...x, cats: x.cats.map((k) => (k.id === id ? { ...k, ...p } : k)) }));
  return (
    <>
      {ro && <div className="banner lock">You’re seeing the prospect’s setup. Only their team can change it.</div>}
      <div className="grid2">
        <div>
          <div className="card">
            <div className="hd">
              <p className="eyebrow">About this evaluation</p>
              <label className="fld">
                <span>Title</span>
                <input className="in" value={s.title} disabled={ro} maxLength={100} onChange={(e) => setup((x) => ({ ...x, title: e.target.value }))} />
              </label>
              <label className="fld" style={{ margin: 0 }}>
                <span>Organization</span>
                <input className="in" value={s.org} disabled={ro} maxLength={100} onChange={(e) => setup((x) => ({ ...x, org: e.target.value }))} />
              </label>
            </div>
          </div>
          <div className="card">
            <div className="hd" ref={vendorList}>
              <p className="eyebrow">Vendors</p>
              <p className="hint">Name up to {MAX_VENDORS}, with a 2–3 letter short name for charts. Shared by everyone scoring. Keep “Current state” to compare against today.</p>
              <div className="vhint">
                <span>Name</span>
                <span>Short</span>
                {!ro && <span className="sp" />}
              </div>
              {s.vendors.map((v) => (
                <div className="vrow" key={v.id}>
                  <Chip c={c} v={v} />
                  <input className="in" value={ro ? vname(s, v) : v.name} placeholder={vname(s, v)} aria-label="Vendor name" disabled={ro} maxLength={60} onChange={(e) => setVendor(v.id, { name: e.target.value })} />
                  <input
                    className="in ab"
                    maxLength={3}
                    value={v.base ? 'CS' : ro ? vab(s, v) : v.ab}
                    placeholder={vab(s, v)}
                    aria-label="Short name"
                    disabled={ro || v.base}
                    onChange={(e) => setVendor(v.id, { ab: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '') })}
                  />
                  {!ro &&
                    (v.base ? (
                      <span style={{ width: 34, flex: 'none' }} />
                    ) : (
                      <button
                        type="button"
                        className="x"
                        title="Remove vendor"
                        aria-label={`Remove ${vname(s, v)}`}
                        onClick={() => {
                          if (s.vendors.length <= 2) return alert('Keep at least two to compare.');
                          if (people.some((p) => Object.values(p.scores).some((m) => m[v.id] != null)) && !confirm(`Remove ${vname(s, v)} and everyone’s scores for it?`)) return;
                          setup((x) => ({ ...x, vendors: x.vendors.filter((y) => y.id !== v.id) }));
                        }}
                      >
                        ×
                      </button>
                    ))}
                </div>
              ))}
              {!ro && comps(s).length < MAX_VENDORS && (
                <button
                  type="button"
                  className="btn link"
                  onClick={() => {
                    setup((x) => {
                      const used = x.vendors.map((v) => v.c);
                      return { ...x, vendors: [...x.vendors, { id: newId(), name: '', ab: '', c: VCOL.find((k) => !used.includes(k)) ?? VCOL[0] }] };
                    });
                    setFocusLast('v');
                  }}
                >
                  ＋ Add vendor
                </button>
              )}
            </div>
          </div>
          <div className="card">
            <div className="hd">
              <p className="eyebrow">Who’s scoring</p>
              <p className="hint">Everyone scores on their own. Results can show each person or everyone combined. Everyone on your deal room link can score.</p>
              {people.map((p) =>
                p.hidden ? (
                  <div className="ppl" key={p.id}>
                    <span className="av" style={{ background: '#B9B4AA' }}>
                      🔒
                    </span>
                    <div className="nm">
                      Private<small>Kept private from Teton</small>
                    </div>
                  </div>
                ) : (
                  <div className="ppl" key={p.id}>
                    <span className="av" style={{ background: p.c }}>
                      {pinit(p)}
                    </span>
                    <div className="nm">
                      {p.name}
                      {p.me && !ro ? ' (you)' : ''}
                      <small>{p.anon ? 'Name and role hidden' : p.role ?? ' '}</small>
                    </div>
                    <ShareTag p={p} />
                  </div>
                ),
              )}
            </div>
          </div>
        </div>
        <div>
          <div className="card">
            <div className="hd">
              <p className="eyebrow">Scoring scale</p>
              <p className="hint">Score each vendor 0–5 on each criterion. Leave a cell empty if you don’t know yet.</p>
              <div className="legend">
                {LONG.map((l, i) => (
                  <div key={l} style={{ background: heat(i) }}>
                    <b>{i}</b>
                    {l}
                  </div>
                ))}
              </div>
            </div>
          </div>
          <div className="card">
            <div className="hd" ref={catList}>
              <p className="eyebrow">Categories and how much each matters</p>
              <p className="hint">Weight each category 1–10; the bar shows its share of the total score. Inside each category, every criterion has its own 1–5 weight.</p>
              <div>
                {s.cats.map((k, i) => {
                  const share = wsum ? k.w / wsum : 0;
                  return (
                    <div className="crow" key={k.id}>
                      <span className="sq" style={{ background: catColor(i) }} />
                      <div>
                        <input className="in" value={k.name} aria-label="Category name" disabled={ro} maxLength={80} onChange={(e) => setCat(k.id, { name: e.target.value })} />
                        <div className="meta">{liveRows(k).length} criteria</div>
                      </div>
                      <div className="rng">
                        <input type="range" min={1} max={10} value={k.w} aria-label={`${k.name} weight`} disabled={ro} onChange={(e) => setCat(k.id, { w: Number(e.target.value) })} />
                        <b>{k.w}</b>
                      </div>
                      <div className="sp">
                        <div className="share">
                          <i style={{ width: `${share * 100}%`, background: catColor(i) }} />
                        </div>
                        <div className="shareP">{pct(share)}</div>
                      </div>
                      {ro ? (
                        <span />
                      ) : (
                        <button
                          type="button"
                          className="x"
                          title="Remove category"
                          aria-label={`Remove ${k.name}`}
                          onClick={() => {
                            if (s.cats.length <= 1) return;
                            if (k.rows.some((r) => people.some((p) => p.scores[r.id])) && !confirm(`Remove “${k.name}” and everyone’s scores in it?`)) return;
                            setup((x) => ({ ...x, cats: x.cats.filter((y) => y.id !== k.id) }));
                          }}
                        >
                          ×
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
              {!ro && s.cats.length < 12 && (
                <button
                  type="button"
                  className="btn link"
                  onClick={() => {
                    setup((x) => ({ ...x, cats: [...x.cats, { id: newId(), name: 'New category', w: 5, notes: '', rows: [{ id: newId(), t: '', w: 3 }] }] }));
                    setFocusLast('c');
                  }}
                >
                  ＋ Add category
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </>
  );
}

/* ---------------- score ---------------- */

function PersonSeg({ c, cur, set, all }: { c: Ctx; cur: string; set: (id: string) => void; all?: boolean }) {
  return (
    <SegGroup className="seg" thumbClass="bg-white shadow-sm rounded-[9px]" label="Whose scores">
      {all && (
        <button type="button" role="radio" aria-checked={cur === 'all'} className={cur === 'all' ? 'on' : ''} onClick={() => set('all')}>
          Combined
        </button>
      )}
      {c.people.map((p) => (
        <button key={p.id} type="button" role="radio" aria-checked={cur === p.id} className={cur === p.id ? 'on' : ''} disabled={p.hidden} title={p.hidden ? 'Kept private from Teton' : undefined} onClick={() => set(p.id)}>
          <span className="av" style={{ background: p.c }}>
            {p.hidden ? '🔒' : pinit(p)}
          </span>
          {p.name}
          {p.me && !c.rep ? ' (you)' : ''}
        </button>
      ))}
    </SegGroup>
  );
}

function MiniBars({ c, k, view }: { c: Ctx; k: MxCat; view: string }) {
  const t = catCalc(c.s, c.people, k, view);
  return (
    <div className="mini" aria-hidden="true">
      {c.s.vendors.map((v) => (
        <i key={v.id} className={v.base ? 'b' : ''} title={`${vname(c.s, v)} ${pct(t.per[v.id].pct)}`} style={{ height: Math.max(2, t.per[v.id].pct * 30) }} />
      ))}
    </div>
  );
}

function ScorePane(props: {
  c: Ctx;
  ro: boolean;
  me: MxPerson | null;
  view: string;
  setView: (id: string) => void;
  open: Set<string>;
  setOpen: (s: Set<string>) => void;
  setup: (fn: (x: MxSetup) => MxSetup) => void;
  setMine: (p: { scores?: (x: MxScores) => MxScores }) => void;
  masked: boolean;
  goSetup: () => void;
}) {
  const { c, ro, me, view, setView, open, setOpen, setup, setMine, masked, goSetup } = props;
  const { s, people } = c;
  const ed = !ro && !!me && view === me.id;
  const who = people.find((p) => p.id === view);
  const toggle = (id: string) => {
    const n = new Set(open);
    if (n.has(id)) {
      n.delete(id);
      if (selCat === id) exitSelect();
    } else n.add(id);
    setOpen(n);
  };

  // Deleting criteria: Select mode (one category at a time) or Delete all from the ⋯ menu. Both confirm, then the rows
  // fade out and an Undo toast stays 8 seconds; the shared setup only changes once it goes.
  const [selCat, setSelCat] = useState<string | null>(null);
  const [picked, setPicked] = useState<Set<string>>(() => new Set());
  const lastPick = useRef<number | null>(null);
  const [menu, setMenu] = useState<string | null>(null);
  const [ask, setAsk] = useState<{ cat: string; ids: string[]; all: boolean } | null>(null);
  const [leaving, setLeaving] = useState<Set<string>>(() => new Set());
  const [gone, setGone] = useState<{ cat: string; ids: Set<string>; msg: string } | null>(null);
  const goneRef = useRef(gone);
  const goneTimer = useRef<ReturnType<typeof setTimeout>>();
  const setupRef = useRef(setup);
  setupRef.current = setup;
  const drop = (g: { cat: string; ids: Set<string> }) => setupRef.current((x) => ({ ...x, cats: x.cats.map((k) => (k.id === g.cat ? { ...k, rows: k.rows.filter((r) => !g.ids.has(r.id)) } : k)) }));
  const commitGone = () => {
    const g = goneRef.current;
    clearTimeout(goneTimer.current);
    goneRef.current = null;
    setGone(null);
    if (g) drop(g);
  };
  const undo = () => {
    clearTimeout(goneTimer.current);
    goneRef.current = null;
    setGone(null);
  };
  useEffect(
    () => () => {
      clearTimeout(goneTimer.current);
      if (goneRef.current) drop(goneRef.current);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  // Bulk scoring: in Select mode, give the picked criteria one score for one vendor (your own scores only).
  const [bulkV, setBulkV] = useState(s.vendors[0]?.id ?? '');
  const [bulkN, setBulkN] = useState('');
  const [scored, setScored] = useState<{ msg: string; v: string; prev: Record<string, number | null> } | null>(null);
  const scoredTimer = useRef<ReturnType<typeof setTimeout>>();
  const [flash, setFlash] = useState<Set<string>>(() => new Set());
  useEffect(() => () => clearTimeout(scoredTimer.current), []);
  const bulkVendor = s.vendors.find((v) => v.id === bulkV) ?? s.vendors[0];
  const putScores = (v: string, vals: Record<string, number | null>) =>
    setMine({
      scores: (x) => {
        const out = { ...x };
        for (const [rid, n] of Object.entries(vals)) {
          const row = { ...(out[rid] ?? {}) };
          if (n == null) delete row[v];
          else row[v] = n;
          if (Object.keys(row).length) out[rid] = row;
          else delete out[rid];
        }
        return out;
      },
    });
  const applyBulk = (ids: string[]) => {
    if (!bulkVendor || !ids.length || bulkN === '') return;
    const n = bulkN === 'clear' ? null : Number(bulkN);
    const v = bulkVendor.id;
    const prev: Record<string, number | null> = {};
    for (const rid of ids) prev[rid] = who?.scores[rid]?.[v] ?? null;
    putScores(v, Object.fromEntries(ids.map((rid) => [rid, n])));
    if (goneRef.current) commitGone();
    const c = ids.length;
    const what = `${c} ${c === 1 ? 'criterion' : 'criteria'}`;
    setScored({ msg: n == null ? `Cleared ${vname(s, bulkVendor)}’s score on ${what}` : `Scored ${vname(s, bulkVendor)} ${n} · ${LABELS[n]} on ${what}`, v, prev });
    clearTimeout(scoredTimer.current);
    scoredTimer.current = setTimeout(() => setScored(null), 8000);
    setFlash(new Set(ids.map((rid) => `${rid}:${v}`)));
    setTimeout(() => setFlash(new Set()), 1200);
  };
  const undoScored = () => {
    if (scored) putScores(scored.v, scored.prev);
    clearTimeout(scoredTimer.current);
    setScored(null);
  };
  const exitSelect = () => {
    setSelCat(null);
    setPicked(new Set());
    lastPick.current = null;
  };
  const startSelect = (id: string) => {
    setMenu(null);
    setSelCat(id);
    setPicked(new Set());
    lastPick.current = null;
    if (!open.has(id)) setOpen(new Set([...open, id]));
  };
  const pick = (rows: MxRow[], i: number, shift: boolean) => {
    const n = new Set(picked);
    const on = !n.has(rows[i].id);
    const from = shift && lastPick.current != null ? Math.min(lastPick.current, i) : i;
    const to = shift && lastPick.current != null ? Math.max(lastPick.current, i) : i;
    for (let j = from; j <= to; j++) {
      if (on) n.add(rows[j].id);
      else n.delete(rows[j].id);
    }
    lastPick.current = i;
    if (shift) getSelection()?.removeAllRanges();
    setPicked(n);
  };
  const removeRows = (cat: string, ids: string[], all: boolean) => {
    const k = s.cats.find((x) => x.id === cat);
    if (!k) return;
    setAsk(null);
    exitSelect();
    if (goneRef.current) commitGone();
    const n = ids.length;
    const msg = all ? `Deleted all ${n} ${n === 1 ? 'criterion' : 'criteria'} from ${k.name}` : `Deleted ${n} ${n === 1 ? 'criterion' : 'criteria'} from ${k.name}`;
    setLeaving(new Set(ids));
    setTimeout(
      () => {
        setLeaving(new Set());
        const g = { cat, ids: new Set(ids), msg };
        goneRef.current = g;
        setGone(g);
        setScored(null);
        goneTimer.current = setTimeout(commitGone, 8000);
      },
      matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 300,
    );
  };
  useEffect(() => {
    if (!selCat && !menu) return;
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || ask) return;
      if (menu) setMenu(null);
      else exitSelect();
    };
    const off = (e: MouseEvent) => menu && !(e.target as Element).closest?.('.catact') && setMenu(null);
    addEventListener('keydown', esc);
    document.addEventListener('mousedown', off);
    return () => {
      removeEventListener('keydown', esc);
      document.removeEventListener('mousedown', off);
    };
  }, [selCat, menu, ask]);
  const addRow = (cid: string) => {
    const id = newId();
    setCat(cid, (x) => ({ ...x, rows: [...x.rows, { id, t: '', w: 3 }] }));
    if (!open.has(cid)) setOpen(new Set([...open, cid]));
    setFocusRow(id);
  };
  const cats = s.cats.map((k) => (gone && k.id === gone.cat ? { ...k, rows: k.rows.filter((r) => !gone.ids.has(r.id)) } : k));
  const askCat = ask && s.cats.find((k) => k.id === ask.cat);
  const selRows = (selCat && cats.find((k) => k.id === selCat)?.rows) || [];
  const setCat = (id: string, fn: (k: MxCat) => MxCat) => setup((x) => ({ ...x, cats: x.cats.map((k) => (k.id === id ? fn(k) : k)) }));
  const setRow = (cid: string, rid: string, p: Partial<MxRow>) => setCat(cid, (k) => ({ ...k, rows: k.rows.map((r) => (r.id === rid ? { ...r, ...p } : r)) }));
  const [focusRow, setFocusRow] = useState<string | null>(null);
  useEffect(() => {
    if (!focusRow) return;
    document.querySelector<HTMLTextAreaElement>(`.dm [data-row="${focusRow}"] textarea`)?.focus();
    setFocusRow(null);
  }, [focusRow]);
  return (
    <>
      <div className="scorebar">
        <span className="hint" style={{ margin: 0 }}>
          Scores by
        </span>
        <PersonSeg c={c} cur={view} set={setView} />
        <span className="hint tip" style={{ margin: '0 0 0 auto' }}>
          {ed ? 'Tab moves across, ↑↓ changes a score' : ''}
        </span>
      </div>
      {!ed && who && <div className={`banner ${ro ? 'lock' : ''}`}>{ro ? `You’re viewing ${who.name}’s scores. Read only.` : `You’re viewing ${who.name}’s scores. Read only. Only they can change them.`}</div>}
      {ed && me?.share === 'hidden' && <div className="banner lock">🔒 Your scores are private from Teton. Your team still sees them.</div>}
      {ed && me?.share === 'anon' && <div className="banner lock">🕶 Teton sees your scores without your name, and with vendors shown as Vendor 1, 2, 3…</div>}
      {cats.map((k, ci) => {
        const isOpen = open.has(k.id);
        const sel = selCat === k.id;
        const n = sel ? k.rows.filter((r) => picked.has(r.id)).length : 0;
        const allOn = sel && n === k.rows.length && n > 0;
        return (
          <div className={`cat ${isOpen ? 'open-cat' : ''}`} key={k.id} style={{ '--cc': catColor(ci) } as React.CSSProperties}>
            <div className="cathd">
              <button type="button" className="cattg" aria-expanded={isOpen} aria-controls={`mx-b-${k.id}`} aria-label={k.name} onClick={() => toggle(k.id)} />
              <div>
                <h3>{k.name}</h3>
                <div className="sub">
                  Weight {k.w}/10 · {k.rows.length ? `${liveRows(k).length} criteria` : 'no criteria'}
                </div>
              </div>
              <MiniBars c={c} k={k} view={view} />
              {!ro && (
                <div className="catact">
                  <button type="button" className={`btn sm selb ${sel ? 'on' : ''}`} aria-pressed={sel} disabled={!k.rows.length && !sel} onClick={() => (sel ? exitSelect() : startSelect(k.id))}>
                    <span aria-hidden="true">☑ </span>
                    {sel ? 'Selecting' : 'Select'}
                  </button>
                  <button type="button" className="btn sm dots" aria-haspopup="menu" aria-expanded={menu === k.id} aria-label={`More for ${k.name}`} onClick={() => setMenu(menu === k.id ? null : k.id)}>
                    ⋯
                  </button>
                  <div className={`pop cmenu ${menu === k.id ? 'open' : ''}`} role="menu" aria-hidden={menu !== k.id}>
                    <button type="button" role="menuitem" tabIndex={menu === k.id ? 0 : -1} disabled={!k.rows.length} onClick={() => startSelect(k.id)}>
                      <span className="mi" aria-hidden="true">☑</span>
                      <span>
                        Select criteria…<small>Pick several, then score or delete them</small>
                      </span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      tabIndex={menu === k.id ? 0 : -1}
                      disabled={k.rows.length >= 80}
                      onClick={() => {
                        setMenu(null);
                        addRow(k.id);
                      }}
                    >
                      <span className="mi" aria-hidden="true">＋</span>
                      <span>Add a criterion</span>
                    </button>
                    <hr />
                    <button
                      type="button"
                      role="menuitem"
                      className="red"
                      tabIndex={menu === k.id ? 0 : -1}
                      disabled={!k.rows.length}
                      onClick={() => {
                        setMenu(null);
                        setAsk({ cat: k.id, ids: k.rows.map((r) => r.id), all: true });
                      }}
                    >
                      <span className="mi" aria-hidden="true">🗑</span>
                      <span>
                        Delete all {k.rows.length} {k.rows.length === 1 ? 'criterion' : 'criteria'}…<small>Keeps the category, empty</small>
                      </span>
                    </button>
                  </div>
                </div>
              )}
              <Chev />
            </div>
            <Collapse open={isOpen} id={`mx-b-${k.id}`}>
              {!ro && (
                <Collapse open={sel}>
                  <div className="selbar">
                    <button type="button" className={`tri ${allOn ? 'all' : n ? 'some' : ''}`} role="checkbox" aria-checked={allOn ? 'true' : n ? 'mixed' : 'false'} aria-label="Select all criteria" onClick={() => setPicked(allOn ? new Set() : new Set(k.rows.map((r) => r.id)))} />
                    <span className="selct">
                      <b>
                        {n} of {k.rows.length} selected
                      </b>
                      {n < k.rows.length && (
                        <button type="button" className="btn link" onClick={() => setPicked(new Set(k.rows.map((r) => r.id)))}>
                          Select all {k.rows.length}
                        </button>
                      )}
                      {n > 0 && (
                        <button type="button" className="btn link" onClick={() => setPicked(new Set())}>
                          Clear
                        </button>
                      )}
                    </span>
                    {ed && bulkVendor && (
                      <span className="bulk" role="group" aria-label="Score the selected criteria">
                        <span className="bl">Score</span>
                        <select className="sel" value={bulkVendor.id} aria-label="Vendor to score" onChange={(e) => setBulkV(e.target.value)}>
                          {s.vendors.map((v) => (
                            <option key={v.id} value={v.id}>
                              {vname(s, v)}
                            </option>
                          ))}
                        </select>
                        <span className="bl">as</span>
                        <select className={`sel ${bulkN === '' || bulkN === 'clear' ? 'empty' : ''}`} style={{ backgroundColor: bulkN === '' || bulkN === 'clear' ? undefined : heat(Number(bulkN)) }} value={bulkN} aria-label="Score to give" onChange={(e) => setBulkN(e.target.value)}>
                          <option value="">Pick a score</option>
                          {[0, 1, 2, 3, 4, 5].map((x) => (
                            <option key={x} value={x}>
                              {x} · {LABELS[x]}
                            </option>
                          ))}
                          <option value="clear">– Clear score</option>
                        </select>
                        <button type="button" className="btn pri" disabled={!n || bulkN === ''} onClick={() => applyBulk(k.rows.filter((r) => picked.has(r.id)).map((r) => r.id))}>
                          Apply{n ? ` to ${n}` : ''}
                        </button>
                      </span>
                    )}
                    <span className="selbtns">
                      <button type="button" className="btn danger" disabled={!n} onClick={() => setAsk({ cat: k.id, ids: k.rows.filter((r) => picked.has(r.id)).map((r) => r.id), all: false })}>
                        🗑 Delete {n || ''}
                      </button>
                      <button type="button" className="btn" onClick={exitSelect}>
                        Done
                      </button>
                    </span>
                  </div>
                </Collapse>
              )}
              {!k.rows.length ? (
                <div className="catempty">
                  <b>No criteria in this category</b>
                  <p>It doesn’t count toward any vendor’s score until you add some.</p>
                  {!ro && (
                    <div>
                      <button type="button" className="btn" onClick={() => addRow(k.id)}>
                        ＋ Add a criterion
                      </button>
                      <button type="button" className="btn" onClick={goSetup}>
                        Open Set up
                      </button>
                    </div>
                  )}
                </div>
              ) : (
              <div className={`tbl ${sel ? 'selmode' : ''}`} style={{ '--v': s.vendors.length } as React.CSSProperties}>
                <div className="trow th">
                  <div />
                  <div>Criterion</div>
                  <div>Weight</div>
                  {s.vendors.map((v) => (
                    <div className="vh" key={v.id}>
                      <Chip c={c} v={v} sm />
                      {vname(s, v)}
                    </div>
                  ))}
                  <div />
                </div>
                {k.rows.map((r, ri) => (
                  <div
                    className={`trow ${sel && picked.has(r.id) ? 'picked' : ''} ${leaving.has(r.id) ? 'leaving' : ''}`}
                    key={r.id}
                    data-row={r.id}
                    onClick={sel ? (e) => pick(k.rows, ri, e.shiftKey) : undefined}
                  >
                    <div className="num">
                      {sel ? <input type="checkbox" className="cb" checked={picked.has(r.id)} onChange={() => {}} aria-label={`Select criterion ${ri + 1}: ${r.t || 'blank'}`} /> : ri + 1}
                    </div>
                    <div className="ctext">
                      <textarea className="crit" rows={1} value={r.t} disabled={ro} maxLength={400} placeholder="Describe what you need…" aria-label="Criterion" onChange={(e) => setRow(k.id, r.id, { t: e.target.value })} />
                    </div>
                    <div>
                      <span className="lbl">Weight</span>
                      {ro ? (
                        <div className="wro">{r.w}</div>
                      ) : (
                        <select className="sel" value={r.w} aria-label="Criterion weight" onChange={(e) => setRow(k.id, r.id, { w: Number(e.target.value) })}>
                          {[1, 2, 3, 4, 5].map((w) => (
                            <option key={w} value={w}>
                              {w}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                    {s.vendors.map((v) => {
                      const val = who?.scores[r.id]?.[v.id] ?? null;
                      return (
                        <div key={v.id} className={`${flash.has(`${r.id}:${v.id}`) ? 'flash' : ''} ${sel && bulkVendor?.id === v.id && ed ? 'bulkcol' : ''}`}>
                          <span className="lbl">{vname(s, v)}</span>
                          {ed ? (
                            <select
                              className={`sel ${val == null ? 'empty' : ''}`}
                              style={{ backgroundColor: heat(val) }}
                              value={val ?? ''}
                              aria-label={`${vname(s, v)} score`}
                              onChange={(e) => {
                                const n = e.target.value === '' ? null : Number(e.target.value);
                                setMine({
                                  scores: (x) => {
                                    const row = { ...(x[r.id] ?? {}) };
                                    if (n == null) delete row[v.id];
                                    else row[v.id] = n;
                                    const out = { ...x, [r.id]: row };
                                    if (!Object.keys(row).length) delete out[r.id];
                                    return out;
                                  },
                                });
                              }}
                            >
                              <option value="">–</option>
                              {[0, 1, 2, 3, 4, 5].map((n) => (
                                <option key={n} value={n}>
                                  {n} · {LABELS[n]}
                                </option>
                              ))}
                            </select>
                          ) : val == null ? (
                            <div className="ro empty">–</div>
                          ) : (
                            <div className="ro" style={{ background: heat(val) }}>
                              {val}
                              <small>{LABELS[val]}</small>
                            </div>
                          )}
                        </div>
                      );
                    })}
                    <div className="del">
                      {!ro && !sel && (
                        <button
                          type="button"
                          className="x"
                          title="Remove criterion"
                          aria-label="Remove criterion"
                          onClick={() => {
                            if (people.some((p) => p.scores[r.id]) && !confirm('Remove this criterion and everyone’s scores on it?')) return;
                            setCat(k.id, (x) => ({ ...x, rows: x.rows.filter((y) => y.id !== r.id) }));
                          }}
                        >
                          ×
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
              )}
              {!ro && k.rows.length > 0 && (
                <div className="addrow">
                  <button type="button" className="btn link" disabled={k.rows.length >= 80} onClick={() => addRow(k.id)}>
                    ＋ Add criterion
                  </button>
                  <span className="hint" style={{ margin: 0 }}>
                    Criteria and weights are shared; scores are each person’s own.
                  </span>
                </div>
              )}
              <div className="catnotes">
                <label className="fld" style={{ margin: 0 }}>
                  <span>Team notes (print with this category)</span>
                  <textarea
                    value={masked && ro ? '' : k.notes}
                    disabled={ro}
                    maxLength={3000}
                    placeholder={masked && ro ? 'Team notes are hidden from Teton while scores are anonymized.' : 'What stood out in demos, references, open questions…'}
                    onChange={(e) => setCat(k.id, (x) => ({ ...x, notes: e.target.value }))}
                  />
                </label>
              </div>
            </Collapse>
          </div>
        );
      })}
      {ask && askCat && (
        <DeleteDialog
          all={ask.all}
          catName={askCat.name}
          weight={askCat.w}
          texts={askCat.rows.filter((r) => ask.ids.includes(r.id)).map((r) => r.t.trim())}
          scores={scoresOn(s, people, new Set(ask.ids))}
          onCancel={() => setAsk(null)}
          onConfirm={() => removeRows(ask.cat, ask.ids, ask.all)}
        />
      )}
      {selCat && !ask && (
        <PhoneSelectBar
          n={selRows.filter((r) => picked.has(r.id)).length}
          onDone={exitSelect}
          onDelete={() => setAsk({ cat: selCat, ids: selRows.filter((r) => picked.has(r.id)).map((r) => r.id), all: false })}
          score={
            ed && bulkVendor
              ? {
                  vendors: s.vendors.map((v) => ({ id: v.id, name: vname(s, v) })),
                  v: bulkVendor.id,
                  setV: setBulkV,
                  val: bulkN,
                  setVal: setBulkN,
                  labels: LABELS,
                  bg: heat,
                  onApply: () => applyBulk(selRows.filter((r) => picked.has(r.id)).map((r) => r.id)),
                }
              : undefined
          }
        />
      )}
      {gone && <UndoToast msg={gone.msg} onUndo={undo} onClose={commitGone} />}
      {scored && !gone && <UndoToast msg={scored.msg} onUndo={undoScored} onClose={() => setScored(null)} lift={!!selCat} />}
    </>
  );
}

/* ---------------- results ---------------- */

interface StripItem {
  x: number;
  top?: boolean;
  key: string;
  cls: string;
  style: React.CSSProperties;
  title: string;
  label: string;
}
function Strip({ items, cls, h, step, gap, ticks }: { items: StripItem[]; cls: string; h: number; step: number; gap: number; ticks: number[] }) {
  const L = lanes(items, gap);
  const extra = Math.ceil((L.n - 1) / 2);
  return (
    <div className={cls} style={{ height: h + extra * 2 * step }}>
      {ticks.map((x) => (
        <span key={x} className="tick" style={{ left: `${x * 100}%` }} />
      ))}
      {L.items.map((it) => (
        <span key={it.key} className={it.cls} style={{ ...it.style, left: `${it.x * 100}%`, top: `calc(50% + ${laneY(it.lane) * step}px)` }} title={it.title}>
          {it.label}
        </span>
      ))}
    </div>
  );
}

function Bars({ c, T }: { c: Ctx; T: Totals }) {
  const { s } = c;
  const comp = comps(s).sort((a, b) => T.per[b.id].pts - T.per[a.id].pts);
  const base = s.vendors.filter((v) => v.base);
  const lead = comp.find((v) => T.per[v.id].n) && comp[0];
  const H = 300;
  const [focus, setFocus] = useState<number | null>(null);
  const [tip, setTip] = useState<{ x: number; y: number; v: string; ci: number; pts: number; max: number } | null>(null);
  const chart = useRef<HTMLDivElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const col = (v: MxVendor) => {
    const p = T.per[v.id];
    return (
      <div className={`colm ${v.base ? 'base' : ''}`} key={v.id}>
        <div className="ghost" />
        <div className="stk" style={{ height: `${p.pct * 100}%` }}>
          {T.cs.map((k, i) => {
            const seg = k.per[v.id].pts;
            return (
              <div
                key={i}
                className={`sg ${focus === i ? 'on' : ''}`}
                style={{ height: `${p.pts ? (seg / p.pts) * 100 : 0}%`, background: catColor(i) }}
                onMouseMove={(e) => {
                  const r = chart.current!.getBoundingClientRect();
                  setTip({ x: e.clientX - r.left, y: e.clientY - r.top, v: vname(s, v), ci: i, pts: seg, max: k.max });
                }}
                onMouseLeave={() => setTip(null)}
              >
                {T.max && (seg / T.max) * H >= 18 ? Math.round(seg) : ''}
              </div>
            );
          })}
        </div>
        <div className="tot">
          {v === lead && <span className="badge">Highest</span>}
          <b>{p.n ? pct(p.pct) : '–'}</b>
          <small className="ptp" style={{ '--vc': vcol(s, v) } as React.CSSProperties}>
            <span className="pf">{fmt(p.pts)}</span>
            <span className="ps">{Math.round(p.pts).toLocaleString('en-US')}</span>
            <span className="pu"> pts</span>
          </small>
        </div>
      </div>
    );
  };
  const tw = tipRef.current?.offsetWidth ?? 200;
  const th = tipRef.current?.offsetHeight ?? 40;
  const cw = chart.current?.offsetWidth ?? 800;
  return (
    <div ref={chart} className={focus != null ? 'focus' : ''} style={{ position: 'relative' }}>
      <p className="cvsub barsub">Each column is a share of the most possible points (dashed line · {fmt(T.max)} pts), split by category. Tap a category to compare it on its own.</p>
      <div className="plot">
        {[0, 0.25, 0.5, 0.75].map((y) => (
          <Fragment key={y}>
            <div className={`gl ${y === 0 ? 'z' : ''}`} style={{ bottom: `${y * 100}%` }} />
            <div className="yt" style={{ bottom: `${y * 100}%` }}>
              {y * 100}%
            </div>
          </Fragment>
        ))}
        <div className="gl top" style={{ top: 0 }} />
        <div className="yt" style={{ bottom: '100%' }}>
          100%
        </div>
        <div className="cols">
          {comp.map(col)}
          {base.length > 0 && <div className="sepv" />}
          {base.map(col)}
        </div>
      </div>
      <div className="xl">
        {comp.map((v) => (
          <div key={v.id} title={vname(s, v)}>
            <Chip c={c} v={v} sm />
            <span className="nm">{vname(s, v)}</span>
          </div>
        ))}
        {base.length > 0 && <div className="sepv" />}
        {base.map((v) => (
          <div key={v.id}>
            <Chip c={c} v={v} sm />
            {vname(s, v)}
            <small>today</small>
          </div>
        ))}
      </div>
      <div className="clg">
        {s.cats.map((k, i) => (
          <button key={k.id} type="button" aria-pressed={focus === i} className={focus === i ? 'on' : ''} onClick={() => setFocus(focus === i ? null : i)}>
            <i style={{ background: catColor(i) }} />
            {k.name} <span style={{ opacity: 0.7 }}>· {k.w}/10</span>
          </button>
        ))}
      </div>
      <div ref={tipRef} className={`ctip ${tip ? 'show' : ''}`} style={tip ? { left: Math.min(tip.x + 12, cw - tw - 8), top: tip.y - th - 10 } : undefined}>
        {tip && (
          <>
            <b>{tip.v}</b> · {s.cats[tip.ci]?.name}
            <br />
            {fmt(tip.pts)} of {fmt(tip.max)} pts <small>({tip.max ? pct(tip.pts / tip.max) : '–'} of this category)</small>
          </>
        )}
      </div>
    </div>
  );
}

function Dots({ c, T, print }: { c: Ctx; T: Totals; print?: boolean }) {
  const { s } = c;
  const comp = comps(s).sort((a, b) => T.per[b.id].pts - T.per[a.id].pts);
  const cols = [...comp, ...s.vendors.filter((v) => v.base)];
  const rows = [
    { ov: true, key: 'ov', name: 'Overall', sub: 'All categories, weighted', ci: -1, get: (v: MxVendor) => T.per[v.id] },
    ...s.cats.map((k, i) => ({ ov: false, key: k.id, name: k.name, sub: `Weight ${k.w}/10`, ci: i, get: (v: MxVendor) => T.cs[i].per[v.id] })),
  ];
  const tk = [0, 0.25, 0.5, 0.75, 1];
  return (
    <>
      <p className="cvsub">
        Each dot is a vendor’s share of the most possible points. <b style={{ color: 'var(--ink)' }}>Filled</b> = frontrunner in that row.
      </p>
      <div className="dp">
        <div className="ahd" />
        <div className="axis">
          {tk.map((x) => (
            <span key={x} style={{ left: `${x * 100}%` }}>
              {x * 100}%
            </span>
          ))}
        </div>
        <div className="ahd">Frontrunner</div>
        {rows.map((r, ri) => {
          let best = -1;
          let lead: MxVendor | null = null;
          for (const v of comp) {
            const p = r.get(v);
            if (p.n && p.pct > best) {
              best = p.pct;
              lead = v;
            }
          }
          const items: StripItem[] = cols
            .filter((v) => r.get(v).n)
            .map((v) => ({ key: v.id, x: r.get(v).pct, top: v === lead, cls: `dot ${v === lead ? 'lead' : ''} ${v.base ? 'base' : ''}`, style: { '--vc': vcol(s, v) } as React.CSSProperties, title: `${vname(s, v)} ${pct(r.get(v).pct)}`, label: vab(s, v) }));
          return (
            <Fragment key={r.key}>
              {ri === 1 && <div className="sep" />}
              <div className={`rl ${r.ov ? 'ov' : ''}`}>
                {!r.ov && <i style={{ background: catColor(r.ci) }} />}
                <span>
                  {r.name}
                  <small>{r.sub}</small>
                </span>
              </div>
              <div className={r.ov ? 'ov' : ''}>
                <Strip items={items} cls="trk" h={print ? (r.ov ? 48 : 38) : r.ov ? 44 : 34} step={print ? (r.ov ? 40 : 32) : r.ov ? 30 : 25} gap={r.ov ? 0.095 : 0.085} ticks={tk} />
              </div>
              <div className={`win ${r.ov ? 'ov' : ''}`}>
                {lead ? (
                  <>
                    <Chip c={c} v={lead} sm />
                    <span>
                      <b style={{ color: vcol(s, lead) }}>{vname(s, lead)}</b>
                      <small>{pct(r.get(lead).pct)}</small>
                    </span>
                  </>
                ) : (
                  <small>Not scored</small>
                )}
              </div>
            </Fragment>
          );
        })}
      </div>
      <div className="dkey">
        {cols.map((v) => (
          <span key={v.id}>
            <span className={`dot ${v.base ? 'base' : ''}`} style={{ '--vc': vcol(s, v) } as React.CSSProperties}>
              {vab(s, v)}
            </span>
            {vname(s, v)}
          </span>
        ))}
        <span className="k2">
          <span className="dot lead" style={{ '--vc': '#1B2430', position: 'static', margin: 0 } as React.CSSProperties} />
          frontrunner <span className="dot" style={{ '--vc': '#1B2430', position: 'static', margin: '0 0 0 6px' } as React.CSSProperties} />
          others
        </span>
      </div>
    </>
  );
}

function Insights({ c, T, view, print }: { c: Ctx; T: Totals; view: string; print?: boolean }) {
  const { s, people } = c;
  const inc = people.filter((p) => !p.hidden);
  const wonBy = categoryWins(s, T);
  const tally = comps(s)
    .map((v) => ({ v, n: wonBy.filter((w) => w.includes(v)).length }))
    .sort((a, b) => b.n - a.n || T.per[b.v.id].pts - T.per[a.v.id].pts);
  const diffs = vendorSplits(s, people, view).slice(0, 4);
  const dis = view === 'all' ? teamDisagreements(s, people).slice(0, 4) : [];
  const t05 = [0, 0.2, 0.4, 0.6, 0.8, 1];
  const axis = (
    <div className="irow ihd">
      <div />
      <div className="sax">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <span key={i} style={{ left: `${i * 20}%` }}>
            {i}
          </span>
        ))}
      </div>
    </div>
  );
  return (
    <div className="ins">
      <div className="card">
        <div className="hd">
          <h4>
            Category wins<small>Who led each of the {s.cats.length} categories</small>
          </h4>
          <div className="wins" style={{ '--n': s.cats.length } as React.CSSProperties}>
            <span />
            {s.cats.map((k, i) => (
              <span className="chn" key={k.id} title={k.name}>
                <small>{k.name}</small>
                <span className="ch" style={{ background: catColor(i) }} />
              </span>
            ))}
            <span />
            {tally.map(({ v, n }) => (
              <Fragment key={v.id}>
                <span className="wv">
                  <Chip c={c} v={v} sm />
                  <span>{vname(s, v)}</span>
                </span>
                {s.cats.map((k, i) => (
                  <span key={k.id} className={`sl ${wonBy[i].includes(v) ? 'w' : ''}`} style={{ '--vc': vcol(s, v) } as React.CSSProperties} title={`${k.name}: ${T.cs[i].per[v.id].n ? pct(T.cs[i].per[v.id].pct) : 'not scored'}`} />
                ))}
                <b className={n ? '' : 'z'}>{n}</b>
              </Fragment>
            ))}
          </div>
        </div>
      </div>
      <div className="card">
        <div className="hd">
          <h4>
            Biggest vendor splits<small>Criteria where vendors scored furthest apart (0–5)</small>
          </h4>
          {diffs.length ? (
            <>
              {axis}
              {diffs.map((d) => {
                const top = Math.max(...d.vals.map((x) => x[1]));
                return (
                  <div className="irow" key={d.r.id}>
                    <div className="ilab">
                      <i style={{ background: catColor(s.cats.indexOf(d.c)) }} />
                      <span className="t" title={d.r.t}>
                        {cut(d.r.t, 110)}
                      </span>
                    </div>
                    <Strip
                      items={d.vals.map(([v, x]) => ({ key: v.id, x: x / 5, top: x === top, cls: `dot ${x === top ? 'lead' : ''}`, style: { '--vc': vcol(s, v) } as React.CSSProperties, title: `${vname(s, v)} ${sc(x)}`, label: vab(s, v) }))}
                      cls="strip"
                      h={print ? 40 : 30}
                      step={print ? 32 : 23}
                      gap={0.09}
                      ticks={t05}
                    />
                  </div>
                );
              })}
            </>
          ) : (
            <p className="empty-ins">Score at least two vendors to see this.</p>
          )}
        </div>
      </div>
      {view === 'all' && inc.length > 1 && (
        <div className="card">
          <div className="hd">
            <h4>
              Team disagreements<small>Same vendor and criterion, scores 2+ points apart</small>
            </h4>
            {dis.length ? (
              <>
                {axis}
                {dis.map((d) => (
                  <div className="irow" key={d.r.id}>
                    <div className="ilab">
                      <Chip c={c} v={d.v} sm />
                      <span className="t" title={d.r.t}>
                        {cut(d.r.t, 104)}
                      </span>
                    </div>
                    <Strip items={d.vals.map(([p, x]) => ({ key: p.id, x: x / 5, cls: 'pdot', style: { background: p.c }, title: `${p.name} ${x}`, label: pinit(p) }))} cls="strip" h={30} step={23} gap={0.09} ticks={t05} />
                  </div>
                ))}
              </>
            ) : (
              <p className="empty-ins">Everyone is within a point of each other.</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function ResultsPane({ c, view, setView, open, setOpen, masked, print }: { c: Ctx; view: string; setView: (v: string) => void; open: Set<string>; setOpen: (s: Set<string>) => void; masked: boolean; print?: boolean }) {
  const { s, people, rep } = c;
  const T = useMemo(() => totals(s, people, view), [s, people, view]);
  const [mode, setMode] = useState<'bars' | 'dots'>('bars');
  const inc = people.filter((p) => !p.hidden);
  const hidden = people.length - inc.length;
  const nAnon = rep ? inc.filter((p) => p.anon).length : 0;
  const comp = comps(s)
    .map((v) => ({ v, ...T.per[v.id] }))
    .sort((a, b) => b.pts - a.pts);
  const base = s.vendors.find((v) => v.base);
  const any = s.vendors.some((v) => T.per[v.id].n);
  const viewP = people.find((p) => p.id === view);
  const whose =
    view === 'all' || !viewP
      ? `Combined scores from ${inc.length} ${inc.length === 1 ? 'person' : 'people'}${nAnon || hidden ? ` (${[nAnon ? `${nAnon} anonymized` : '', hidden ? `${hidden} kept private from Teton` : ''].filter(Boolean).join(', ')})` : ''}`
      : `${viewP.name}’s scores`;
  const [a, b] = comp;
  const date = today();
  const toggle = (id: string) => {
    const n = new Set(open);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    setOpen(n);
  };
  const method = (
        <p className="method">
          How the score works: each criterion is weighted 1–5 and scored 0–5{view === 'all' ? ' (the combined view averages everyone who scored it)' : ''}. A category’s points = Σ(criterion weight × score) × category weight ÷ 10. Criteria fulfillment = a vendor’s points out of the most possible. Empty scores
          count as 0.
        </p>
  );
  return (
    <table className="prt">
      <thead>
        <tr>
          <td>
            <div className="prh">
              <div>
                <b>{s.title || 'Vendor decision matrix'}</b>
                <span>
                  {s.org} · {whose}
                </span>
              </div>
              <span>Printed {date}</span>
            </div>
          </td>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>
            <div className="exhd">
              <div>
                <p className="eyebrow">Executive summary</p>
                <h3>{s.title || 'Vendor decision matrix'}</h3>
                <p>
                  {s.org} · {whose} · {date}
                </p>
              </div>
            </div>
            {!print && (
              <div className="scorebar noprint">
                <span className="hint" style={{ margin: 0 }}>
                  Show
                </span>
                <PersonSeg c={c} cur={view} set={setView} all />
              </div>
            )}
            {rep && masked && <div className="banner lock noprint">🕶 Someone on this team chose to anonymize. Evaluators and vendors are shown without names.</div>}
            <div className="headline">
              {any && a ? (
                <>
                  <b>{vname(s, a.v)}</b> scores highest at <b>{pct(a.pct)}</b> of the possible score
                  {b ? `, ${Math.round((a.pct - b.pct) * 100)} points ahead of ${vname(s, b.v)} (${pct(b.pct)})` : ''}.{base ? ` Your current state scores ${pct(T.per[base.id].pct)}.` : ''}
                </>
              ) : (
                <>
                  No scores yet. Enter scores on the <b>Score</b> tab.
                </>
              )}
            </div>
            <div className="chart">
              <div className="chd">
                <div>
                  <p className="eyebrow">How the vendors compare</p>
                </div>
                {!print && (
                  <SegGroup className="seg noprint" thumbClass="bg-white shadow-sm rounded-[9px]" label="Chart style">
                    {(['bars', 'dots'] as const).map((m) => (
                      <button key={m} type="button" role="radio" aria-checked={mode === m} className={mode === m ? 'on' : ''} onClick={() => setMode(m)}>
                        {m === 'bars' ? (
                          <svg width={14} height={14} viewBox="0 0 14 14" aria-hidden="true">
                            <rect x={1} y={6} width={3} height={7} rx={1} fill="currentColor" />
                            <rect x={5.5} y={2} width={3} height={11} rx={1} fill="currentColor" />
                            <rect x={10} y={4} width={3} height={9} rx={1} fill="currentColor" />
                          </svg>
                        ) : (
                          <svg width={14} height={14} viewBox="0 0 14 14" aria-hidden="true">
                            <path d="M1 4h12M1 10h12" stroke="currentColor" strokeWidth={1.2} opacity={0.5} />
                            <circle cx={4} cy={4} r={2.4} fill="currentColor" />
                            <circle cx={10} cy={4} r={2.2} fill="none" stroke="currentColor" strokeWidth={1.3} />
                            <circle cx={8} cy={10} r={2.4} fill="currentColor" />
                            <circle cx={3} cy={10} r={2.2} fill="none" stroke="currentColor" strokeWidth={1.3} />
                          </svg>
                        )}
                        {m === 'bars' ? 'Bars' : 'Dots'}
                      </button>
                    ))}
                  </SegGroup>
                )}
              </div>
              <div className="cv panein" key={print ? 'bars' : mode}>
                {print || mode === 'bars' ? <Bars c={c} T={T} /> : <Dots c={c} T={T} />}
              </div>
            </div>
            <Insights c={c} T={T} view={view} print={print} />
            {print && (
              <div className="chart prdots">
                <p className="eyebrow">Criteria fulfillment by category</p>
                <Dots c={c} T={T} print />
                {method}
              </div>
            )}
            {!print && method}
            <p className="eyebrow noprint" style={{ marginTop: 18 }}>
              Category details
            </p>
            {s.cats.map((k, ci) => {
              const t = T.cs[ci];
              const o = print || open.has(k.id);
              return (
                <div className={`dsec ${o ? 'open-cat' : ''}`} key={k.id} style={{ '--cc': catColor(ci) } as React.CSSProperties}>
                  <button type="button" className="cathd" aria-expanded={o} aria-controls={`mx-d-${k.id}`} onClick={() => toggle(k.id)}>
                    <div>
                      <h3>
                        {ci + 1}. {k.name}
                      </h3>
                      <div className="sub">
                        Weight {k.w}/10 · {t.rows} criteria · up to {fmt(t.max)} points · {whose}
                      </div>
                    </div>
                    <MiniBars c={c} k={k} view={view} />
                    <Chev />
                  </button>
                  <Collapse open={o} id={`mx-d-${k.id}`}>
                    <div className="cbars">
                      {s.vendors.map((v) => (
                        <div key={v.id}>
                          <span style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                            <Chip c={c} v={v} sm />
                            {vname(s, v)}
                          </span>
                          <div className="hbar">
                            <i style={{ width: `${t.per[v.id].pct * 100}%`, background: vcol(s, v) }} />
                          </div>
                          <b>{t.per[v.id].n ? pct(t.per[v.id].pct) : '–'}</b>
                        </div>
                      ))}
                    </div>
                    <div className="dtwrap">
                      <table className="dt">
                        <thead>
                          <tr>
                            <th />
                            <th>Criterion</th>
                            <th>Weight</th>
                            {s.vendors.map((v) => (
                              <th key={v.id}>{vname(s, v)}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {liveRows(k).map((r, ri) => (
                            <tr key={r.id}>
                              <td className="n">{ri + 1}</td>
                              <td>{r.t}</td>
                              <td className="w">{r.w}</td>
                              {s.vendors.map((v) => {
                                const x = cell(people, r, v.id, view);
                                return (
                                  <td key={v.id} className="s" style={{ background: heat(x == null ? null : Math.round(x)) }}>
                                    {x == null ? '–' : sc(x)}
                                  </td>
                                );
                              })}
                            </tr>
                          ))}
                        </tbody>
                        <tfoot>
                          <tr>
                            <td />
                            <td>Category points (of {fmt(t.max)})</td>
                            <td />
                            {s.vendors.map((v) => (
                              <td key={v.id} className="s">
                                {fmt(t.per[v.id].pts)}
                              </td>
                            ))}
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                    {k.notes && !masked && (
                      <div className="cnote">
                        <b style={{ color: 'var(--ink)' }}>Team notes:</b> {k.notes}
                      </div>
                    )}
                  </Collapse>
                </div>
              );
            })}
          </td>
        </tr>
      </tbody>
    </table>
  );
}
