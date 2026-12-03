'use client';

/**
 * ROI component tags: "Departments impacted" (multi-select) and "ROI type" (single select) for an ROI component,
 * each with a custom option that asks whether to keep it for this deal only or save it for everyone.
 */
import { useCallback, useContext, useEffect, useId, useRef, useState } from 'react';
import { useFormContext, useWatch } from 'react-hook-form';
import type { QuoteDraft } from '@/lib/quote/draft';
import {
  MAX_NAME,
  cleanTagName,
  findOption,
  roiTagOf,
  roiTypeLook,
  sanitizeRoiTags,
  type RoiComponentKey,
  type RoiTag,
  type TagKind,
} from '@/lib/quote/roiTags';
import { ReadOnlyContext } from '@/components/form/fields';
import { SaveOptionPrompt } from '@/components/types/SaveOptionPrompt';
import { savePermanentOption, useTypes } from '@/lib/types/client';
import { COLORS } from '@/lib/types/lists';
import { optionOf } from '@/lib/types/refs';

type Pending = { kind: TagKind; name: string };

/* ---------- the managed lists (Settings → Types) ---------- */

/** Departments that can be picked in ROI Setup and the ROI types, as names; built-ins first, then the team's. */
function useOptions(kind: TagKind) {
  const t = useTypes();
  const opts = kind === 'dept' ? t.departments.filter((o) => o.meta.shownIn?.assumptions !== false) : t.roiTypes;
  const active = opts.filter((o) => o.active);
  return {
    all: kind === 'dept' ? t.departments : t.roiTypes,
    std: active.filter((o) => o.builtin).map((o) => o.name),
    team: active.filter((o) => !o.builtin).map((o) => o.name),
  };
}
/** A saved name as it reads now (a renamed option shows its new name). */
function useDisplay(kind: TagKind) {
  const { all } = useOptions(kind);
  return (name: string) => optionOf(all, name)?.name ?? name;
}
const savePermanent = async (kind: TagKind, name: string) => (await savePermanentOption(kind === 'dept' ? 'departments' : 'roiTypes', name)).name;

/* ---------- read-only tags (group headers) ---------- */

/** Whether a department name is one of the managed list's (deal-only ones get a dashed outline). */
function useIsListed() {
  const all = useTypes().departments;
  return (d: string) => !!optionOf(all, d);
}

export function DeptChip({ name }: { name: string }) {
  const listed = useIsListed()(name);
  const shown = useDisplay('dept')(name);
  return (
    <span className={`inline-flex items-center rounded-[6px] px-1.5 py-[1px] text-[11px] font-semibold text-[#4E5562] ${listed ? 'bg-[#EFEDE8]' : 'border border-dashed border-[#B9B2A5] bg-white'}`}>{shown}</span>
  );
}
export function TypeTag({ type }: { type: string | null }) {
  const all = useTypes().roiTypes;
  if (!type) return <span className="inline-flex items-center rounded-[6px] border border-dashed border-[#C9C3B8] px-1.5 py-[1px] text-[11px] font-semibold text-[#8A919C]">ROI type: not set</span>;
  const o = optionOf(all, type);
  const c = o?.meta.color ? COLORS[o.meta.color] : null;
  const l = c ? { ink: c[0], tint: c[1] } : roiTypeLook(type);
  return (
    <span className="inline-flex items-center rounded-[6px] px-1.5 py-[1px] text-[11px] font-bold" style={{ color: l.ink, background: l.tint }}>
      {o?.name ?? type}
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

/** A component's tags as they stand on the deal (or the suggested ones). */
export function useRoiTag(key: RoiComponentKey): RoiTag {
  const { control } = useFormContext<QuoteDraft>();
  const tags = useWatch({ control, name: 'roiTags' }) as QuoteDraft['roiTags'];
  return roiTagOf(sanitizeRoiTags(tags), key);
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
      if (ref.current && !ref.current.contains(e.target as Node) && !(e.target as Element).closest?.('[data-option-prompt]')) close();
    };
    const key = (e: KeyboardEvent) => e.key === 'Escape' && !document.querySelector('[data-option-prompt]') && close();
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
  const { std, team, all } = useOptions('dept');
  const show = useDisplay('dept');
  const isListed = useIsListed();
  const { custom, addDealOption, dropDealOption } = useDealCustom();
  const pop = usePopover();
  const [pending, setPending] = useState<Pending | null>(null);
  const labelId = useId();
  // Saved names that the list now calls something else read as the new name.
  value = value.map(show);
  const lists = [all.map((o) => o.name), custom.depts];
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
                <span key={d} className={`inline-flex items-center gap-1 rounded-[6px] pl-1.5 pr-1 py-[2px] text-[12px] font-semibold text-[#4E5562] ${isListed(d) ? 'bg-[#EFEDE8]' : 'border border-dashed border-[#B9B2A5] bg-white'}`}>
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
            {std.map((d) => row(d))}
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
        <SaveOptionPrompt
          name={pending.name}
          what={pending.kind === 'dept' ? 'departments' : 'ROI types'}
          onPermanent={() => savePermanent(pending.kind, pending.name)}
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
  const { std, team, all } = useOptions('type');
  const show = useDisplay('type');
  const { custom, addDealOption, dropDealOption } = useDealCustom();
  const pop = usePopover();
  const [pending, setPending] = useState<Pending | null>(null);
  const labelId = useId();
  if (value) value = show(value);
  const lists = [all.map((o) => o.name), custom.types];
  const hint = (t: string) => optionOf(all, t)?.meta.description;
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
          {hint(t) && <span className="block text-[12px] text-[#6B7380] mt-0.5">{hint(t)}</span>}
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
            {std.map((t) => row(t))}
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
        <SaveOptionPrompt
          name={pending.name}
          what={pending.kind === 'dept' ? 'departments' : 'ROI types'}
          onPermanent={() => savePermanent(pending.kind, pending.name)}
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

/** The two tag fields for an ROI component (opened from its row in ROI Setup). */
export function RoiClassify({ component: group }: { component: RoiComponentKey }) {
  const { setValue, getValues } = useFormContext<QuoteDraft>();
  const tag = useRoiTag(group);
  const set = (next: RoiTag) => setValue('roiTags', { ...(sanitizeRoiTags(getValues('roiTags')) ?? {}), [group]: next }, { shouldDirty: true });
  return (
    <div className="grid gap-4 sm:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] rounded-[12px] border border-[#ECE8DF] bg-white px-4 py-3.5 mb-4">
      <DepartmentsField value={tag.depts} onChange={(depts) => set({ ...tag, depts })} />
      <RoiTypeField value={tag.type} onChange={(type) => set({ ...tag, type })} />
    </div>
  );
}
