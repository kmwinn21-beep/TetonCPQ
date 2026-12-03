'use client';

/**
 * ROI Assumptions tags: "Departments impacted" (multi-select) and "ROI type" (single select) for a benefit group,
 * each with a custom option that asks whether to keep it for this deal only or save it for everyone.
 */
import { useCallback, useContext, useEffect, useId, useRef, useState, useSyncExternalStore } from 'react';
import { useFormContext, useWatch } from 'react-hook-form';
import type { QuoteDraft } from '@/lib/quote/draft';
import {
  ROI_TYPE_HINT,
  STD_DEPARTMENTS,
  STD_ROI_TYPES,
  MAX_NAME,
  cleanTagName,
  findOption,
  roiTagOf,
  roiTypeLook,
  type RoiGroupKey,
  type RoiTag,
  type TagKind,
} from '@/lib/quote/roiTags';
import { ReadOnlyContext } from '@/components/form/fields';

/* ---------- permanent options (shared by every picker on the page) ---------- */

type Saved = { depts: string[]; types: string[] };
let saved: Saved = { depts: [], types: [] };
let loading: Promise<void> | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
function load() {
  loading ??= fetch('/api/roi-tag-options')
    .then((r) => (r.ok ? r.json() : null))
    .then((j: Saved | null) => {
      if (j) {
        saved = { depts: j.depts ?? [], types: j.types ?? [] };
        emit();
      }
    })
    .catch(() => {
      loading = null;
    });
}
function useSavedOptions(): Saved {
  useEffect(load, []);
  return useSyncExternalStore(subscribe, () => saved, () => saved);
}
async function savePermanent(kind: TagKind, name: string): Promise<string> {
  const r = await fetch('/api/roi-tag-options', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind, name }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error ?? 'Could not save the option');
  if (j.options) {
    saved = j.options;
    emit();
  }
  return String(j.name ?? name);
}

/* ---------- read-only tags (group headers) ---------- */

const isStdDept = (d: string) => (STD_DEPARTMENTS as readonly string[]).includes(d);

export function DeptChip({ name }: { name: string }) {
  return (
    <span className={`inline-flex items-center rounded-[6px] px-1.5 py-[1px] text-[11px] font-semibold text-[#4E5562] ${isStdDept(name) ? 'bg-[#EFEDE8]' : 'border border-dashed border-[#B9B2A5] bg-white'}`}>{name}</span>
  );
}
export function TypeTag({ type }: { type: string | null }) {
  if (!type) return <span className="inline-flex items-center rounded-[6px] border border-dashed border-[#C9C3B8] px-1.5 py-[1px] text-[11px] font-semibold text-[#8A919C]">ROI type: not set</span>;
  const l = roiTypeLook(type);
  return (
    <span className="inline-flex items-center rounded-[6px] px-1.5 py-[1px] text-[11px] font-bold" style={{ color: l.ink, background: l.tint }}>
      {type}
    </span>
  );
}
export function TagSummary({ tag }: { tag: RoiTag }) {
  return (
    <span className="flex flex-wrap items-center gap-1">
      {tag.depts.map((d) => (
        <DeptChip key={d} name={d} />
      ))}
      <TypeTag type={tag.type} />
    </span>
  );
}

/** A group's tags as they stand on the deal (or the suggested ones). */
export function useRoiTag(key: RoiGroupKey): RoiTag {
  const { control } = useFormContext<QuoteDraft>();
  const tags = useWatch({ control, name: 'roiTags' }) as QuoteDraft['roiTags'];
  return roiTagOf(tags, key);
}

/* ---------- popover menu ---------- */

function usePopover() {
  const [open, setOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const close = useCallback(() => {
    setLeaving(true);
    window.setTimeout(() => {
      setOpen(false);
      setLeaving(false);
    }, 140);
  }, []);
  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node) && !(e.target as Element).closest?.('[data-roi-prompt]')) close();
    };
    const key = (e: KeyboardEvent) => e.key === 'Escape' && !document.querySelector('[data-roi-prompt]') && close();
    document.addEventListener('pointerdown', down);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('pointerdown', down);
      document.removeEventListener('keydown', key);
    };
  }, [open, close]);
  return { open, leaving, ref, toggle: () => (open ? close() : setOpen(true)), close };
}

