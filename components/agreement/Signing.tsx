'use client';

/**
 * E-signature UI (SignuDoc), shared by the agreement workspace and the deal page:
 * - useSigning: where signing stands for a deal (GET/POST /api/quotes/[id]/signature).
 * - FinalPdfRow: a final document's PDF (the file that's signed): upload, replace, remove.
 * - SigningBox: in the workspace, "Ready for signatures" → Send for signature…, then the signers' progress with
 *   Remind / Cancel / Countersign now, and the signed copies when done.
 * - SendSignatureDialog: who signs for the prospect (any order), Teton's countersigner, expiry, reminders, note.
 * - SignFrame: SignuDoc's signing page inside Teton (closes on signudoc:signed / declined).
 * - SigningAlert, SigningCard, SignedAgreementCard: the deal page's violet banner and right-panel cards.
 */
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Collapse } from '@/components/form/fields';
import { SegGroup } from '@/components/form/SegGroup';
import { uploadTo } from '@/lib/resources/upload';
import { dismissBtn, useDismiss } from '@/components/quote/useDismiss';
import type { RequestView, SignerView, SigningView } from '@/lib/data/esign';

export interface Defaults {
  signers: Array<{ name: string; email: string; title: string }>;
  countersigners: Array<{ id: number; name: string; email: string }>;
  countersignerId: number | null;
  copies: Array<{ email: string; name: string | null }>;
  entity: string;
}
export type Signing = SigningView & { caps: { finish: boolean; sign: boolean }; me: number; defaults: Defaults | null };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const day = (at: string | null) => {
  if (!at) return '';
  const d = new Date(at.length <= 10 ? `${at}T12:00:00Z` : `${at.replace(' ', 'T')}Z`);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
};
const stamp = (at: string | null) => {
  if (!at) return '';
  const d = new Date(`${at.replace(' ', 'T')}Z`);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
};
const first = (n: string) => n.split(/\s+/)[0] || n;
const size = (n: number) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

// ---------------------------------------------------------------- state

