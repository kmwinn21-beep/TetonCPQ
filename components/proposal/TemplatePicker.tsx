'use client';

/**
 * Business case templates inside + Add: the quick preview (hover, or the eye on phones) and the full preview
 * pop-up, which pages through a template on this deal's figures and offers three ways to use it: the whole
 * template, its layout only, or just the pages ticked (added after the page in view, nothing removed).
 */
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Collapse } from '@/components/form/fields';
import type { BcTemplate } from '@/lib/data/bcTemplates';
import type { ProposalLayout } from '@/lib/proposal/layout';
import type { TextEdits } from '@/lib/proposal/text';
import { bcPagesOf } from '@/lib/proposal/bcPages';
import { addTemplatePages, applyTemplate, comparePages, standardBusinessCase, templatePageList, type UseMode } from '@/lib/proposal/templates';
import { PagePeek, PAGE_H, PAGE_W } from './AddPreview';
import { usePageTitle, useProposalText } from './EditableText';

export type TplChoice = BcTemplate | 'standard';
type Doc = { edits: TextEdits; layout: ProposalLayout };
/** One page drawn with a layout (and wording), read-only. */
export type PreviewFn = (layout: ProposalLayout, page: string, edits?: TextEdits) => ReactNode;

const PERSONA_ICON: Record<string, string> = { CFO: '$', 'Clinical leader': '♥', 'Capital partner': '⌂', 'Operations / ED': '⚙' };
export const tplIcon = (t: TplChoice) => (t === 'standard' ? '▤' : (PERSONA_ICON[t.persona] ?? '★'));
export const tplName = (t: TplChoice) => (t === 'standard' ? 'Standard' : t.name);
export const tplKey = (t: TplChoice) => (t === 'standard' ? 'tpl-standard' : `tpl-${t.id}`);

/** Templates the viewer can use, read when `on` turns true (and again on reload()). */
export function useTemplates(on: boolean) {
  const [templates, setTemplates] = useState<BcTemplate[] | null>(null);
  const reload = useCallback(async () => {
    const r = await fetch('/api/templates', { cache: 'no-store' }).catch(() => null);
    if (r?.ok) setTemplates(((await r.json()) as { templates: BcTemplate[] }).templates);
  }, []);
  useEffect(() => {
    if (on) void reload();
  }, [on, reload]);
  return { templates, reload };
}

/** The business case a template would make: the whole thing, or its layout only. */
function docFor(t: TplChoice, cur: Doc, mode: 'all' | 'layout'): Doc {
  if (t === 'standard') return standardBusinessCase(cur);
  return applyTemplate(cur, t, mode, { id: t.id, name: t.name });
}

/** A template's pages, what it changes, and page names (its own added pages' titles first). */
export function useTplPlan(t: TplChoice) {
  const { layout } = useProposalText();
  const title = usePageTitle();
  return useMemo(() => {
    const pages = templatePageList(t === 'standard' ? 'standard' : t, layout);
    const now = bcPagesOf(layout);
    const custom = { ...(layout.bcCustom ?? {}), ...(t === 'standard' ? {} : (t.layout.bcCustom ?? {})) };
    const titleOf = (id: string) => custom[id]?.title?.trim() || title(id);
    return { pages, now, titleOf, ...comparePages(pages, now) };
  }, [t, layout, title]);
}

/** "Return on capex, Payback, +3 more". */
const names = (ids: string[], titleOf: (id: string) => string, max = 3) => (ids.length <= max ? ids.map(titleOf).join(', ') : `${ids.slice(0, max).map(titleOf).join(', ')}, +${ids.length - max} more`);

