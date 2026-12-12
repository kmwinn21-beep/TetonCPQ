'use client';

/**
 * Blank elements on business-case pages (lib/proposal/elems): rendered with the same styles as the built-in cards,
 * tables, strips and boxes, every word editable in place (with {variables} that stay live), and their options
 * (cards per row, rows / columns, fills from the tints in use, pills, totals, pictures) in the options panel.
 */
import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { DEAL_ONLY_GROUPS, formatVar, isSomeDealsVar } from '@/lib/proposal/variables';
import { createPortal } from 'react-dom';
import { DealVarsContext, serialize, TOUCH_TEXT, useProposalText } from './EditableText';
import { useTouchText } from './touchText';
import { CaseStudyOptions, ImpactBody, ResultsBody, StatsBody } from './CaseStudyElems';
import { InPanelCtx, InspRow, InspSeg, InspToggle, inspBtn, inspIconBtn } from './Inspector';
import { fillTemplate, MISSING_TITLE, renderText, tidy } from '@/lib/proposal/text';
import {
  BUILT_IN_PHOTOS,
  FILLS,
  ICONS,
  MAX_COLS,
  MAX_ITEMS,
  MAX_ROWS,
  MIN_ITEMS,
  TONES,
  columnSum,
  newId,
  newItem,
  updateElem,
  type CountIcon,
  type Elem,
  type ElemCol,
  type ElemImage,
  type ElemItem,
  type ElemRow,
  type Fill,
  type Tone,
} from '@/lib/proposal/elems';
import { useMoney } from '@/components/money';

/* ---------- Editable text with variables ---------- */

/** A piece of an element's wording: editable in place (with value chips for {variables}); empty is left out of print. */
export function ElemText({ value, onSave, placeholder = 'Add text', className }: { value: string | undefined; onSave: (v: string) => void; placeholder?: string; className?: string }) {
  const { editable } = useProposalText();
  const vars = useContext(DealVarsContext);
  const [rev, setRev] = useState(0);
  const text = value ?? '';
  // Touch screens: edited from the options panel's Text tab (touchText.ts).
  const touchId = useTouchText({ label: placeholder === 'Add text' ? 'Text' : placeholder.replace(/ \(optional\)$/, ''), value: text, vars, placeholder, save: (next) => onSave(next ?? '') });
  if (!editable) return text ? <span className={className}>{renderText(text, vars)}</span> : null;
  const segments = fillTemplate(text, vars);
  if (touchId)
    return (
      <span data-touch-text={touchId} data-placeholder={placeholder} className={`${TOUCH_TEXT} bc-x-text ${className ?? ''}`}>
        {segments.map((s, i) => ('token' in s ? <span key={i} data-token={s.token} data-missing={s.missing || undefined} className="proposal-value rounded-sm" title={s.missing ? MISSING_TITLE : undefined}>{s.value}</span> : s.text))}
      </span>
    );
  return (
    <span
      key={`${rev}:${text}`}
      contentEditable
      suppressContentEditableWarning
      role="textbox"
      aria-label={placeholder}
      spellCheck
      data-placeholder={placeholder}
      className={`proposal-editable bc-x-text rounded-sm outline-none hover:bg-teton-pale-yellow/60 focus:bg-teton-pale-yellow/60 focus:ring-2 focus:ring-brand-accent/60 empty:inline-block empty:min-w-[3rem] empty:before:content-[attr(data-placeholder)] empty:before:text-[#9AA0A8] empty:before:italic print:empty:before:content-none ${className ?? ''}`}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          (e.currentTarget as HTMLElement).blur();
        }
        if (e.key === 'Escape') {
          const el = e.currentTarget as HTMLElement;
          el.dataset.cancel = '1';
          el.blur();
        }
      }}
      onPaste={(e) => {
        e.preventDefault();
        document.execCommand('insertText', false, tidy(e.clipboardData.getData('text/plain')));
      }}
      onBlur={(e) => {
        const el = e.currentTarget;
        if (el.dataset.cancel) {
          delete el.dataset.cancel;
          setRev((r) => r + 1);
          return;
        }
        // Wait a moment: the value picker may be inserting into this text.
        if (el.dataset.picking) return;
        const next = tidy(serialize(el));
        if (next !== text) onSave(next);
      }}
    >
      {segments.map((s, i) =>
        'token' in s ? (
          <span key={i} contentEditable={false} data-token={s.token} data-missing={s.missing || undefined} className="proposal-value rounded-sm" title={s.missing ? MISSING_TITLE : 'A live value from the deal'}>
            {s.value}
          </span>
        ) : (
          s.text
        ),
      )}
    </span>
  );
}

/* ---------- Fills and tones in use ---------- */

const FILL_CLASS: Record<Fill, string> = { mint: 'bc-x-mint', lav: 'bc-x-lav', coral: 'bc-x-coral', blue: 'bc-x-blue', peach: 'bc-x-peach' };
const FILL_SWATCH: Record<Fill, string> = { mint: '#EEF8F1', lav: '#F3F0FD', coral: '#FDF0EC', blue: '#F5F8FE', peach: '#FEF7F2' };
const FILL_NAME: Record<Fill, string> = { mint: 'Mint', lav: 'Lavender', coral: 'Coral', blue: 'Blue', peach: 'Peach' };
const FILL_FOUND: Record<Fill, string> = { mint: '.bc-hl, .bc-op-col-rm', lav: '.bc-hl2', coral: '.bc-hl3', blue: '.bc-op-col-ble', peach: '.bc-op-col-inov' };
const TONE_CLASS: Record<Tone, string> = { rm: 'bc-sys-rm', ble: 'bc-sys-ble', inov: 'bc-sys-inov' };
const TONE_NAME: Record<Tone, string> = { rm: 'Green', ble: 'Blue', inov: 'Orange' };

/** The column tints the proposal's own tables use right now (custom tables offer only these). */
function useFillsInUse(own: Fill[]): Fill[] {
  const [found, setFound] = useState<Fill[]>(['mint']);
  useEffect(() => {
    const root = document.getElementById('proposal');
    if (!root) return;
    const f = FILLS.filter((x) => root.querySelector(`${FILL_FOUND[x]}`.split(', ').map((s) => `${s}:not(.bc-x *)`).join(', ')));
    setFound((p) => (p.join() === f.join() ? p : f.length ? f : ['mint']));
  }, []);
  return FILLS.filter((x) => found.includes(x) || own.includes(x));
}
function useTonesInUse(own: Tone[]): Tone[] {
  const [found, setFound] = useState<Tone[]>(['rm']);
  useEffect(() => {
    const root = document.getElementById('proposal');
    if (!root) return;
    const t = TONES.filter((x) => root.querySelector(`.${TONE_CLASS[x]}:not(.bc-x *)`));
    setFound((p) => (p.join() === t.join() ? p : t.length ? t : ['rm']));
  }, []);
  return TONES.filter((x) => found.includes(x) || own.includes(x));
}

