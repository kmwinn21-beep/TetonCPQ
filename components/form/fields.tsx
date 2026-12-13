'use client';

/**
 * Form fields bound to the QuoteDraft form via react-hook-form's context.
 * Rates are stored as fractions and shown as percents (PercentField).
 */
import { createContext, useContext, useEffect, useId, useRef, useState } from 'react';
import { Controller, useFormContext, type FieldPath, type RegisterOptions } from 'react-hook-form';
import type { QuoteDraft } from '@/lib/quote/draft';
import { NumInput } from './NumInput';
import { SegGroup } from './SegGroup';
import { useSections } from './SectionsContext';
import { useMoney } from '@/components/money';

type Name = FieldPath<QuoteDraft>;

interface FieldProps {
  name: Name;
  label: string;
  hint?: string;
  /** Workbook cell, shown on hover so a rep can find the same input in Excel. */
  cell?: string;
  disabled?: boolean;
  placeholder?: string;
  min?: number;
  max?: number;
  rules?: RegisterOptions<QuoteDraft, Name>;
}

function FieldShell({ id, label, hint, cell, error, children }: { id: string; label: string; hint?: string; cell?: string; error?: string; children: React.ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className="label" title={cell ? `Workbook: ${cell}` : undefined}>
        {label}
      </label>
      {children}
      {error ? <p className="text-xs mt-1 text-teton-ink bg-teton-red/25 rounded px-1.5 py-0.5 inline-block">{error}</p> : hint ? <p className="hint">{hint}</p> : null}
    </div>
  );
}

function NumberLike({ name, label, hint, cell, disabled, placeholder, min, max, rules, scale, prefix, suffix, nullable }: FieldProps & { scale?: number; prefix?: string; suffix?: string; nullable?: boolean }) {
  const id = useId();
  const { control } = useFormContext<QuoteDraft>();
  return (
    <Controller
      control={control}
      name={name}
      rules={rules}
      render={({ field, fieldState }) => (
        <FieldShell id={id} label={label} hint={hint} cell={cell} error={fieldState.error?.message}>
          <NumInput
            id={id}
            value={field.value as number | null}
            onChange={field.onChange}
            onBlur={field.onBlur}
            scale={scale}
            prefix={prefix}
            suffix={suffix}
            nullable={nullable}
            placeholder={placeholder}
            disabled={disabled}
            min={min}
            max={max}
            invalid={!!fieldState.error}
          />
        </FieldShell>
      )}
    />
  );
}

export const NumberField = (p: FieldProps & { suffix?: string; nullable?: boolean }) => <NumberLike {...p} />;
export const MoneyField = (p: FieldProps & { suffix?: string; nullable?: boolean }) => {
  const money = useMoney();
  return <NumberLike {...p} {...money.affix(p.suffix)} />;
};
export const PercentField = (p: FieldProps & { nullable?: boolean }) => <NumberLike {...p} scale={100} suffix="%" />;

export function ToggleField({ name, label, hint, disabled }: { name: Name; label: string; hint?: string; disabled?: boolean }) {
  const { control } = useFormContext<QuoteDraft>();
  return (
    <Controller
      control={control}
      name={name}
      render={({ field }) => (
        <label className={`flex items-start gap-3 ${disabled ? 'opacity-50' : 'cursor-pointer'}`}>
          <button
            type="button"
            role="switch"
            aria-checked={!!field.value}
            disabled={disabled}
            onClick={() => field.onChange(!field.value)}
            className={`mt-0.5 relative inline-flex h-5 w-9 flex-shrink-0 rounded-full transition-colors duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-accent ${
              field.value ? 'bg-brand-secondary' : 'bg-teton-pale-gray'
            }`}
          >
            <span className={`inline-block h-4 w-4 mt-0.5 rounded-full bg-white shadow transition-transform duration-200 ease-out ${field.value ? 'translate-x-[18px]' : 'translate-x-0.5'}`} />
          </button>
          <span>
            <span className="text-sm text-teton-ink">{label}</span>
            {hint && <span className="block text-xs text-teton-ui-gray">{hint}</span>}
          </span>
        </label>
      )}
    />
  );
}

