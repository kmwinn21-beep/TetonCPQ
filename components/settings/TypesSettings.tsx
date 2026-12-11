'use client';

/**
 * Settings → Types: the lists the whole team picks from. Left, every list grouped by where it's used; right, the
 * chosen list: drag (or ⋯ Move) to reorder, the Active switch, ⋯ Edit / Merge into… / Retire, and the options reps
 * made on deals without saving them. Editing slides in a drawer whose fields depend on the list.
 */
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { SegGroup } from '@/components/form/SegGroup';
import { SwitchButton } from '@/components/quote/sections';
import { ImpactIconSvg } from '@/components/proposal/Impacts';
import { setTypes as setClientTypes } from '@/lib/types/client';
import { ARCHIVE_COUNTS, ARCHIVE_COUNT_LABEL, COLORS, COLOR_KEYS, DEPT_ICONS, descMax, GROUP_ORDER, LISTS, MAX_NAME, type ArchiveCount, type ListDef, type ListKey, type OptionMeta, type TypeOption, type TypesSnapshot } from '@/lib/types/lists';
import { MARKETS } from '@/lib/pricing/markets';
import { STAGES } from '@/lib/quote/implementationPlan';

type Usage = { counts: Record<string, number>; madeOnDeals: Array<{ name: string; deals: Array<{ id: number; name: string }> }> };
type MergeFrom = { key?: string; name?: string; label: string; count: number };

const COUNT_TONE: Record<ArchiveCount, string> = { won: 'bg-[#E6F5EC] text-[#1E7A4C]', lost: 'bg-[#FDECE7] text-[#B3402A]', no_decision: 'bg-[#FDF3DF] text-[#8A5A0E]', not_counted: 'bg-[#ECEEF1] text-[#4A5563]' };
const usedWord = (l: ListKey) => (l === 'personas' ? 'template' : 'deal');
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;

async function api(path: string, method: string, body?: unknown) {
  const r = await fetch(path, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error ?? 'Something went wrong');
  return j;
}

/** Dialog/drawer that animates out before it unmounts, keeping its last content while it leaves. */
function useLeaving<T>(value: T | null, ms = 200): [T | null, boolean] {
  const [shown, setShown] = useState<T | null>(value);
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    if (value) {
      setShown(value);
      setLeaving(false);
      return;
    }
    if (!shown) return;
    setLeaving(true);
    const t = window.setTimeout(() => {
      setShown(null);
      setLeaving(false);
    }, ms);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  return [shown, leaving];
}

/* ---------- small parts ---------- */

function Mark({ o, list }: { o: { meta: OptionMeta; name: string }; list: ListKey }) {
  if (list === 'departments') {
    const [ink, tint] = COLORS[o.meta.color ?? 'slate'];
    return (
      <span className="grid place-items-center w-7 h-7 flex-shrink-0 rounded-[8px] [&>svg]:w-4 [&>svg]:h-4" style={{ color: ink, background: tint }}>
        <ImpactIconSvg icon={o.meta.icon ?? 'star'} />
      </span>
    );
  }
  if (list === 'roiTypes' || list === 'stakeholderTypes') {
    const [ink] = COLORS[o.meta.color ?? 'slate'];
    return <span className="w-3 h-3 flex-shrink-0 rounded-full" style={{ background: ink }} aria-hidden="true" />;
  }
  if (list === 'areaKinds') return <span className="grid place-items-center min-w-[38px] h-6 px-1 flex-shrink-0 rounded-[6px] bg-teton-ink text-white text-[10px] font-bold tracking-wide">{o.meta.abbr ?? '—'}</span>;
  return null;
}

const Pill = ({ children, className = 'bg-[#EFEDE8] text-[#4E5562]' }: { children: React.ReactNode; className?: string }) => (
  <span className={`inline-flex items-center rounded-[6px] px-1.5 py-[1px] text-[11px] font-semibold whitespace-nowrap ${className}`}>{children}</span>
);