/* ---------- Pictures ---------- */

export function ElemPicture({ img, onPick }: { img?: ElemImage; onPick?: () => void }) {
  const { editable } = useProposalText();
  const inner = img ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={img.src} alt="" style={{ width: '100%', height: '100%', objectFit: img.fit, objectPosition: `${img.x}% ${img.y}%`, transform: `scale(${img.z})`, transformOrigin: `${img.x}% ${img.y}%`, display: 'block' }} />
  ) : editable ? (
    <span className="bc-x-drop">
      <b>⤒ Add a picture</b>
      <small>Upload or pick</small>
    </span>
  ) : null;
  return (
    <div className={`bc-op-hwi bc-x-pic ${img?.fit === 'contain' ? (img.bg === 'cream' ? 'bc-x-cream' : 'bc-x-white') : ''}`}>
      {editable && onPick ? (
        <button type="button" data-edit-ui className="bc-x-picbtn" onClick={onPick} aria-label={img ? 'Change or crop the picture' : 'Add a picture'}>
          {inner}
          {img && <span className="bc-x-pichint no-print">Change · crop</span>}
        </button>
      ) : (
        inner
      )}
    </div>
  );
}

/** Upload or pick a picture, then crop it to the card's picture area (the frame has the card's own shape). */
function PictureDialog({ aspect, start, onDone, onClose }: { aspect: number; start?: ElemImage; onDone: (img: ElemImage | null) => void; onClose: () => void }) {
  const [img, setImg] = useState<ElemImage | null>(start ?? null);
  const [saved, setSaved] = useState<Array<{ key: string; url: string; name: string }>>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const frame = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; ix: number; iy: number } | null>(null);
  useEffect(() => {
    fetch('/api/me/card-images')
      .then((r) => (r.ok ? r.json() : { images: [] }))
      .then((j) => setSaved(j.images ?? []))
      .catch(() => {});
  }, []);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onClose]);
  const upload = async (f: File) => {
    setErr(null);
    setBusy(true);
    try {
      // Resized in the browser (max 1600 px, WebP keeps transparency) so it's small enough to keep.
      const bmp = await createImageBitmap(f);
      let w = bmp.width;
      let h = bmp.height;
      const s = Math.min(1, 1600 / Math.max(w, h));
      w = Math.round(w * s);
      h = Math.round(h * s);
      const c = document.createElement('canvas');
      let blob: Blob | null = null;
      for (const [scale, q] of [[1, 0.85], [0.8, 0.8], [0.6, 0.75], [0.45, 0.7]] as const) {
        c.width = Math.round(w * scale);
        c.height = Math.round(h * scale);
        c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
        blob = await new Promise<Blob | null>((res) => c.toBlob(res, 'image/webp', q));
        if (blob && blob.size <= 390 * 1024) break;
      }
      if (!blob) throw new Error('Could not read that image');
      const res = await fetch(`/api/me/card-images?name=${encodeURIComponent(f.name)}`, { method: 'POST', headers: { 'content-type': blob.type }, body: blob });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error ?? 'Upload failed');
      setSaved((p) => [j.image, ...p]);
      setImg({ src: j.image.url, x: 50, y: 50, z: 1, fit: 'cover' });
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Upload failed');
    } finally {
      setBusy(false);
    }
  };
  const fw = 380;
  const fh = Math.round(fw / Math.max(0.3, Math.min(4, aspect)));
  return createPortal(
    <div className="fixed inset-0 z-[80] grid place-items-center bg-black/40 p-3 sheet-in" data-edit-ui onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-label="Picture" className="w-[min(560px,100%)] max-h-[95vh] overflow-y-auto rounded-2xl bg-white p-4 text-teton-ink shadow-[0_18px_48px_rgba(15,23,32,.25)]" style={{ fontFamily: 'Inter, system-ui, sans-serif' }}>
        <div className="flex items-center gap-2">
          <h3 className="flex-1 text-[16px] font-bold">{img ? 'Crop picture' : 'Add a picture'}</h3>
          <button type="button" className="w-8 h-8 rounded-lg border border-teton-pale-gray text-teton-ui-gray" onClick={onClose} aria-label="Close">✕</button>
        </div>
        {img && (
          <>
            <p className="mt-1 text-[12px] text-teton-ui-gray">Drag to position, zoom to frame. The frame is the card’s picture area, so what you see is what prints.</p>
            <div className="mt-3 grid place-items-center rounded-xl bg-[#22252B] p-5 select-none">
              <div
                ref={frame}
                className={`relative overflow-hidden rounded-lg ring-2 ring-white touch-none ${img.fit === 'contain' ? (img.bg === 'cream' ? 'bg-[#FBF8F3]' : 'bg-white') : 'bg-[#3A3F47]'}`}
                style={{ width: fw, height: fh, maxWidth: '100%', cursor: 'grab' }}
                onPointerDown={(e) => {
                  (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
                  drag.current = { x: e.clientX, y: e.clientY, ix: img.x, iy: img.y };
                }}
                onPointerMove={(e) => {
                  const d = drag.current;
                  if (!d) return;
                  const k = 100 / (img.z * 1.5);
                  setImg({ ...img, x: Math.min(100, Math.max(0, d.ix - ((e.clientX - d.x) / fw) * k)), y: Math.min(100, Math.max(0, d.iy - ((e.clientY - d.y) / fh) * k)) });
                }}
                onPointerUp={() => (drag.current = null)}
                onWheel={(e) => setImg({ ...img, z: Math.min(4, Math.max(1, img.z - e.deltaY / 500)) })}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={img.src} alt="" draggable={false} style={{ width: '100%', height: '100%', objectFit: img.fit, objectPosition: `${img.x}% ${img.y}%`, transform: `scale(${img.z})`, transformOrigin: `${img.x}% ${img.y}%`, pointerEvents: 'none' }} />
              </div>
            </div>
            <label className="mt-3 flex items-center gap-3 text-[12px] text-teton-ui-gray">
              Zoom
              <input type="range" min={1} max={4} step={0.01} value={img.z} onChange={(e) => setImg({ ...img, z: Number(e.target.value) })} className="flex-1 accent-teton-ink" aria-label="Zoom" />
            </label>
            <div className="mt-2 space-y-1">
              <InspRow label="Fit">
                <InspSeg label="Fit" options={[['cover', 'Fill (crop)'], ['contain', 'Whole picture']] as const} value={img.fit} onChange={(v) => setImg({ ...img, fit: v })} />
              </InspRow>
              {img.fit === 'contain' && (
                <InspRow label="Background">
                  <InspSeg label="Background" options={[['white', 'White'], ['cream', 'Cream']] as const} value={img.bg ?? 'white'} onChange={(v) => setImg({ ...img, bg: v })} />
                </InspRow>
              )}
            </div>
          </>
        )}
        <p className="mt-4 text-[10.5px] font-bold uppercase tracking-[.8px] text-teton-ui-gray">{img ? 'Or use another' : 'Upload, or pick one'}</p>
        <div className="mt-2 flex flex-wrap gap-2">
          <label className={`grid place-items-center w-[72px] h-[50px] rounded-lg border border-dashed border-[#B9B3A8] text-[11px] font-semibold cursor-pointer hover:bg-teton-almost-white ${busy ? 'opacity-50' : ''}`}>
            {busy ? 'Uploading…' : '⤒ Upload'}
            <input type="file" accept="image/png,image/jpeg,image/webp,image/heic" className="sr-only" disabled={busy} onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
          </label>
          {[...BUILT_IN_PHOTOS.map((src) => ({ key: src, url: src, name: src })), ...saved].map((p) => (
            <button key={p.key} type="button" title={p.name} onClick={() => setImg({ src: p.url, x: 50, y: 50, z: 1, fit: BUILT_IN_PHOTOS.includes(p.url) && /Pendant|Pullcord/.test(p.url) ? 'contain' : 'cover' })} className={`w-[72px] h-[50px] rounded-lg border overflow-hidden bg-[#EDEAE4] ${img?.src === p.url ? 'ring-2 ring-[#3F8CEA]' : 'border-teton-off-white'}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.url} alt="" className="w-full h-full object-cover" />
            </button>
          ))}
        </div>
        {err && <p role="alert" className="mt-2 text-[12px] text-[#B4442C]">{err}</p>}
        <p className="mt-2 text-[11px] text-teton-ui-gray">PNG, JPG, WebP or HEIC. Uploads are resized and kept in your saved images.</p>
        <div className="mt-4 flex items-center gap-2">
          {start && (
            <button type="button" className="h-9 px-3 rounded-lg border border-[#F3D3CC] text-[12.5px] font-semibold text-[#C2412D]" onClick={() => onDone(null)}>
              Remove picture
            </button>
          )}
          <span className="flex-1" />
          <button type="button" className="h-9 px-3 rounded-lg border border-teton-pale-gray text-[12.5px] font-semibold" onClick={onClose}>
            Cancel
          </button>
          <button type="button" disabled={!img} className="h-9 px-3 rounded-lg bg-teton-ink text-white text-[12.5px] font-semibold disabled:opacity-40" onClick={() => img && onDone(img)}>
            Use picture
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

/* ---------- The element ---------- */

const Icon = ({ k }: { k: CountIcon }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {k === 'res' && <><circle cx="9" cy="8" r="3.2" /><path d="M3.5 19c.6-3.2 2.8-5 5.5-5s4.9 1.8 5.5 5" /><circle cx="17" cy="9" r="2.4" /><path d="M15.5 14.3c2.3 0 4.2 1.6 4.8 4.7" /></>}
    {k === 's' && <><circle cx="12" cy="12" r="8" /><circle cx="12" cy="12" r="3" fill="currentColor" /></>}
    {k === 'e' && <><rect x="5" y="4" width="14" height="16" rx="3" /><circle cx="12" cy="12" r="3" /></>}
    {k === 'dv' && <><path d="M12 3v9" /><circle cx="12" cy="16" r="4" /></>}
  </svg>
);
const ICON_TINT: Record<CountIcon, string> = { res: 'r', s: 's', e: 'e', dv: 'dv' };

export function ElemBody({ page, el }: { page: string; el: Elem }) {
  const { editable, setLayout } = useProposalText();
  const vars = useContext(DealVarsContext);
  const up = (f: (x: Elem) => Elem) => setLayout((l) => updateElem(l, page, el.key, f));
  const setT = (slot: string) => (v: string) => up((x) => ({ ...x, t: { ...(x.t ?? {}), [slot]: v } }));
  const setItem = (id: string, slot: string) => (v: string) => up((x) => ({ ...x, items: (x.items ?? []).map((it) => (it.id === id ? { ...it, t: { ...it.t, [slot]: v } } : it)) }));
  const items = el.items ?? [];
  const n = Math.max(1, items.length);
  const eyebrow = (editable || el.eb) && (
    <p className="bc-eyebrow bc-gray">
      <ElemText value={el.eb} onSave={(v) => up((x) => ({ ...x, eb: v || undefined }))} placeholder="Heading (optional)" />
    </p>
  );
  const addItem =
    editable && items.length < (MAX_ITEMS[el.kind] ?? 4) ? (
      <button type="button" data-edit-ui className="no-print bc-x-plus" title="Add another" aria-label="Add another" onClick={() => up((x) => ({ ...x, items: [...(x.items ?? []), newItem(x.kind)] }))}>
        +
      </button>
    ) : null;
  const [pic, setPic] = useState<{ id: string; aspect: number } | null>(null);

  switch (el.kind) {
    case 'cards':
      return (
        <div className="bc-x">
          {eyebrow}
          <div className={`bc-unit-cards bc-x-row ${n === 4 ? 'bc-unit-cards-4' : ''}`} style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}>
            {items.map((it) => (
              <div className="bc-dark" key={it.id}>
                <span className="bc-unit-k"><ElemText value={it.t.k} onSave={setItem(it.id, 'k')} placeholder="Card title" /></span>
                <b><ElemText value={it.t.v} onSave={setItem(it.id, 'v')} placeholder="$—" /></b>
                <span className="bc-unit-f"><ElemText value={it.t.u} onSave={setItem(it.id, 'u')} placeholder="per unit · one-time" /></span>
                <span className="bc-unit-e"><ElemText value={it.t.d} onSave={setItem(it.id, 'd')} placeholder="Description" /></span>
                {(editable || it.t.f) && <span className="bc-x-foot"><ElemText value={it.t.f} onSave={setItem(it.id, 'f')} placeholder="Footnote" /></span>}
              </div>
            ))}
            {addItem}
          </div>
        </div>
      );
    case 'tiles':
      return (
        <div className="bc-x">
          {eyebrow}
          <div className="bc-x-row bc-three bc-three-compact" style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}>
            {items.map((it) => (
              <div className="bc-dark" key={it.id}>
                <b><ElemText value={it.t.v} onSave={setItem(it.id, 'v')} placeholder="$—" /></b>
                <span><ElemText value={it.t.c} onSave={setItem(it.id, 'c')} placeholder="What the figure means" /></span>
              </div>
            ))}
            {addItem}
          </div>
        </div>
      );
    case 'counts':
      return (
        <div className="bc-x">
          {eyebrow}
          <div className="bc-x-row">
            <div className="bc-sitetot bc-op-strip" style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}>
              {items.map((it) => (
                <div key={it.id} className={`bc-sitetot-c bc-sitetot-${ICON_TINT[it.icon ?? 's']}`}>
                  <div className="bc-sitetot-top">
                    <span className="bc-sitetot-ic" aria-hidden="true"><Icon k={it.icon ?? 's'} /></span>
                    <b className="bc-sitetot-v"><ElemText value={it.t.v} onSave={setItem(it.id, 'v')} placeholder="0" /></b>
                    <span className="bc-sitetot-k">
                      <ElemText value={it.t.l} onSave={setItem(it.id, 'l')} placeholder="Label" />
                      {(editable || it.t.s) && <small className="bc-opt-sub"><ElemText value={it.t.s} onSave={setItem(it.id, 's')} placeholder="Sub-label" /></small>}
                    </span>
                  </div>
                </div>
              ))}
            </div>
            {addItem}
          </div>
        </div>
      );
    case 'strip':
      return (
        <div className="bc-x">
          {eyebrow}
          <div className="bc-x-row">
            <div className="bc-card bc-op-pcost" style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}>
              {items.map((it, i) => (
                <div key={it.id} className={i === n - 1 && el.fill ? FILL_CLASS[el.fill] : ''}>
                  <span><ElemText value={it.t.l} onSave={setItem(it.id, 'l')} placeholder="Label" /></span>
                  <b><ElemText value={it.t.v} onSave={setItem(it.id, 'v')} placeholder="$—" /></b>
                  <small><ElemText value={it.t.s} onSave={setItem(it.id, 's')} placeholder="Sub-text" /></small>
                </div>
              ))}
            </div>
            {addItem}
          </div>
        </div>
      );
    case 'options':
      return (
        <div className="bc-x">
          {eyebrow}
          <div className="bc-x-row bc-opt-cards" style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}>
            {items.map((it) => (
              <div key={it.id} className={`bc-opt-card bc-opt-card-${it.tone ?? 'rm'}`}>
                <p className="bc-op-ot">
                  <span className="bc-op-cb" aria-hidden="true" />
                  <span className="min-w-0"><ElemText value={it.t.t} onSave={setItem(it.id, 't')} placeholder="Option" /></span>
                </p>
                <div className="bc-opt-cr"><b><ElemText value={it.t.a} onSave={setItem(it.id, 'a')} placeholder="$—" /></b><small><ElemText value={it.t.al} onSave={setItem(it.id, 'al')} placeholder="upfront" /></small></div>
                <div className="bc-opt-cr"><b><ElemText value={it.t.b} onSave={setItem(it.id, 'b')} placeholder="$—" /></b><small><ElemText value={it.t.bl} onSave={setItem(it.id, 'bl')} placeholder="per month" /></small></div>
                {(editable || it.t.f || it.t.fv) && (
                  <div className="bc-opt-cf"><span><ElemText value={it.t.f} onSave={setItem(it.id, 'f')} placeholder="Footer" /></span><b><ElemText value={it.t.fv} onSave={setItem(it.id, 'fv')} placeholder="$—" /></b></div>
                )}
              </div>
            ))}
            {addItem}
          </div>
        </div>
      );
    case 'hardware':
      return (
        <div className="bc-x">
          {eyebrow}
          <div className="bc-x-row">
            <div className={`bc-op-hws bc-x-hws ${el.size === 'large' ? 'bc-x-hw-large' : ''}`} style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}>
              {items.map((it) => (
                <figure key={it.id} className="bc-op-hw" data-x-item={it.id}>
                  <ElemPicture
                    img={it.img}
                    onPick={() => {
                      const box = document.querySelector<HTMLElement>(`[data-x-item="${it.id}"] .bc-op-hwi`);
                      setPic({ id: it.id, aspect: box ? box.offsetWidth / Math.max(1, box.offsetHeight) : 1.3 });
                    }}
                  />
                  <figcaption>
                    <b><ElemText value={it.t.n} onSave={setItem(it.id, 'n')} placeholder="Name" /></b>
                    <span><ElemText value={it.t.d} onSave={setItem(it.id, 'd')} placeholder="Description" /></span>
                  </figcaption>
                </figure>
              ))}
            </div>
            {addItem}
          </div>
          {pic && (
            <PictureDialog
              aspect={pic.aspect}
              start={items.find((x) => x.id === pic.id)?.img}
              onClose={() => setPic(null)}
              onDone={(img) => {
                up((x) => ({ ...x, items: (x.items ?? []).map((it) => (it.id === pic.id ? (img ? { ...it, img } : { id: it.id, t: it.t }) : it)) }));
                setPic(null);
              }}
            />
          )}
        </div>
      );
    case 'callout':
      return (
        <div className="bc-x">
          {eyebrow}
          <div className="bc-callout">
            <b><ElemText value={el.t?.v} onSave={setT('v')} placeholder="$—" /></b>
            <p><ElemText value={el.t?.p} onSave={setT('p')} placeholder="What the figure means" /></p>
          </div>
        </div>
      );
    case 'text':
      return (
        <div className="bc-x">
          {(editable || el.t?.e) && <p className="bc-eyebrow"><ElemText value={el.t?.e} onSave={setT('e')} placeholder="Eyebrow" /></p>}
          {(editable || el.t?.h) && <h2 className="bc-x-h2"><ElemText value={el.t?.h} onSave={setT('h')} placeholder="Heading" /></h2>}
          <p className="bc-lede bc-x-p"><ElemText value={el.t?.p} onSave={setT('p')} placeholder="Paragraph" /></p>
        </div>
      );
    case 'eyebrow':
      return (
        <div className="bc-x">
          <p className="bc-eyebrow"><ElemText value={el.t?.e} onSave={setT('e')} placeholder="Eyebrow" /></p>
        </div>
      );
    case 'note':
      return (
        <div className="bc-x">
          <p className="bc-op-fn bc-x-note"><ElemText value={el.t?.t} onSave={setT('t')} placeholder="Note" /></p>
        </div>
      );
    case 'or':
      return (
        <div className="bc-op-or bc-x" aria-hidden="true">
          <span><ElemText value={el.t?.t} onSave={setT('t')} placeholder="or" /></span>
        </div>
      );
    case 'quote':
      return (
        <div className="bc-x">
          {eyebrow}
          <div className="bc-callout bc-callout-q bc-x-quote">
            <div className="bc-quote">
              <span className="bc-quote-mark" aria-hidden="true">“</span>
              <div>
                <p><ElemText value={el.t?.q} onSave={setT('q')} placeholder="Quote" /></p>
                <div className="bc-quote-who">
                  <span>
                    <b><ElemText value={el.t?.n} onSave={setT('n')} placeholder="Name" /></b>
                    <small><ElemText value={el.t?.r} onSave={setT('r')} placeholder="Role, community" /></small>
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      );
    case 'prepared': {
      const rows = el.rows ?? [];
      const setRow = (id: string, slot: string) => (v: string) => up((x) => ({ ...x, rows: (x.rows ?? []).map((r) => (r.id === id ? { ...r, c: { ...r.c, [slot]: v } } : r)) }));
      return (
        <div className="bc-x bc-x-pf">
          <div className="bc-card bc-op-pf">
            <p className="bc-op-pfh"><ElemText value={el.t?.h} onSave={setT('h')} placeholder="Prepared for" /></p>
            <table>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td><ElemText value={r.c.l} onSave={setRow(r.id, 'l')} placeholder="Label" /></td>
                    <td><ElemText value={r.c.v} onSave={setRow(r.id, 'v')} placeholder="Value" /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      );
    }
    case 'impact':
      return <ImpactBody page={page} el={el} eyebrow={eyebrow} />;
    case 'results':
      return <ResultsBody page={page} el={el} />;
    case 'stats':
      return <StatsBody page={page} el={el} eyebrow={eyebrow} />;
    case 'table':
    case 'checks':
      return <ElemTable page={page} el={el} up={up} vars={vars} eyebrow={eyebrow} />;
  }
}

function ElemTable({ el, up, vars, eyebrow }: { page: string; el: Elem; up: (f: (x: Elem) => Elem) => void; vars: Record<string, string>; eyebrow: React.ReactNode }) {
  const money = useMoney();
  const { editable } = useProposalText();
  const cols = el.cols ?? [];
  const rows = el.rows ?? [];
  const checks = el.kind === 'checks';
  const fillOf = (r: ElemRow | null, c: ElemCol) => {
    const f = r?.fill ?? c.fill;
    return f ? FILL_CLASS[f] : '';
  };
  const setCell = (rid: string, cid: string) => (v: string) => up((x) => ({ ...x, rows: (x.rows ?? []).map((r) => (r.id === rid ? { ...r, c: { ...r.c, [cid]: v } } : r)) }));
  const setSub = (rid: string) => (v: string) => up((x) => ({ ...x, rows: (x.rows ?? []).map((r) => (r.id === rid ? { ...r, sub: v } : r)) }));
  const setHead = (cid: string) => (v: string) => up((x) => ({ ...x, cols: (x.cols ?? []).map((c) => (c.id === cid ? { ...c, h: v } : c)) }));
  // Pills over runs of columns with the same pill.
  const groups: Array<{ pill: string; tone: Tone; span: number; fill: string }> = [];
  if (el.pills)
    for (const c of cols.slice(1)) {
      const g = groups[groups.length - 1];
      if (g && c.pill && g.pill === c.pill && g.tone === (c.tone ?? 'rm')) g.span++;
      else groups.push({ pill: c.pill ?? '', tone: c.tone ?? 'rm', span: 1, fill: c.fill ? FILL_CLASS[c.fill] : '' });
    }
  const total = !checks && el.total && el.total !== 'off';
  return (
    <div className="bc-x">
      {eyebrow}
      <div className={`bc-card bc-tbl bc-op-tbl bc-x-tbl ${el.compact ? 'bc-x-compact' : ''} ${checks ? 'bc-opt-incl' : ''}`}>
        <table>
          <thead>
            {el.pills && (
              <tr className="bc-op-pills">
                <td />
                {groups.map((g, i) => (
                  <td key={i} colSpan={g.span} className={g.fill}>
                    {g.pill ? <span className={`bc-sys ${TONE_CLASS[g.tone]}`}>{g.pill}</span> : null}
                  </td>
                ))}
              </tr>
            )}
            <tr>
              {cols.map((c, i) => (
                <th key={c.id} className={`${i === 0 ? '' : checks ? 'bc-ctr' : 'bc-r'} ${i === 0 ? '' : c.fill ? FILL_CLASS[c.fill] : ''}`}>
                  <ElemText value={c.h} onSave={setHead(c.id)} placeholder={i === 0 ? 'Item' : 'Column'} />
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                {cols.map((c, i) =>
                  i === 0 ? (
                    <td key={c.id} className={`bc-m ${r.fill ? FILL_CLASS[r.fill] : ''}`}>
                      <ElemText value={r.c[c.id]} onSave={setCell(r.id, c.id)} placeholder="Row" />
                      {(r.sub != null || false) && <small className="bc-op-note"><ElemText value={r.sub} onSave={setSub(r.id)} placeholder="Sub-text" /></small>}
                    </td>
                  ) : checks ? (
                    <td key={c.id} className={`bc-ctr ${fillOf(r, c)}`}>
                      {editable ? (
                        <button type="button" className={`bc-opt-mk ${r.m?.[c.id] ? 'bc-opt-on' : ''}`} aria-pressed={!!r.m?.[c.id]} onClick={() => up((x) => ({ ...x, rows: (x.rows ?? []).map((y) => (y.id === r.id ? { ...y, m: { ...(y.m ?? {}), [c.id]: !y.m?.[c.id] } } : y)) }))}>
                          {r.m?.[c.id] ? '✓' : '–'}
                        </button>
                      ) : (
                        <span className={`bc-opt-mk ${r.m?.[c.id] ? 'bc-opt-on' : ''}`}>{r.m?.[c.id] ? '✓' : '–'}</span>
                      )}
                    </td>
                  ) : (
                    <td key={c.id} className={`bc-r ${fillOf(r, c)}`}>
                      <ElemText value={r.c[c.id]} onSave={setCell(r.id, c.id)} placeholder="—" />
                    </td>
                  ),
                )}
              </tr>
            ))}
            {total && (
              <tr className="bc-op-tot">
                {cols.map((c, i) =>
                  i === 0 ? (
                    <td key={c.id}>
                      <ElemText value={el.totalLabel ?? 'Total'} onSave={(v) => up((x) => ({ ...x, totalLabel: v }))} placeholder="Total" />
                    </td>
                  ) : (
                    <td key={c.id} className={`bc-r bc-op-big ${c.fill ? FILL_CLASS[c.fill] : ''}`}>
                      {el.total === 'sum' ? (
                        (el.totalCells?.[c.id] === '-' ? '' : columnSum(rows.map((r) => renderText(r.c[c.id] ?? '', vars)), money))
                      ) : (
                        <ElemText value={el.totalCells?.[c.id]} onSave={(v) => up((x) => ({ ...x, totalCells: { ...(x.totalCells ?? {}), [c.id]: v } }))} placeholder="—" />
                      )}
                    </td>
                  ),
                )}
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {editable && (
        <div data-edit-ui className="no-print bc-opt-addrow">
          {rows.length < MAX_ROWS && (
            <button type="button" onClick={() => up((x) => ({ ...x, rows: [...(x.rows ?? []), { id: newId(), c: {}, ...(checks ? { m: Object.fromEntries((x.cols ?? []).slice(1).map((c) => [c.id, true])) } : {}) }] }))}>
              + Row
            </button>
          )}
          {!checks && rows.length < MAX_ROWS && (
            <button type="button" onClick={() => up((x) => ({ ...x, rows: [...(x.rows ?? []), { id: newId(), c: {}, sub: '' }] }))}>
              + Row with sub-text
            </button>
          )}
          {cols.length < MAX_COLS && (
            <button type="button" onClick={() => up((x) => ({ ...x, cols: [...(x.cols ?? []), { id: newId(), h: '' }] }))}>
              + Column
            </button>
          )}
          <small>Type “{'{'}” in any cell to insert a live value.</small>
        </div>
      )}
    </div>
  );
}

/* ---------- Options panel ---------- */

function Swatches({ value, fills, onChange, label }: { value?: Fill; fills: Fill[]; onChange: (f: Fill | undefined) => void; label: string }) {
  return (
    <span className="inline-flex items-center gap-1" role="radiogroup" aria-label={label}>
      <button type="button" role="radio" aria-checked={!value} title="No fill" onClick={() => onChange(undefined)} className={`w-[18px] h-[18px] rounded-[5px] border border-black/15 bc-x-nofill ${!value ? 'ring-2 ring-teton-ink ring-offset-1' : ''}`} />
      {fills.map((f) => (
        <button key={f} type="button" role="radio" aria-checked={value === f} title={FILL_NAME[f]} onClick={() => onChange(f)} className={`w-[18px] h-[18px] rounded-[5px] border border-black/15 ${value === f ? 'ring-2 ring-teton-ink ring-offset-1' : ''}`} style={{ background: FILL_SWATCH[f] }} />
      ))}
    </span>
  );
}

const move = <T,>(xs: T[], i: number, d: -1 | 1): T[] => {
  const j = i + d;
  if (j < 0 || j >= xs.length) return xs;
  const out = [...xs];
  [out[i], out[j]] = [out[j], out[i]];
  return out;
};
const plain = (s: string | undefined, vars: Record<string, string>) => (s ? renderText(s, vars) : '');

/** The element's options in the options panel (cards per row, rows and columns, fills, pills, totals, pictures). */
export function ElemOptions({ page, el }: { page: string; el: Elem }) {
  const inPanel = useContext(InPanelCtx);
  const { setLayout } = useProposalText();
  const vars = useContext(DealVarsContext);
  const own = useMemo(() => [...(el.cols ?? []).map((c) => c.fill), ...(el.rows ?? []).map((r) => r.fill), el.fill].filter((f): f is Fill => !!f), [el]);
  const fills = useFillsInUse(own);
  const tones = useTonesInUse([...(el.cols ?? []).map((c) => c.tone), ...(el.items ?? []).map((i) => i.tone)].filter((t): t is Tone => !!t));
  if (!inPanel) return null;
  if (el.kind === 'impact' || el.kind === 'results' || el.kind === 'stats') return <CaseStudyOptions page={page} el={el} />;
  const up = (f: (x: Elem) => Elem) => setLayout((l) => updateElem(l, page, el.key, f));
  const items = el.items ?? [];
  const max = MAX_ITEMS[el.kind];
  const insert = (
    <InspRow label="Live values" sub="Type “{” in any text, or use the button">
      <button type="button" className={inspBtn} onMouseDown={(e) => e.preventDefault()} onClick={() => window.dispatchEvent(new CustomEvent('teton:insert-value'))}>
        ⧉ Insert
      </button>
    </InspRow>
  );
  const list = <T extends { id: string }>(title: string, xs: T[], name: (x: T, i: number) => string, set: (next: T[]) => void, extra?: (x: T, i: number) => React.ReactNode, min = 1) => (
    <div className="mt-2">
      <p className="text-[11px] font-semibold text-teton-ui-gray mb-1">{title} · {xs.length}</p>
      <ul className="space-y-1">
        {xs.map((x, i) => (
          <li key={x.id} className="flex items-center gap-1.5 text-[12.5px]">
            <span className="flex-1 min-w-0 truncate">{name(x, i) || <span className="text-teton-light-gray">{title.replace(/s$/, '')} {i + 1}</span>}</span>
            {extra?.(x, i)}
            <button type="button" className={`${inspIconBtn} !w-6 !h-6 !text-[11px]`} disabled={i === 0} onClick={() => set(move(xs, i, -1))} aria-label="Move earlier">↑</button>
            <button type="button" className={`${inspIconBtn} !w-6 !h-6 !text-[11px]`} disabled={i === xs.length - 1} onClick={() => set(move(xs, i, 1))} aria-label="Move later">↓</button>
            <button type="button" className={`${inspIconBtn} !w-6 !h-6 !text-[11px]`} disabled={xs.length <= min} onClick={() => set(xs.filter((y) => y.id !== x.id))} aria-label="Remove">×</button>
          </li>
        ))}
      </ul>
    </div>
  );

  if (el.kind === 'table' || el.kind === 'checks') {
    const cols = el.cols ?? [];
    const rows = el.rows ?? [];
    return (
      <div className="space-y-1">
        {list('Columns', cols, (c) => plain(c.h, vars), (next) => up((x) => ({ ...x, cols: next })), (c, i) => (i === 0 ? <span className="text-[11px] text-teton-light-gray">first</span> : <Swatches label="Column fill" value={c.fill} fills={fills} onChange={(f) => up((x) => ({ ...x, cols: (x.cols ?? []).map((y) => (y.id === c.id ? { ...y, fill: f } : y)) }))} />), 2)}
        <button type="button" className={`${inspBtn} mt-1`} disabled={cols.length >= MAX_COLS} onClick={() => up((x) => ({ ...x, cols: [...(x.cols ?? []), { id: newId(), h: '' }] }))}>+ Column</button>
        {list('Rows', rows, (r) => plain(r.c[cols[0]?.id ?? ''], vars), (next) => up((x) => ({ ...x, rows: next })), (r) => <Swatches label="Row fill" value={r.fill} fills={fills} onChange={(f) => up((x) => ({ ...x, rows: (x.rows ?? []).map((y) => (y.id === r.id ? { ...y, fill: f } : y)) }))} />)}
        <div className="flex flex-wrap gap-1.5 mt-1">
          <button type="button" className={inspBtn} disabled={rows.length >= MAX_ROWS} onClick={() => up((x) => ({ ...x, rows: [...(x.rows ?? []), { id: newId(), c: {}, ...(x.kind === 'checks' ? { m: Object.fromEntries((x.cols ?? []).slice(1).map((c) => [c.id, true])) } : {}) }] }))}>+ Row</button>
          {el.kind === 'table' && <button type="button" className={inspBtn} disabled={rows.length >= MAX_ROWS} onClick={() => up((x) => ({ ...x, rows: [...(x.rows ?? []), { id: newId(), c: {}, sub: '' }] }))}>+ Row with sub-text</button>}
        </div>
        <div className="pt-2 space-y-1">
          {el.kind === 'table' && (
            <InspRow label="Total row">
              <InspSeg label="Total row" options={[['off', 'Off'], ['sum', 'Sum'], ['typed', 'Typed']] as const} value={el.total ?? 'off'} onChange={(v) => up((x) => ({ ...x, total: v }))} />
            </InspRow>
          )}
          <InspRow label="Product pills over columns">
            <InspToggle on={!!el.pills} label="Product pills over columns" onChange={(on) => up((x) => ({ ...x, pills: on || undefined }))} />
          </InspRow>
          {el.pills &&
            cols.slice(1).map((c) => (
              <div key={c.id} className="flex items-center gap-1.5 text-[12px]">
                <span className="w-20 truncate text-teton-ui-gray">{plain(c.h, vars) || 'Column'}</span>
                <input value={c.pill ?? ''} onChange={(e) => up((x) => ({ ...x, cols: (x.cols ?? []).map((y) => (y.id === c.id ? { ...y, pill: e.target.value || undefined } : y)) }))} placeholder="Pill text" className="flex-1 min-w-0 h-7 rounded-md border border-teton-pale-gray px-2 text-[12px]" aria-label="Pill text" />
                <span className="inline-flex gap-1">
                  {tones.map((t) => (
                    <button key={t} type="button" title={TONE_NAME[t]} onClick={() => up((x) => ({ ...x, cols: (x.cols ?? []).map((y) => (y.id === c.id ? { ...y, tone: t } : y)) }))} className={`bc-sys ${TONE_CLASS[t]} !px-1.5 !py-0 !text-[9px] ${(c.tone ?? 'rm') === t ? 'ring-2 ring-teton-ink ring-offset-1' : ''}`}>
                      Aa
                    </button>
                  ))}
                </span>
              </div>
            ))}
          {el.pills && <p className="text-[11px] text-teton-ui-gray">Columns side by side with the same pill text and color share one pill.</p>}
          <InspRow label="Row height">
            <InspSeg label="Row height" options={[['full', 'Full'], ['compact', 'Compact']] as const} value={el.compact ? 'compact' : 'full'} onChange={(v) => up((x) => ({ ...x, compact: v === 'compact' || undefined }))} />
          </InspRow>
          <p className="text-[11px] text-teton-ui-gray">Fills offered are the tints this proposal’s own tables use. A row’s fill wins where it crosses a column’s.</p>
          {insert}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-1">
      {max != null &&
        list(
          'Cards',
          items,
          (it) => plain(it.t.k ?? it.t.t ?? it.t.n ?? it.t.l ?? it.t.v, vars),
          (next) => up((x) => ({ ...x, items: next })),
          (it: ElemItem) =>
            el.kind === 'counts' ? (
              <span className="inline-flex gap-0.5">
                {ICONS.map((ic) => (
                  <button key={ic} type="button" title={ic} onClick={() => up((x) => ({ ...x, items: (x.items ?? []).map((y) => (y.id === it.id ? { ...y, icon: ic } : y)) }))} className={`w-6 h-6 rounded-md grid place-items-center bc-sitetot-${ICON_TINT[ic]} ${(it.icon ?? 's') === ic ? 'ring-2 ring-teton-ink' : 'border border-teton-off-white'}`} style={{ background: 'var(--tint)', color: 'var(--ink)' }}>
                    <span className="w-3.5 h-3.5"><Icon k={ic} /></span>
                  </button>
                ))}
              </span>
            ) : el.kind === 'options' ? (
              <span className="inline-flex gap-1">
                {tones.map((t) => (
                  <button key={t} type="button" title={TONE_NAME[t]} onClick={() => up((x) => ({ ...x, items: (x.items ?? []).map((y) => (y.id === it.id ? { ...y, tone: t } : y)) }))} className={`bc-sys ${TONE_CLASS[t]} !px-1.5 !py-0 !text-[9px] ${(it.tone ?? 'rm') === t ? 'ring-2 ring-teton-ink ring-offset-1' : ''}`}>
                    Aa
                  </button>
                ))}
              </span>
            ) : null,
          MIN_ITEMS[el.kind] ?? 1,
        )}
      {max != null && (
        <button type="button" className={`${inspBtn} mt-1`} disabled={items.length >= max} onClick={() => up((x) => ({ ...x, items: [...(x.items ?? []), newItem(x.kind)] }))}>
          + Add another
        </button>
      )}
      {(el.kind === 'callout' || el.kind === 'strip') && el.kind === 'strip' && (
        <InspRow label="Last part's fill">
          <Swatches label="Last part's fill" value={el.fill} fills={fills} onChange={(f) => up((x) => ({ ...x, fill: f }))} />
        </InspRow>
      )}
      {el.kind === 'hardware' && (
        <InspRow label="Pictures">
          <InspSeg label="Pictures" options={[['condensed', 'Condensed'], ['large', 'Large']] as const} value={el.size ?? 'condensed'} onChange={(v) => up((x) => ({ ...x, size: v === 'large' ? 'large' : undefined }))} />
        </InspRow>
      )}
      {el.kind === 'prepared' &&
        list('Rows', el.rows ?? [], (r) => plain(r.c.l, vars), (next) => up((x) => ({ ...x, rows: next })))}
      {el.kind === 'prepared' && (
        <button type="button" className={`${inspBtn} mt-1`} onClick={() => up((x) => ({ ...x, rows: [...(x.rows ?? []), { id: newId(), c: {} }] }))}>+ Row</button>
      )}
      {insert}
    </div>
  );
}

/* ---------- Inserting live values ---------- */

export interface VarEntry {
  key: string;
  label: string;
  group: string;
  money: boolean;
}

/**
 * The value picker: type “{” in any wording you're editing (or press Insert in the options panel), search, and the
 * value goes in as a chip that stays live with the deal.
 */
/** Set in Templates → Default text: the value picker leaves out deal-only values and tags the ones only some deals have. */
export const ValuePickerDefaultsContext = createContext(false);
const FMT_KEY = 'bc-value-fmt';

export function ValuePicker({ entries }: { entries: VarEntry[] }) {
  const money = useMoney();
  const vars = useContext(DealVarsContext);
  const forDefaults = useContext(ValuePickerDefaultsContext);
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  const [q, setQ] = useState('');
  // The money format sticks: the last one picked is offered next time.
  const [fmt, setFmtState] = useState<'' | 'k' | 'c'>(() => {
    try {
      const v = typeof window === 'undefined' ? '' : window.localStorage.getItem(FMT_KEY);
      return v === 'k' || v === 'c' ? v : '';
    } catch {
      return '';
    }
  });
  const setFmt = (v: '' | 'k' | 'c') => {
    setFmtState(v);
    try {
      window.localStorage.setItem(FMT_KEY, v);
    } catch {
      /* private window: just this session */
    }
  };
  const target = useRef<{ el: HTMLElement; range: Range } | null>(null);
  const last = useRef<{ el: HTMLElement; range: Range } | null>(null);
  useEffect(() => {
    const editableOf = (n: Node | null) => (n instanceof HTMLElement ? n : n?.parentElement)?.closest<HTMLElement>('#proposal [contenteditable="true"]') ?? null;
    const onSel = () => {
      const s = window.getSelection();
      if (!s?.rangeCount) return;
      const el = editableOf(s.anchorNode);
      if (el) last.current = { el, range: s.getRangeAt(0).cloneRange() };
    };
    const open = (el: HTMLElement, range: Range) => {
      target.current = { el, range };
      el.dataset.picking = '1';
      const r = range.getBoundingClientRect();
      const box = r.width || r.height ? r : el.getBoundingClientRect();
      setAt({ x: Math.min(window.innerWidth - 400, Math.max(8, box.left)), y: Math.min(window.innerHeight - 380, box.bottom + 6) });
      setQ('');
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== '{') return;
      const s = window.getSelection();
      const el = editableOf(s?.anchorNode ?? null);
      if (!el || !s?.rangeCount) return;
      e.preventDefault();
      open(el, s.getRangeAt(0).cloneRange());
    };
    const onInsert = () => last.current && open(last.current.el, last.current.range);
    document.addEventListener('selectionchange', onSel);
    document.addEventListener('keydown', onKey, true);
    window.addEventListener('teton:insert-value', onInsert);
    return () => {
      document.removeEventListener('selectionchange', onSel);
      document.removeEventListener('keydown', onKey, true);
      window.removeEventListener('teton:insert-value', onInsert);
    };
  }, []);
  const close = (refocus = true) => {
    const t = target.current;
    setAt(null);
    target.current = null;
    if (t) {
      delete t.el.dataset.picking;
      if (refocus) {
        t.el.focus();
        const s = window.getSelection();
        s?.removeAllRanges();
        s?.addRange(t.range);
      }
    }
  };
  const pick = (v: VarEntry) => {
    const t = target.current;
    if (!t) return;
    const token = v.money && fmt ? `${v.key}__${fmt}` : v.key;
    const chip = document.createElement('span');
    chip.contentEditable = 'false';
    chip.dataset.token = token;
    chip.className = 'proposal-value rounded-sm';
    chip.textContent = vars[token] ?? '';
    const space = document.createTextNode(' ');
    t.range.deleteContents();
    t.range.insertNode(space);
    t.range.insertNode(chip);
    t.range.setStartAfter(space);
    t.range.collapse(true);
    close(true);
  };
  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return entries.filter((e) => !(forDefaults && DEAL_ONLY_GROUPS.includes(e.group)) && (!s || `${e.label} ${e.group}`.toLowerCase().includes(s))).slice(0, 80);
  }, [entries, q, forDefaults]);
  if (!at) return null;
  const groups = Array.from(new Set(shown.map((e) => e.group)));
  return createPortal(
    <div data-edit-ui className="fixed inset-0 z-[85]" onMouseDown={(e) => e.target === e.currentTarget && close(true)}>
      <div role="dialog" aria-label="Insert a value" className="absolute w-[380px] max-w-[calc(100vw-16px)] rounded-xl border border-teton-off-white bg-white p-3 text-teton-ink shadow-[0_14px_34px_rgba(0,0,0,.22)] drawer-in" style={{ left: at.x, top: at.y, fontFamily: 'Inter, system-ui, sans-serif' }}>
        <input
          autoFocus
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') close(true);
            if (e.key === 'Enter' && shown[0]) {
              e.preventDefault();
              pick(shown[0]);
            }
          }}
          placeholder="Search values: install, beds, monthly…"
          className="w-full h-9 rounded-lg border border-[#3F8CEA] px-2.5 text-[13px] outline-none"
          aria-label="Search values"
        />
        <div className="mt-2 flex items-center gap-2 text-[11.5px] text-teton-ui-gray">
          Money as
          <InspSeg label="Money format" options={[['', money(1250)], ['k', formatVar(1250, 'usd', 'k', money)], ['c', money(1250, { cents: true })]] as const} value={fmt} onChange={(v) => setFmt(v)} />
        </div>
        <div className="mt-2 max-h-[260px] overflow-y-auto overscroll-contain">
          {!shown.length && <p className="py-4 text-center text-[12.5px] text-teton-ui-gray">No values match “{q}”.</p>}
          {groups.map((g) => (
            <div key={g}>
              <p className="mt-2 mb-1 text-[10px] font-bold uppercase tracking-[1.2px] text-teton-ui-gray">{g}</p>
              {shown
                .filter((e) => e.group === g)
                .map((e) => (
                  <button key={e.key} type="button" onMouseDown={(ev) => ev.preventDefault()} onClick={() => pick(e)} className="w-full flex items-center gap-2 rounded-md px-2 py-1.5 text-left text-[12.5px] hover:bg-[#F3F6FC]">
                    <span className="flex-1 min-w-0 truncate">{e.label}</span>
                    {forDefaults && isSomeDealsVar(e.key) && (
                      <span className="shrink-0 rounded-full border border-[#E3B23C] bg-[#FFF8E6] px-1.5 text-[10px] font-semibold text-[#8A5A00]" title="Not every deal has this value; deals without it show a dash">
                        Some deals
                      </span>
                    )}
                    <b className="tabular-nums">{vars[e.money && fmt ? `${e.key}__${fmt}` : e.key]}</b>
                  </button>
                ))}
            </div>
          ))}
        </div>
      </div>
    </div>,
    document.body,
  );
}