export function SegmentedField<T extends string>({ name, label, options }: { name: Name; label: string; options: Array<{ value: T; label: string }> }) {
  const { control } = useFormContext<QuoteDraft>();
  return (
    <Controller
      control={control}
      name={name}
      render={({ field }) => (
        <div>
          <span className="label">{label}</span>
          <SegGroup label={label} className="inline-flex flex-wrap rounded-lg border border-teton-pale-gray bg-white p-0.5">
            {options.map((o) => (
              <button
                key={o.value}
                type="button"
                role="radio"
                aria-checked={field.value === o.value}
                onClick={() => field.onChange(o.value)}
                className={`px-3 py-1.5 text-sm rounded-md transition-colors duration-200 ${
                  field.value === o.value ? 'text-white' : 'text-teton-dark-gray hover:bg-teton-off-white'
                }`}
              >
                {o.label}
              </button>
            ))}
          </SegGroup>
        </div>
      )}
    />
  );
}

/** A value the rep can't type: computed from other inputs, with its formula on show. */
export function DerivedField({ label, value, formula }: { label: string; value: string; formula: string }) {
  return (
    <div>
      <span className="label">{label}</span>
      <div className="derived" title={formula}>
        {value}
      </div>
      <p className="hint">= {formula}</p>
    </div>
  );
}

/**
 * A collapsible form section. The header toggles it; while collapsed it shows
 * `summary` so the deal can be scanned without opening anything. Contents stay
 * mounted when collapsed (only hidden), so the live preview and validation
 * keep working.
 */
/** True when the form is view only: sections still open and close, but their fields are disabled. */
export const ReadOnlyContext = createContext(false);

/** Something to show at the end of every section's title row (e.g. the deal page's comment button), when provided. */
export const SectionExtraContext = createContext<((id: string, title: string) => React.ReactNode) | null>(null);

/** Phones (under 640px): sections open as sheets from the bottom instead of expanding in place. */
export function useIsPhone() {
  const [phone, setPhone] = useState(false);
  useEffect(() => {
    const m = window.matchMedia('(max-width: 639px)');
    const f = () => setPhone(m.matches);
    f();
    m.addEventListener('change', f);
    return () => m.removeEventListener('change', f);
  }, []);
  return phone;
}

const SHEET_MS = 300;

/**
 * Contents that expand in place on wider screens (Collapse) and slide up as a sheet on phones: from just under the
 * app header to the bottom, with the title, an optional subtitle and header extras, and Done; tap outside, Done or
 * Esc closes it. The contents stay mounted either way. Sits under other sheets (z-45; Edit community is z-50).
 */
