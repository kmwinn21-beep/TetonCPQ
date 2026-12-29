'use client';

/**
 * The ROI calculator in the rep's deal room editor: its Settings boxes (the Teton Performance lock and notifications,
 * then Who's used it, one row a person with what they changed) and its Page tab (the page as a person sees it, picked
 * from a dark bar: Teton's case or anyone who's opened it, read only).
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { CalcUsage, CalcPerson } from '@/lib/data/roiCalc';
import type { Resource } from '@/lib/resources/model';
import { CALC_INPUTS, PERF_KEYS, changedKeys, fmtValue } from '@/lib/roiCalc/calc';
import { calcPage, changeCount, prodChanges, times } from '@/lib/roiCalc/page';
import { Collapse } from '@/components/form/fields';
import { RoiCalcPage } from './RoiCalcPage';
import { CalcCommsPicker, type CalcComm, type CalcProducts } from './CalcComms';
import { useMoney } from '@/components/money';
import { useTrack } from '@/lib/usage/track';
import { repSlots, useRepCalcNotes } from './CalcNotes';

export interface CalcInfo {
  usage: CalcUsage | null;
  /** Why the calculator can't be added (null: it can). */
  addBlocker: string | null;
  /** The deal's communities, for its community choice. */
  communities?: CalcComm[];
  /** The products its return can leave out, and their names. */
  products?: CalcProducts;
}

