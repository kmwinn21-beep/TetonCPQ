'use client';

/**
 * Starting a deal room from a template or another deal's room, saving one as a template, and finishing one that was
 * built that way (its slots and the Your Team note).
 */
import { useEffect, useMemo, useState } from 'react';
import { Collapse } from '@/components/form/fields';
import { SegGroup } from '@/components/form/SegGroup';
import { isOnePager } from '@/lib/proposal/onePager';
import { DOC_TYPE_INFO } from '@/lib/proposal/docs';
import { isSlot, type BuiltFrom, type Resource, type RoomSettings } from '@/lib/resources/model';
import type { RoomTemplate } from '@/lib/data/roomTemplates';
import type { RoomStyle } from '@/lib/resources/site';
import type { RoomSource } from '@/lib/data/roomTemplates';
import type { RoomDocOption } from '@/lib/resources/roomDocs';
import type { FloorPlanInfo } from '@/lib/data/dealRooms';

async function call<T>(url: string, method = 'GET', body?: unknown): Promise<T> {
  const r = await fetch(url, { method, cache: 'no-store', headers: body === undefined ? undefined : { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
  const j = (await r.json().catch(() => ({}))) as T & { error?: string };
  if (!r.ok) throw new Error(j.error ?? 'Something went wrong. Try again.');
  return j;
}

const KIND_ICON: Record<string, [string, string]> = {
  file: ['📎', '#E5EEFB'],
  video: ['▶', '#F3E8FB'],
  embed: ['▤', '#F3E8FB'],
  link: ['🔗', '#E5EEFB'],
  onepager: ['✓', '#E6F4EC'],
  floorplan: ['🗺', '#FFF3D6'],
  document: ['📄', '#E6F4EC'],
};
const slotWord = (kind: Resource['kind']) => (kind === 'document' ? 'document' : kind === 'onepager' ? 'one pager' : 'floor plan');
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

const btn = 'h-10 px-4 rounded-[10px] border border-[#D5D9DE] bg-white text-[13px] font-semibold text-teton-ink hover:bg-[#FAF8F4] disabled:opacity-40';
const blue = 'h-10 px-4 rounded-[10px] bg-[#3F8CEA] text-[13px] font-semibold text-white hover:bg-[#2F7AD6] disabled:opacity-40';

function Box({ on, onChange, label, sub, disabled }: { on: boolean; onChange: (v: boolean) => void; label: string; sub?: string; disabled?: boolean }) {
  return (
    <label className={`flex items-start gap-2.5 py-2.5 border-b border-[#F1EEE8] last:border-0 ${disabled ? 'opacity-50' : 'cursor-pointer'}`}>
      <input type="checkbox" className="mt-0.5 h-[18px] w-[18px] flex-none accent-[#3F8CEA]" checked={on} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span className="min-w-0">
        <b className="block text-[13px]">{label}</b>
        {sub && <small className="block mt-0.5 text-[12px] leading-snug text-[#6B7380]">{sub}</small>}
      </span>
    </label>
  );
}

/** A dialog over the editor (Esc and the scrim close it). */
function Modal({ label, wide, onClose, children }: { label: string; wide?: boolean; onClose: () => void; children: React.ReactNode }) {
  const [out, setOut] = useState(false);
  const close = () => (setOut(true), setTimeout(onClose, 160));
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && (e.stopImmediatePropagation(), close());
    window.addEventListener('keydown', k, true);
    return () => window.removeEventListener('keydown', k, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div data-res-modal className={`fixed inset-0 z-[110] flex items-end sm:items-center justify-center bg-[rgba(20,24,31,.4)] sm:p-6 transition-opacity duration-150 motion-reduce:transition-none ${out ? 'opacity-0' : '[animation:fadeIn_.15s_ease-out] motion-reduce:[animation:none]'}`} onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div role="dialog" aria-modal="true" aria-label={label} className={`flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-[18px] sm:rounded-[18px] bg-white shadow-[0_30px_80px_rgba(0,0,0,.25)] ${wide ? 'sm:max-w-[1080px]' : 'sm:max-w-[620px]'} ${out ? '' : '[animation:fadeScale_.18s_ease-out] motion-reduce:[animation:none]'}`}>
        {children}
      </div>
    </div>
  );
}
function ModalHead({ eyebrow, title, onClose }: { eyebrow: string; title: string; onClose: () => void }) {
  return (
    <div className="flex items-start gap-3 border-b border-[#EEEAE3] px-5 sm:px-6 pt-4 pb-3.5">
      <div className="min-w-0">
        <p className="text-[10.5px] font-extrabold uppercase tracking-[1.8px] text-[#8A919C]">{eyebrow}</p>
        <h2 className="mt-0.5 text-[19px] font-semibold tracking-[-.2px]">{title}</h2>
      </div>
      <button type="button" aria-label="Close" onClick={onClose} className="ml-auto h-9 w-9 flex-none rounded-lg text-[18px] text-[#8A919C] hover:bg-[#F6F3EE]">
        ✕
      </button>
    </div>
  );
}

// ---------------------------------------------------------------- the starting choice

type StartData = { templates: RoomTemplate[]; sources: RoomSource[]; me: number };

function TemplateCard({ t, on, onPick, customer }: { t: RoomTemplate; on: boolean; onPick: () => void; customer: string }) {
  const slots = t.cards.filter((c) => c.slot).length;
  return (
    <button type="button" onClick={onPick} aria-pressed={on} className={`text-left rounded-[14px] border bg-white overflow-hidden transition-shadow duration-150 motion-reduce:transition-none ${on ? 'border-transparent shadow-[0_0_0_2px_#3F8CEA]' : 'border-[#E3DED4] hover:shadow-[0_0_0_1.5px_#C9CDD3]'}`}>
      <span className="flex gap-2 bg-[#F1EEE8] p-3 h-[112px]" aria-hidden="true">
        <span className="flex w-[48%] flex-col gap-1.5 overflow-hidden">
          {t.cards.slice(0, 4).map((c) => (
            <span key={c.ref} className="flex h-5 items-center gap-1.5 rounded-md bg-white px-1.5 text-[9px] text-[#5A616C] whitespace-nowrap overflow-hidden">
              <i className="h-2.5 w-2.5 flex-none rounded-[3px]" style={{ background: KIND_ICON[c.kind]?.[1] ?? '#EEE' }} />
              {c.title.replace(/\{customer\}/gi, customer || 'the deal')}
            </span>
          ))}
        </span>
        <span className="flex-1 rounded-md bg-white p-2">
          <span className="block h-1.5 w-3/5 rounded bg-[#ECE8DF]" />
          <span className="mt-1.5 block h-1.5 rounded bg-[#ECE8DF]" />
          <span className="mt-1.5 block h-1.5 w-4/5 rounded bg-[#ECE8DF]" />
        </span>
      </span>
      <span className="block px-3.5 pt-3 pb-3.5">
        <b className="block text-[14px]">
          {t.name}
          {!t.shared && <span className="ml-1.5 rounded-full bg-[#F6F3EE] px-2 py-0.5 align-middle text-[10.5px] font-semibold text-[#4A515C]">Mine</span>}
        </b>
        {t.description && <span className="mt-1 block text-[12.5px] leading-snug text-[#6B7380]">{t.description}</span>}
        <span className="mt-2 flex flex-wrap gap-1.5 text-[11px] font-semibold">
          <span className={`rounded-full px-2 py-0.5 ${t.room.style === 'website' ? 'bg-[#E6F4EC] text-[#2F7A52]' : 'bg-[#F6F3EE] text-[#4A515C]'}`}>{t.room.style === 'website' ? 'Website' : 'Classic'}</span>
          <span className="rounded-full bg-[#F6F3EE] px-2 py-0.5 text-[#4A515C]">{t.room.style === 'website' ? plural(t.room.siteSections.length, 'section') : plural(t.room.sections.length, 'section')}</span>
          <span className="rounded-full bg-[#F6F3EE] px-2 py-0.5 text-[#4A515C]">{plural(t.cards.length, 'card')}</span>
          {slots > 0 && <span className="rounded-full bg-[#EAF2FD] px-2 py-0.5 text-[#2563B8]">{plural(slots, 'slot')} to fill</span>}
          {t.used > 0 && <span className="rounded-full bg-[#F6F3EE] px-2 py-0.5 text-[#4A515C]">Used {t.used}×</span>}
        </span>
      </span>
    </button>
  );
}

const ART: Record<RoomStyle, React.ReactNode> = {
  website: (
    <svg viewBox="0 0 160 80" className="w-full h-auto" aria-hidden="true">
      <rect x="6" y="6" width="148" height="22" rx="5" fill="#1E1E1E" />
      <circle cx="18" cy="17" r="5" fill="#66C995" />
      <rect x="30" y="14" width="44" height="6" rx="3" fill="#4A4E56" />
      <rect x="6" y="32" width="148" height="6" rx="3" fill="#E5E0D6" />
      <rect x="6" y="42" width="30" height="32" rx="4" fill="#E5E0D6" opacity=".6" />
      <rect x="40" y="42" width="114" height="14" rx="4" fill="#fff" stroke="#E5E0D6" />
      <rect x="40" y="60" width="114" height="14" rx="4" fill="#fff" stroke="#E5E0D6" />
    </svg>
  ),
  classic: (
    <svg viewBox="0 0 160 80" className="w-full h-auto" aria-hidden="true">
      <rect x="6" y="6" width="44" height="68" rx="5" fill="#E5E0D6" />
      <g fill="#fff">
        <rect x="10" y="12" width="36" height="10" rx="3" />
        <rect x="10" y="26" width="36" height="10" rx="3" />
        <rect x="10" y="40" width="36" height="10" rx="3" />
      </g>
      <rect x="56" y="6" width="98" height="68" rx="5" fill="#fff" stroke="#E5E0D6" />
      <path d="M98 32v16l14-8z" fill="#A9AEB5" />
    </svg>
  ),
};

/** Website or classic, for the room being started. */
function StylePick({ style, onPick }: { style: RoomStyle; onPick: (s: RoomStyle) => void }) {
  const opts: Array<[RoomStyle, string, string]> = [
    ['website', 'Website room', 'Pages and sections like a site: a header, page tabs, embeds and your cards.'],
    ['classic', 'Classic room', 'Resource cards in a sidebar, on one page: the room reps use today.'],
  ];
  return (
    <>
      <p className="mt-7 text-[10.5px] font-extrabold uppercase tracking-[1.8px] text-[#8A919C]">Room style</p>
      <div className="mt-2.5 grid gap-2.5 sm:gap-4 grid-cols-2" role="radiogroup" aria-label="Room style">
        {opts.map(([k, title, sub]) => (
          <button key={k} type="button" role="radio" aria-checked={style === k} onClick={() => onPick(k)} className={`flex flex-col sm:flex-row sm:items-center gap-2.5 sm:gap-4 text-left rounded-2xl border bg-white p-3 sm:p-3.5 transition-shadow duration-150 motion-reduce:transition-none ${style === k ? 'border-transparent shadow-[0_0_0_2px_#3F8CEA]' : 'border-[#E3DED4] hover:shadow-[0_0_0_1.5px_#C9CDD3]'}`}>
            <span className="block w-full sm:w-[132px] flex-none rounded-[10px] bg-[#F6F3EE] p-2">{ART[k]}</span>
            <span className="min-w-0">
              <b className="flex flex-wrap items-center gap-1.5 text-[14px] sm:text-[14.5px]">
                {title}
                {k === 'website' && <span className="rounded-full bg-[#E6F4EC] px-2 py-0.5 text-[10.5px] font-bold text-[#2F7A52]">Default</span>}
              </b>
              <span className="mt-1 block text-[12px] sm:text-[12.5px] leading-snug text-[#6B7380]">{sub}</span>
            </span>
          </button>
        ))}
      </div>
      <p className="mt-2 text-[12px] text-[#8A919C]">You can switch styles later from the room’s ⋯ menu. Your content comes with you.</p>
    </>
  );
}

/**
 * How do you want to start? A template, another deal's room, or blank. `replacing`: the room already has cards (Start
 * over), so starting replaces them.
 */
export function RoomStart({ quoteId, customer, replacing, onStarted, onCancel, initial = 'template', currentStyle = null }: { quoteId: number; customer: string; replacing: number; onStarted: () => void; onCancel?: () => void; initial?: 'template' | 'copy'; /** Starting over: the room's style now (a new room starts as a website). */ currentStyle?: RoomStyle | null }) {
  const [data, setData] = useState<StartData | null>(null);
  // The room's style: a template's own until the rep picks one.
  const [style, setStyleState] = useState<RoomStyle>(currentStyle ?? 'website');
  const [styleSet, setStyleSet] = useState(!!currentStyle);
  const chooseStyle = (v: RoomStyle) => (setStyleState(v), setStyleSet(true));
  const pickTemplate = (t: RoomTemplate | undefined) => {
    setPick(t?.id ?? null);
    if (t && !styleSet) setStyleState(t.room.style);
  };
  const [error, setError] = useState<string | null>(null);
  const [choice, setChoice] = useState<'template' | 'copy' | 'blank'>(initial);
  const [pick, setPick] = useState<number | null>(null);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [copying, setCopying] = useState(initial === 'copy');
  const [preview, setPreview] = useState(false);
  useEffect(() => {
    call<StartData>(`/api/quotes/${quoteId}/resources/start`).then(
      (j) => (setData(j), pickTemplate(j.templates[0]), j.templates.length || initial === 'copy' || setChoice(j.sources.length ? 'copy' : 'blank')),
      (e: Error) => setError(e.message),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quoteId, initial]);
  const shown = useMemo(() => (data?.templates ?? []).filter((t) => !q.trim() || `${t.name} ${t.description ?? ''}`.toLowerCase().includes(q.trim().toLowerCase())), [data, q]);
  const picked = data?.templates.find((t) => t.id === pick) ?? null;
  const confirmReplace = () => !replacing || window.confirm(`This replaces the ${plural(replacing, 'card')} in this room. Its views and comments stay in Activity.`);
  const go = async () => {
    if (choice === 'copy') return setCopying(true);
    if (!confirmReplace()) return;
    setBusy(true);
    setError(null);
    try {
      await call(`/api/quotes/${quoteId}/resources/start`, 'POST', choice === 'template' ? { from: 'template', templateId: pick, style } : { from: 'blank', style });
      onStarted();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };
  const opts: Array<['template' | 'copy' | 'blank', string, string, string, string | null]> = [
    ['template', '🧩', 'Use a template', 'Your team’s ready-made rooms: sections, cards, pages and the Your Team page.', data && data.templates.length ? (data.templates.length > 1 ? `${data.templates.length} templates` : '1 template') : 'None saved yet'],
    ['copy', '⧉', 'Copy another deal’s room', 'Start from a room you’ve already built. Its prospect activity and comments stay behind.', data ? (data.sources.length ? `${plural(data.sources.length, 'deal')} to copy from` : 'No other rooms yet') : null],
    ['blank', '＋', 'Start blank', style === 'website' ? 'A welcome, a mutual action plan, your team and a next step, ready to fill.' : 'The four standard sections and the Your Team page, nothing else.', null],
  ];
  return (
    <div className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-8 pt-8 sm:pt-11 pb-16">
      <div className="mx-auto max-w-[960px]">
        <div className="text-left sm:text-center">
          <p className="text-[10.5px] font-extrabold uppercase tracking-[1.8px] text-[#8A919C]">{replacing ? 'Start over' : 'New deal room'}</p>
          <h1 className="mt-1.5 text-[22px] sm:text-[26px] font-semibold tracking-[-.4px]">How do you want to start?</h1>
          <p className="mt-1 text-[13px] text-[#6B7380]">You can change everything afterwards. Nothing is shared until you send the link.</p>
        </div>
        {error && <p role="alert" className="mt-4 rounded-lg bg-[#FDF0EE] px-3 py-2 text-[12.5px] text-[#B4442C]">{error}</p>}
        <StylePick style={style} onPick={chooseStyle} />
        <p className="mt-7 text-[10.5px] font-extrabold uppercase tracking-[1.8px] text-[#8A919C]">Start from</p>
        <div className="mt-2.5 grid gap-2.5 sm:gap-4 sm:grid-cols-3" role="radiogroup" aria-label="How to start">
          {opts.map(([k, icon, title, sub, note]) => (
            <button key={k} type="button" role="radio" aria-checked={choice === k} disabled={(k === 'template' && !!data && !data.templates.length) || (k === 'copy' && !!data && !data.sources.length)} onClick={() => setChoice(k)} className={`relative flex sm:block gap-3 text-left rounded-2xl border bg-white p-4 sm:p-[18px] transition-shadow duration-150 motion-reduce:transition-none disabled:opacity-50 ${choice === k ? 'border-transparent shadow-[0_0_0_2px_#3F8CEA]' : 'border-[#E3DED4] hover:shadow-[0_0_0_1.5px_#C9CDD3]'}`}>
              <span className="grid h-[38px] w-[38px] flex-none place-items-center rounded-[10px] bg-[#F6F3EE] text-[18px] sm:mb-3" aria-hidden="true">{icon}</span>
              <span className="min-w-0">
                <b className="block text-[14.5px]">{title}</b>
                <span className="mt-1 block text-[12.5px] leading-snug text-[#6B7380]">{sub}</span>
                {note && <span className="mt-1.5 block text-[11.5px] font-semibold text-[#8A919C]">{note}</span>}
              </span>
            </button>
          ))}
        </div>
        <Collapse open={choice === 'template' && !!data?.templates.length}>
          <div className="mt-7">
            <div className="flex flex-wrap items-end gap-3">
              <div>
                <p className="text-[10.5px] font-extrabold uppercase tracking-[1.8px] text-[#8A919C]">Templates</p>
                <p className="mt-0.5 text-[12.5px] text-[#6B7380]">Shared with the team, plus your own.</p>
              </div>
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search templates" aria-label="Search templates" className="ml-auto h-10 w-full sm:w-[240px] rounded-[10px] border border-[#D5D9DE] bg-white px-3 text-[13px] outline-none focus:border-[#3F8CEA]" />
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {shown.map((t) => (
                <TemplateCard key={t.id} t={t} on={pick === t.id} onPick={() => pickTemplate(t)} customer={customer} />
              ))}
              {!shown.length && <p className="text-[13px] text-[#6B7380]">No template matches “{q}”.</p>}
            </div>
            <Collapse open={preview && !!picked}>
              {picked && (
                <div className="mt-4 rounded-2xl border border-[#E3DED4] bg-white p-4">
                  <p className="text-[12.5px] text-[#6B7380]">What “{picked.name}” puts in {customer || 'this'}’s room:</p>
                  {picked.room.sections.map((s) => {
                    const cs = picked.cards.filter((c) => c.sectionId === s.id);
                    return cs.length ? (
                      <div key={s.id} className="mt-3">
                        <p className="text-[10.5px] font-extrabold uppercase tracking-[1.6px] text-[#8A919C]">{s.name}</p>
                        {cs.map((c) => (
                          <p key={c.ref} className={`mt-1.5 flex items-center gap-2 rounded-[10px] border px-2.5 py-2 text-[12.5px] ${c.slot ? 'border-dashed border-[#9CC0EE] bg-[#F6F9FE]' : 'border-[#E8E4DC]'}`}>
                            <i className="grid h-6 w-6 flex-none place-items-center rounded-md not-italic" style={{ background: KIND_ICON[c.kind]?.[1] }}>{KIND_ICON[c.kind]?.[0]}</i>
                            <b className="min-w-0 flex-1 truncate">{c.title.replace(/\{customer\}/gi, customer)}</b>
                            {c.slot ? <span className="text-[11px] font-semibold text-[#2563B8]">Pick this deal’s {slotWord(c.kind)}</span> : c.libraryItemId ? <span className="text-[11px] font-semibold text-[#5B3FA8]">📚 Library</span> : null}
                          </p>
                        ))}
                      </div>
                    ) : null;
                  })}
                </div>
              )}
            </Collapse>
          </div>
        </Collapse>
        <div className="mt-7 flex flex-col-reverse sm:flex-row sm:justify-center gap-2.5">
          {onCancel && (
            <button type="button" className={btn} onClick={onCancel}>
              Cancel
            </button>
          )}
          {choice === 'template' && picked && (
            <button type="button" className={btn} onClick={() => setPreview((p) => !p)} aria-expanded={preview}>
              {preview ? 'Hide preview' : 'Preview template'}
            </button>
          )}
          <button type="button" className={`${blue} sm:min-w-[200px] h-11 sm:h-10`} disabled={busy || !data || (choice === 'template' && !picked)} onClick={() => void go()}>
            {busy ? 'Building the room…' : choice === 'template' ? (picked ? `Use “${picked.name}”` : 'Pick a template') : choice === 'copy' ? 'Pick a deal…' : 'Start blank'}
          </button>
        </div>
      </div>
      {copying && data && (
        <CopyRoomDialog
          quoteId={quoteId}
          me={data.me}
          sources={data.sources}
          replacing={replacing}
          style={style}
          onClose={() => setCopying(false)}
          onDone={() => (setCopying(false), onStarted())}
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------- copy another deal's room

type Preview = { customer: string; target: string; settings: RoomSettings; resources: Array<Resource & { fromLibrary: boolean }>; mentions: number };

export function CopyRoomDialog({ quoteId, me, sources, replacing, style, onClose, onDone }: { quoteId: number; me: number; sources: RoomSource[]; replacing: number; /** The room's style (else the copied room's). */ style?: RoomStyle; onClose: () => void; onDone: () => void }) {
  const [scope, setScope] = useState<'mine' | 'all'>(sources.some((s) => s.ownerId === me) ? 'mine' : 'all');
  const [q, setQ] = useState('');
  const [from, setFrom] = useState<number | null>(null);
  const [p, setP] = useState<Preview | null>(null);
  const [cards, setCards] = useState<Set<number>>(new Set());
  const [o, setO] = useState({ sections: true, team: true, cardSettings: false, novelty: true });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const list = sources.filter((s) => (scope === 'all' || s.ownerId === me) && (!q.trim() || s.customer.toLowerCase().includes(q.trim().toLowerCase())));
  useEffect(() => {
    if (from == null && list.length) setFrom(list[0].quoteId);
  }, [list, from]);
  useEffect(() => {
    if (from == null) return;
    setP(null);
    call<Preview>(`/api/quotes/${quoteId}/resources/start?from=${from}`).then(
      (j) => {
        setP(j);
        // Floor plans start unticked (they're that deal's own; ticked, they come over as slots).
        setCards(new Set(j.resources.filter((r) => r.kind !== 'floorplan').map((r) => r.id)));
        setO((x) => ({ ...x, novelty: j.settings.novelty }));
      },
      (e: Error) => setError(e.message),
    );
  }, [from, quoteId]);
  const copy = async () => {
    if (replacing && !window.confirm(`This replaces the ${plural(replacing, 'card')} in this room. Its views and comments stay in Activity.`)) return;
    setBusy(true);
    setError(null);
    try {
      await call(`/api/quotes/${quoteId}/resources/start`, 'POST', { from: 'deal', fromQuoteId: from, cardIds: [...cards], ...o, style });
      onDone();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };
  const close = onClose;
  const tag = (r: Resource) => (!cards.has(r.id) ? ['Left out', 'bg-[#F3F1EC] text-[#8A919C]'] : SLOT_KIND(r.kind) ? ['Becomes a slot', 'bg-[#EAF2FD] text-[#2563B8]'] : ['Copied', 'bg-[#E6F4EC] text-[#2F9E6B]']);
  const short = (n: string) => n.split(/\s+/).slice(0, 2).join(' ');
  return (
    <Modal label="Copy a deal room" wide onClose={close}>
      <ModalHead eyebrow="Copy a deal room" title="Start from another deal’s room" onClose={close} />
      <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] overflow-y-auto overflow-x-hidden md:overflow-hidden md:grid-cols-[300px_1fr_300px]">
        <div className="min-w-0 border-b md:border-b-0 md:border-r border-[#EEEAE3] p-3.5 md:overflow-y-auto">
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search deals" aria-label="Search deals" className="h-10 w-full rounded-[10px] border border-[#D5D9DE] px-3 text-[13px] outline-none focus:border-[#3F8CEA]" />
          <SegGroup className="relative mt-2.5 mb-1.5 inline-flex rounded-[10px] bg-[#F1EEE8] p-[3px] gap-0.5" thumbClass="bg-white shadow-sm rounded-[8px]" label="Whose deals">
            {(['mine', 'all'] as const).map((k) => (
              <button key={k} type="button" role="radio" aria-checked={scope === k} onClick={() => setScope(k)} className={`relative z-[1] h-8 px-3.5 rounded-[8px] text-[12.5px] font-semibold transition-colors duration-200 ${scope === k ? 'text-teton-ink' : 'text-[#6B7380]'}`}>
                {k === 'mine' ? 'Mine' : 'Everyone’s'}
              </button>
            ))}
          </SegGroup>
          <div className="-mx-3.5 flex snap-x snap-mandatory scroll-px-3.5 gap-2 overflow-x-auto overscroll-x-contain px-3.5 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:mx-0 md:block md:snap-none md:overflow-visible md:px-0">
            {list.map((s) => (
              <button key={s.quoteId} type="button" onClick={() => setFrom(s.quoteId)} aria-pressed={from === s.quoteId} className={`flex w-[78%] max-w-[300px] flex-none snap-start md:w-full md:max-w-none items-center gap-2.5 rounded-[10px] px-3 py-2.5 text-left border md:border-0 ${from === s.quoteId ? 'border-transparent bg-[#EAF2FD] shadow-[inset_3px_0_0_#3F8CEA]' : 'border-[#E8E4DC] bg-white md:bg-transparent hover:bg-[#F6F3EE]'}`}>
                <span className="grid h-[30px] w-[30px] flex-none place-items-center rounded-lg bg-[#E8E4DC] text-[11px] font-bold text-[#5A616C]">{s.customer.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase()}</span>
                <span className="min-w-0 flex-1">
                  <b className="block truncate text-[13px]">{s.customer}</b>
                  <small className="block text-[11.5px] text-[#6B7380]">{s.ownerId === me ? 'You' : s.ownerName ?? 'Unassigned'} · {plural(s.cards, 'card')}</small>
                </span>
                <span className="flex-none text-right text-[11px] text-[#6B7380]">{s.opens ? `Opened ${s.opens}×` : 'Not opened'}</span>
              </button>
            ))}
            {!list.length && <p className="px-1 py-3 text-[12.5px] text-[#6B7380]">{scope === 'mine' ? 'None of your deals has a room yet. Try Everyone’s.' : 'No deal matches.'}</p>}
          </div>
          <p className="mt-2 hidden md:block px-1 text-[11.5px] leading-snug text-[#8A919C]">Only deals whose room has cards. “Opened” is how often their prospects opened it: a hint for which rooms worked.</p>
        </div>
        <div className="min-w-0 bg-[#FAF8F4] p-4 md:overflow-y-auto">
          {!p ? (
            <p className="py-10 text-center text-[13px] text-[#6B7380]">{from == null ? 'Pick a deal.' : 'Loading its room…'}</p>
          ) : (
            <>
              <p className="text-[10.5px] font-extrabold uppercase tracking-[1.6px] text-[#8A919C]">{short(p.customer)}’s room · tick what comes over</p>
              {p.settings.sections.map((s) => {
                const cs = p.resources.filter((r) => r.sectionId === s.id);
                return cs.length ? (
                  <div key={s.id} className="mt-3">
                    <p className="text-[10.5px] font-extrabold uppercase tracking-[1.6px] text-[#8A919C]">{s.name}</p>
                    {cs.map((r) => {
                      const [t, cls] = tag(r);
                      return (
                        <label key={r.id} className={`mt-1.5 flex cursor-pointer items-center gap-2.5 rounded-[10px] border border-[#E8E4DC] bg-white px-2.5 py-2 text-[12.5px] transition-opacity duration-150 ${cards.has(r.id) ? '' : 'opacity-60'}`}>
                          <input type="checkbox" className="h-4 w-4 flex-none accent-[#3F8CEA]" checked={cards.has(r.id)} onChange={(e) => setCards((x) => { const n = new Set(x); if (e.target.checked) n.add(r.id); else n.delete(r.id); return n; })} />
                          <i className="grid h-6 w-6 flex-none place-items-center rounded-md not-italic" style={{ background: KIND_ICON[r.kind]?.[1] }}>{KIND_ICON[r.kind]?.[0]}</i>
                          <span className="min-w-0 flex-1">
                            <b className="block truncate">{r.title}</b>
                            <small className="block text-[11px] text-[#6B7380]">{r.kind === 'floorplan' ? 'That deal’s own floor plan' : r.kind === 'document' ? 'A document from that deal’s proposal' : r.kind === 'onepager' ? 'A one pager from that deal’s proposal' : r.fromLibrary ? 'From the library' : r.file ? 'Uploaded file' : r.kind === 'link' ? 'Link' : 'Embedded'}</small>
                          </span>
                          <span className={`flex-none rounded-full px-2 py-0.5 text-[10.5px] font-bold ${cls}`}>{t}</span>
                        </label>
                      );
                    })}
                  </div>
                ) : null;
              })}
            </>
          )}
        </div>
        <div className="min-w-0 border-t md:border-t-0 md:border-l border-[#EEEAE3] p-4 md:overflow-y-auto">
          <p className="text-[10.5px] font-extrabold uppercase tracking-[1.6px] text-[#8A919C]">Bring along</p>
          <Box on={o.sections} onChange={(v) => setO({ ...o, sections: v })} label="Sections and their order" sub={p ? plural(p.settings.sections.length, 'section') : undefined} />
          <Box on={o.team} onChange={(v) => setO({ ...o, team: v })} label="Your Team page" sub="Heading, note and people. You stay the main contact." />
          <Box on={o.cardSettings} onChange={(v) => setO({ ...o, cardSettings: v })} label="Card settings" sub="Recommended, hidden, download and comment switches." />
          <Box on={o.novelty} onChange={(v) => setO({ ...o, novelty: v })} label="Teton Novelty Mode" sub={p ? (p.settings.novelty ? `On in ${short(p.customer)}’s room` : `Off in ${short(p.customer)}’s room`) : undefined} />
          <p className="mt-4 text-[10.5px] font-extrabold uppercase tracking-[1.6px] text-[#8A919C]">Never copied</p>
          <p className="mt-1.5 text-[12.5px] leading-relaxed text-[#6B7380]">Its views, comments and replies, the people on its link, and that deal’s floor plans and documents. A document card becomes a slot that asks for this deal’s own.</p>
          {p && p.mentions > 0 && (
            <p className="mt-3 rounded-[10px] border border-[#D8E6FA] bg-[#F6F9FE] px-3 py-2.5 text-[12.5px] leading-snug text-[#2D4F7C]">
              “{p.customer}” appears in {plural(p.mentions, 'card title')}. They’ll read <b>{p.target}</b>.
            </p>
          )}
        </div>
      </div>
      {error && <p role="alert" className="bg-[#FDF0EE] px-5 py-2 text-[12.5px] text-[#B4442C]">{error}</p>}
      <div className="flex flex-wrap items-center gap-2.5 border-t border-[#EEEAE3] bg-[#FCFBF9] px-5 sm:px-6 py-3.5">
        <span className="hidden sm:block text-[12.5px] text-[#6B7380]">{p ? `${plural(cards.size, 'card')}${o.team ? ' and the Your Team page' : ''} go into ${p.target}’s room.` : ''}</span>
        <span className="flex-1" />
        <button type="button" className={btn} onClick={close}>
          Back
        </button>
        <button type="button" className={blue} disabled={busy || !p || !cards.size} onClick={() => void copy()}>
          {busy ? 'Copying…' : 'Copy into this room'}
        </button>
      </div>
    </Modal>
  );
}
const SLOT_KIND = (k: Resource['kind']) => k === 'document' || k === 'onepager' || k === 'floorplan';

// ---------------------------------------------------------------- save as template

export function SaveTemplateDialog({ quoteId, customer, resources, update, onClose, onSaved }: { quoteId: number; customer: string; resources: Resource[]; /** Update this template instead of making a new one. */ update: { id: number; name: string } | null; onClose: () => void; onSaved: (name: string) => void }) {
  const [name, setName] = useState(update?.name ?? '');
  const [desc, setDesc] = useState('');
  const [shared, setShared] = useState<'me' | 'all'>('all');
  const [keepTeam, setKeepTeam] = useState(false);
  // A recording made with this customer ("Kickoff call with …") is left out by default.
  const [cards, setCards] = useState<Set<number>>(() => new Set(resources.filter((r) => !(r.kind === 'video' && customer.length > 2 && r.title.toLowerCase().includes(customer.toLowerCase()))).map((r) => r.id)));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const slots = resources.filter((r) => cards.has(r.id) && SLOT_KIND(r.kind));
  const left = resources.filter((r) => !cards.has(r.id));
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      if (update) await call(`/api/room-templates/${update.id}`, 'PUT', { quoteId, cardIds: [...cards] });
      else await call('/api/room-templates', 'POST', { quoteId, name, description: desc, shared: shared === 'all', keepTeam, cardIds: [...cards] });
      onSaved(update?.name ?? name);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };
  return (
    <Modal label={update ? 'Update template' : 'Save as template'} onClose={onClose}>
      <ModalHead eyebrow={update ? 'Update template' : 'Save as template'} title={update ? `Update “${update.name}” from this room` : 'Make this room reusable'} onClose={onClose} />
      <div className="min-h-0 flex-1 overflow-y-auto px-5 sm:px-6 pb-4">
        {!update && (
          <>
            <label className="mt-3.5 block">
              <span className="mb-1 block text-[12px] font-bold">Name</span>
              <input autoFocus value={name} maxLength={80} onChange={(e) => setName(e.target.value)} placeholder="e.g. Assisted living · first proposal" className="h-10 w-full rounded-[10px] border border-[#D5D9DE] px-3 text-[14px] outline-none focus:border-[#3F8CEA]" />
            </label>
            <label className="mt-3 block">
              <span className="mb-1 block text-[12px] font-bold">When to use it</span>
              <input value={desc} maxLength={200} onChange={(e) => setDesc(e.target.value)} placeholder="e.g. For a first look: the numbers, one case study, how install works." className="h-10 w-full rounded-[10px] border border-[#D5D9DE] px-3 text-[13.5px] outline-none focus:border-[#3F8CEA]" />
            </label>
            <div className="mt-3">
              <span className="mb-1 block text-[12px] font-bold">Who can use it</span>
              <div className="flex flex-wrap items-center gap-2.5">
                <SegGroup className="relative inline-flex rounded-[10px] bg-[#F1EEE8] p-[3px] gap-0.5" thumbClass="bg-white shadow-sm rounded-[8px]" label="Who can use it">
                  {(['me', 'all'] as const).map((k) => (
                    <button key={k} type="button" role="radio" aria-checked={shared === k} onClick={() => setShared(k)} className={`relative z-[1] h-8 px-4 rounded-[8px] text-[12.5px] font-semibold transition-colors duration-200 ${shared === k ? 'text-teton-ink' : 'text-[#6B7380]'}`}>
                      {k === 'me' ? 'Just me' : 'Everyone'}
                    </button>
                  ))}
                </SegGroup>
                <span className="text-[12px] text-[#6B7380]">{shared === 'all' ? 'Admins can edit or retire team templates.' : 'Only you see it.'}</span>
              </div>
            </div>
          </>
        )}
        <p className="mt-4 mb-1 text-[12px] font-bold">{update ? 'The cards it keeps' : 'What it keeps'}</p>
        <div className="rounded-xl border border-[#EEEAE3] px-3.5">
          {resources.map((r) => (
            <Box key={r.id} on={cards.has(r.id)} onChange={(v) => setCards((x) => { const n = new Set(x); if (v) n.add(r.id); else n.delete(r.id); return n; })} label={r.title} sub={SLOT_KIND(r.kind) ? `Becomes a slot: each room picks its own ${slotWord(r.kind)}` : r.libraryItemId ? 'From the library: rooms built from it get the library’s current file' : undefined} />
          ))}
          {!update && <Box on={keepTeam} onChange={setKeepTeam} label="The people on Your Team" sub={keepTeam ? 'The same main contact and teammates in every room built from it.' : 'Off: whoever uses it becomes the main contact.'} />}
        </div>
        <p className="mt-3 rounded-[10px] border border-[#D8E6FA] bg-[#F6F9FE] px-3 py-2.5 text-[12.5px] leading-snug text-[#2D4F7C]">
          {customer && <>“{customer}” in titles and the Your Team page becomes the new deal’s name. </>}
          {slots.length > 0 && <>Becomes a slot: <b>{slots.map((r) => r.title).join(', ')}</b>. </>}
          {left.length > 0 && <>Left out: <b>{left.map((r) => r.title).join(', ')}</b>.</>}
        </p>
      </div>
      {error && <p role="alert" className="bg-[#FDF0EE] px-5 py-2 text-[12.5px] text-[#B4442C]">{error}</p>}
      <div className="flex flex-wrap items-center gap-2.5 border-t border-[#EEEAE3] bg-[#FCFBF9] px-5 sm:px-6 py-3.5">
        <span className="hidden sm:block text-[12px] text-[#6B7380]">Rooms already built from it aren’t affected by later changes.</span>
        <span className="flex-1" />
        <button type="button" className={btn} onClick={onClose}>
          Cancel
        </button>
        <button type="button" className={blue} disabled={busy || !cards.size || (!update && !name.trim())} onClick={() => void save()}>
          {busy ? 'Saving…' : update ? 'Update template' : 'Save template'}
        </button>
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------- finishing a built room

/** "Built from …: N things to finish before you share." */
export function SetupChecklist({ quoteId, builtFrom, resources, note, onSelect, onChange }: { quoteId: number; builtFrom: BuiltFrom; resources: Resource[]; note: string | null; onSelect: (id: number | 'team') => void; onChange: (b: BuiltFrom | null) => void }) {
  const slots = resources.filter((r) => isSlot(r));
  const patch = (body: Record<string, boolean>) => {
    onChange({ ...builtFrom, ...body });
    void call(`/api/quotes/${quoteId}/resources/start`, 'PATCH', body).catch(() => {});
  };
  const todo = slots.length + (note && !builtFrom.noteChecked ? 1 : 0);
  return (
    <div className="mb-3 rounded-xl border border-[#D8E6FA] bg-white p-3">
      <p className="text-[12.5px] font-bold leading-snug">{builtFrom.kind === 'template' ? `Built from “${builtFrom.name}”` : `Copied from ${builtFrom.name}’s room`}</p>
      <p className="mt-0.5 text-[12px] text-[#6B7380]">{todo ? `${plural(todo, 'thing')} to finish before you share:` : 'All set. Nothing left to finish.'}</p>
      <ul className="mt-1.5">
        {slots.map((r) => (
          <li key={r.id}>
            <button type="button" onClick={() => onSelect(r.id)} className="flex w-full items-start gap-2.5 rounded-lg py-1.5 text-left hover:bg-[#F6F9FE]">
              <span className="mt-0.5 h-4 w-4 flex-none rounded-[5px] border-[1.5px] border-[#C9CDD3]" aria-hidden="true" />
              <span className="min-w-0">
                <b className="block text-[12.5px]">Pick the {r.title} {slotWord(r.kind)}</b>
                <small className="block text-[11.5px] text-[#6B7380]">From this deal · it’s hidden until you do</small>
              </span>
            </button>
          </li>
        ))}
        {note && (
          <li>
            <label className="flex cursor-pointer items-start gap-2.5 py-1.5">
              <input type="checkbox" className="mt-0.5 h-4 w-4 flex-none accent-[#3F8CEA]" checked={builtFrom.noteChecked} onChange={(e) => patch({ noteChecked: e.target.checked })} />
              <span className="min-w-0">
                <button type="button" className="block text-left text-[12.5px] font-bold hover:underline" onClick={() => onSelect('team')}>
                  Check the Your Team note
                </button>
                <small className="block text-[11.5px] text-[#6B7380] line-clamp-1">“{note}”</small>
              </span>
            </label>
          </li>
        )}
      </ul>
      <button type="button" onClick={() => (onChange(null), patch({ dismissed: true }))} className="mt-1 text-[11.5px] font-semibold text-[#3F8CEA] hover:underline">
        {todo ? 'Hide this list' : 'Close'}
      </button>
    </div>
  );
}

/** The main view for a slot: pick this deal's own document, one pager or floor plan. */
export function SlotFiller({ r, docs, plans, resources, onFill }: { r: Resource; docs: RoomDocOption[]; plans: FloorPlanInfo[]; resources: Resource[]; onFill: (patch: { pageId?: string; planId?: number; title?: string }) => Promise<void> }) {
  const [busy, setBusy] = useState<string | null>(null);
  const onePagers = useMemo(
    () => (r.kind === 'onepager' ? [...document.querySelectorAll<HTMLElement>('article#proposal [data-bc-page][data-bc-title]')].filter((el) => isOnePager(el.dataset.bcPage!)).map((el) => ({ id: el.dataset.bcPage!, title: el.dataset.bcTitle! })) : []),
    [r.kind],
  );
  const used = new Set(resources.flatMap((x) => [x.pageId, x.planId == null ? null : `plan${x.planId}`]).filter(Boolean));
  const options: Array<{ key: string; title: string; sub: string; patch: { pageId?: string; planId?: number } }> =
    r.kind === 'document'
      ? docs.map((x) => ({ key: x.id, title: x.name, sub: `${DOC_TYPE_INFO[x.type].label} · ${plural(x.pages, 'page')}`, patch: { pageId: x.id } }))
      : r.kind === 'onepager'
        ? onePagers.map((x) => ({ key: x.id, title: x.title, sub: 'One pager', patch: { pageId: x.id } }))
        : plans.map((x) => ({ key: `plan${x.planId}`, title: x.name.replace(/\.[a-z0-9]{1,6}$/i, ''), sub: `${x.communityName} · ${plural(x.roomsTagged, 'room')} tagged`, patch: { planId: x.planId } }));
  const word = slotWord(r.kind);
  return (
    <div className="mt-4 max-w-[640px] rounded-2xl border-[1.5px] border-dashed border-[#9CC0EE] bg-white p-5 sm:p-6">
      <h3 className="text-[15px] font-semibold">This card is waiting for a {word}</h3>
      <p className="mt-1.5 text-[13px] leading-relaxed text-[#6B7380]">It keeps a place for this deal’s own {word}. The prospect won’t see it until you pick one.</p>
      <div className="mt-4 space-y-1.5">
        {options.map((x) => (
          <div key={x.key} className="flex items-center gap-2.5 rounded-[10px] border border-[#E8E4DC] px-3 py-2">
            <i className="grid h-7 w-7 flex-none place-items-center rounded-md not-italic" style={{ background: KIND_ICON[r.kind]?.[1] }}>{KIND_ICON[r.kind]?.[0]}</i>
            <span className="min-w-0 flex-1">
              <b className="block truncate text-[13px]">{x.title}</b>
              <small className="block text-[11.5px] text-[#6B7380]">{x.sub}</small>
            </span>
            <button type="button" className={`${btn} h-9`} disabled={used.has(x.key) || !!busy} onClick={async () => (setBusy(x.key), await onFill(r.kind === 'floorplan' ? x.patch : { ...x.patch, title: r.title }), setBusy(null))}>
              {used.has(x.key) ? 'In the room' : busy === x.key ? 'Adding…' : 'Use this'}
            </button>
          </div>
        ))}
        {!options.length && (
          <p className="rounded-[10px] bg-[#F6F3EE] px-3 py-2.5 text-[12.5px] text-[#6B7380]">
            {r.kind === 'document' ? 'This deal has no documents in a saved version yet. Make one with the proposal’s + New document, then save a version.' : r.kind === 'onepager' ? 'Open the deal room from the proposal to pick one of its one pagers.' : 'This deal has no scoped floor plans yet. Tag one in Scope Mode first.'}
          </p>
        )}
      </div>
    </div>
  );
}