const menuCls = (leaving: boolean) =>
  `absolute z-40 left-0 right-0 top-[calc(100%+6px)] min-w-[240px] max-h-[min(420px,70dvh)] overflow-y-auto rounded-[12px] border border-[#ECE8DF] bg-white p-1.5 shadow-[0_12px_32px_rgba(0,0,0,.16)] ${leaving ? 'roi-pop-out' : 'roi-pop-in'}`;
const headCls = 'block px-2 pt-2 pb-1 text-[10px] font-bold uppercase tracking-[.12em] text-[#8A919C]';
const rowCls = 'flex w-full items-center gap-2.5 rounded-[8px] px-2 min-h-[40px] text-left text-[13px] hover:bg-[#F6F4EF] focus-visible:bg-[#F6F4EF] focus-visible:outline-none';
const Box = ({ on, round }: { on: boolean; round?: boolean }) => (
  <span className={`grid place-items-center w-[17px] h-[17px] flex-shrink-0 border transition-colors duration-150 ${round ? 'rounded-full' : 'rounded-[4px]'} ${on ? 'border-[#2F62C8] bg-[#2F62C8]' : 'border-[#C9C3B8] bg-white'}`} aria-hidden="true">
    {on && (round ? <span className="w-[7px] h-[7px] rounded-full bg-white" /> : (
      <svg viewBox="0 0 12 12" className="w-2.5 h-2.5" fill="none" stroke="#fff" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round"><path d="M2.5 6.2l2.3 2.3 4.7-5" /></svg>
    ))}
  </span>
);

/** "+ Add a custom …" row, opening a name box. */
function AddRow({ label, onAdd }: { label: string; onAdd: (name: string) => void }) {
  const [typing, setTyping] = useState(false);
  const [name, setName] = useState('');
  const submit = () => {
    const n = cleanTagName(name);
    if (!n) return;
    onAdd(n);
    setName('');
    setTyping(false);
  };
  if (!typing)
    return (
      <button type="button" className={`${rowCls} font-semibold text-[#2F62C8]`} onClick={() => setTyping(true)}>
        + {label}
      </button>
    );
  return (
    <div className="flex gap-2 p-1">
      <input
        autoFocus
        className="input-field flex-1 min-w-0"
        maxLength={MAX_NAME}
        placeholder="Name"
        value={name}
        aria-label={label}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            submit();
          }
          if (e.key === 'Escape') {
            e.stopPropagation();
            setTyping(false);
          }
        }}
      />
      <button type="button" className="btn-primary px-3" disabled={!cleanTagName(name)} onClick={submit}>
        Add
      </button>
    </div>
  );
}

/* ---------- save prompt ---------- */

type Pending = { kind: TagKind; name: string };