/** The calculator's usage for the editor; reloads when the room's cards change (added, removed, settings). */
export function useCalcInfo(quoteId: number, key: string) {
  const [info, setInfo] = useState<CalcInfo | null>(null);
  const load = useCallback(
    () =>
      fetch(`/api/quotes/${quoteId}/resources/calculator`, { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .then((j: CalcInfo | null) => j && setInfo(j))
        .catch(() => {}),
    [quoteId],
  );
  useEffect(() => {
    void load();
  }, [load, key]);
  return { info, reload: load };
}

const ago = (s: string | null) => {
  if (!s) return '';
  const d = new Date(`${s.replace(' ', 'T')}${/Z|[+-]\d\d:?\d\d$/.test(s) ? '' : 'Z'}`);
  const today = new Date();
  const time = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  if (d.toDateString() === today.toDateString()) return `today ${time}`;
  const y = new Date(today.getTime() - 86400000);
  if (d.toDateString() === y.toDateString()) return `yesterday ${time}`;
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
};
const mins = (sec: number) => (sec < 60 ? `${Math.round(sec)} sec` : `${Math.round(sec / 60)} min`);
const initials = (s: string) =>
  s
    .split(/[\s@.]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('');
const nameOf = (p: Pick<CalcPerson, 'name' | 'email'>) => p.name || p.email;
const first = (p: Pick<CalcPerson, 'name' | 'email'>) => (p.name ? p.name.split(' ')[0] : p.email);

/** A person's return with their numbers (× the cost of Teton), or null when the calculator can't run. */
function returnOf(usage: CalcUsage, p: CalcPerson): number | null {
  if (!usage.draft || !usage.outputs) return null;
  const pg = calcPage(usage.draft, usage.outputs, p.overrides);
  return pg.mine.total / (pg.cost || 1);
}

/** The card's line in the editor's list: "2 opened · 1 changed". */
export function calcCardPills(info: CalcInfo | null): Array<{ text: string; tone: 'gray' | 'orange' }> {
  const u = info?.usage;
  if (!u) return [];
  const opened = u.people.filter((p) => p.opens > 0 || p.changedAt).length;
  const changed = u.people.filter((p) => p.changedAt).length;
  return [opened ? { text: `${opened} opened`, tone: 'gray' as const } : { text: 'Not opened yet', tone: 'gray' as const }, ...(changed ? [{ text: `${changed} changed`, tone: 'orange' as const }] : [])];
}

const sec = 'mt-3.5 rounded-[15px] border border-[#E8E4DC] bg-white px-[18px] py-4';
const h = 'mb-1 text-[10.5px] font-extrabold uppercase tracking-[1.6px] text-[#8A919C]';
const pill = 'inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-bold whitespace-nowrap';
const TONE = { gray: 'bg-[#F1EFEA] text-[#5A616C]', green: 'bg-[#E3F4EA] text-[#22764A]', orange: 'bg-[#FFF4DE] text-[#8A5300]', violet: 'bg-[#F0ECFF] text-[#4B32B8]' };

function Sw({ on, onChange, label, disabled }: { on: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={() => onChange(!on)} className={`relative flex-none w-[34px] h-5 rounded-full transition-colors duration-200 disabled:opacity-50 ${on ? 'bg-[#3F8CEA]' : 'bg-[#D5D9DE]'}`}>
      <span className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform duration-200 motion-reduce:transition-none ${on ? 'translate-x-[14px]' : ''}`} />
    </button>
  );
}

/** Settings: the lock and notifications. */
export function CalcSettingsBox({ r, info, edit, versionNo, onCalc }: { r: Resource; info: CalcInfo | null; edit: boolean; versionNo: number | null; onCalc: (c: { lockPerf?: boolean; notify?: boolean; comms?: string[]; commsLine?: boolean; prodOut?: Array<'ecall' | 'commonArea'>; prodSwitch?: boolean }) => void }) {
  const c = r.calc ?? { lockPerf: false, notify: true };
  const u = info?.usage;
  const caseName = u?.outputs ? calcPage(u.draft!, u.outputs, {}).caseName : null;
  const perfNames = PERF_KEYS.map((k) => CALC_INPUTS[k].label.toLowerCase()).join(', ');
  const row = 'flex items-center gap-3 py-2.5 border-t border-[#F0EDE7]';
  return (
    <div className={sec}>
      <p className={h}>Calculator</p>
      <p className="text-[12px] text-[#6B7380] mb-2 leading-snug">
        {u?.unavailable ? (
          <span className="text-[#A3650B] font-semibold">{u.unavailable}</span>
        ) : (
          <>
            Starts from the shared proposal{versionNo ? ` (v${versionNo})` : ''}, Teton’s <b className="text-[#1B2430]">{caseName ?? 'selected'}</b> case. Their changes never alter the proposal.
          </>
        )}
      </p>
      <CalcCommsPicker
        all={info?.communities ?? []}
        products={info?.products}
        value={{ comms: c.comms?.length ? c.comms : null, line: c.commsLine !== false, out: c.prodOut ?? [], prodSwitch: c.prodSwitch !== false }}
        disabled={!edit}
        onChange={(v) => onCalc({ comms: v.comms ?? [], commsLine: v.line, prodOut: v.out ?? [], prodSwitch: v.prodSwitch !== false })}
        hint="Separate from the proposal’s choice: changing one never changes the other. Values and Teton’s cost cover these communities only. Numbers people already changed stay as they are; only the starting numbers move."
      />
      <div className={row}>
        <div className="flex-1 min-w-0">
          <b className="block text-[13px] font-semibold">Prospect can change Teton Performance numbers</b>
          <span className="text-[12px] text-[#6B7380] leading-snug">
            {perfNames.charAt(0).toUpperCase() + perfNames.slice(1)}. Off locks them at your {caseName ?? 'selected'} case and puts back anything already changed.
          </span>
        </div>
        <Sw on={!c.lockPerf} disabled={!edit} onChange={(v) => onCalc({ lockPerf: !v })} label="Prospect can change Teton Performance numbers" />
      </div>
      <div className={row}>
        <div className="flex-1 min-w-0">
          <b className="block text-[13px] font-semibold">Notify me when someone changes numbers</b>
          <span className="text-[12px] text-[#6B7380] leading-snug">One notification per visit, not per change</span>
        </div>
        <Sw on={c.notify} disabled={!edit} onChange={(v) => onCalc({ notify: v })} label="Notify me when someone changes numbers" />
      </div>
    </div>
  );
}

/** Settings: who's used it. `linkPeople` is everyone on the link (some may not have opened it). */
export function CalcWhoUsed({ info, linkPeople, onSee }: { info: CalcInfo | null; linkPeople: Array<{ email: string; name: string | null; emailedAt: string | null }>; onSee: (email: string) => void }) {
  const money = useMoney();
  const u = info?.usage;
  const [open, setOpen] = useState<string | null>(null);
  const rows = useMemo(() => {
    if (!u) return [];
    const seen = new Set(u.people.map((p) => p.email));
    const waiting: CalcPerson[] = linkPeople.filter((p) => !seen.has(p.email)).map((p) => ({ email: p.email, name: p.name, overrides: {}, changedAt: null, opens: 0, time: 0, firstAt: null, lastAt: null, downloadedAt: null }));
    return [...u.people, ...waiting];
  }, [u, linkPeople]);
  if (!u) return null;
  const base = u.draft && u.outputs ? calcPage(u.draft, u.outputs, {}) : null;
  const opened = u.people.filter((p) => p.opens > 0 || p.changedAt);
  const changed = u.people.filter((p) => p.changedAt);
  const returns = changed.map((p) => returnOf(u, p)).filter((x): x is number => x != null);
  const tetonX = base ? base.base.total / (base.cost || 1) : null;
  return (
    <div className={`${sec} pb-1.5`}>
      <p className={h}>Who’s used it</p>
      <div className="flex gap-2 flex-wrap mt-1 mb-1.5">
        <span className={`${pill} ${TONE.gray}`}>{rows.length} on the link</span>
        <span className={`${pill} ${TONE.green}`}>{opened.length} opened</span>
        <span className={`${pill} ${TONE.orange}`}>{changed.length} changed numbers</span>
        {tetonX != null && <span className={`${pill} ${TONE.violet}`}>{returns.length ? `Lowest return ${times(Math.min(...returns))} · ` : ''}Teton {times(tetonX)}</span>}
      </div>
      {!rows.length && <p className="text-[12.5px] text-[#6B7380] py-2">No one is on the link yet.</p>}
      {rows.map((p, i) => {
        const keys = base ? changedKeys(base.baseValues, p.overrides) : [];
        const prods = u.draft ? prodChanges(u.draft, p.overrides) : [];
        const nc = keys.length + prods.length;
        const x = nc ? returnOf(u, p) : null;
        const isOpen = open === p.email;
        const tint = ['bg-[#EDE7FF] text-[#5B3FD0]', 'bg-[#E3F4EA] text-[#22764A]', 'bg-[#FFF1E2] text-[#A3570B]'][i % 3];
        const status = nc ? null : p.opens > 0 ? 'Looked, no changes' : 'Hasn’t opened it';
        return (
          <div key={p.email} className="border-t border-[#F0EDE7]">
            <button type="button" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : p.email)} className="w-full flex items-center gap-2.5 py-2.5 text-left">
              <span className={`w-7 h-7 rounded-full grid place-items-center text-[11px] font-bold flex-none ${tint}`} aria-hidden="true">
                {initials(nameOf(p))}
              </span>
              <span className="flex-1 min-w-0">
                <b className="text-[13px]">{nameOf(p)}</b>{' '}
                {nc ? (
                  <>
                    <span className={`${pill} ${TONE.orange} ml-1`}>{nc} changed</span> {x != null && <span className={`${pill} ${TONE.violet}`}>{times(x)}</span>}
                  </>
                ) : (
                  <span className={`${pill} ${TONE.gray} ml-1`}>{status}</span>
                )}
                <small className="block text-[11.5px] text-[#8A919C] mt-px">
                  {p.lastAt ? `Last used ${ago(p.lastAt)} · ${p.opens} visit${p.opens === 1 ? '' : 's'}${p.time ? ` · ${mins(p.time)}` : ''}${p.downloadedAt ? ` · Downloaded PDF ${ago(p.downloadedAt)}` : ''}` : 'On the link'}
                  {p.addedBy ? ` · Added by ${p.addedBy.split(/\s+/)[0]}${p.startFrom === 'copy' ? `, started from ${p.addedBy.split(/\s+/)[0]}’s numbers` : ''}` : ''}
                </small>
              </span>
              <span className={`text-[10px] text-[#8A919C] transition-transform duration-300 motion-reduce:transition-none ${isOpen ? 'rotate-90' : ''}`} aria-hidden="true">
                ▶
              </span>
            </button>
            <Collapse open={isOpen}>
              <div className="pb-3 pl-[38px]">
                {nc && base ? (
                  <>
                    <div className="flex flex-wrap gap-1.5 mb-2">
                      {prods.map((x) => (
                        <span key={x.id} className="text-[11.5px] bg-[#F7F5F0] rounded-[7px] px-2 py-0.5">
                          {base.products.names[x.id]} <s className="text-[#A3A9B2]">{x.out ? 'in' : 'out'}</s> → <b>{x.out ? 'left out' : 'added'}</b>
                        </span>
                      ))}
                      {keys.map((k) => (
                        <span key={k} className="text-[11.5px] bg-[#F7F5F0] rounded-[7px] px-2 py-0.5">
                          {CALC_INPUTS[k].label} <s className="text-[#A3A9B2]">{fmtValue(k, base.baseValues[k], money)}</s> → <b>{fmtValue(k, p.overrides[k]!, money)}</b>
                        </span>
                      ))}
                    </div>
                    <button type="button" onClick={() => onSee(p.email)} className="h-7 px-2.5 rounded-lg border border-[#D2D6DC] bg-white text-[12px] font-semibold hover:bg-[#FAF8F4]">
                      See {first(p)}’s numbers →
                    </button>
                  </>
                ) : (
                  <p className="text-[12px] text-[#6B7380]">{p.opens ? 'Opened it and didn’t change anything.' : 'Nothing yet.'}</p>
                )}
              </div>
            </Collapse>
          </div>
        );
      })}
    </div>
  );
}

