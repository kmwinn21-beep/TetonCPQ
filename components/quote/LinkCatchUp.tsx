'use client';

/**
 * Save version, when the deal's shared link shows an older version: ask whether to move the link (and with it the
 * proposal tab, the room's proposal summary and documents that follow the shared version) to the new one, or just save.
 * Afterwards: a toast with Undo (moved), or a bar saying the link is behind (just saved).
 */
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { CatchUp } from '@/lib/data/linkCatchUp';

export function CatchUpDialog({ info, busy, onCancel, onJust, onUpdate }: { info: CatchUp | null; busy: boolean; onCancel: () => void; onJust: () => void; onUpdate: (notify: boolean) => void }) {
  // Keeps showing the last one while it fades out.
  const [shown, setShown] = useState(info);
  const [closing, setClosing] = useState(false);
  const [notify, setNotify] = useState(false);
  const primary = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (info) (setShown(info), setClosing(false), setNotify(false));
    else if (shown) {
      setClosing(true);
      const t = setTimeout(() => (setShown(null), setClosing(false)), 180);
      return () => clearTimeout(t);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [info]);
  useEffect(() => {
    if (!info) return;
    primary.current?.focus();
    const k = (e: KeyboardEvent) => e.key === 'Escape' && !busy && onCancel();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [info, busy, onCancel]);
  if (!shown?.ask || !shown.from) return null;
  const to = `v${shown.to}`;
  const main = shown.figures?.[0];
  const more = shown.figures?.[1];
  // On the page itself: the deal header around it would clip and shift a fixed layer.
  return createPortal(
    <div className="no-print fixed inset-0 z-[90] grid place-items-start sm:place-items-center overflow-y-auto p-3 sm:p-6" role="dialog" aria-modal="true" aria-labelledby="catchup-h">
      <button type="button" tabIndex={-1} aria-label="Cancel" onClick={() => !busy && onCancel()} className={`fixed inset-0 bg-black/35 transition-opacity duration-200 motion-reduce:transition-none ${closing ? 'opacity-0' : 'opacity-100 [animation:fadeIn_.2s_ease-out]'}`} />
      <div className={`relative mt-10 sm:mt-0 w-full max-w-[560px] rounded-[18px] bg-white p-5 sm:p-6 shadow-2xl transition-[opacity,transform] duration-200 motion-reduce:transition-none ${closing ? 'opacity-0 scale-[.98]' : 'opacity-100 scale-100 [animation:fadeUp_.22s_ease-out] motion-reduce:[animation:none]'}`}>
        <h2 id="catchup-h" className="text-[19px] font-bold leading-snug">
          Save {to} and update what {shown.dealName || 'they'} {shown.dealName ? 'sees' : 'see'}?
        </h2>
        <p className="mt-1 text-[13.5px] leading-relaxed text-[#5A6270]">
          Your shared link shows <b className="text-teton-ink">v{shown.from.no}</b>.{' '}
          {main ? (
            <>
              {to} changes the numbers: <b className="text-teton-ink">{main.label.toLowerCase()}</b> {main.now} (was {main.was})
              {more ? <>, and {more.label.toLowerCase()} {more.now} (was {more.was})</> : null}.
            </>
          ) : (
            <>The headline numbers are the same in {to}.</>
          )}
        </p>
        <p className="mt-4 mb-1 text-[11px] font-bold tracking-[.12em] text-[#8A919C]">WHAT “SAVE AND UPDATE” CHANGES</p>
        <ul className="rounded-[12px] border border-[#ECE8DF] px-3">
          {shown.rows?.map((r) => (
            <li key={r.title} className="flex items-center gap-3 border-t border-[#F0EDE7] py-2.5 first:border-0">
              <span className="min-w-0 flex-1">
                <b className="block text-[13.5px]">{r.title}</b>
                <span className="block text-[12px] text-[#8A919C]">{r.sub}</span>
              </span>
              <span className="whitespace-nowrap text-[12.5px]">
                <span className="text-[#8A919C]">{r.was}</span> <span className="text-[#8A919C]">→</span> <b className="text-[#1F7A4D]">{r.now}</b>
              </span>
            </li>
          ))}
        </ul>
        {shown.canEmail && shown.emailOn && (
          <label className="mt-3 flex cursor-pointer items-start gap-2.5 text-[13px]">
            <input type="checkbox" checked={notify} onChange={(e) => setNotify(e.target.checked)} className="mt-0.5 h-[18px] w-[18px] flex-none accent-[#6C4BD8]" />
            <span>
              Email them that the proposal is updated <span className="text-[#8A919C]">(otherwise they see it next time they open the link)</span>
            </span>
          </label>
        )}
        <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:items-center">
          <button type="button" disabled={busy} onClick={onCancel} className="h-10 px-3 text-[13px] font-semibold text-[#5A6270] hover:text-teton-ink disabled:opacity-50">
            Cancel
          </button>
          <span className="flex-1" />
          <button type="button" disabled={busy} onClick={onJust} className="h-10 rounded-[10px] border border-[#D5D9DE] bg-white px-4 text-[13px] font-semibold hover:bg-[#F6F4EF] disabled:opacity-50">
            Just save {to}
          </button>
          <button ref={primary} type="button" disabled={busy} onClick={() => onUpdate(notify)} className="h-10 rounded-[10px] bg-[#6C4BD8] px-4 text-[13px] font-semibold text-white hover:bg-[#5B3BC8] disabled:opacity-60">
            {busy ? 'Saving…' : 'Save and update the deal room'}
          </button>
        </div>
        <p className="mt-3 text-[12px] leading-snug text-[#8A919C]">
          “Just save {to}” keeps the link on v{shown.from.no}. You can update it later from Share (“Update the link to {to}”).
        </p>
      </div>
    </div>,
    document.body,
  );
}

/** After "Save and update": what happened, with Undo (moves the link back). Fades out on its own. */
export function MovedToast({ text, onUndo, onDone }: { text: string | null; onUndo: () => void; onDone: () => void }) {
  const [shown, setShown] = useState(text);
  const [closing, setClosing] = useState(false);
  useEffect(() => {
    if (text) {
      setShown(text);
      setClosing(false);
      const t = setTimeout(onDone, 9000);
      return () => clearTimeout(t);
    }
    if (!shown) return;
    setClosing(true);
    const t = setTimeout(() => (setShown(null), setClosing(false)), 200);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);
  if (!shown) return null;
  return createPortal(
    <div role="status" className={`no-print fixed bottom-5 left-1/2 z-[80] flex max-w-[calc(100vw-24px)] -translate-x-1/2 items-center gap-3 rounded-[12px] bg-[#151517] px-4 py-3 text-[13px] text-white shadow-xl transition-opacity duration-200 motion-reduce:transition-none ${closing ? 'opacity-0' : 'opacity-100 [animation:fadeUp_.2s_ease-out] motion-reduce:[animation:none]'}`}>
      <span className="min-w-0">{shown}</span>
      <button type="button" onClick={onUndo} className="flex-none font-semibold text-[#8FB8F5] hover:text-white">
        Undo
      </button>
    </div>,
    document.body,
  );
}

/** After "Just save": the link still shows the older version. */
export function LinkBehind({ fromNo, toNo, busy, onUpdate, onDismiss }: { fromNo: number; toNo: number; busy: boolean; onUpdate: () => void; onDismiss: () => void }) {
  return (
    <div role="status" className="w-full flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-[#F0D58A] bg-teton-pale-yellow px-3 py-2 text-sm [animation:fadeUp_.2s_ease-out] motion-reduce:[animation:none]">
      <span>
        The shared link still shows <b>v{fromNo}</b>.
      </span>
      <button type="button" disabled={busy} onClick={onUpdate} className="font-semibold text-[#1F5FB5] hover:underline disabled:opacity-50">
        {busy ? 'Updating…' : `Update it to v${toNo} →`}
      </button>
      <span className="flex-1" />
      <button type="button" onClick={onDismiss} aria-label="Dismiss" className="grid h-8 w-8 place-items-center rounded-md text-teton-ui-gray hover:bg-white/60">
        ✕
      </button>
    </div>
  );
}