/** What a row shows beside its name: the list's own details. */
function Details({ o, list }: { o: TypeOption; list: ListKey }) {
  const m = o.meta;
  const bits: React.ReactNode[] = [];
  switch (list) {
    case 'departments':
      if (m.shownIn?.assumptions) bits.push(<Pill key="a">ROI Setup</Pill>);
      if (m.shownIn?.businessCase) bits.push(<Pill key="b">Business case</Pill>);
      if (!m.shownIn?.assumptions && !m.shownIn?.businessCase) bits.push(<Pill key="n" className="bg-white border border-dashed border-[#C9C3B8] text-[#8A919C]">Not shown</Pill>);
      break;
    case 'careSettings':
      bits.push(o.builtin ? <Pill key="s">Standard · sets pricing</Pill> : <Pill key="c">Custom · counts as assisted living</Pill>);
      break;
    case 'areaKinds':
      bits.push(<Pill key="p">{plural(m.pendants ?? 1, 'pendant')} each</Pill>);
      break;
    case 'roles': {
      if (m.defaultOn) bits.push(<Pill key="d" className="bg-[#E8F2FD] text-[#2F74C0]">Default</Pill>);
      const h = Object.values(m.hours ?? {});
      if (h.length) bits.push(<Pill key="h">{h.reduce((a, b) => a + b, 0)} h over {plural(h.length, 'stage')}</Pill>);
      break;
    }
    case 'geographies': {
      const mk = MARKETS.find((x) => x.code === m.market);
      bits.push(<Pill key="m">{mk ? `Prices: ${mk.name} (${mk.currency})` : 'No price book market'}</Pill>);
      break;
    }
    case 'archiveReasons':
      if (m.countsAs) bits.push(<Pill key="c" className={COUNT_TONE[m.countsAs]}>Counts as {ARCHIVE_COUNT_LABEL[m.countsAs].toLowerCase()}</Pill>);
      break;
  }
  if (list === 'roles') bits.push(<span key="desc" className={`basis-full line-clamp-1 text-[12px] text-teton-ui-gray ${m.description ? '' : 'italic'}`}>{m.description || 'No description yet'}</span>);
  else if (m.description && list !== 'departments') bits.push(<span key="desc" className="text-[12px] text-teton-ui-gray">{m.description}</span>);
  return bits.length ? <span className="flex flex-wrap items-center gap-1">{bits}</span> : null;
}