/** The Page tab: the page as a person sees it (or Teton's case), read only. */
export function RepCalcPage({ r, info, person, setPerson, quoteId, edit, go = 0 }: { r: Resource; info: CalcInfo | null; person: string | null; setPerson: (email: string | null) => void; quoteId: number; edit: boolean; /** Bumped to show the walkthrough's button (from the room editor): scrolled to and glowing for a few seconds. */ go?: number }) {
  useTrack('roi');
  const notes = useRepCalcNotes(quoteId);
  const slots = useMemo(() => repSlots(notes, edit), [notes, edit]);
  const u = info?.usage;
  const ready = !!u?.draft && !!u.outputs;
  useEffect(() => {
    if (!go || !ready) return;
    const el = document.querySelector<HTMLElement>('[data-calc-whole]');
    if (!el) return;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollIntoView({ block: 'center', behavior: still ? 'auto' : 'smooth' });
    el.classList.add('calc-add-glow');
    const t = setTimeout(() => el.classList.remove('calc-add-glow'), 3000);
    return () => (clearTimeout(t), el.classList.remove('calc-add-glow'));
  }, [go, ready]);
  if (!u) return <p className="mt-6 text-[13px] text-[#6B7380]">Loading…</p>;
  if (!u.draft || !u.outputs) return <p className="mt-6 rounded-xl border border-[#F2D29B] bg-[#FFF8EC] px-4 py-3 text-[13px] text-[#7A4A00]">{u.unavailable}</p>;
  const tried = u.people.filter((p) => p.opens > 0 || p.changedAt);
  const p = person ? u.people.find((x) => x.email === person) ?? null : null;
  const base = calcPage(u.draft, u.outputs, {});
  const n = (x: CalcPerson) => changeCount(u.draft!, x.overrides);
  return (
    <div className="mt-4">
      <div className="flex items-center gap-2.5 flex-wrap bg-[#2B2F36] text-white rounded-[10px] px-3 py-2 text-[12px] mb-3">
        <span>
          👁 Viewing <b>{p ? `${nameOf(p)}’s` : `Teton’s ${base.caseName} case`}</b>
          {p ? ` numbers · read only${p.changedAt ? ` · last changed ${ago(p.changedAt)}` : ''}` : ' · what a first-time visitor sees'}
        </span>
        <span className="flex-1" />
        <select aria-label="Whose numbers" value={p?.email ?? ''} onChange={(e) => setPerson(e.target.value || null)} className="text-[12px] text-[#1B2430] rounded-[7px] px-1.5 py-1 max-w-full">
          {tried.map((x) => (
            <option key={x.email} value={x.email}>
              {nameOf(x)} · {n(x) ? `${n(x)} changed` : 'no changes'}
            </option>
          ))}
          <option value="">Teton’s case</option>
        </select>
      </div>
      <div className="rounded-2xl border border-[#E8E4DC] overflow-hidden">
        <RoiCalcPage draft={u.draft} outputs={u.outputs} overrides={p?.overrides ?? {}} lockPerf={u.lockPerf} title={r.title} whose={p ? nameOf(p) : null} embedded notes={slots} />
      </div>
      {notes.ui}
    </div>
  );
}