function SavePrompt({ pending, onDone, onCancel }: { pending: Pending; onDone: (name: string, permanent: boolean) => void; onCancel: () => void }) {
  const [choice, setChoice] = useState<'deal' | 'permanent'>('deal');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);
  const titleId = useId();
  const what = pending.kind === 'dept' ? 'departments' : 'ROI types';
  const leave = (then: () => void) => {
    setLeaving(true);
    window.setTimeout(then, 180);
  };
  const save = async () => {
    if (choice === 'deal') return leave(() => onDone(pending.name, false));
    setBusy(true);
    setErr(null);
    try {
      const name = await savePermanent(pending.kind, pending.name);
      leave(() => onDone(name, true));
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not save the option');
      setBusy(false);
    }
  };
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === 'Escape' && !busy && leave(onCancel);
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  });
  const opt = (v: 'deal' | 'permanent', title: string, body: string) => (
    <label className={`flex gap-3 rounded-[12px] border px-3.5 py-3 cursor-pointer transition-colors duration-150 ${choice === v ? 'border-[#2F62C8] bg-[#F3F7FE]' : 'border-[#ECE8DF] hover:bg-[#FBFAF7]'}`}>
      <input type="radio" className="sr-only" name={titleId} checked={choice === v} onChange={() => setChoice(v)} />
      <span className="mt-0.5"><Box on={choice === v} round /></span>
      <span>
        <b className="block text-[13.5px]">{title}</b>
        <span className="block text-[12.5px] text-[#6B7380] leading-snug mt-0.5">{body}</span>
      </span>
    </label>
  );
  return (
    <div className="fixed inset-0 z-[80] grid place-items-end sm:place-items-center sm:p-4" role="dialog" aria-modal="true" aria-labelledby={titleId} data-roi-prompt>
      <div className={`absolute inset-0 bg-[#1C1F24]/30 transition-opacity duration-200 motion-reduce:transition-none ${leaving ? 'opacity-0' : 'opacity-100 animate-[fadeIn_.2s_ease-out]'}`} onClick={() => !busy && leave(onCancel)} />
      <div className={`relative w-full sm:max-w-[440px] max-h-[90dvh] overflow-y-auto rounded-t-[16px] sm:rounded-[16px] bg-white shadow-xl px-5 py-4 transition-[opacity,transform] duration-200 motion-reduce:transition-none ${leaving ? 'opacity-0 translate-y-2 sm:translate-y-0 sm:scale-[.97]' : 'animate-[fadeScale_.2s_ease-out]'}`}>
        <h3 id={titleId} className="text-[17px] font-bold">Save “{pending.name}”</h3>
        <p className="text-[13px] text-[#6B7380] mt-1">Add it to everyone’s list of {what}, or keep it on this deal only?</p>
        <div className="space-y-2 mt-3">
          {opt('deal', 'Just this deal', 'It’s added here and stays with this deal. Nobody else sees it in their list.')}
          {opt('permanent', 'Save as a permanent option', 'It joins the list for every deal, under “Added by your team”.')}
        </div>
        {err && <p className="mt-2 text-[12.5px] text-[#B3402A]">{err}</p>}
        <div className="flex justify-end gap-2 mt-4">
          <button type="button" className="btn-secondary" disabled={busy} onClick={() => leave(onCancel)}>
            Cancel
          </button>
          <button type="button" className="btn-primary" disabled={busy} onClick={save}>
            {busy ? 'Saving…' : 'Save'}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ---------- the two fields ---------- */

function useDealCustom() {
  const { control, setValue, getValues } = useFormContext<QuoteDraft>();
  const custom = (useWatch({ control, name: 'roiCustom' }) as QuoteDraft['roiCustom']) ?? { depts: [], types: [] };
  const addDealOption = (kind: TagKind, name: string) => {
    const cur = getValues('roiCustom') ?? { depts: [], types: [] };
    const list = kind === 'dept' ? cur.depts : cur.types;
    if (findOption(name, [list])) return;
    setValue('roiCustom', kind === 'dept' ? { ...cur, depts: [...cur.depts, name] } : { ...cur, types: [...cur.types, name] }, { shouldDirty: true });
  };
  const dropDealOption = (kind: TagKind, name: string) => {
    const cur = getValues('roiCustom') ?? { depts: [], types: [] };
    setValue('roiCustom', kind === 'dept' ? { ...cur, depts: cur.depts.filter((x) => x !== name) } : { ...cur, types: cur.types.filter((x) => x !== name) }, { shouldDirty: true });
  };
  return { custom, addDealOption, dropDealOption };
}

/** A deal-only option can be promoted to everyone's list from the menu. */
function MakePermanent({ kind, name, onDone }: { kind: TagKind; name: string; onDone: (stored: string) => void }) {
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      className="flex-shrink-0 rounded-[6px] px-1.5 py-1 text-[11px] font-semibold text-[#2F62C8] hover:bg-[#EAF1FD] disabled:opacity-50"
      disabled={busy}
      onClick={async (e) => {
        e.stopPropagation();
        setBusy(true);
        try {
          onDone(await savePermanent(kind, name));
        } catch {
          setBusy(false);
        }
      }}
    >
      {busy ? 'Saving…' : 'Make permanent'}
    </button>
  );
}