/** The quick preview: the first pages as small pictures, the page list, and what changes from the layout now. */
export function TemplateQuick({ t, preview, width, action }: { t: TplChoice; preview?: PreviewFn; width: number; action?: ReactNode }) {
  const { edits, layout } = useProposalText();
  const plan = useTplPlan(t);
  const doc = useMemo(() => docFor(t, { edits, layout }, 'all'), [t, edits, layout]);
  const thumbs = plan.pages.slice(0, 3);
  const more = plan.pages.length - thumbs.length;
  const tw = Math.floor((width - 3 * 6) / 4);
  const half = Math.ceil(plan.pages.length / 2);
  return (
    <div>
      <div className="flex gap-1.5">
        {thumbs.map((p, i) => (
          <div key={p} className="relative">
            {preview ? <PagePeek page={preview(doc.layout, p, doc.edits)} go={{}} width={tw} height={Math.round((tw * PAGE_H) / PAGE_W)} /> : <div className="rounded-md border border-teton-off-white bg-[#FBF8F3]" style={{ width: tw, height: Math.round((tw * PAGE_H) / PAGE_W) }} />}
            <span className="absolute bottom-1 right-1.5 text-[9px] font-semibold text-teton-light-gray">{i + 1}</span>
          </div>
        ))}
        {more > 0 && (
          <div className="grid place-items-center rounded-md border border-teton-off-white bg-[#F3F2EF] text-[12px] font-bold text-teton-ui-gray" style={{ width: tw, height: Math.round((tw * PAGE_H) / PAGE_W) }}>
            +{more}
          </div>
        )}
      </div>
      <div className="mt-2.5 grid grid-cols-2 gap-x-3 text-[11.5px] leading-[1.6]">
        {[plan.pages.slice(0, half), plan.pages.slice(half)].map((col, c) => (
          <ol key={c} className="min-w-0" start={c * half + 1}>
            {col.map((p, i) => (
              <li key={p} className={`truncate ${plan.adds.includes(p) ? 'font-semibold text-[#256B41]' : ''}`}>
                <span className="text-teton-light-gray">{c * half + i + 1} · </span>
                {plan.titleOf(p)}
              </li>
            ))}
          </ol>
        ))}
      </div>
      <Changes plan={plan} />
      {action}
    </div>
  );
}

function Changes({ plan }: { plan: ReturnType<typeof useTplPlan> }) {
  if (!plan.adds.length && !plan.removes.length) return <p className="mt-2 rounded-lg bg-[#F7F5F0] px-2.5 py-1.5 text-[11.5px] text-teton-ui-gray">Same pages as now.</p>;
  return (
    <p className="mt-2 rounded-lg bg-[#F7F5F0] px-2.5 py-1.5 text-[11.5px] leading-snug">
      {plan.adds.length > 0 && (
        <>
          <b className="text-[#256B41]">+{plan.adds.length} page{plan.adds.length === 1 ? '' : 's'}</b> {names(plan.adds, plan.titleOf, 2)}
        </>
      )}
      {plan.adds.length > 0 && plan.removes.length > 0 && ' · '}
      {plan.removes.length > 0 && (
        <>
          <b className="text-[#9A2E1C]">−{plan.removes.length} page{plan.removes.length === 1 ? '' : 's'}</b> from now
        </>
      )}
    </p>
  );
}

const OPTIONS: Array<{ mode: UseMode; title: string; sub: (here: string | null) => string; std?: boolean }> = [
  { mode: 'all', title: 'Use the whole template', sub: () => 'Its pages, sections and wording replace this proposal’s.', std: true },
  { mode: 'layout', title: 'Layout only, keep my wording', sub: () => 'Its pages and order; text you’ve edited stays.' },
  { mode: 'pages', title: 'Just add pages', sub: (here) => `Only the ticked pages, added ${here ? `after “${here}”` : 'at the end'}. Nothing is removed.`, std: true },
];

/**
 * The full preview: one page at a time on this deal's figures (arrows, the strip of pages or ← →), what changes
 * from now, and the three ways to use it. Nothing changes until "Use this template".
 */