export function useSigning(quoteId: number, withDefaults = false) {
  const [data, setData] = useState<Signing | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(async () => {
    const r = await fetch(`/api/quotes/${quoteId}/signature${withDefaults ? '?defaults=1' : ''}`, { cache: 'no-store' }).catch(() => null);
    if (r?.ok) setData((await r.json()) as Signing);
  }, [quoteId, withDefaults]);
  useEffect(() => {
    void load();
    const f = () => document.visibilityState === 'visible' && void load();
    document.addEventListener('visibilitychange', f);
    return () => document.removeEventListener('visibilitychange', f);
  }, [load]);
  const act = useCallback(
    async (body: Record<string, unknown>): Promise<{ ok: boolean; url?: string; error?: string }> => {
      setErr(null);
      const r = await fetch(`/api/quotes/${quoteId}/signature`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      const j = (await r.json().catch(() => ({}))) as Signing & { url?: string; error?: string };
      if (!r.ok) {
        setErr(j.error ?? 'Something went wrong');
        return { ok: false, error: j.error ?? 'Something went wrong' };
      }
      if (j.url) return { ok: true, url: j.url };
      setData((d) => ({ ...(j as Signing), defaults: d?.defaults ?? null }));
      return { ok: true };
    },
    [quoteId],
  );
  return { data, load, act, err, setErr };
}
export type SigningHook = ReturnType<typeof useSigning>;

/** The workspace shares one signing state with the boxes deep inside it. */
export const SigningCtx = createContext<SigningHook | null>(null);
export const useSigningCtx = () => useContext(SigningCtx);

/** Who has signed: "1 of 3". */
export const signedCount = (r: RequestView) => `${r.signers.filter((s) => s.status === 'signed').length} of ${r.signers.length}`;

/** The deal page header pill while signing is underway (null: nothing to say beyond the agreement's own state). */
export function signingPill(s: Signing | null): { text: string; tone: string } | null {
  const r = s?.request;
  if (!r) return null;
  if (r.status === 'completed') return { text: `Signed ${day(r.completedAt)}`, tone: 'bg-[#E3F4E8] text-[#1F6B3A]' };
  if (r.status === 'declined') return { text: 'Declined', tone: 'bg-[#FDE3DD] text-[#B23A26]' };
  if (r.status === 'expired') return { text: 'Expired', tone: 'bg-[#FDE3DD] text-[#B23A26]' };
  if (r.status !== 'sent') return null;
  if (r.prospectDone) return { text: 'Countersign', tone: 'bg-[#EEE9FB] text-[#5B3FA8]' };
  const p = r.signers.filter((x) => x.side === 'prospect');
  return { text: `Out for signature · ${p.filter((x) => x.status === 'signed').length} of ${p.length}`, tone: 'bg-[#EEE9FB] text-[#5B3FA8]' };
}

// ---------------------------------------------------------------- final PDF

/** A final document's PDF: the file that goes out for signature (export it from the clean Word file). */
export function FinalPdfRow({ quoteId, docId, docName, canEdit, act }: { quoteId: number; docId: number; docName: string; canEdit: boolean; act: (b: Record<string, unknown>) => Promise<boolean> }) {
  const sg = useSigningCtx();
  const doc = sg?.data?.docs.find((d) => d.id === docId);
  const locked = sg?.data?.request?.status === 'sent' || sg?.data?.request?.status === 'completed';
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [err, setErr] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const ref = useRef<HTMLInputElement>(null);
  if (!sg || !sg.data || sg.data.mode === 'off') return null;
  const pdf = doc?.pdf ?? null;
  const take = async (f: File) => {
    setErr(null);
    if (!/\.pdf$/i.test(f.name) && f.type !== 'application/pdf') return setErr('The final file has to be a PDF.');
    if (f.size > 20 * 1024 * 1024) return setErr('The PDF can be up to 20 MB.');
    setBusy(true);
    setProgress(0);
    try {
      const file = await uploadTo<{ id: number }>(`/api/quotes/${quoteId}/agreement-doc/final-pdf`, f, setProgress);
      if (await act({ action: 'finalPdf', docId, fileId: file.id })) await sg.load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
      if (ref.current) ref.current.value = '';
    }
  };
  return (
    <div className="mt-3 w-full">
      <input ref={ref} type="file" accept="application/pdf,.pdf" className="hidden" onChange={(e) => e.target.files?.[0] && void take(e.target.files[0])} />
      {pdf ? (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[#CFE8D7] bg-white px-3 py-2">
          <span aria-hidden="true" className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-[#FDECEA] text-[10px] font-extrabold text-[#B23A26]">PDF</span>
          <span className="min-w-0 flex-1">
            <b className="block truncate text-[12.5px] font-semibold">{pdf.name}</b>
            <small className="block text-[11.5px] text-teton-ui-gray">Final PDF · {size(pdf.size)}</small>
          </span>
          {canEdit && !locked && (
            <>
              <button type="button" disabled={busy} onClick={() => ref.current?.click()} className="min-h-[36px] rounded-lg px-2.5 text-[12px] font-semibold text-teton-dark-gray hover:bg-[#F3F1EC]">{busy ? `${Math.round(progress * 100)}%` : 'Replace'}</button>
              <button type="button" disabled={busy} onClick={() => window.confirm(`Remove the final PDF of the ${docName}?`) && void act({ action: 'finalPdf', docId, fileId: null }).then((ok) => { if (ok) void sg.load(); })} className="min-h-[36px] rounded-lg px-2.5 text-[12px] font-semibold text-[#B23A26] hover:bg-[#FDF0EE]">Remove</button>
            </>
          )}
          <small className="w-full text-[11px] text-teton-ui-gray">Teton adds a signature page when it’s sent for signature.</small>
        </div>
      ) : canEdit ? (
        <button
          type="button"
          disabled={busy}
          onClick={() => ref.current?.click()}
          onDragOver={(e) => (e.preventDefault(), setOver(true))}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setOver(false);
            const f = e.dataTransfer.files?.[0];
            if (f) void take(f);
          }}
          className={`w-full rounded-xl border-[1.5px] border-dashed px-3 py-3 text-left transition-colors ${over ? 'border-[#5B3FA8] bg-[#F6F3FD]' : 'border-[#CFC8BC] bg-white hover:bg-[#FBFAF7]'}`}
        >
          <b className="block text-[12.5px] font-semibold">{busy ? `Uploading… ${Math.round(progress * 100)}%` : `⤒ Add the final PDF of the ${docName}`}</b>
          <small className="block text-[11.5px] text-teton-ui-gray">Export it from the clean Word file (File → Save as PDF) so it matches word for word. PDF only · up to 20 MB · not password-protected. Don’t add signature lines: Teton adds a signature page.</small>
        </button>
      ) : (
        <p className="text-[12px] text-teton-ui-gray">Waiting for the final PDF (added by whoever marks it final).</p>
      )}
      {err && <p role="alert" className="mt-1.5 text-[12px] text-[#B4442C]">{err}</p>}
    </div>
  );
}

// ---------------------------------------------------------------- the workspace box

function Dot({ s }: { s: SignerView['status'] | 'todo' | 'done' }) {
  const cls = s === 'signed' || s === 'done' ? 'bg-[#1F6B3A] text-white' : s === 'declined' ? 'bg-[#B23A26] text-white' : s === 'viewed' ? 'bg-[#EEE9FB] text-[#5B3FA8] ring-1 ring-[#5B3FA8]' : 'bg-white text-teton-ui-gray ring-1 ring-[#D5CFC5]';
  return <span aria-hidden="true" className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full text-[10px] font-bold ${cls}`}>{s === 'signed' || s === 'done' ? '✓' : s === 'declined' ? '✕' : s === 'viewed' ? '◐' : '○'}</span>;
}

/** The request's progress, one line per step. */
export function SignerTimeline({ r, compact = false }: { r: RequestView; compact?: boolean }) {
  const prospect = r.signers.filter((s) => s.side === 'prospect');
  const teton = r.signers.find((s) => s.side === 'teton');
  const line = (s: SignerView) => (s.status === 'signed' ? `signed ${stamp(s.signedAt)}` : s.status === 'declined' ? 'declined' : s.status === 'viewed' ? `opened ${day(s.viewedAt)}, not signed yet` : 'hasn’t opened it yet');
  return (
    <ol className={`space-y-2 ${compact ? 'text-[12px]' : 'text-[12.5px]'}`}>
      <li className="flex gap-2"><Dot s="done" /><span>Sent for signature · {stamp(r.sentAt)}{r.sentBy ? ` by ${first(r.sentBy)}` : ''}</span></li>
      <li className="flex gap-2">
        <Dot s={prospect.every((s) => s.status === 'signed') ? 'done' : prospect.some((s) => s.status === 'declined') ? 'declined' : prospect.some((s) => s.status !== 'waiting') ? 'viewed' : 'todo'} />
        <span className="min-w-0 flex-1">
          {prospect.length > 1 ? 'The prospect signs (any order)' : 'The prospect signs'}
          <ul className="mt-1 space-y-0.5">
            {prospect.map((s) => (
              <li key={s.id} className="text-teton-dark-gray">
                <b className="font-semibold">{s.name}</b>
                {s.title ? `, ${s.title}` : ''} · <span className={s.status === 'signed' ? 'text-[#1F6B3A]' : s.status === 'declined' ? 'text-[#B23A26]' : 'text-teton-ui-gray'}>{line(s)}</span>
              </li>
            ))}
          </ul>
        </span>
      </li>
      {teton && (
        <li className="flex gap-2">
          <Dot s={teton.status === 'signed' ? 'done' : r.prospectDone && r.status === 'sent' ? 'viewed' : 'todo'} />
          <span>
            <b className="font-semibold">{teton.name}</b> countersigns for Teton{teton.status === 'signed' ? ` · signed ${stamp(teton.signedAt)}` : r.prospectDone && r.status === 'sent' ? ' · their turn' : ''}
          </span>
        </li>
      )}
      <li className="flex gap-2"><Dot s={r.status === 'completed' ? 'done' : 'todo'} /><span>{r.status === 'completed' ? `Signed ${stamp(r.completedAt)} · copies to everyone with agreement access` : 'Signed: copies to everyone with agreement access'}</span></li>
    </ol>
  );
}

/** The signed copies (Teton's own). */
export function SignedFiles({ quoteId, r }: { quoteId: number; r: RequestView }) {
  const href = (f: string, dl = false) => `/api/quotes/${quoteId}/signature?file=${f}${dl ? '&download=1' : ''}`;
  const row = (label: string, sub: string, f: string, view: boolean) => (
    <li className="flex items-center gap-2 py-1.5">
      <span aria-hidden="true" className="grid h-7 w-7 shrink-0 place-items-center rounded-md bg-[#FDECEA] text-[9px] font-extrabold text-[#B23A26]">PDF</span>
      <span className="min-w-0 flex-1">
        <b className="block truncate text-[12.5px] font-semibold">{label}</b>
        <small className="block truncate text-[11px] text-teton-ui-gray">{sub}</small>
      </span>
      {view && <a href={href(f)} target="_blank" rel="noreferrer" className="inline-flex min-h-[36px] items-center rounded-lg px-2 text-[12px] font-semibold text-[#1F5FB5] hover:bg-[#EEF5FE]">View</a>}
      <a href={href(f, true)} aria-label={`Download ${label}`} className="inline-flex min-h-[36px] items-center rounded-lg px-2 text-[12px] font-semibold text-teton-dark-gray hover:bg-[#F3F1EC]">⤓</a>
    </li>
  );
  return (
    <ul className="divide-y divide-[#E3EFE6]">
      {r.signedFileId && row('Signed agreement.pdf', r.documents.map((d) => d.name).join(' + '), 'signed', true)}
      {r.certificateFileId && row('Audit certificate.pdf', 'Who signed, when, from where, document fingerprints', 'certificate', false)}
    </ul>
  );
}

/** Deal-wide, in the workspace: ready → send; out → progress and actions; signed → the copies. */
export function SigningBox({ quoteId, dealName, onSigned }: { quoteId: number; dealName: string; onSigned: () => void }) {
  const sg = useSigningCtx();
  const [sending, setSending] = useState(false);
  const [frame, setFrame] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const s = sg?.data;
  if (!sg || !s || s.mode === 'off') return null;
  const r = s.request;
  const open = r?.status === 'sent' ? r : null;
  const allFinal = s.docs.length > 0 && s.docs.every((d) => d.final);
  if (!r && !allFinal) return null;
  const myTurn = !!open && open.prospectDone && open.countersigner?.id === s.me;
  const run = async (body: Record<string, unknown>) => {
    setBusy(true);
    const x = await sg.act(body);
    setBusy(false);
    return x;
  };
  const countersign = async () => {
    const x = await run({ action: 'countersign' });
    if (x.url) setFrame(x.url);
  };
  const problem = r && (r.status === 'declined' || r.status === 'expired') ? r : null;
  return (
    <div className={`mt-4 rounded-xl border px-4 py-3.5 ${r?.status === 'completed' ? 'border-[#CFE8D7] bg-[#F4FBF6]' : problem ? 'border-[#F3C9BF] bg-[#FDF5F3]' : 'border-[#DCD3F3] bg-[#FAF8FE]'}`}>
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-[10.5px] font-extrabold uppercase tracking-[1px] text-[#5B3FA8]">Signatures</p>
        {s.mode === 'test' && <span className="rounded-full bg-[#FFF3D6] px-2 py-0.5 text-[10.5px] font-bold text-[#8A5A00]">Test signing</span>}
        {myTurn && <span className="rounded-full bg-[#5B3FA8] px-2 py-0.5 text-[10.5px] font-bold text-white">Your turn</span>}
      </div>
      {r?.status === 'completed' ? (
        <>
          <p className="mt-1 text-[13.5px] font-semibold text-[#1F6B3A]">✓ Signed by everyone · {day(r.completedAt)}</p>
          <p className="text-[12px] text-teton-ui-gray">The deal is marked won. Copies went to everyone with agreement access.</p>
          <div className="mt-2"><SignedFiles quoteId={quoteId} r={r} /></div>
        </>
      ) : open ? (
        <>
          <p className="mt-1 text-[13.5px] font-semibold">{open.prospectDone ? `Waiting for ${open.countersigner?.name ?? 'Teton'} to countersign` : `Out for signature · ${signedCount(open)} signed`}</p>
          <p className="mb-2.5 text-[11.5px] text-teton-ui-gray">
            {open.nextReminder ? `Next reminder ${day(open.nextReminder)} · ` : ''}expires {day(open.expiresOn)}
            {!s.emailOn && ' · the “Ready to sign” email is off (Templates → Emails), so signers only see it in the deal room'}
          </p>
          <SignerTimeline r={open} />
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {myTurn && <button type="button" disabled={busy} className="btn-primary text-sm !bg-[#5B3FA8]" onClick={() => void countersign()}>✍ Countersign now</button>}
            {s.caps.sign && !open.prospectDone && <button type="button" disabled={busy || !s.emailOn} title={s.emailOn ? undefined : 'Switch on the “Ready to sign” email first'} className="btn-secondary text-sm disabled:opacity-40" onClick={() => void run({ action: 'remind' })}>Remind</button>}
            {s.caps.sign && (
              <button
                type="button"
                disabled={busy}
                className="btn-ghost text-sm"
                onClick={() => {
                  const signedAlready = open.signers.some((x) => x.status === 'signed');
                  const reason = window.prompt(`${signedAlready ? 'Someone has already signed: a new request means they sign again. ' : ''}Cancel this signing request? Their links stop working. Why (they’ll see this)?`, 'The documents changed');
                  if (reason !== null) void run({ action: 'cancel', reason });
                }}
              >
                Cancel request…
              </button>
            )}
          </div>
        </>
      ) : (
        <>
          {problem && (
            <div className="mb-2 rounded-lg bg-white px-3 py-2 text-[12.5px] text-[#B23A26]">
              <b>{problem.status === 'declined' ? `${problem.signers.find((x) => x.status === 'declined')?.name ?? 'The prospect'} declined to sign` : 'The signing request expired'}</b>
              {problem.reason && problem.status === 'declined' ? `: “${problem.reason}”` : ''}. Fix the document if needed (a new round or a new final PDF), then send again.
            </div>
          )}
          {r?.status === 'voided' && <p className="mb-1 text-[12px] text-teton-ui-gray">The last request was cancelled{r.reason ? `: ${r.reason}` : ''}.</p>}
          <p className="mt-1 text-[13.5px] font-semibold">{s.ready ? 'Ready for signatures' : 'Almost ready for signatures'}</p>
          <ul className="mt-1 space-y-0.5 text-[12px]">
            {s.docs.map((d) => (
              <li key={d.id} className={d.pdf ? 'text-[#1F6B3A]' : 'text-[#8A5A00]'}>{d.pdf ? '✓' : '•'} {d.name}{d.pdf ? ' · final PDF' : d.final ? ': add the final PDF' : ': not final yet'}</li>
            ))}
          </ul>
          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            {s.caps.sign ? (
              <button type="button" disabled={!s.ready || busy} className="btn-primary text-sm !bg-[#5B3FA8] disabled:opacity-40" onClick={() => setSending(true)}>✍ {problem ? 'Send again…' : 'Send for signature…'}</button>
            ) : (
              <span className="text-[12px] text-teton-ui-gray">Someone with “Send for signature” (usually the deal owner) sends it.</span>
            )}
          </div>
          <p className="mt-1.5 text-[11.5px] text-teton-ui-gray">“Mark signed” below stays for wet-ink or outside signatures.</p>
        </>
      )}
      {sg.err && <p role="alert" className="mt-2 text-[12px] text-[#B4442C]">{sg.err}</p>}
      {sending && <SendSignatureDialog quoteId={quoteId} dealName={dealName} docs={s.docs.map((d) => d.name)} onClose={() => setSending(false)} onSent={() => void sg.load()} />}
      {frame && (
        <SignFrame
          url={frame}
          title="Countersign for Teton"
          onClose={() => setFrame(null)}
          onDone={() => {
            setFrame(null);
            void sg.load().then(onSigned);
          }}
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------- send dialog

interface SignerDraft {
  name: string;
  email: string;
  title: string;
}

export function SendSignatureDialog({ quoteId, dealName, docs, onClose, onSent }: { quoteId: number; dealName: string; docs: string[]; onClose: () => void; onSent: () => void }) {
  const [d, setD] = useState<Defaults | null>(null);
  const [signers, setSigners] = useState<SignerDraft[]>([]);
  const [cs, setCs] = useState<number | null>(null);
  const [expires, setExpires] = useState(30);
  const [remind, setRemind] = useState(3);
  const [note, setNote] = useState('');
  const [preview, setPreview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [tried, setTried] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const close = () => {
    setLeaving(true);
    setTimeout(onClose, 180);
  };
  useEffect(() => {
    fetch(`/api/quotes/${quoteId}/signature?defaults=1`, { cache: 'no-store' })
      .then((r) => r.json())
      .then((j: Signing) => {
        if (!j.defaults) return;
        setD(j.defaults);
        setSigners(j.defaults.signers.length ? j.defaults.signers : [{ name: '', email: '', title: '' }]);
        setCs(j.defaults.countersignerId);
      })
      .catch(() => setErr('Couldn’t load the signers'));
  }, [quoteId]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && !busy && (e.stopPropagation(), close());
    window.addEventListener('keydown', k, true);
    return () => window.removeEventListener('keydown', k, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [busy]);
  const problem = (s: SignerDraft) => (!s.name.trim() ? 'Add their name' : !EMAIL.test(s.email.trim()) ? 'Add a valid email' : '');
  const filled = signers.filter((s) => s.name.trim() || s.email.trim());
  const csUser = d?.countersigners.find((c) => c.id === cs) ?? null;
  const names = filled.map((s) => first(s.name.trim() || s.email));
  const send = async () => {
    setTried(true);
    if (!filled.length || filled.some((s) => problem(s)) || !cs) return;
    setBusy(true);
    setErr(null);
    const r = await fetch(`/api/quotes/${quoteId}/signature`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'send', signers: filled, countersignerId: cs, expiresInDays: expires, reminderDays: remind, note }) });
    const j = (await r.json().catch(() => ({}))) as { error?: string };
    setBusy(false);
    if (!r.ok) return setErr(j.error ?? 'Couldn’t send it');
    onSent();
    close();
  };
  const set = (i: number, patch: Partial<SignerDraft>) => setSigners((xs) => xs.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const Eb = ({ children }: { children: React.ReactNode }) => <p className="mb-1.5 mt-4 text-[10.5px] font-extrabold uppercase tracking-[1px] text-teton-ui-gray">{children}</p>;
  return createPortal(
    <div className="fixed inset-0 z-[95] grid place-items-center bg-black/40 sm:p-4" onMouseDown={(e) => e.target === e.currentTarget && !busy && close()}>
      <div role="dialog" aria-modal="true" aria-label="Send for signature" className={`flex h-full w-full flex-col overflow-hidden bg-white shadow-2xl sm:h-auto sm:max-h-[92vh] sm:max-w-[620px] sm:rounded-2xl ${leaving ? 'drawer-out' : 'drawer-in'}`}>
        <div className="px-5 pb-2 pt-5 sm:px-6">
          <p className="text-[18px] font-semibold">Send for signature</p>
          <p className="text-[13px] text-teton-ui-gray">{docs.join(' + ')} · one signing session</p>
        </div>
        <div className="flex-1 overflow-y-auto px-5 pb-2 sm:px-6">
          {!d ? (
            <p className="py-6 text-[12.5px] text-teton-ui-gray">{err ?? 'Loading…'}</p>
          ) : (
            <>
              <Eb>1 · Signs for {d.entity || dealName} (any order)</Eb>
              <div className="space-y-2">
                {signers.map((s, i) => {
                  const p = tried && (s.name.trim() || s.email.trim() || i === 0) ? problem(s) : '';
                  return (
                    <div key={i} className="rounded-xl border border-[#E7E2D9] p-2.5 [animation:fadeIn_.2s_ease-out] motion-reduce:[animation:none]">
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_1fr_auto]">
                        <input aria-label={`Signer ${i + 1} name`} value={s.name} onChange={(e) => set(i, { name: e.target.value })} placeholder="Full name" className="input-field text-[13px]" />
                        <input aria-label={`Signer ${i + 1} title`} value={s.title} onChange={(e) => set(i, { title: e.target.value })} placeholder="Title" className="input-field text-[13px]" />
                        {signers.length > 1 ? (
                          <button type="button" aria-label={`Remove signer ${i + 1}`} onClick={() => setSigners((xs) => xs.filter((_, j) => j !== i))} className="h-10 w-10 rounded-lg text-teton-ui-gray hover:bg-[#F3F1EC] max-sm:hidden">✕</button>
                        ) : (
                          <span className="max-sm:hidden" />
                        )}
                        <input aria-label={`Signer ${i + 1} email`} type="email" value={s.email} onChange={(e) => set(i, { email: e.target.value })} placeholder="Email" className="input-field text-[13px] sm:col-span-2" />
                        {signers.length > 1 && <button type="button" onClick={() => setSigners((xs) => xs.filter((_, j) => j !== i))} className="min-h-[40px] text-left text-[12px] font-semibold text-[#B23A26] sm:hidden">Remove</button>}
                      </div>
                      {p && <p className="mt-1 text-[11.5px] text-[#B4442C]">{p}</p>}
                    </div>
                  );
                })}
              </div>
              {signers.length < 5 && (
                <button type="button" onClick={() => setSigners((xs) => [...xs, { name: '', email: '', title: '' }])} className="mt-1.5 inline-flex min-h-[40px] items-center text-[12.5px] font-semibold text-[#1F5FB5] hover:underline">＋ Add another signer</button>
              )}
              <p className="text-[11.5px] text-teton-ui-gray">From Deal details. They sign in the deal room’s Agreement tab and are added to the link if they aren’t on it.</p>

              <Eb>2 · Countersigns for Teton</Eb>
              {d.countersigners.length ? (
                <select aria-label="Teton’s countersigner" value={cs ?? ''} onChange={(e) => setCs(Number(e.target.value) || null)} className="input-field text-[13px]">
                  {d.countersigners.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}{c.id === d.countersignerId ? ' (default)' : ''}</option>
                  ))}
                </select>
              ) : (
                <p className="rounded-lg bg-[#FDF0EE] px-3 py-2 text-[12.5px] text-[#B4442C]">No one has “Countersign for Teton” yet (Settings → Roles & permissions).</p>
              )}
              <p className="mt-1 text-[11.5px] text-teton-ui-gray">{csUser ? `${first(csUser.name)} signs once ${filled.length > 1 ? `all ${filled.length} have` : `${names[0] ?? 'the prospect'} has`}, inside Teton.` : 'Only people with “Countersign for Teton”.'}</p>

              <Eb>Copies when signed</Eb>
              <p className="text-[12.5px] text-teton-dark-gray">Everyone with agreement access{d.copies.length ? ` (${d.copies.map((c) => c.name || c.email).join(', ')})` : ''}, the signers and the deal team.</p>

              <Eb>Expires after</Eb>
              <SegGroup label="Expires after" className="inline-flex rounded-xl border border-[#E7E2D9] bg-[#FBF9F5] p-0.5" thumbClass="bg-white shadow-sm">
                {[14, 30, 60].map((n) => (
                  <button key={n} type="button" role="radio" aria-checked={expires === n} onClick={() => setExpires(n)} className="relative z-10 min-h-[36px] rounded-lg px-3 text-[12.5px] font-semibold">{n} days</button>
                ))}
              </SegGroup>
              <Eb>Reminder if not signed</Eb>
              <SegGroup label="Reminders" className="inline-flex flex-wrap rounded-xl border border-[#E7E2D9] bg-[#FBF9F5] p-0.5" thumbClass="bg-white shadow-sm">
                {[0, 2, 3, 7].map((n) => (
                  <button key={n} type="button" role="radio" aria-checked={remind === n} onClick={() => setRemind(n)} className="relative z-10 min-h-[36px] rounded-lg px-3 text-[12.5px] font-semibold">{n ? `Every ${n} days` : 'Off'}</button>
                ))}
              </SegGroup>

              <label className="mt-4 block text-[10.5px] font-extrabold uppercase tracking-[1px] text-teton-ui-gray">
                Note (optional, in the email)
                <textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} rows={3} placeholder="e.g. Here’s the final agreement, matching what we agreed on Friday." className="input-field mt-1.5 resize-y text-[13px] font-normal normal-case tracking-normal" />
              </label>

              <button type="button" onClick={() => setPreview((p) => !p)} aria-expanded={preview} className="mt-3 inline-flex min-h-[40px] items-center gap-1 text-[12.5px] font-semibold text-[#5B3FA8] hover:underline">
                <span className={`inline-block transition-transform duration-200 motion-reduce:transition-none ${preview ? 'rotate-90' : ''}`}>›</span> Preview the signature page
              </button>
              <Collapse open={preview}>
                <div className="mt-1 rounded-xl border border-[#E7E2D9] bg-[#FBF9F5] p-3">
                  <div className="mx-auto max-w-[460px] rounded-md bg-white p-4 shadow-sm">
                    <p className="text-[13px] font-bold">Signatures · {docs[0] ?? 'Agreement'}</p>
                    <p className="text-[10.5px] text-teton-ui-gray">Between {d.entity || dealName} and Teton. Signed electronically.</p>
                    <div className="mt-3 grid grid-cols-2 gap-4 text-[10.5px]">
                      <div className="space-y-3">
                        <b className="block text-[11px]">{d.entity || dealName}</b>
                        {(filled.length ? filled : [{ name: 'Signer', title: '', email: '' }]).map((s, i) => (
                          <div key={i}>
                            <div className="h-7 rounded border border-dashed border-[#B9A9E8] bg-[#F6F3FD]" />
                            <p className="mt-0.5 text-teton-ui-gray">Signature</p>
                            <p>Name: {s.name}</p>
                            <p>Title: {s.title}</p>
                            <p>Date: <span className="inline-block h-3 w-16 rounded border border-dashed border-[#B9A9E8] align-middle" /></p>
                          </div>
                        ))}
                      </div>
                      <div>
                        <b className="mb-3 block text-[11px]">Teton</b>
                        <div className="h-7 rounded border border-dashed border-[#B9A9E8] bg-[#F6F3FD]" />
                        <p className="mt-0.5 text-teton-ui-gray">Signature</p>
                        <p>Name: {csUser?.name ?? ''}</p>
                        <p>Date: <span className="inline-block h-3 w-16 rounded border border-dashed border-[#B9A9E8] align-middle" /></p>
                      </div>
                    </div>
                  </div>
                  <p className="mt-2 text-[11px] text-teton-ui-gray">Added as the last page of each document, so the fields never land in the wrong place. The dashed boxes are where each person signs.</p>
                </div>
              </Collapse>
              {err && <p role="alert" className="mt-3 rounded-lg bg-[#FDF0EE] px-3 py-2 text-[12.5px] text-[#B4442C]">{err}</p>}
            </>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2 border-t border-[#F1EEE7] px-5 py-3.5 sm:px-6">
          <span className="min-w-[160px] flex-1 text-[12px] text-teton-ui-gray">{filled.length ? `${filled.length} signer${filled.length === 1 ? '' : 's'} for the prospect, then ${csUser ? first(csUser.name) : 'Teton'}` : 'Add who signs for the prospect'}</span>
          <button type="button" className="btn-ghost" disabled={busy} onClick={close}>Cancel</button>
          <button type="button" className="btn-primary !bg-[#5B3FA8] disabled:opacity-40" disabled={busy || !d || !cs} onClick={() => void send()}>{busy ? 'Sending…' : `Send to ${names.length ? names.join(' and ') : 'the prospect'} →`}</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

// ---------------------------------------------------------------- the signing frame

/** SignuDoc's signing page inside Teton (or the deal room). Closes itself when they sign or decline. */
export function SignFrame({ url, title, onClose, onDone }: { url: string; title: string; onClose: () => void; onDone: (how: 'signed' | 'declined') => void }) {
  const [leaving, setLeaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const close = useCallback(() => {
    setLeaving(true);
    setTimeout(onClose, 180);
  }, [onClose]);
  useEffect(() => {
    let origin = '';
    try {
      origin = new URL(url, window.location.href).origin;
    } catch {
      /* keep '' */
    }
    const on = (e: MessageEvent) => {
      if (e.origin !== origin) return;
      const type = typeof e.data === 'string' ? e.data : (e.data as { type?: string } | null)?.type;
      if (type === 'signudoc:signed' || type === 'signudoc:declined') {
        setMsg(type === 'signudoc:signed' ? 'Signed. Thank you!' : 'You declined to sign.');
        setTimeout(() => {
          setLeaving(true);
          setTimeout(() => onDone(type === 'signudoc:signed' ? 'signed' : 'declined'), 180);
        }, 900);
      }
      if (type === 'signudoc:error') setMsg('Signing ran into a problem. Close this and try again.');
    };
    window.addEventListener('message', on);
    const k = (e: KeyboardEvent) => e.key === 'Escape' && (e.stopPropagation(), close());
    window.addEventListener('keydown', k, true);
    return () => {
      window.removeEventListener('message', on);
      window.removeEventListener('keydown', k, true);
    };
  }, [url, onDone, close]);
  return createPortal(
    <div className="fixed inset-0 z-[100] grid place-items-center bg-black/50 sm:p-4">
      <div role="dialog" aria-modal="true" aria-label={title} className={`flex h-full w-full flex-col overflow-hidden bg-white shadow-2xl sm:h-[92vh] sm:max-w-[920px] sm:rounded-2xl ${leaving ? 'drawer-out' : 'drawer-in'}`}>
        <div className="flex items-center gap-2 bg-[#14191F] px-4 py-2.5 text-white">
          <b className="min-w-0 flex-1 truncate text-[14px]">✍ {title}</b>
          <button type="button" onClick={close} className="inline-flex h-9 items-center rounded-lg bg-white px-3.5 text-[12.5px] font-bold text-teton-ink">Close</button>
        </div>
        {msg && <p role="status" className="bg-[#F4FBF6] px-4 py-2 text-[13px] font-semibold text-[#1F6B3A] [animation:fadeIn_.2s_ease-out]">{msg}</p>}
        <iframe title={title} src={url} className="w-full flex-1 border-0" allow="clipboard-write" />
      </div>
    </div>,
    document.body,
  );
}

// ---------------------------------------------------------------- deal page

/** Under the header, in violet: out for signature, your turn to countersign, declined/expired (coral), or a short green line when signed. */
export function SigningAlert({ sg, quoteId, dealName, onOpen }: { sg: SigningHook; quoteId: number; dealName: string; onOpen: () => void }) {
  const [frame, setFrame] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sending, setSending] = useState(false);
  const s = sg.data;
  const r = s?.request;
  // The green "signed" line can be closed.
  const done = useDismiss(r?.status === 'completed' ? `esign-signed:${r.id}` : null);
  if (!s || !r || s.mode === 'off') return null;
  const completedAgo = r.completedAt ? Date.now() - Date.parse(`${r.completedAt.replace(' ', 'T')}Z`) : Infinity;
  if (r.status === 'voided' || (r.status === 'completed' && completedAgo > 5 * 86400000)) return null;
  const myTurn = r.status === 'sent' && r.prospectDone && r.countersigner?.id === s.me;
  const waiting = r.signers.filter((x) => x.side === 'prospect' && x.status !== 'signed');
  const signedP = r.signers.filter((x) => x.side === 'prospect' && x.status === 'signed');
  if (r.status === 'completed' && done.hidden) return null;
  if (r.status === 'completed')
    return (
      <div className={`mb-4 flex flex-wrap items-center gap-2 rounded-xl border border-[#CFE8D7] bg-[#F4FBF6] px-4 py-2 text-[13px] ${done.leaving ? 'drawer-out' : 'drawer-in'}`}>
        <span className="font-semibold text-[#1F6B3A]">✓ Agreement signed {day(r.completedAt)} · deal won</span>
        <span className="flex-1" />
        <a href={`/api/quotes/${quoteId}/signature?file=signed`} target="_blank" rel="noreferrer" className="min-h-[36px] inline-flex items-center rounded-lg px-2 font-semibold text-[#1F6B3A] hover:bg-[#E3F4E8]">View signed copy</a>
        <button type="button" aria-label="Dismiss" title="Dismiss" className={dismissBtn} onClick={done.dismiss}>
          ✕
        </button>
      </div>
    );
  const bad = r.status === 'declined' || r.status === 'expired';
  const run = async (body: Record<string, unknown>) => {
    setBusy(true);
    const x = await sg.act(body);
    setBusy(false);
    return x;
  };
  return (
    <div className={`mb-4 flex flex-wrap items-start gap-3 rounded-xl border px-4 py-3 [animation:fadeIn_.25s_ease-out] motion-reduce:[animation:none] ${bad ? 'border-[#F3C9BF] bg-[#FDF5F3]' : 'border-[#DCD3F3] bg-[#F6F3FD]'}`} role="status">
      <span aria-hidden="true" className={`grid h-9 w-9 shrink-0 place-items-center rounded-full text-[16px] ${bad ? 'bg-[#FDE3DD] text-[#B23A26]' : 'bg-[#EEE9FB] text-[#5B3FA8]'}`}>✍</span>
      <div className="min-w-0 flex-1">
        <p className={`text-[13.5px] font-semibold ${bad ? 'text-[#B23A26]' : 'text-[#3E2A7A]'}`}>
          {r.status === 'declined'
            ? `${r.signers.find((x) => x.status === 'declined')?.name ?? 'The prospect'} declined to sign${r.reason ? `: “${r.reason}”` : ''}`
            : r.status === 'expired'
              ? 'The signing request expired'
              : myTurn
                ? 'Your turn to countersign'
                : r.prospectDone
                  ? `Waiting for ${r.countersigner?.name ?? 'Teton'} to countersign`
                  : signedP.length
                    ? `${signedP.map((x) => x.name).join(', ')} signed · waiting on ${waiting.map((x) => x.name).join(', ')}`
                    : 'Out for signature'}
        </p>
        <p className="text-[12px] text-teton-ui-gray">
          {bad ? 'Fix the document if needed, then send again.' : `Sent ${day(r.sentAt)}${r.nextReminder ? ` · next reminder ${day(r.nextReminder)}` : ''} · expires ${day(r.expiresOn)}`}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {myTurn && <button type="button" disabled={busy} className="btn-primary text-sm !bg-[#5B3FA8]" onClick={() => void run({ action: 'countersign' }).then((x) => x.url && setFrame(x.url))}>✍ Countersign now</button>}
        {r.status === 'sent' && !r.prospectDone && s.caps.sign && s.emailOn && (
          <button type="button" disabled={busy} className="btn-secondary text-sm" onClick={() => void run({ action: 'remind' })}>Remind {waiting.length === 1 ? first(waiting[0].name) : ''}</button>
        )}
        {bad && s.caps.sign && s.ready && <button type="button" className="btn-secondary text-sm" onClick={() => setSending(true)}>Send again…</button>}
        <button type="button" className="btn-ghost text-sm" onClick={onOpen}>Open agreement</button>
      </div>
      {sg.err && <p role="alert" className="w-full text-[12px] text-[#B4442C]">{sg.err}</p>}
      {frame && <SignFrame url={frame} title="Countersign for Teton" onClose={() => setFrame(null)} onDone={() => (setFrame(null), void sg.load())} />}
      {sending && <SendSignatureDialog quoteId={quoteId} dealName={dealName} docs={s.docs.map((d) => d.name)} onClose={() => setSending(false)} onSent={() => void sg.load()} />}
    </div>
  );
}

/** Right panel, above the Deal card, while signing is underway: the timeline. */
export function SigningCard({ sg, onOpen }: { sg: SigningHook; onOpen: () => void }) {
  const s = sg.data;
  const r = s?.request;
  if (!s || !r || s.mode === 'off' || r.status === 'completed' || r.status === 'voided') return null;
  return (
    <div className="card">
      <div className="mb-2 flex items-center gap-2">
        <p className="text-[10.5px] font-extrabold uppercase tracking-[1px] text-[#5B3FA8]">Agreement · signing</p>
        <span className="flex-1" />
        <button type="button" onClick={onOpen} className="min-h-[32px] px-1 text-[12px] font-semibold text-[#1F5FB5] hover:underline">Open →</button>
      </div>
      <SignerTimeline r={r} compact />
    </div>
  );
}

/** Right panel, first card, once signed: the signed copies. */
/** where: 'top' above the deal inputs (narrower screens, where the right panel sits below them), 'rail' in the right panel (wide screens). */
export function SignedAgreementCard({ sg, quoteId, where = 'rail' }: { sg: SigningHook; quoteId: number; where?: 'top' | 'rail' }) {
  const r = sg.data?.request;
  if (!r || r.status !== 'completed') return null;
  const by = (side: 'prospect' | 'teton') => r.signers.filter((x) => x.side === side).map((x) => x.name).join(', ');
  return (
    <div data-signed-agreement id={where === 'rail' ? 'signed-agreement' : 'signed-agreement-top'} className="scroll-mt-24 rounded-[14px] border border-[#CFE8D7] bg-[#F4FBF6] px-4 py-3.5 shadow-sm [animation:fadeIn_.25s_ease-out] motion-reduce:[animation:none]">
      <p className="text-[13.5px] font-semibold text-[#1F6B3A]">✓ Signed agreement · {day(r.completedAt)}</p>
      <div className="mt-1.5"><SignedFiles quoteId={quoteId} r={r} /></div>
      <p className="mt-1.5 text-[11.5px] text-teton-ui-gray">Signed by {by('prospect')} (the prospect) and {by('teton')} (Teton)</p>
    </div>
  );
}