function DepartmentsField({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const readOnly = useContext(ReadOnlyContext);
  const team = useSavedOptions().depts;
  const { custom, addDealOption, dropDealOption } = useDealCustom();
  const pop = usePopover();
  const [pending, setPending] = useState<Pending | null>(null);
  const labelId = useId();
  const lists = [STD_DEPARTMENTS as readonly string[], team, custom.depts];
  const deal = [...custom.depts, ...value.filter((v) => !findOption(v, lists))];
  const toggle = (d: string) => onChange(value.includes(d) ? value.filter((x) => x !== d) : [...value, d]);
  const row = (d: string, note?: React.ReactNode) => (
    <div key={d} className="flex items-center">
      <button type="button" role="menuitemcheckbox" aria-checked={value.includes(d)} className={rowCls} onClick={() => toggle(d)}>
        <Box on={value.includes(d)} />
        <span className="flex-1 min-w-0 truncate">{d}</span>
      </button>
      {note}
    </div>
  );
  return (
    <div>
      <span id={labelId} className="label">Departments impacted</span>
      <div className="relative" ref={pop.ref}>
        <div
          className={`input-field flex items-center gap-1.5 min-h-[42px] h-auto py-1.5 ${readOnly ? '' : 'cursor-pointer'} ${pop.open ? 'ring-2 ring-[#2F62C8]/25 border-[#2F62C8]' : ''}`}
          onClick={() => !readOnly && pop.toggle()}
        >
          <span className="flex flex-1 flex-wrap gap-1 min-w-0">
            {value.length ? (
              value.map((d) => (
                <span key={d} className={`inline-flex items-center gap-1 rounded-[6px] pl-1.5 pr-1 py-[2px] text-[12px] font-semibold text-[#4E5562] ${isStdDept(d) ? 'bg-[#EFEDE8]' : 'border border-dashed border-[#B9B2A5] bg-white'}`}>
                  {d}
                  {!readOnly && (
                    <button
                      type="button"
                      className="grid place-items-center w-5 h-5 -my-1 rounded text-[#8A919C] hover:text-teton-ink hover:bg-black/5"
                      aria-label={`Remove ${d}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        toggle(d);
                      }}
                    >
                      ×
                    </button>
                  )}
                </span>
              ))
            ) : (
              <span className="text-[13px] text-[#8A919C]">None</span>
            )}
          </span>
          {!readOnly && (
            <button type="button" className="flex-shrink-0 w-6 h-6 grid place-items-center text-[#8A919C]" aria-haspopup="menu" aria-expanded={pop.open} aria-labelledby={labelId} onClick={(e) => { e.stopPropagation(); pop.toggle(); }}>
              <svg viewBox="0 0 12 12" className={`w-3 h-3 transition-transform duration-200 motion-reduce:transition-none ${pop.open ? 'rotate-180' : ''}`} fill="currentColor" aria-hidden="true"><path d="M2 4l4 4 4-4z" /></svg>
            </button>
          )}
        </div>
        {pop.open && (
          <div role="menu" aria-labelledby={labelId} className={menuCls(pop.leaving)}>
            {(STD_DEPARTMENTS as readonly string[]).map((d) => row(d))}
            {team.length > 0 && (
              <>
                <div className="h-px bg-[#F0EDE6] my-1" />
                <span className={headCls}>Added by your team</span>
                {team.map((d) => row(d))}
              </>
            )}
            {deal.length > 0 && (
              <>
                <div className="h-px bg-[#F0EDE6] my-1" />
                <span className={headCls}>This deal only</span>
                {deal.map((d) =>
                  row(
                    d,
                    <MakePermanent
                      kind="dept"
                      name={d}
                      onDone={(stored) => {
                        dropDealOption('dept', d);
                        if (stored !== d) onChange(value.map((x) => (x === d ? stored : x)));
                      }}
                    />,
                  ),
                )}
              </>
            )}
            <div className="h-px bg-[#F0EDE6] my-1" />
            <AddRow
              label="Add a custom department"
              onAdd={(name) => {
                const existing = findOption(name, lists);
                if (existing) {
                  if (!value.includes(existing)) onChange([...value, existing]);
                } else setPending({ kind: 'dept', name });
              }}
            />
          </div>
        )}
      </div>
      <span className="block mt-1 text-[12px] text-[#8A919C]">Who feels this assumption. Pick any number.</span>
      {pending && (
        <SavePrompt
          pending={pending}
          onCancel={() => setPending(null)}
          onDone={(name, permanent) => {
            if (!permanent) addDealOption('dept', name);
            if (!value.includes(name)) onChange([...value, name]);
            setPending(null);
          }}
        />
      )}
    </div>
  );
}

function RoiTypeField({ value, onChange }: { value: string | null; onChange: (v: string | null) => void }) {
  const readOnly = useContext(ReadOnlyContext);
  const team = useSavedOptions().types;
  const { custom, addDealOption, dropDealOption } = useDealCustom();
  const pop = usePopover();
  const [pending, setPending] = useState<Pending | null>(null);
  const labelId = useId();
  const lists = [STD_ROI_TYPES as readonly string[], team, custom.types];
  const deal = [...custom.types, ...(value && !findOption(value, lists) ? [value] : [])];
  const pick = (t: string | null) => {
    onChange(t);
    pop.close();
  };
  const row = (t: string, note?: React.ReactNode) => (
    <div key={t} className="flex items-center">
      <button type="button" role="menuitemradio" aria-checked={value === t} className={`${rowCls} py-1.5`} onClick={() => pick(t)}>
        <Box on={value === t} round />
        <span className="flex-1 min-w-0">
          <TypeTag type={t} />
          {ROI_TYPE_HINT[t] && <span className="block text-[12px] text-[#6B7380] mt-0.5">{ROI_TYPE_HINT[t]}</span>}
        </span>
      </button>
      {note}
    </div>
  );
  return (
    <div>
      <span id={labelId} className="label">ROI type</span>
      <div className="relative" ref={pop.ref}>
        <button
          type="button"
          className={`input-field flex items-center gap-2 min-h-[42px] text-left ${pop.open ? 'ring-2 ring-[#2F62C8]/25 border-[#2F62C8]' : ''}`}
          aria-haspopup="menu"
          aria-expanded={pop.open}
          aria-labelledby={labelId}
          disabled={readOnly}
          onClick={pop.toggle}
        >
          <span className="flex-1 min-w-0">{value ? <TypeTag type={value} /> : <span className="text-[13px] text-[#8A919C]">Not set</span>}</span>
          {!readOnly && <svg viewBox="0 0 12 12" className={`w-3 h-3 flex-shrink-0 text-[#8A919C] transition-transform duration-200 motion-reduce:transition-none ${pop.open ? 'rotate-180' : ''}`} fill="currentColor" aria-hidden="true"><path d="M2 4l4 4 4-4z" /></svg>}
        </button>
        {pop.open && (
          <div role="menu" aria-labelledby={labelId} className={menuCls(pop.leaving)}>
            {(STD_ROI_TYPES as readonly string[]).map((t) => row(t))}
            {team.length > 0 && (
              <>
                <div className="h-px bg-[#F0EDE6] my-1" />
                <span className={headCls}>Added by your team</span>
                {team.map((t) => row(t))}
              </>
            )}
            {deal.length > 0 && (
              <>
                <div className="h-px bg-[#F0EDE6] my-1" />
                <span className={headCls}>This deal only</span>
                {deal.map((t) =>
                  row(
                    t,
                    <MakePermanent
                      kind="type"
                      name={t}
                      onDone={(stored) => {
                        dropDealOption('type', t);
                        if (value === t && stored !== t) onChange(stored);
                      }}
                    />,
                  ),
                )}
              </>
            )}
            <div className="h-px bg-[#F0EDE6] my-1" />
            <AddRow
              label="Add a custom ROI type"
              onAdd={(name) => {
                const existing = findOption(name, lists);
                if (existing) pick(existing);
                else setPending({ kind: 'type', name });
              }}
            />
            <button type="button" role="menuitemradio" aria-checked={value == null} className={`${rowCls} text-[#6B7380]`} onClick={() => pick(null)}>
              <Box on={value == null} round />
              Not set
            </button>
          </div>
        )}
      </div>
      <span className="block mt-1 text-[12px] text-[#8A919C]">What kind of return it is.</span>
      {pending && (
        <SavePrompt
          pending={pending}
          onCancel={() => setPending(null)}
          onDone={(name, permanent) => {
            if (!permanent) addDealOption('type', name);
            setPending(null);
            pick(name);
          }}
        />
      )}
    </div>
  );
}

/** The two tag fields at the top of a benefit group. */
export function RoiClassify({ group }: { group: RoiGroupKey }) {
  const { setValue, getValues } = useFormContext<QuoteDraft>();
  const tag = useRoiTag(group);
  const set = (next: RoiTag) => setValue('roiTags', { ...(getValues('roiTags') ?? {}), [group]: next }, { shouldDirty: true });
  return (
    <div className="grid gap-4 sm:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] rounded-[12px] border border-[#ECE8DF] bg-white px-4 py-3.5 mb-4">
      <DepartmentsField value={tag.depts} onChange={(depts) => set({ ...tag, depts })} />
      <RoiTypeField value={tag.type} onChange={(type) => set({ ...tag, type })} />
    </div>
  );
}