function Menu({ items }: { items: Array<{ label: string; onClick: () => void; danger?: boolean; disabled?: boolean } | null> }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    const key = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', down);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('pointerdown', down);
      document.removeEventListener('keydown', key);
    };
  }, [open]);
  return (
    <div className="relative" ref={ref}>
      <button type="button" className="grid place-items-center w-9 h-9 rounded-lg text-teton-ui-gray hover:bg-[#F1EEE8] hover:text-teton-ink" aria-label="More" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
        <svg viewBox="0 0 20 20" className="w-4 h-4" fill="currentColor" aria-hidden="true"><circle cx="4" cy="10" r="1.6" /><circle cx="10" cy="10" r="1.6" /><circle cx="16" cy="10" r="1.6" /></svg>
      </button>
      {open && (
        <div role="menu" className="roi-pop-in absolute right-0 top-[calc(100%+4px)] z-30 min-w-[180px] rounded-[12px] border border-[#ECE8DF] bg-white p-1.5 shadow-[0_12px_32px_rgba(0,0,0,.16)]">
          {items.filter(Boolean).map((it) => (
            <button
              key={it!.label}
              type="button"
              role="menuitem"
              disabled={it!.disabled}
              className={`flex w-full items-center rounded-[8px] px-2.5 min-h-[38px] text-left text-[13px] hover:bg-[#F6F4EF] disabled:opacity-40 disabled:hover:bg-transparent ${it!.danger ? 'text-[#B3402A]' : ''}`}
              onClick={() => {
                setOpen(false);
                it!.onClick();
              }}
            >
              {it!.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function Dialog({ title, children, footer, leaving, onClose }: { title: string; children: React.ReactNode; footer: React.ReactNode; leaving: boolean; onClose: () => void }) {
  const id = useId();
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-[80] grid place-items-end sm:place-items-center sm:p-4" role="dialog" aria-modal="true" aria-labelledby={id}>
      <div className={`absolute inset-0 bg-[#1C1F24]/30 transition-opacity duration-200 motion-reduce:transition-none ${leaving ? 'opacity-0' : 'opacity-100 animate-[fadeIn_.2s_ease-out]'}`} onClick={onClose} />
      <div className={`relative w-full sm:max-w-[460px] max-h-[90dvh] overflow-y-auto rounded-t-[16px] sm:rounded-[16px] bg-white shadow-xl px-5 py-4 transition-[opacity,transform] duration-200 motion-reduce:transition-none ${leaving ? 'opacity-0 translate-y-2 sm:translate-y-0 sm:scale-[.97]' : 'animate-[fadeScale_.2s_ease-out]'}`}>
        <h3 id={id} className="text-[17px] font-bold">{title}</h3>
        {children}
        <div className="flex justify-end gap-2 mt-4">{footer}</div>
      </div>
    </div>
  );
}

/* ---------- edit drawer ---------- */

type Editing = { list: ListDef; option: TypeOption | null };

function EditDrawer({ editing, leaving, usage, onClose, onSaved, onRetire }: { editing: Editing; leaving: boolean; usage: number; onClose: () => void; onSaved: (t: TypesSnapshot) => void; onRetire: (o: TypeOption) => void }) {
  const { list, option } = editing;
  const isNew = !option;
  const [name, setName] = useState(option?.name ?? '');
  const [meta, setMeta] = useState<OptionMeta>(() =>
    option
      ? structuredClone(option.meta)
      : list.key === 'departments'
        ? { color: 'blue', icon: 'star', shownIn: { assumptions: true, businessCase: true } }
        : list.key === 'roiTypes' || list.key === 'stakeholderTypes'
          ? { color: 'slate' }
          : list.key === 'archiveReasons'
            ? { countsAs: 'not_counted' }
            : list.key === 'areaKinds'
              ? { abbr: '', pendants: 1 }
              : list.key === 'roles'
                ? { defaultOn: false, hours: {} }
                : {},
  );
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const has = (f: ListDef['fields'][number]) => list.fields.includes(f);
  const set = (p: Partial<OptionMeta>) => setMeta((m) => ({ ...m, ...p }));
  const nameLocked = !!(list.fixedNames && option?.builtin);
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === 'Escape' && !busy && onClose();
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [busy, onClose]);
  const save = async () => {
    setBusy(true);
    setErr(null);
    try {
      const j = isNew
        ? await api('/api/types', 'POST', { list: list.key, name, meta: list.key === 'areaKinds' && !meta.abbr ? { ...meta, abbr: name.slice(0, 3) } : meta })
        : await api('/api/types', 'PATCH', { list: list.key, key: option.key, ...(nameLocked ? {} : { name }), meta });
      onSaved(j.types);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not save');
      setBusy(false);
    }
  };
  const lbl = 'block text-[12.5px] font-semibold text-teton-ink mb-1.5';
  const hint = 'block mt-1 text-[12px] text-[#8A919C]';
  return (
    <div className="fixed inset-0 z-[70] flex justify-end">
      <div className={`absolute inset-0 bg-[#1C1F24]/25 transition-opacity duration-200 motion-reduce:transition-none ${leaving ? 'opacity-0' : 'opacity-100 animate-[fadeIn_.2s_ease-out]'}`} onClick={() => !busy && onClose()} />
      <aside role="dialog" aria-modal="true" aria-label={isNew ? `Add ${list.noun}` : `Edit ${list.noun}`} className={`relative flex flex-col w-full sm:w-[420px] h-full bg-white shadow-2xl ${leaving ? 'drawer-out' : 'drawer-in'}`}>
        <div className="flex items-center justify-between px-5 h-14 border-b border-[#ECE8DF] flex-shrink-0">
          <h2 className="text-[16px] font-bold">{isNew ? `Add ${list.noun}` : `Edit ${list.noun}`}</h2>
          <button type="button" className="grid place-items-center w-9 h-9 rounded-lg text-teton-ui-gray hover:bg-[#F1EEE8]" aria-label="Close" onClick={onClose}>
            ×
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
          <div>
            <label className={lbl} htmlFor="type-name">Name</label>
            <input id="type-name" autoFocus={isNew} className="input-field" maxLength={MAX_NAME} value={name} disabled={nameLocked} onChange={(e) => setName(e.target.value)} />
            <span className={hint}>
              {nameLocked
                ? 'The standard care settings set pricing, so their names stay as they are.'
                : isNew
                  ? 'It joins every picker for this list right away.'
                  : `Renaming updates ${usage ? `the ${plural(usage, usedWord(list.key))} that use${usage === 1 ? 's' : ''} it` : 'every deal that uses it'}. Saved proposal versions keep the old name.`}
            </span>
          </div>
          {has('description') && (
            <div>
              <label className={lbl} htmlFor="type-desc">
                {list.key === 'roles' ? 'Description' : 'Short description'} <span className="font-normal text-[#8A919C]">(optional)</span>
              </label>
              <textarea
                id="type-desc"
                className={`input-field ${list.key === 'roles' ? 'min-h-[112px] leading-relaxed' : 'min-h-[64px]'}`}
                maxLength={descMax(list.key)}
                placeholder={list.key === 'roles' ? 'What this role does during implementation' : undefined}
                value={meta.description ?? ''}
                onChange={(e) => set({ description: e.target.value })}
              />
              <span className={hint}>
                {list.key === 'roles'
                  ? `Filled in whenever the role is added to a deal; reps can change it there. ${(meta.description ?? '').length} / ${descMax(list.key)}`
                  : 'Shown under the name in the pickers.'}
              </span>
            </div>
          )}
          {has('color') && (
            <fieldset>
              <legend className={lbl}>Colour</legend>
              <div className="flex flex-wrap gap-2">
                {COLOR_KEYS.map((c) => (
                  <button key={c} type="button" aria-label={c} aria-pressed={meta.color === c} className={`w-8 h-8 rounded-[8px] transition-shadow duration-150 ${meta.color === c ? 'ring-2 ring-offset-2 ring-teton-ink' : ''}`} style={{ background: COLORS[c][0] }} onClick={() => set({ color: c })} />
                ))}
              </div>
            </fieldset>
          )}
          {has('icon') && (
            <fieldset>
              <legend className={lbl}>Icon</legend>
              <div className="flex flex-wrap gap-1.5">
                {DEPT_ICONS.map((i) => (
                  <button key={i} type="button" aria-label={i} aria-pressed={meta.icon === i} className={`grid place-items-center w-9 h-9 rounded-[8px] border [&>svg]:w-4 [&>svg]:h-4 transition-colors duration-150 ${meta.icon === i ? 'border-teton-ink bg-[#F6F4EF]' : 'border-[#ECE8DF] hover:bg-[#FBFAF7]'}`} onClick={() => set({ icon: i })}>
                    <ImpactIconSvg icon={i} />
                  </button>
                ))}
              </div>
            </fieldset>
          )}
          {has('shownIn') && (
            <fieldset>
              <legend className={lbl}>Shown in</legend>
              {(
                [
                  ['assumptions', 'ROI Setup', 'Departments impacted on each ROI component'],
                  ['businessCase', 'Business case', 'impact chips on “What the program returns”'],
                ] as const
              ).map(([k, t, s]) => (
                <label key={k} className="flex items-start gap-2.5 py-1.5 cursor-pointer">
                  <input type="checkbox" className="mt-0.5 w-4 h-4 accent-[#2F62C8]" checked={!!meta.shownIn?.[k]} onChange={(e) => set({ shownIn: { assumptions: !!meta.shownIn?.assumptions, businessCase: !!meta.shownIn?.businessCase, [k]: e.target.checked } })} />
                  <span className="text-[13px]">
                    <b>{t}</b> · {s}
                  </span>
                </label>
              ))}
            </fieldset>
          )}
          {has('countsAs') && (
            <fieldset>
              <legend className={lbl}>Counts as</legend>
              <SegGroup label="Counts as" thumbClass="bg-white" className="grid grid-cols-2 sm:grid-cols-4 gap-1 rounded-xl bg-[#F1EEE8] p-1">
                {ARCHIVE_COUNTS.map((c) => (
                  <button key={c} type="button" role="radio" aria-checked={meta.countsAs === c} className={`min-h-[36px] rounded-lg text-[12.5px] font-semibold transition-colors duration-200 ${meta.countsAs === c ? 'text-teton-ink' : 'text-teton-ui-gray'}`} onClick={() => set({ countsAs: c })}>
                    {ARCHIVE_COUNT_LABEL[c]}
                  </button>
                ))}
              </SegGroup>
              <span className={hint}>How win/loss reporting groups deals archived for this reason.</span>
            </fieldset>
          )}
          {(has('abbr') || has('pendants')) && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={lbl} htmlFor="type-abbr">Marker</label>
                <input id="type-abbr" className="input-field uppercase" maxLength={3} placeholder={name.slice(0, 3).toUpperCase()} value={meta.abbr ?? ''} onChange={(e) => set({ abbr: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '') })} />
                <span className={hint}>Up to 3 letters on the floor plans.</span>
              </div>
              <div>
                <label className={lbl} htmlFor="type-pend">Pendants</label>
                <input id="type-pend" type="number" inputMode="numeric" min={0} max={20} className="input-field" value={meta.pendants ?? 1} onChange={(e) => set({ pendants: Math.max(0, Math.min(20, Number(e.target.value) || 0)) })} />
                <span className={hint}>Each new area of this kind starts with these.</span>
              </div>
            </div>
          )}
          {has('defaultOn') && (
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className={lbl}>Default on new deals</span>
                <span className="block text-[12px] text-[#8A919C] -mt-1">Added to resource allocation, with its description and hours, when a deal is created or a deal’s Default roles button is clicked.</span>
              </div>
              <span className="flex shrink-0 items-center gap-2 pt-0.5">
                <span className={`text-[12.5px] font-semibold ${meta.defaultOn ? 'text-teton-ink' : 'text-[#8A919C]'}`} aria-hidden="true">
                  {meta.defaultOn ? 'On' : 'Off'}
                </span>
                <SwitchButton lg label="Default on new deals" on={!!meta.defaultOn} onChange={(v) => set({ defaultOn: v })} />
              </span>
            </div>
          )}
          {has('hours') && (
            <fieldset>
              <legend className={lbl}>Default hours per stage</legend>
              <div className="rounded-[12px] border border-[#ECE8DF] divide-y divide-[#F0EDE6]">
                {STAGES.map((s) => (
                  <label key={s.key} className="flex items-center justify-between gap-3 px-3 py-2">
                    <span className="text-[13px]">{s.name}</span>
                    <input
                      type="number"
                      inputMode="decimal"
                      min={0}
                      max={999}
                      step={0.5}
                      className="input-field w-24 text-right"
                      aria-label={`${s.name} hours`}
                      value={meta.hours?.[s.key] ?? ''}
                      placeholder="0"
                      onChange={(e) => {
                        const n = Number(e.target.value);
                        const h = { ...(meta.hours ?? {}) };
                        if (n > 0) h[s.key] = n;
                        else delete h[s.key];
                        set({ hours: h });
                      }}
                    />
                  </label>
                ))}
              </div>
              <span className={hint}>What the role starts with when it’s added to a deal. Reps can change them.</span>
            </fieldset>
          )}
          {has('market') && (
            <div>
              <label className={lbl} htmlFor="type-market">Price book market</label>
              <select id="type-market" className="input-field" value={meta.market ?? ''} onChange={(e) => set({ market: e.target.value || undefined })}>
                <option value="">None</option>
                {MARKETS.map((m) => (
                  <option key={m.code} value={m.code}>
                    {m.name} ({m.currency})
                  </option>
                ))}
              </select>
              <span className={hint}>The market’s prices, for reference in the price book.</span>
            </div>
          )}
          {list.key === 'departments' && (
            <div>
              <span className={lbl}>Preview</span>
              <div className="flex flex-wrap items-center gap-2 rounded-[12px] border border-[#ECE8DF] px-3 py-2.5">
                <Pill>{name || 'Name'}</Pill>
                <span className="text-[11px] text-[#8A919C]">deal page</span>
                <span className="inline-flex items-center gap-1 rounded-full px-2 py-[2px] text-[11.5px] font-semibold [&>svg]:w-3.5 [&>svg]:h-3.5" style={{ color: COLORS[meta.color ?? 'slate'][0], background: COLORS[meta.color ?? 'slate'][1] }}>
                  <ImpactIconSvg icon={meta.icon ?? 'star'} />
                  {name || 'Name'}
                </span>
                <span className="text-[11px] text-[#8A919C]">business case</span>
              </div>
            </div>
          )}
          {err && <p className="text-[12.5px] text-[#B3402A]">{err}</p>}
        </div>
        <div className="flex items-center gap-2 px-5 py-3 border-t border-[#ECE8DF] flex-shrink-0 pb-[max(.75rem,env(safe-area-inset-bottom))]">
          {option && option.active && !option.locked && (
            <button type="button" className="btn-secondary text-[#B3402A]" disabled={busy} onClick={() => onRetire(option)}>
              Retire…
            </button>
          )}
          <span className="flex-1" />
          <button type="button" className="btn-secondary" disabled={busy} onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn-primary" disabled={busy || !name.trim()} onClick={save}>
            {busy ? 'Saving…' : 'Save'}
          </button>
        </div>
      </aside>
    </div>
  );
}

/* ---------- the page ---------- */

export function TypesSettings({ initial }: { initial: TypesSnapshot }) {
  const [types, setTypesState] = useState(initial);
  const [listKey, setListKey] = useState<ListKey>('departments');
  const [usage, setUsage] = useState<Partial<Record<ListKey, Usage>>>({});
  const [search, setSearch] = useState('');
  const [showRetired, setShowRetired] = useState(false);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [retiring, setRetiring] = useState<TypeOption | null>(null);
  const [merging, setMerging] = useState<MergeFrom | null>(null);
  const [mergeInto, setMergeInto] = useState<string>('');
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [dragKey, setDragKey] = useState<string | null>(null);
  const [overKey, setOverKey] = useState<string | null>(null);
  const [drawer, drawerLeaving] = useLeaving(editing, 200);
  const [retireDlg, retireLeaving] = useLeaving(retiring, 180);
  const [mergeDlg, mergeLeaving] = useLeaving(merging, 180);

  const list = LISTS.find((l) => l.key === listKey)!;
  const opts = types[listKey];
  const use = usage[listKey];

  const applyTypes = useCallback((t: TypesSnapshot) => {
    setTypesState(t);
    setClientTypes(t);
  }, []);
  const loadUsage = useCallback(async (k: ListKey) => {
    try {
      const j = await api(`/api/types/usage?list=${k}`, 'GET');
      setUsage((u) => ({ ...u, [k]: j }));
    } catch {}
  }, []);
  useEffect(() => {
    for (const l of LISTS) void loadUsage(l.key);
  }, [loadUsage]);
  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(t);
  }, [toast]);
  // The list in the address (?list=), so a link opens it.
  useEffect(() => {
    const k = new URLSearchParams(window.location.search).get('list');
    if (k && LISTS.some((l) => l.key === k)) setListKey(k as ListKey);
  }, []);
  const pick = (k: ListKey) => {
    setListKey(k);
    setSearch('');
    window.history.replaceState(null, '', `?list=${k}`);
  };

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return opts.filter((o) => (showRetired || o.active) && (!q || o.name.toLowerCase().includes(q)));
  }, [opts, search, showRetired]);
  const retiredCount = opts.filter((o) => !o.active).length;

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      setToast(e instanceof Error ? e.message : 'Something went wrong');
    } finally {
      setBusy(false);
    }
  };
  const setActive = (o: TypeOption, active: boolean) =>
    run(async () => {
      applyTypes((await api('/api/types', 'PATCH', { list: listKey, key: o.key, active })).types);
      setToast(active ? `${o.name} is back in the pickers` : `${o.name} retired. Deals that use it keep it.`);
    });
  const reorder = (keys: string[]) =>
    run(async () => {
      applyTypes((await api('/api/types/reorder', 'POST', { list: listKey, keys })).types);
    });
  const move = (o: TypeOption, by: number) => {
    const keys = opts.map((x) => x.key);
    const i = keys.indexOf(o.key);
    const j = i + by;
    if (j < 0 || j >= keys.length) return;
    [keys[i], keys[j]] = [keys[j], keys[i]];
    void reorder(keys);
  };
  const drop = (target: string) => {
    if (!dragKey || dragKey === target) return;
    const keys = opts.map((x) => x.key).filter((k) => k !== dragKey);
    keys.splice(keys.indexOf(target), 0, dragKey);
    void reorder(keys);
  };
  const makePermanent = (name: string) =>
    run(async () => {
      applyTypes((await api('/api/types', 'POST', { list: listKey, name })).types);
      await loadUsage(listKey);
      setToast(`“${name}” is now in everyone’s list`);
    });
  const doMerge = () =>
    run(async () => {
      if (!merging || !mergeInto) return;
      const j = await api('/api/types/merge', 'POST', { list: listKey, from: merging.key ? { key: merging.key } : { name: merging.name }, into: mergeInto });
      applyTypes(j.types);
      setUsage((u) => ({ ...u, [listKey]: j.usage }));
      setToast(`Merged into ${opts.find((o) => o.key === mergeInto)?.name}: ${plural(j.moved, usedWord(listKey))} switched`);
      setMerging(null);
    });
  const openMerge = (from: MergeFrom) => {
    setMergeInto(opts.find((o) => o.active && o.key !== from.key)?.key ?? '');
    setMerging(from);
  };

  const groups = GROUP_ORDER.map((g) => ({ g, lists: LISTS.filter((l) => l.group === g) }));
  const made = listKey === 'personas' ? [] : use?.madeOnDeals ?? [];

  return (
    <div className="pb-24">
      <div className="mb-4">
        <h1 className="text-2xl font-semibold">Types</h1>
        <p className="text-sm text-teton-ui-gray max-w-3xl">Lists the whole team picks from. Changes apply to new picks right away; saved proposal versions keep what they showed. Retired options leave the pickers but stay on the deals that use them.</p>
      </div>

      <div className="grid gap-4 lg:grid-cols-[230px_minmax(0,1fr)] items-start">
        {/* Phones: a select; desktop: the grouped nav. */}
        <label className="lg:hidden block">
          <span className="sr-only">List</span>
          <select className="input-field" value={listKey} onChange={(e) => pick(e.target.value as ListKey)}>
            {groups.map(({ g, lists }) => (
              <optgroup key={g} label={g}>
                {lists.map((l) => (
                  <option key={l.key} value={l.key}>
                    {l.title} ({types[l.key].filter((o) => o.active).length})
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>
        <nav aria-label="Lists" className="hidden lg:block rounded-xl border border-[#E7E2D9] bg-white p-2 sticky top-0">
          {groups.map(({ g, lists }) => (
            <div key={g} className="mb-1">
              <span className="block px-2 pt-2 pb-1 text-[10px] font-bold uppercase tracking-[.12em] text-[#8A919C]">{g}</span>
              {lists.map((l) => {
                const on = l.key === listKey;
                const tidy = l.key !== 'personas' && (usage[l.key]?.madeOnDeals.length ?? 0) > 0;
                return (
                  <button key={l.key} type="button" aria-current={on ? 'page' : undefined} className={`flex w-full items-center gap-2 rounded-lg px-2.5 min-h-[36px] text-left text-[13px] transition-colors duration-150 ${on ? 'bg-[#F1EEE8] font-semibold' : 'hover:bg-[#FBFAF7]'}`} onClick={() => pick(l.key)}>
                    <span className="flex-1 truncate">{l.title}</span>
                    {tidy && <span className="w-1.5 h-1.5 rounded-full bg-[#D9A23A]" title="Options made on deals to review" />}
                    <span className="text-[11.5px] text-[#8A919C] tabular-nums">{types[l.key].filter((o) => o.active).length}</span>
                  </button>
                );
              })}
            </div>
          ))}
        </nav>

        <section className="rounded-xl border border-[#E7E2D9] bg-white min-w-0" aria-labelledby="types-title">
          <div className="flex flex-wrap items-start gap-3 px-4 pt-4 pb-3">
            <div className="flex-1 min-w-[200px]">
              <h2 id="types-title" className="text-[17px] font-bold">{list.title}</h2>
              <p className="text-[13px] text-teton-ui-gray mt-0.5 max-w-2xl">{list.description}</p>
            </div>
            <button type="button" className="btn-primary" onClick={() => setEditing({ list, option: null })}>
              + Add {list.noun}
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-3 px-4 pb-3">
            <input className="input-field flex-1 min-w-[160px]" placeholder={`Search ${list.title.toLowerCase()}`} value={search} onChange={(e) => setSearch(e.target.value)} aria-label={`Search ${list.title}`} />
            <label className="flex items-center gap-2 text-[12.5px] text-teton-ui-gray">
              Show retired{retiredCount ? ` (${retiredCount})` : ''}
              <SwitchButton label="Show retired" on={showRetired} onChange={setShowRetired} />
            </label>
          </div>

          <div className="hidden md:grid grid-cols-[28px_minmax(0,1fr)_120px_56px_40px] gap-3 items-center px-4 py-2 border-y border-[#F0EDE6] text-[10.5px] font-bold uppercase tracking-[.1em] text-[#8A919C]">
            <span />
            <span>Name</span>
            <span>Used on</span>
            <span>Active</span>
            <span />
          </div>
          <ul className="divide-y divide-[#F0EDE6] md:border-t-0 border-t border-[#F0EDE6]">
            {shown.map((o) => {
              const n = use?.counts[o.key] ?? 0;
              const canDrag = !search && showRetired === false;
              return (
                <li
                  key={o.key}
                  draggable={canDrag}
                  onDragStart={(e) => {
                    setDragKey(o.key);
                    e.dataTransfer.effectAllowed = 'move';
                  }}
                  onDragOver={(e) => {
                    if (!dragKey) return;
                    e.preventDefault();
                    setOverKey(o.key);
                  }}
                  onDragLeave={() => setOverKey((k) => (k === o.key ? null : k))}
                  onDrop={(e) => {
                    e.preventDefault();
                    drop(o.key);
                    setDragKey(null);
                    setOverKey(null);
                  }}
                  onDragEnd={() => {
                    setDragKey(null);
                    setOverKey(null);
                  }}
                  className={`grid grid-cols-[28px_minmax(0,1fr)_auto_40px] md:grid-cols-[28px_minmax(0,1fr)_120px_56px_40px] gap-x-3 gap-y-1 items-center px-4 py-2.5 transition-colors duration-150 ${overKey === o.key && dragKey !== o.key ? 'bg-[#F3F7FE]' : ''} ${dragKey === o.key ? 'opacity-50' : ''}`}
                >
                  <span className={`text-[#C9C3B8] select-none ${canDrag ? 'cursor-grab' : 'opacity-40'}`} aria-hidden="true" title={canDrag ? 'Drag to reorder' : undefined}>
                    ⋮⋮
                  </span>
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Mark o={o} list={listKey} />
                    <span className="min-w-0">
                      <span className={`flex flex-wrap items-center gap-1.5 text-[13.5px] font-semibold ${o.active ? '' : 'line-through text-[#8A919C]'}`}>
                        {o.name}
                        {!o.builtin && <Pill className="bg-[#EEECFD] text-[#5B52C9]">Added</Pill>}
                        {o.locked && <Pill className="bg-white border border-[#ECE8DF] text-[#8A919C]">Needed by the app</Pill>}
                      </span>
                      <span className="block mt-0.5">
                        <Details o={o} list={listKey} />
                      </span>
                      {!o.builtin && o.addedBy && <span className="block text-[11.5px] text-[#8A919C] mt-0.5">Added by {o.addedBy}</span>}
                    </span>
                  </span>
                  <span className="text-[12.5px] text-teton-ui-gray whitespace-nowrap row-start-2 col-start-2 md:row-start-auto md:col-start-auto">
                    {use ? (n ? plural(n, usedWord(listKey)) : 'Not used') : '…'}
                    {!o.active && n > 0 && <span className="block text-[11px] text-[#8A919C]">kept on those {usedWord(listKey)}s</span>}
                  </span>
                  <span className="row-start-1 col-start-3 md:row-start-auto md:col-start-auto">
                    <SwitchButton label={`${o.name} active`} on={o.active} disabled={busy || !!o.locked} onChange={(v) => (v ? setActive(o, true) : n ? setRetiring(o) : setActive(o, false))} />
                  </span>
                  <span className="row-start-1 col-start-4 md:row-start-auto md:col-start-auto">
                    <Menu
                      items={[
                        { label: 'Edit', onClick: () => setEditing({ list, option: o }) },
                        !o.locked ? { label: 'Merge into…', onClick: () => openMerge({ key: o.key, label: o.name, count: n }) } : null,
                        { label: 'Move up', onClick: () => move(o, -1), disabled: busy || opts[0]?.key === o.key },
                        { label: 'Move down', onClick: () => move(o, 1), disabled: busy || opts[opts.length - 1]?.key === o.key },
                        o.locked ? null : o.active ? { label: 'Retire…', danger: true, onClick: () => setRetiring(o) } : { label: 'Bring back', onClick: () => setActive(o, true) },
                      ]}
                    />
                  </span>
                </li>
              );
            })}
            {!shown.length && <li className="px-4 py-8 text-center text-[13px] text-teton-ui-gray">{search ? 'Nothing matches.' : 'Nothing here yet.'}</li>}
          </ul>

          {made.length > 0 && (
            <div className="border-t border-[#F0EDE6] px-4 py-4" id="made-on-deals">
              <h3 className="text-[13.5px] font-bold">Made on deals</h3>
              <p className="text-[12.5px] text-teton-ui-gray mt-0.5 mb-3">Options reps kept “just for this deal”. Make one permanent to add it to everyone’s list, or merge it into an existing option to tidy those deals.</p>
              <ul className="space-y-2">
                {made.map((m) => (
                  <li key={m.name} className="flex flex-wrap items-center gap-3 rounded-[12px] border border-dashed border-[#D9CFB8] bg-[#FFFCF5] px-3 py-2.5">
                    <span className="flex-1 min-w-[180px]">
                      <b className="text-[13.5px]">{m.name}</b>
                      <span className="block text-[12px] text-teton-ui-gray">
                        {plural(m.deals.length, 'deal')}: {m.deals.slice(0, 3).map((d) => d.name).join(', ')}
                        {m.deals.length > 3 ? ` and ${m.deals.length - 3} more` : ''}
                      </span>
                    </span>
                    <button type="button" className="btn-secondary" disabled={busy} onClick={() => makePermanent(m.name)}>
                      Make permanent
                    </button>
                    <button type="button" className="btn-secondary" disabled={busy} onClick={() => openMerge({ name: m.name, label: m.name, count: m.deals.length })}>
                      Merge into…
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      </div>

      {drawer && (
        <EditDrawer
          key={`${drawer.list.key}:${drawer.option?.key ?? 'new'}`}
          editing={drawer}
          leaving={drawerLeaving}
          usage={drawer.option ? use?.counts[drawer.option.key] ?? 0 : 0}
          onClose={() => setEditing(null)}
          onSaved={(t) => {
            applyTypes(t);
            void loadUsage(drawer.list.key);
            setToast(drawer.option ? 'Saved' : `Added to ${drawer.list.title.toLowerCase()}`);
            setEditing(null);
          }}
          onRetire={(o) => {
            setEditing(null);
            setRetiring(o);
          }}
        />
      )}

      {retireDlg && (
        <Dialog
          title={`Retire “${retireDlg.name}”?`}
          leaving={retireLeaving}
          onClose={() => setRetiring(null)}
          footer={
            <>
              <button type="button" className="btn-secondary" onClick={() => setRetiring(null)}>
                Cancel
              </button>
              <button
                type="button"
                className="btn-primary"
                disabled={busy}
                onClick={() => {
                  void setActive(retireDlg, false);
                  setRetiring(null);
                }}
              >
                Retire
              </button>
            </>
          }
        >
          <p className="text-[13px] text-teton-ui-gray mt-1">
            {(() => {
              const n = use?.counts[retireDlg.key] ?? 0;
              return n ? `It’s on ${plural(n, usedWord(listKey))}. Those keep it; nobody can pick it on a new one.` : 'Nobody can pick it on a new deal.';
            })()}{' '}
            You can bring it back from “Show retired”.
          </p>
        </Dialog>
      )}

      {mergeDlg && (
        <Dialog
          title={`Merge “${mergeDlg.label}” into…`}
          leaving={mergeLeaving}
          onClose={() => setMerging(null)}
          footer={
            <>
              <button type="button" className="btn-secondary" onClick={() => setMerging(null)}>
                Cancel
              </button>
              <button type="button" className="btn-primary" disabled={busy || !mergeInto} onClick={doMerge}>
                {busy ? 'Merging…' : 'Merge'}
              </button>
            </>
          }
        >
          <p className="text-[13px] text-teton-ui-gray mt-1 mb-3">
            Every {usedWord(listKey)} using <b>{mergeDlg.label}</b> ({mergeDlg.count}) switches to the option you pick.{mergeDlg.key ? (opts.find((o) => o.key === mergeDlg.key)?.builtin ? ` ${mergeDlg.label} is then retired.` : ` ${mergeDlg.label} is then removed.`) : ''}
          </p>
          <div className="space-y-1.5 max-h-[45dvh] overflow-y-auto" role="radiogroup" aria-label="Merge into">
            {opts
              .filter((o) => o.active && o.key !== mergeDlg.key)
              .map((o) => (
                <label key={o.key} className={`flex items-center gap-3 rounded-[12px] border px-3 min-h-[44px] cursor-pointer transition-colors duration-150 ${mergeInto === o.key ? 'border-[#2F62C8] bg-[#F3F7FE]' : 'border-[#ECE8DF] hover:bg-[#FBFAF7]'}`}>
                  <input type="radio" name="merge-into" className="w-4 h-4 accent-[#2F62C8]" checked={mergeInto === o.key} onChange={() => setMergeInto(o.key)} />
                  <span className="flex-1 text-[13.5px] font-semibold">{o.name}</span>
                  <span className="text-[12px] text-[#8A919C]">{plural(use?.counts[o.key] ?? 0, usedWord(listKey))}</span>
                </label>
              ))}
          </div>
          <p className="text-[12px] text-[#8A919C] mt-3">Saved versions keep “{mergeDlg.label}”; drafts and new versions show the new one.</p>
        </Dialog>
      )}

      {toast && (
        <div role="status" className="fixed bottom-5 left-1/2 -translate-x-1/2 z-[90] max-w-[calc(100vw-32px)] rounded-xl bg-teton-ink text-white text-[13px] px-4 py-2.5 shadow-lg animate-[fadeScale_.2s_ease-out]">
          {toast}
        </div>
      )}
    </div>
  );
}