export function SheetOrCollapse({ open, onClose, id, title, subtitle, headerExtra, children }: { open: boolean; onClose: () => void; id?: string; title: React.ReactNode; subtitle?: React.ReactNode; headerExtra?: React.ReactNode; children: React.ReactNode | ((sheet: boolean) => React.ReactNode) }) {
  const phone = useIsPhone();
  const [shown, setShown] = useState(false);
  const [up, setUp] = useState(false);
  const sheetOpen = phone && open;
  useEffect(() => {
    if (sheetOpen) {
      setShown(true);
      let b = 0;
      const a = requestAnimationFrame(() => (b = requestAnimationFrame(() => setUp(true))));
      return () => (cancelAnimationFrame(a), cancelAnimationFrame(b));
    }
    setUp(false);
    const t = setTimeout(() => setShown(false), SHEET_MS);
    return () => clearTimeout(t);
  }, [sheetOpen]);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    if (!sheetOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && !(e.target as HTMLElement)?.closest?.('[role=dialog] [role=dialog]') && close.current();
    window.addEventListener('keydown', esc);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', esc);
    };
  }, [sheetOpen]);
  const sheet = phone && shown;
  const body = typeof children === 'function' ? children(sheet) : children;
  return (
    <>
      {sheet && <div onClick={onClose} className={`fixed inset-0 z-[44] bg-teton-ink/40 transition-opacity duration-300 motion-reduce:transition-none ${up ? 'opacity-100' : 'opacity-0'}`} aria-hidden="true" />}
      <div
        {...(sheet ? { role: 'dialog', 'aria-modal': true, 'aria-label': typeof title === 'string' ? title : undefined } : {})}
        className={
          sheet
            ? `fixed inset-x-0 bottom-0 top-[var(--mobile-header-h,56px)] z-[45] flex flex-col rounded-t-2xl bg-white text-left shadow-2xl transition-transform duration-300 ease-out motion-reduce:transition-none ${up ? 'translate-y-0' : 'translate-y-full'}`
            : phone
              ? 'hidden'
              : ''
        }
      >
        {sheet && (
          <>
            <div className="sheet-handle flex-none" aria-hidden="true" />
            <div className="flex-none flex items-center gap-3 px-4 pb-2 pt-1 border-b border-teton-off-white">
              <div className="flex-1 min-w-0">
                <div className="text-[11.5px] font-bold uppercase tracking-[.14em] text-[#3F4753] truncate">{title}</div>
                {subtitle && <div className="text-[12px] text-[#6B7380] line-clamp-2">{subtitle}</div>}
              </div>
              {headerExtra}
              <button type="button" className="btn-primary py-1.5" onClick={onClose}>Done</button>
            </div>
          </>
        )}
        <div className={sheet ? 'flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 pb-[max(1.5rem,env(safe-area-inset-bottom))]' : ''}>
          <Collapse open={phone || open} id={id}>
            {body}
          </Collapse>
        </div>
      </div>
    </>
  );
}

/** Sections inside are always open: no chevron, nothing to collapse (the deal page's single-section tabs). */
export const SectionFixedContext = createContext(false);
/** False while the section's tab isn't the one showing (always-open sections use it in place of open/closed). */
export const PaneVisibleContext = createContext(true);