export function TemplatePreview({ t, here, preview, onClose, onUse }: { t: TplChoice; here: string | null; preview?: PreviewFn; onClose: () => void; onUse: (t: TplChoice, mode: UseMode, pages: string[]) => Promise<string | null> }) {
  const { edits, layout } = useProposalText();
  const plan = useTplPlan(t);
  const [mode, setMode] = useState<UseMode>('all');
  const [at, setAt] = useState(() => Math.max(0, plan.pages.indexOf(plan.adds[0] ?? plan.pages[0])));
  // Ticked for "Just add pages": the pages not in the proposal yet.
  const [ticked, setTicked] = useState<string[]>(plan.adds);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [closing, setClosing] = useState(false);
  const [size, setSize] = useState({ w: 520, phone: false });
  const close = useCallback(() => {
    setClosing(true);
    setTimeout(onClose, 180);
  }, [onClose]);
  useEffect(() => {
    const fit = () => {
      const phone = window.innerWidth < 760;
      const byH = ((window.innerHeight * (phone ? 0.5 : 0.9) - (phone ? 40 : 170)) * PAGE_W) / PAGE_H;
      setSize({ w: Math.floor(Math.max(220, Math.min(phone ? window.innerWidth - 32 : 560, byH, window.innerWidth - 400))), phone });
    };
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, []);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
      if ((e.target as HTMLElement)?.closest('input,textarea,[contenteditable="true"]')) return;
      if (e.key === 'ArrowRight') setAt((i) => Math.min(plan.pages.length - 1, i + 1));
      if (e.key === 'ArrowLeft') setAt((i) => Math.max(0, i - 1));
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [close, plan.pages.length]);
  const doc = useMemo(() => docFor(t, { edits, layout }, mode === 'layout' ? 'layout' : 'all'), [t, edits, layout, mode]);
  const page = plan.pages[at];
  const options = OPTIONS.filter((o) => t !== 'standard' || o.std);
  const hereName = here ? plan.titleOf(here) : null;
  const picking = mode === 'pages';
  const addable = (p: string) => !plan.now.includes(p);
  const n = ticked.filter(addable).length;
  const use = async () => {
    setBusy(true);
    setError(null);
    const err = await onUse(t, mode, ticked);
    setBusy(false);
    if (err) setError(err);
    else close();
  };
  const h = Math.round((size.w * PAGE_H) / PAGE_W);
  const label = picking ? (n ? `Add ${n} page${n === 1 ? '' : 's'}` : 'Tick pages to add') : t === 'standard' ? 'Use standard' : 'Use this template';
  return createPortal(
    <div className="no-print fixed inset-0 z-[88] flex items-stretch sm:items-center justify-center sm:p-4" role="dialog" aria-modal="true" aria-label={`Preview ${tplName(t)}`} data-edit-ui>
      <button type="button" tabIndex={-1} aria-label="Close" className={`absolute inset-0 bg-black/45 motion-reduce:[animation:none] ${closing ? 'opacity-0 transition-opacity duration-200' : '[animation:fadeIn_.2s_ease-out]'}`} onClick={close} />
      <div
        className={`relative flex w-full flex-col overflow-hidden bg-white text-teton-ink shadow-2xl sm:max-h-[94dvh] sm:w-auto sm:rounded-2xl min-[760px]:flex-row motion-reduce:[animation:none] ${closing ? 'opacity-0 translate-y-3 transition-[opacity,transform] duration-200' : 'max-sm:[animation:sheetUp_.25s_ease-out] sm:[animation:fadeScale_.2s_ease-out]'}`}
        style={{ fontFamily: 'Inter, system-ui, sans-serif' }}
      >
        {size.phone && (
          <div className="flex items-center gap-2 border-b border-teton-off-white px-4 py-3">
            <span className="flex-1 min-w-0">
              <b className="block truncate text-[15px]">{tplName(t)}</b>
              <span className="block text-[11.5px] text-teton-ui-gray">{plan.pages.length} pages · page {at + 1} of {plan.pages.length}</span>
            </span>
            <button type="button" className="w-9 h-9 rounded-lg border border-teton-pale-gray text-teton-ui-gray" onClick={close} aria-label="Close">
              ✕
            </button>
          </div>
        )}
        <div className={`flex flex-col bg-[#F4F1EA] ${size.phone ? 'flex-1 min-h-0 overflow-y-auto' : ''}`}>
          <div className="relative mx-auto px-4 pt-4" style={{ width: size.w + 32 }}>
            {page && (
              <div key={`${page}-${mode}`} className="overflow-hidden rounded-lg shadow-[0_4px_18px_rgba(15,23,32,.12)] [animation:fadeIn_.2s_ease-out] motion-reduce:[animation:none]">
                {preview ? <PagePeek page={preview(doc.layout, page, doc.edits)} go={{}} width={size.w} height={h} /> : <div style={{ width: size.w, height: h }} />}
              </div>
            )}
            {(['prev', 'next'] as const).map((d) => (
              <button
                key={d}
                type="button"
                className={`absolute top-1/2 -translate-y-1/2 ${d === 'prev' ? 'left-0' : 'right-0'} w-10 h-10 rounded-full bg-white shadow-md grid place-items-center text-lg disabled:opacity-30`}
                disabled={d === 'prev' ? at === 0 : at >= plan.pages.length - 1}
                onClick={() => setAt((i) => i + (d === 'prev' ? -1 : 1))}
                aria-label={d === 'prev' ? 'Previous page' : 'Next page'}
              >
                {d === 'prev' ? '‹' : '›'}
              </button>
            ))}
          </div>
          <ol className="flex gap-1.5 overflow-x-auto px-4 py-3" style={{ maxWidth: size.phone ? undefined : size.w + 32 }} aria-label="Pages">
            {plan.pages.map((p, i) => {
              const isNew = addable(p);
              const on = ticked.includes(p);
              return (
                <li key={p} className="relative flex-none">
                  <button
                    type="button"
                    onClick={() => setAt(i)}
                    aria-current={i === at ? 'page' : undefined}
                    className={`flex h-[74px] w-[64px] flex-col justify-between rounded-md border bg-white p-1.5 text-left transition-colors duration-200 ${i === at ? 'border-[#3F8CEA] ring-2 ring-[#3F8CEA]/40' : 'border-teton-off-white hover:border-teton-pale-gray'}`}
                    title={plan.titleOf(p)}
                  >
                    <span className="line-clamp-3 text-[9px] font-semibold leading-tight">{plan.titleOf(p)}</span>
                    <span className={`flex items-center justify-between text-[9px] text-teton-light-gray transition-[padding] duration-200 ${picking && isNew ? 'pl-5' : ''}`}>
                      {isNew ? <span className="font-bold text-[#256B41]">new</span> : <span>in</span>}
                      {i + 1}
                    </span>
                  </button>
                  {picking && isNew && (
                    <label className="absolute bottom-0.5 left-0.5 grid h-6 w-6 cursor-pointer place-items-center [animation:fadeIn_.2s_ease-out] motion-reduce:[animation:none]">
                      <input type="checkbox" className="h-4 w-4 accent-teton-ink" checked={on} onChange={() => setTicked((x) => (on ? x.filter((y) => y !== p) : [...x, p]))} aria-label={`Add ${plan.titleOf(p)}`} />
                    </label>
                  )}
                </li>
              );
            })}
          </ol>
        </div>
        <div className={`flex flex-col gap-3 p-5 ${size.phone ? 'max-h-[46dvh] overflow-y-auto border-t border-teton-off-white pb-[max(1.25rem,env(safe-area-inset-bottom))]' : 'w-[340px] overflow-y-auto border-l border-teton-off-white'}`}>
          {!size.phone && (
            <div>
              <h3 className="text-[18px] font-bold leading-tight">{tplName(t)}</h3>
              <p className="mt-0.5 text-[12px] text-teton-ui-gray">
                {t === 'standard' ? `The default business case · ${plan.pages.length} pages` : [t.persona && `For ${t.persona}`, `${plan.pages.length} pages`, t.updatedBy ? `updated by ${t.updatedBy.name}` : null].filter(Boolean).join(' · ')}
              </p>
              {t !== 'standard' && t.description && <p className="mt-1 text-[12px] text-teton-dark-gray">{t.description}</p>}
            </div>
          )}
          <div className="rounded-xl border border-teton-off-white px-3 py-2.5 text-[12.5px] leading-snug">
            <p className="mb-1 text-[10px] font-extrabold uppercase tracking-[1px] text-teton-ui-gray">Compared with now</p>
            {!plan.adds.length && !plan.removes.length && <p className="text-teton-ui-gray">Same pages as now{t === 'standard' ? '' : '; the layout and wording may differ'}.</p>}
            {plan.adds.length > 0 && <p><b className="text-[#256B41]">Adds</b> {names(plan.adds, plan.titleOf)}</p>}
            {plan.removes.length > 0 && <p><b className="text-[#9A2E1C]">Removes</b> {names(plan.removes, plan.titleOf)}</p>}
            {plan.keeps.length > 0 && <p><span className="text-teton-ui-gray">Keeps</span> {names(plan.keeps, plan.titleOf)}</p>}
          </div>
          <div role="radiogroup" aria-label="How to use it" className="space-y-2">
            {options.map((o) => {
              const sel = mode === o.mode;
              return (
                <button key={o.mode} type="button" role="radio" aria-checked={sel} onClick={() => setMode(o.mode)} className={`flex w-full gap-2.5 rounded-xl border px-3 py-2.5 text-left transition-colors duration-200 ${sel ? 'border-teton-ink ring-1 ring-teton-ink' : 'border-teton-off-white hover:border-teton-pale-gray'}`}>
                  <span className={`mt-0.5 h-4 w-4 flex-none rounded-full border-2 transition-[border-width,border-color] duration-200 ${sel ? 'border-[5px] border-teton-ink' : 'border-teton-pale-gray'}`} aria-hidden="true" />
                  <span>
                    <b className="block text-[13px]">{o.title}</b>
                    <span className="block text-[11.5px] leading-snug text-teton-ui-gray">{o.sub(hereName)}</span>
                  </span>
                </button>
              );
            })}
          </div>
          <Collapse open={picking}>
            <p className="text-[11.5px] text-teton-ui-gray">{plan.adds.length ? 'Tick the pages to add on the strip of pages.' : 'Every page of this one is already in the proposal.'}</p>
          </Collapse>
          <p className="text-[11.5px] text-teton-ui-gray">Your figures come from this deal. You can undo right after.</p>
          {error && <p className="text-xs text-[#9A2E1C]" role="alert">{error}</p>}
          <div className={`mt-auto flex flex-col gap-2 ${size.phone ? 'sticky bottom-0 bg-white pt-2' : ''}`}>
            <button type="button" className="h-11 rounded-xl bg-teton-ink text-[14px] font-semibold text-white hover:bg-black disabled:opacity-40" disabled={busy || (picking && !n)} onClick={() => void use()}>
              {busy ? 'Working…' : label}
            </button>
            <button type="button" className="h-11 rounded-xl border border-teton-pale-gray text-[14px] font-semibold hover:bg-teton-almost-white" onClick={close}>
              Cancel
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}

/**
 * Using a template from the preview, with the Undo bar after: the whole template or its layout (saved on the
 * server, which copies the template in), back to standard, or just its ticked pages.
 */
export function useTemplateUse(reload: () => void) {
  const text = useProposalText();
  const [undo, setUndo] = useState<{ doc: Doc; msg: string } | null>(null);
  useEffect(() => {
    if (!undo) return;
    const id = setTimeout(() => setUndo(null), 10000);
    return () => clearTimeout(id);
  }, [undo]);
  const use = async (t: TplChoice, mode: UseMode, pages: string[], here: string | null): Promise<string | null> => {
    const before = { edits: text.edits, layout: text.layout };
    if (mode === 'pages') {
      const next = addTemplatePages(before, t === 'standard' ? 'standard' : t, pages, here);
      const added = bcPagesOf(next.layout).length - bcPagesOf(before.layout).length;
      text.replace(next, true);
      setUndo({ doc: before, msg: `Added ${added} page${added === 1 ? '' : 's'} from “${tplName(t)}”.` });
      return null;
    }
    if (t === 'standard') {
      text.replace(standardBusinessCase(before), true);
      setUndo({ doc: before, msg: 'Back to the standard business case.' });
      return null;
    }
    text.saveNow();
    const r = await fetch(`/api/versions/${text.versionId}/template`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ templateId: t.id, mode }) });
    const j = (await r.json().catch(() => ({}))) as Doc & { error?: string };
    if (!r.ok) return j.error ?? 'Couldn’t apply the template';
    text.replace({ edits: j.edits, layout: j.layout });
    setUndo({ doc: before, msg: `Formatted from “${t.name}”.` });
    reload();
    return null;
  };
  const bar =
    undo &&
    createPortal(
      <div className="no-print fixed bottom-5 left-1/2 -translate-x-1/2 z-[90] flex items-center gap-3 rounded-xl bg-teton-ink text-white px-4 py-2.5 text-sm shadow-xl [animation:fadeScale_.2s_ease-out] motion-reduce:[animation:none]" role="status">
        {undo.msg}
        <button
          type="button"
          className="font-semibold underline underline-offset-2"
          onClick={() => {
            text.replace(undo.doc, true);
            setUndo(null);
          }}
        >
          Undo
        </button>
      </div>,
      document.body,
    );
  return { use, bar };
}
