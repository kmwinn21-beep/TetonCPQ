'use client';

/** The "Just this deal / Save as a permanent option" question when someone adds a custom option on a deal. */
import { useEffect, useId, useState } from 'react';

const Dot = ({ on }: { on: boolean }) => (
  <span className={`grid place-items-center w-[17px] h-[17px] flex-shrink-0 rounded-full border transition-colors duration-150 ${on ? 'border-[#2F62C8] bg-[#2F62C8]' : 'border-[#C9C3B8] bg-white'}`} aria-hidden="true">
    {on && <span className="w-[7px] h-[7px] rounded-full bg-white" />}
  </span>
);

/** Asks whether a custom option is for this deal only or for everyone. `onPermanent` saves it and returns the stored name. */
export function SaveOptionPrompt({
  name,
  what,
  onPermanent,
  onDone,
  onCancel,
}: {
  name: string;
  /** Plural noun of the list: "departments". */
  what: string;
  onPermanent: () => Promise<string>;
  onDone: (name: string, permanent: boolean) => void;
  onCancel: () => void;
}) {
  const [choice, setChoice] = useState<'deal' | 'permanent'>('deal');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);
  const titleId = useId();
  const leave = (then: () => void) => {
    setLeaving(true);
    window.setTimeout(then, 180);
  };
  const save = async () => {
    if (choice === 'deal') return leave(() => onDone(name, false));
    setBusy(true);
    setErr(null);
    try {
      const stored = await onPermanent();
      leave(() => onDone(stored, true));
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
      <span className="mt-0.5"><Dot on={choice === v} /></span>
      <span>
        <b className="block text-[13.5px]">{title}</b>
        <span className="block text-[12.5px] text-[#6B7380] leading-snug mt-0.5">{body}</span>
      </span>
    </label>
  );
  return (
    <div className="fixed inset-0 z-[80] grid place-items-end sm:place-items-center sm:p-4" role="dialog" aria-modal="true" aria-labelledby={titleId} data-option-prompt>
      <div className={`absolute inset-0 bg-[#1C1F24]/30 transition-opacity duration-200 motion-reduce:transition-none ${leaving ? 'opacity-0' : 'opacity-100 animate-[fadeIn_.2s_ease-out]'}`} onClick={() => !busy && leave(onCancel)} />
      <div className={`relative w-full sm:max-w-[440px] max-h-[90dvh] overflow-y-auto rounded-t-[16px] sm:rounded-[16px] bg-white shadow-xl px-5 py-4 transition-[opacity,transform] duration-200 motion-reduce:transition-none ${leaving ? 'opacity-0 translate-y-2 sm:translate-y-0 sm:scale-[.97]' : 'animate-[fadeScale_.2s_ease-out]'}`}>
        <h3 id={titleId} className="text-[17px] font-bold">Save “{name}”</h3>
        <p className="text-[13px] text-[#6B7380] mt-1">Add it to everyone’s list of {what}, or keep it on this deal only?</p>
        <div className="space-y-2 mt-3">
          {opt('deal', 'Just this deal', 'It’s added here and stays with this deal. Nobody else sees it in their list.')}
          {opt('permanent', 'Save as a permanent option', 'It joins the list for every deal, and can be managed in Settings → Types.')}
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
