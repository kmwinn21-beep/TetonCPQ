'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

const FONT = { fontFamily: 'Inter, system-ui, sans-serif' } as const;
const plural = (n: number) => (n === 1 ? 'criterion' : 'criteria');

/** Asks before deleting criteria the whole team shares. Delete all, with scores at stake, asks them to type "delete". */
export function DeleteDialog(props: {
  all: boolean;
  catName: string;
  weight: number;
  texts: string[];
  scores: { n: number; line: string };
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const { all, catName, weight, texts, scores, onCancel, onConfirm } = props;
  const [closing, setClosing] = useState(false);
  const [typed, setTyped] = useState('');
  const needType = all && scores.n > 0;
  const ok = !needType || typed.trim().toLowerCase() === 'delete';
  const n = texts.length;
  const first = useRef<HTMLElement>(null);
  const shut = (fn: () => void) => {
    setClosing(true);
    setTimeout(fn, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 180);
  };
  useEffect(() => {
    first.current?.focus();
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && shut(onCancel);
    addEventListener('keydown', esc);
    return () => removeEventListener('keydown', esc);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const title = all ? `Delete all ${n} ${plural(n)}?` : `Delete ${n} ${plural(n)}?`;
  return createPortal(
    <div className="fixed inset-0 z-[95] flex items-end sm:items-center justify-center text-left text-[#1B2430]" role="alertdialog" aria-modal="true" aria-label={title} style={FONT}>
      <div className={`absolute inset-0 bg-black/45 transition-opacity duration-200 motion-reduce:transition-none ${closing ? 'opacity-0' : 'opacity-100 [animation:fadeIn_.2s_ease-out]'}`} onClick={() => shut(onCancel)} />
      <div
        className={`relative w-full sm:w-[460px] max-h-[92dvh] flex flex-col rounded-t-2xl sm:rounded-2xl bg-white shadow-[0_24px_60px_rgba(0,0,0,.3)] transition-[opacity,transform] duration-200 motion-reduce:transition-none ${closing ? 'opacity-0 translate-y-3' : 'max-sm:[animation:sheetUp_.25s_ease-out] sm:[animation:fadeScale_.2s_ease-out] motion-reduce:[animation:none]'}`}
      >
        <div className="sm:hidden mx-auto mt-2 h-1 w-10 rounded-full bg-[#D5D9DE]" aria-hidden="true" />
        <div className="overflow-y-auto overscroll-contain px-5 pt-4 sm:pt-5 pb-4">
          <h2 className="text-[17px] font-bold">{title}</h2>
          {all ? (
            <p className="mt-1 text-[13px] text-[#4A515C]">
              <b className="text-[#1B2430]">{catName}</b> stays, empty, with its weight of {weight}. Add your own criteria to it, or delete the category on the Set up tab.
            </p>
          ) : (
            <>
              <p className="mt-1 text-[13px] text-[#4A515C]">
                They’re removed from <b className="text-[#1B2430]">{catName}</b> for everyone on your team.
              </p>
              <ul className="mt-3 flex flex-wrap gap-1.5">
                {texts.slice(0, 5).map((t, i) => (
                  <li key={i} className="max-w-full truncate rounded-full bg-[#F4F1EA] px-2.5 py-1 text-[11.5px] text-[#4A515C]" title={t}>
                    {t || 'Blank criterion'}
                  </li>
                ))}
                {n > 5 && <li className="rounded-full bg-[#F4F1EA] px-2.5 py-1 text-[11.5px] text-[#6B7380]">+{n - 5} more</li>}
              </ul>
            </>
          )}
          {(all || scores.n > 0) && (
            <p className="mt-3 rounded-[10px] bg-[#FEF6E4] px-3 py-2 text-[12.5px] text-[#8A5A00]">
              <span aria-hidden="true">⚠ </span>
              {all ? (scores.n ? `Removed for everyone on your team, with ${scores.line}.` : 'Removed for everyone on your team. No one has scored them yet.') : `${scores.line.replace(/^(\d+ scores?):/, '$1 go with them:')}.`}
            </p>
          )}
          {needType && (
            <label className="mt-3 block">
              <span className="block mb-1 text-[12px] text-[#6B7380]">
                Type <b className="text-[#1B2430]">delete</b> to confirm
              </span>
              <input
                ref={first as React.RefObject<HTMLInputElement>}
                className="w-full h-10 rounded-[10px] border border-[#D5D9DE] px-3 text-[14px] outline-none focus:border-[#3F8CEA] focus:ring-[3px] focus:ring-[#3F8CEA]/15"
                value={typed}
                autoComplete="off"
                autoCapitalize="none"
                onChange={(e) => setTyped(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && ok && shut(onConfirm)}
              />
            </label>
          )}
        </div>
        <div className="flex justify-end gap-2 border-t border-[#F0EEEA] px-5 py-3 max-sm:pb-[max(12px,env(safe-area-inset-bottom))]">
          <button type="button" className="h-10 px-4 rounded-[10px] border border-[#D5D9DE] bg-white text-[13px] font-semibold hover:bg-[#F7F7F5] transition-colors duration-150" onClick={() => shut(onCancel)}>
            Cancel
          </button>
          <button
            ref={needType ? undefined : (first as React.RefObject<HTMLButtonElement>)}
            type="button"
            className="h-10 px-4 rounded-[10px] bg-[#C0392B] text-white text-[13px] font-semibold hover:bg-[#A93226] disabled:opacity-40 transition-colors duration-150"
            disabled={!ok}
            onClick={() => shut(onConfirm)}
          >
            {all ? `Delete all ${n}` : `Delete ${n} ${plural(n)}`}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

/** "Deleted 3 criteria from Resident Safety · Undo". Nothing is saved until it goes. */
export function UndoToast({ msg, onUndo, onClose, lift }: { msg: string; onUndo: () => void; onClose: () => void; lift?: boolean }) {
  return createPortal(
    <div className={`fixed inset-x-0 bottom-4 max-sm:bottom-[max(16px,env(safe-area-inset-bottom))] ${lift ? 'max-[700px]:!bottom-[136px]' : ''} z-[96] flex justify-center px-4 pointer-events-none`}  style={FONT}>
      <div role="status" className="pointer-events-auto flex items-center gap-3 rounded-xl bg-[#1B2430] pl-4 pr-2 py-2 text-[13px] text-white shadow-[0_12px_32px_rgba(0,0,0,.25)] [animation:fadeUp_.2s_ease-out] motion-reduce:[animation:none]">
        <span className="min-w-0">{msg}</span>
        <button type="button" className="h-8 px-2 rounded-lg font-semibold text-[#8EC0FF] hover:bg-white/10" onClick={onUndo}>
          Undo
        </button>
        <button type="button" className="w-8 h-8 rounded-lg text-white/60 hover:bg-white/10" aria-label="Dismiss" onClick={onClose}>
          ✕
        </button>
      </div>
    </div>,
    document.body,
  );
}

/** On phones, select mode's Done and Delete sit at the bottom of the screen, within thumb reach. */
export interface PhoneScore {
  vendors: { id: string; name: string }[];
  v: string;
  setV: (id: string) => void;
  val: string;
  setVal: (v: string) => void;
  labels: readonly string[];
  bg: (n: number) => string;
  onApply: () => void;
}

export function PhoneSelectBar({ n, onDone, onDelete, score }: { n: number; onDone: () => void; onDelete: () => void; score?: PhoneScore }) {
  const SEL = 'h-11 min-w-0 flex-1 rounded-[10px] border border-[#D5D9DE] bg-white px-2 text-[14px] font-semibold';
  return createPortal(
    <div className="min-[701px]:hidden fixed inset-x-0 bottom-0 z-[94] border-t border-[#ECE8DF] bg-white px-4 pt-3 pb-[max(12px,env(safe-area-inset-bottom))] shadow-[0_-8px_24px_rgba(0,0,0,.08)] [animation:sheetUp_.2s_ease-out] motion-reduce:[animation:none]" style={FONT}>
      {score && (
        <div className="mb-2 flex items-center gap-2" role="group" aria-label="Score the selected criteria">
          <select className={SEL} value={score.v} aria-label="Vendor to score" onChange={(e) => score.setV(e.target.value)}>
            {score.vendors.map((v) => (
              <option key={v.id} value={v.id}>
                {v.name}
              </option>
            ))}
          </select>
          <select
            className={SEL}
            style={{ backgroundColor: score.val === '' || score.val === 'clear' ? undefined : score.bg(Number(score.val)) }}
            value={score.val}
            aria-label="Score to give"
            onChange={(e) => score.setVal(e.target.value)}
          >
            <option value="">Score…</option>
            {[0, 1, 2, 3, 4, 5].map((x) => (
              <option key={x} value={x}>
                {x} · {score.labels[x]}
              </option>
            ))}
            <option value="clear">– Clear</option>
          </select>
          <button type="button" className="h-11 shrink-0 rounded-[10px] bg-[#1B2430] px-4 text-white text-[14px] font-semibold disabled:opacity-40" disabled={!n || score.val === ''} onClick={score.onApply}>
            Apply
          </button>
        </div>
      )}
      <div className="flex gap-2">
      <button type="button" className="h-11 flex-1 rounded-[10px] border border-[#D5D9DE] bg-white text-[14px] font-semibold" onClick={onDone}>
        Done
      </button>
      <button type="button" className="h-11 flex-[2] rounded-[10px] bg-[#C0392B] text-white text-[14px] font-semibold disabled:opacity-40" disabled={!n} onClick={onDelete}>
        🗑 Delete {n || ''}
      </button>
      </div>
    </div>,
    document.body,
  );
}