export function Section({
  id,
  title,
  description,
  summary,
  children,
  aside,
  reset,
  interactive = false,
}: {
  id: string;
  title: string;
  description?: string;
  summary?: React.ReactNode;
  children: React.ReactNode;
  aside?: React.ReactNode;
  /** A "Reset to Defaults" control: shown under the description while the section is open (editors only). */
  reset?: React.ReactNode;
  /** The section handles view-only mode itself (e.g. rows that open read-only details). */
  interactive?: boolean;
}) {
  const { isOpen, setOpen, openOnly } = useSections();
  const readOnly = useContext(ReadOnlyContext);
  const extra = useContext(SectionExtraContext);
  const fixed = useContext(SectionFixedContext);
  const open = isOpen(id);
  const bodyId = `${id}-body`;
  // Phones: the contents slide up in a sheet (they stay mounted in the page either way, so fields keep validating).
  const phone = useIsPhone();
  const toggle = () => (open ? setOpen(id, false) : phone ? openOnly(id) : setOpen(id, true));
  // In the page, a phone's section always looks closed (its contents are in the sheet).
  const inlineOpen = open && !phone;
  if (fixed) {
    const body = readOnly && !interactive ? <fieldset disabled className="px-4 sm:px-5 py-4 min-w-0">{children}</fieldset> : (
      <div className="px-4 sm:px-5 py-4">
        {reset && <div className="-mt-1 mb-3">{reset}</div>}
        {children}
      </div>
    );
    return (
      <section id={id} data-title={title} className="scroll-mt-4 rounded-[14px] border border-[#ECE8DF] bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-5 py-3 min-h-[56px] bg-[#FBFAF7] border-b border-[#ECE8DF] rounded-t-[14px]">
          <div className="flex-1 min-w-0 sm:min-w-[14rem]">
            <h2 className="text-[14px] font-semibold text-teton-ink">{title}</h2>
            {(summary || description) && <p className="text-[12.5px] text-[#6B7380] mt-0.5 line-clamp-2">{summary || description}</p>}
          </div>
          {((aside && !readOnly) || extra) && (
            <div className="flex items-stretch justify-end gap-1.5 flex-shrink-0">
              {aside && !readOnly && aside}
              {extra?.(id, title)}
            </div>
          )}
        </div>
        {body}
      </section>
    );
  }
  return (
    <section id={id} data-title={title} className="scroll-mt-4 rounded-[14px] border border-[#ECE8DF] bg-white overflow-hidden">
      <div className={`flex flex-wrap items-center justify-between gap-3 px-4 sm:px-5 py-3 min-h-[56px] bg-[#FBFAF7] transition-colors duration-300 ${inlineOpen ? 'border-b border-[#ECE8DF]' : ''}`}>
        <button
          type="button"
          className="flex items-start gap-3 text-left flex-1 min-w-0 sm:min-w-[14rem] group"
          aria-expanded={open}
          aria-controls={bodyId}
          onClick={toggle}
        >
          <svg
            className={`w-3.5 h-3.5 mt-px flex-shrink-0 text-[#8A919C] transition-transform duration-300 motion-reduce:transition-none ${inlineOpen ? 'rotate-90' : ''}`}
            viewBox="0 0 20 20"
            fill="currentColor"
            aria-hidden="true"
          >
            <path fillRule="evenodd" d="M7.2 4.2a.75.75 0 011.06 0l5.25 5.25a.75.75 0 010 1.06l-5.25 5.25a.75.75 0 11-1.06-1.06L11.92 10 7.2 5.28a.75.75 0 010-1.06z" clipRule="evenodd" />
          </svg>
          <span className="min-w-0">
            <span className="block text-[11.5px] font-bold uppercase tracking-[.14em] text-[#3F4753] group-hover:text-teton-ink break-words">{title}</span>
            {inlineOpen
              ? description && <span className="block text-[12.5px] text-[#6B7380] mt-1">{description}</span>
              : summary && <span className="max-sm:hidden block text-[12.5px] text-[#6B7380] mt-1 line-clamp-2">{summary}</span>}
          </span>
        </button>
        {/* Header actions, then the comment button furthest right (on the same row). */}
        {((aside && !readOnly) || extra) && (
          <div className="flex items-stretch justify-end gap-1.5 flex-shrink-0">
            {aside && !readOnly && (
              <div
                onClick={() => {
                  // Actions in the header (e.g. "Add community") act on the contents, so show them.
                  if (!open) (phone ? openOnly(id) : setOpen(id, true));
                }}
              >
                {aside}
              </div>
            )}
            {extra?.(id, title)}
          </div>
        )}
      </div>
      <SheetOrCollapse open={open} onClose={() => setOpen(id, false)} id={bodyId} title={title} subtitle={description} headerExtra={extra?.(id, title)}>
        {(sheet) =>
          readOnly && !interactive ? (
            <fieldset disabled className={`${sheet ? '-mx-4' : ''} px-4 sm:px-5 py-4 min-w-0`}>{children}</fieldset>
          ) : (
            <div className={`${sheet ? '-mx-4' : ''} px-4 sm:px-5 py-4`}>
              {sheet && aside && !readOnly && <div className="mb-3 flex justify-end">{aside}</div>}
              {reset && <div className="-mt-3 mb-3 pl-7">{reset}</div>}
              {children}
            </div>
          )
        }
      </SheetOrCollapse>
    </section>
  );
}

export const Grid = ({ children, cols = 3 }: { children: React.ReactNode; cols?: 2 | 3 | 4 }) => (
  <div className={`grid gap-4 grid-cols-1 sm:grid-cols-2 ${cols === 3 ? 'lg:grid-cols-3' : cols === 4 ? 'lg:grid-cols-4' : ''}`}>{children}</div>
);

