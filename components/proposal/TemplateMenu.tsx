'use client';

/**
 * The business case's Template button: shows which template the business case came from (and whether it has been
 * changed since), and opens + Add on its Templates group, where templates are previewed, used and saved.
 */
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { SegGroup } from '@/components/form/SegGroup';
import type { BcTemplate } from '@/lib/data/bcTemplates';
import { INCLUDE_ALL, matchesTemplate, type Include } from '@/lib/proposal/templates';
import { useProposalText } from './EditableText';
import { useTypes } from '@/lib/types/client';
import { ADD_OPEN } from './AddMenu';

/** Template personas from Settings → Types (active ones, in order). */
export const usePersonas = () => useTypes().personas.filter((o) => o.active).map((o) => o.name);
export const PERSONA_TONE: Record<string, string> = {
  CFO: 'bg-[#E5EEFC] text-[#1F5FB5]',
  'Clinical leader': 'bg-[#FCE8EF] text-[#A23A63]',
  'Capital partner': 'bg-[#E6F4EC] text-[#256B41]',
  'Operations / ED': 'bg-[#FFF1DC] text-[#8A5A00]',
};
export const personaTone = (p: string) => PERSONA_TONE[p] ?? 'bg-[#F1E9FB] text-[#6A3FB0]';

export function TemplateMenu() {
  const text = useProposalText();
  const [templates, setTemplates] = useState<BcTemplate[] | null>(null);
  const applied = text.layout.bcTemplate;
  useEffect(() => {
    if (!applied) return;
    let gone = false;
    fetch('/api/templates', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { templates: BcTemplate[] } | null) => !gone && j && setTemplates(j.templates))
      .catch(() => {});
    return () => {
      gone = true;
    };
  }, [applied]);
  const current = applied ? templates?.find((t) => t.id === applied.id) : undefined;
  const edited = applied && current ? !matchesTemplate({ edits: text.edits, layout: text.layout }, current) : false;
  return (
    <button
      type="button"
      aria-haspopup="dialog"
      onClick={() => window.dispatchEvent(new CustomEvent(ADD_OPEN, { detail: { group: 'template' } }))}
      className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium border whitespace-nowrap transition-colors ${applied ? 'border-[#F5B841] bg-[#F5B841]/15 text-[#FCE3A6]' : 'border-white/30 hover:bg-white/10'}`}
      title="Templates: preview and use them from + Add"
    >
      <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24" aria-hidden="true">
        <rect x="3" y="3" width="7" height="9" rx="1.5" />
        <rect x="14" y="3" width="7" height="5" rx="1.5" />
        <rect x="14" y="12" width="7" height="9" rx="1.5" />
        <rect x="3" y="16" width="7" height="5" rx="1.5" />
      </svg>
      <span className="hidden sm:inline lg:hidden xl:inline" data-hide-at="1">Template:</span>
      <span className="max-w-[10rem] truncate" data-hide-at="3">{applied ? applied.name : 'Standard'}</span>
      {edited && <span className="text-[11px] opacity-80" data-hide-at="2">· edited</span>}
    </button>
  );
}

export function Dialog({ children, onClose, label }: { children: React.ReactNode; onClose: () => void; label: string }) {
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onClose]);
  return createPortal(
    <div className="no-print fixed inset-0 z-[85] flex items-end sm:items-center justify-center p-0 sm:p-4" role="dialog" aria-modal="true" aria-label={label}>
      <button type="button" tabIndex={-1} aria-label="Close" className="absolute inset-0 bg-black/40 [animation:fadeIn_.2s_ease-out] motion-reduce:[animation:none]" onClick={onClose} />
      <div className="relative w-full sm:w-[440px] max-h-[90dvh] overflow-y-auto rounded-t-2xl sm:rounded-2xl bg-white text-teton-ink p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-2xl max-sm:[animation:sheetUp_.25s_ease-out] sm:[animation:fadeScale_.2s_ease-out] motion-reduce:[animation:none]">
        {children}
      </div>
    </div>,
    document.body,
  );
}

/** Save the business case on screen as a template: name, persona, what to include, who can use it. */
export function SaveTemplateDialog({ versionId, onClose, onSaved }: { versionId: number; onClose: () => void; onSaved: () => void }) {
  const personas = usePersonas();
  const text = useProposalText();
  const [name, setName] = useState('');
  const [persona, setPersona] = useState<string>('CFO');
  const [other, setOther] = useState('');
  const [description, setDescription] = useState('');
  const [include, setInclude] = useState<Include>(INCLUDE_ALL);
  const [shared, setShared] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<number | null>(null);
  const save = async () => {
    setBusy(true);
    setError(null);
    const r = await fetch('/api/templates', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ fromVersionId: versionId, name, persona: persona === 'Other' ? other : persona, description, shared, include, edits: text.edits, layout: text.layout }),
    });
    const j = (await r.json().catch(() => ({}))) as { id?: number; error?: string };
    setBusy(false);
    if (!r.ok) return setError(j.error ?? 'Couldn’t save the template');
    setDone(j.id ?? null);
    onSaved();
  };
  const eyebrow = 'block text-[9.5px] font-extrabold uppercase tracking-[1px] text-teton-ui-gray mb-1 mt-3';
  const check = (k: keyof Include, label: string, sub: React.ReactNode) => (
    <label className="flex items-start gap-2 py-1 text-[13px] cursor-pointer">
      <input type="checkbox" className="mt-0.5 w-4 h-4 accent-teton-ink" checked={include[k]} onChange={(e) => setInclude((i) => ({ ...i, [k]: e.target.checked }))} />
      <span>
        {label}
        <span className="block text-[11px] text-teton-ui-gray">{sub}</span>
      </span>
    </label>
  );
  if (done)
    return (
      <Dialog onClose={onClose} label="Template saved">
        <h3 className="text-base font-semibold">Template saved</h3>
        <p className="mt-1 text-sm text-teton-dark-gray">“{name}” is under Templates in + Add on every deal’s business case{shared ? ' for everyone' : ' for you'}.</p>
        <div className="mt-4 flex justify-end gap-2">
          <Link href={`/templates/${done}`} className="btn-secondary">Open in the editor</Link>
          <button type="button" className="btn-primary" onClick={onClose}>Done</button>
        </div>
      </Dialog>
    );
  return (
    <Dialog onClose={onClose} label="Save as a template">
      <h3 className="text-base font-semibold">Save as a template</h3>
      <p className="mt-0.5 text-xs text-teton-ui-gray">Saves this business case’s layout and wording. Numbers are never saved: they come from whichever deal uses it.</p>
      <label className={eyebrow} htmlFor="tpl-name">Name</label>
      <input id="tpl-name" className="input-field w-full" value={name} maxLength={80} placeholder="e.g. CFO — financial case" onChange={(e) => setName(e.target.value)} />
      <span className={eyebrow}>Persona</span>
      <div className="flex flex-wrap gap-1.5">
        {[...personas, 'Other'].map((p) => (
          <button key={p} type="button" aria-pressed={persona === p} className={`rounded-full border px-2.5 py-0.5 text-[12px] font-semibold transition-colors ${persona === p ? 'bg-teton-ink border-teton-ink text-white' : 'border-teton-pale-gray hover:bg-teton-almost-white'}`} onClick={() => setPersona(p)}>
            {p === 'Other' ? '+ Other' : p}
          </button>
        ))}
      </div>
      {persona === 'Other' && <input className="input-field w-full mt-1.5 drawer-in" value={other} maxLength={40} placeholder="Persona (e.g. Board)" aria-label="Other persona" onChange={(e) => setOther(e.target.value)} />}
      <label className={eyebrow} htmlFor="tpl-desc">Description</label>
      <input id="tpl-desc" className="input-field w-full" value={description} maxLength={300} placeholder="What it leads with, e.g. ROI, payback and cash flow first" onChange={(e) => setDescription(e.target.value)} />
      <span className={eyebrow}>Include</span>
      {check('pages', 'Pages, order and sections', 'Removed and added pages, section order and spacing')}
      {check('tables', 'Tables, figures and views', 'Hidden rows and columns, removed figures, compact tables, view switches')}
      {check('wording', 'Wording', (
        <>
          This deal’s name and counts become placeholders: the customer’s name → <code className="rounded bg-[#E5EEFC] px-1 text-[#1F5FB5]">{'{customer}'}</code>, “3 communities” → <code className="rounded bg-[#E5EEFC] px-1 text-[#1F5FB5]">{'{communities}'}</code>
        </>
      ))}
      {check('customText', 'Added pages’ text', 'Added pages keep their headings either way; tick to keep their body text too')}
      <span className={eyebrow}>Who can use it</span>
      <SegGroup role="group" label="Who can use it" thumbClass="bg-white shadow-sm" className="flex rounded-lg bg-teton-almost-white p-0.5 text-xs">
        {(
          [
            [false, 'Just me'],
            [true, 'Everyone'],
          ] as const
        ).map(([v, label]) => (
          <button key={label} type="button" aria-pressed={shared === v} className={`flex-1 px-2 py-1.5 rounded-md font-semibold transition-colors duration-200 ${shared === v ? 'text-teton-ink' : 'text-teton-ui-gray hover:text-teton-ink'}`} onClick={() => setShared(v)}>
            {label}
          </button>
        ))}
      </SegGroup>
      {error && <p className="mt-2 text-xs text-[#9A2E1C]" role="alert">{error}</p>}
      <div className="mt-4 flex justify-end gap-2">
        <button type="button" className="btn-ghost" onClick={onClose}>Cancel</button>
        <button type="button" className="btn-primary disabled:opacity-40" disabled={!name.trim() || busy || (persona === 'Other' && !other.trim())} onClick={() => void save()}>
          {busy ? 'Saving…' : 'Save template'}
        </button>
      </div>
    </Dialog>
  );
}