/** Height animation for expanding content: grid rows 0fr ↔ 1fr, with a fade. */
export function Collapse({ open, id, children, className = '' }: { open: boolean; id?: string; children: React.ReactNode; className?: string }) {
  // Clip only while moving: once open, menus and focus rings can spill past the edge.
  const [settled, setSettled] = useState(open);
  useEffect(() => {
    if (!open) setSettled(false);
  }, [open]);
  return (
    <div
      id={id}
      className={`grid grid-cols-[minmax(0,1fr)] transition-[grid-template-rows,opacity] duration-300 ease-out motion-reduce:transition-none ${open ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'} ${className}`}
      onTransitionEnd={(e) => {
        if (e.target === e.currentTarget && open) setSettled(true);
      }}
      // Hidden content stays mounted (its fields still validate) but can't be tabbed into.
      {...((open ? {} : { inert: '' }) as Record<string, string>)}
    >
      <div className={`min-h-0 min-w-0 ${open && settled ? 'overflow-visible' : 'overflow-hidden'}`}>{children}</div>
    </div>
  );
}

/**
 * A collapsible group of sections (e.g. Assumptions). Collapsed by default;
 * opening it reveals its sections, each still collapsed until clicked.
 */
export function SectionGroup({ id, title, summary, children }: { id: string; title: string; summary?: React.ReactNode; children: React.ReactNode }) {
  const { isOpen, setOpen } = useSections();
  const open = isOpen(id);
  const bodyId = `${id}-group`;
  return (
    <div id={id} data-group={id} data-title={title} className="scroll-mt-4">
      <button
        type="button"
        className="w-full flex items-start gap-3 text-left rounded-[14px] border border-dashed border-[#D9D3C7] bg-[#FBFAF7] px-4 sm:px-5 py-3 min-h-[56px] group hover:border-[#BFB8AA] transition-colors"
        aria-expanded={open}
        aria-controls={bodyId}
        onClick={() => setOpen(id, !open)}
      >
        <svg className={`w-3.5 h-3.5 mt-px flex-shrink-0 text-[#8A919C] transition-transform duration-300 motion-reduce:transition-none ${open ? 'rotate-90' : ''}`} viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
          <path fillRule="evenodd" d="M7.2 4.2a.75.75 0 011.06 0l5.25 5.25a.75.75 0 010 1.06l-5.25 5.25a.75.75 0 11-1.06-1.06L11.92 10 7.2 5.28a.75.75 0 010-1.06z" clipRule="evenodd" />
        </svg>
        <span className="min-w-0">
          <span className="block text-[11.5px] font-bold uppercase tracking-[.14em] text-[#3F4753] group-hover:text-teton-ink">{title}</span>
          {/* Phones: the summary only shows while open, to save room. */}
          {summary && <span className={`block text-[12.5px] text-[#6B7380] mt-1 ${open ? '' : 'max-sm:hidden'}`}>{summary}</span>}
        </span>
      </button>
      <Collapse open={open} id={bodyId}>
        <div className="space-y-4 pt-4">{children}</div>
      </Collapse>
    </div>
  );
}

/** The "Reset to Defaults" control under an open section's description. */
export function ResetDefaults({ onClick, title }: { onClick: () => void; title?: string }) {
  return (
    <button type="button" className="inline-flex items-center gap-1.5 -ml-2 px-2 py-1 rounded-md text-[13px] font-medium text-teton-dark-gray hover:bg-teton-off-white transition-colors" onClick={onClick} title={title}>
      <svg viewBox="0 0 16 16" className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M3 8a5 5 0 1 0 1.5-3.6" />
        <path d="M3 2.5v2.8h2.8" />
      </svg>
      Reset to Defaults
    </button>
  );
}
