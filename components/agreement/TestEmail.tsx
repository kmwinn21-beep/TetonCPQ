'use client';

/**
 * Agreement emails, before they go out on their own: pick the email ("Documents sent" or "Teton responded") and the
 * documents, edit the subject, the opening line and a note, see it as the prospect's signatory would (desktop or
 * phone), and send a test copy to any address (the deal owner's by default). Nothing goes to the prospect from here.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { SegGroup } from '@/components/form/SegGroup';
import type { DocMeta } from '@/lib/data/agreementDocs';

type Kind = 'sent' | 'responded';
interface Rendered {
  subject: string;
  html: string;
  defaults: { subject: string; intro: string };
  ownerEmail: string | null;
  recipient: string | null;
  shared: boolean;
}

const FRAME_CSS = 'html,body{overflow:hidden}';

export function TestEmail({ quoteId, docs, current, onClose }: { quoteId: number; docs: DocMeta[]; current: number | null; onClose: () => void }) {
  const needed = docs.filter((d) => !d.skipped);
  const [kind, setKind] = useState<Kind>(() => (needed.find((d) => d.id === current)?.status === 'with_teton' ? 'responded' : 'sent'));
  const [picked, setPicked] = useState<number[]>(() => (kind === 'sent' ? needed.map((d) => d.id) : current ? [current] : needed.slice(0, 1).map((d) => d.id)));
  const [subject, setSubject] = useState<string | null>(null);
  const [intro, setIntro] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [to, setTo] = useState<string | null>(null);
  const [r, setR] = useState<Rendered | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState<string | null>(null);
  const [device, setDevice] = useState<'desktop' | 'phone'>('desktop');
  const [leaving, setLeaving] = useState(false);
  const close = () => {
    setLeaving(true);
    setTimeout(onClose, 180);
  };
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && (e.stopPropagation(), close());
    window.addEventListener('keydown', k, true);
    return () => window.removeEventListener('keydown', k, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const body = { kind, docIds: picked, subject, intro, note };
  const key = JSON.stringify(body);
  // Re-rendered on the server (the documents' rounds and notes live there), a moment after typing stops.
  useEffect(() => {
    const ctl = new AbortController();
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`/api/quotes/${quoteId}/agreement-doc/email`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: key, signal: ctl.signal });
        const j = await res.json();
        if (!res.ok) throw new Error(j.error ?? 'Couldn’t build the email');
        setR(j as Rendered);
        setErr(null);
      } catch (e) {
        if (!ctl.signal.aborted) setErr(e instanceof Error ? e.message : String(e));
      }
    }, r ? 300 : 0);
    return () => {
      clearTimeout(t);
      ctl.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, quoteId]);

  const send = async () => {
    setSending(true);
    setErr(null);
    setSent(null);
    try {
      const res = await fetch(`/api/quotes/${quoteId}/agreement-doc/email`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...body, send: true, to: to ?? r?.ownerEmail ?? '' }) });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error ?? 'Couldn’t send the test');
      setSent(j.to);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setSending(false);
    }
  };

  const toggle = (id: number) => setPicked((p) => (p.includes(id) ? (p.length > 1 ? p.filter((x) => x !== id) : p) : [...p, id].sort((a, b) => needed.findIndex((d) => d.id === a) - needed.findIndex((d) => d.id === b))));
  const lab = 'block text-[11px] font-extrabold uppercase tracking-[.8px] text-teton-ui-gray';
  const reset = (on: boolean, f: () => void) => on && <button type="button" onClick={f} className="ml-auto text-[11.5px] font-semibold normal-case tracking-normal text-[#1F5FB5] hover:underline">↺ Default</button>;
  const toValue = to ?? r?.ownerEmail ?? '';

  return createPortal(
    <div className="fixed inset-0 z-[95] grid place-items-center bg-black/35 sm:p-4" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div role="dialog" aria-modal="true" aria-label="Test agreement email" className={`w-full h-full sm:h-[min(92vh,880px)] max-w-[1180px] sm:rounded-2xl bg-[#F7F4EE] shadow-2xl flex flex-col overflow-hidden ${leaving ? 'drawer-out' : 'drawer-in'}`}>
        <div className="flex items-center gap-3 px-4 sm:px-5 py-3 bg-[#14191F] text-white">
          <div className="min-w-0 flex-1">
            <b className="block text-[15px]">Test an agreement email</b>
            <small className="block text-[12px] text-[#9AA3AE] truncate">Preview it, change the wording, send yourself a copy. Nothing goes to the prospect.</small>
          </div>
          <button type="button" onClick={close} className="inline-flex items-center h-8 px-3.5 rounded-lg bg-white text-teton-ink text-[12.5px] font-bold">Close</button>
        </div>
        <div className="flex-1 min-h-0 grid md:grid-cols-[360px_minmax(0,1fr)] overflow-y-auto md:overflow-hidden">
          <div className="md:overflow-y-auto p-4 sm:p-5 space-y-4 md:border-r border-[#E7E2D9]">
            <div>
              <p className={lab}>Email</p>
              <SegGroup thumbClass="bg-teton-ink" className="mt-1 flex rounded-lg bg-[#ECE7DE] p-0.5 gap-0.5" label="Email">
                {([['sent', 'Documents sent'], ['responded', 'Teton responded']] as const).map(([k, l]) => (
                  <button key={k} type="button" role="radio" aria-checked={kind === k} onClick={() => (setKind(k), setPicked(k === 'sent' ? needed.map((d) => d.id) : current && needed.some((d) => d.id === current) ? [current] : needed.slice(0, 1).map((d) => d.id)), setSubject(null), setIntro(null))} className={`flex-1 min-h-[36px] px-2 rounded-md text-[12.5px] font-semibold transition-colors duration-200 motion-reduce:transition-none ${kind === k ? 'text-white' : 'text-teton-ui-gray'}`}>{l}</button>
                ))}
              </SegGroup>
              <p className="mt-1.5 text-[11.5px] text-teton-ui-gray">{kind === 'sent' ? 'When Teton sends a document’s first round.' : 'When Teton sends its response to their redlines: what it accepted, what it didn’t, and its own edits. The deal’s other documents are listed too.'}</p>
            </div>
            {needed.length > 1 && (
              <div>
                <p className={lab}>{kind === 'sent' ? 'Documents sent' : 'Documents answered'}</p>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {needed.map((d) => (
                    <label key={d.id} className={`inline-flex items-center gap-2 min-h-[36px] px-3 rounded-lg border text-[12.5px] font-semibold cursor-pointer transition-colors duration-200 ${picked.includes(d.id) ? 'bg-white border-teton-ink' : 'bg-transparent border-[#DCD5C9] text-teton-ui-gray'}`}>
                      <input type="checkbox" className="accent-[#14191F]" checked={picked.includes(d.id)} onChange={() => (toggle(d.id), setSubject(null), setIntro(null))} />
                      {d.name}
                    </label>
                  ))}
                </div>
              </div>
            )}
            <label className={lab}>
              <span className="flex items-center">Subject{reset(subject !== null, () => setSubject(null))}</span>
              <input value={subject ?? r?.defaults.subject ?? ''} onChange={(e) => setSubject(e.target.value)} maxLength={200} className="input-field mt-1 normal-case tracking-normal font-normal text-[13px]" />
            </label>
            <label className={lab}>
              <span className="flex items-center">Opening line{reset(intro !== null, () => setIntro(null))}</span>
              <textarea value={intro ?? r?.defaults.intro ?? ''} onChange={(e) => setIntro(e.target.value)} maxLength={600} rows={3} className="input-field mt-1 normal-case tracking-normal font-normal text-[13px] resize-y" />
              <small className="mt-0.5 block normal-case tracking-normal font-normal text-[11px]">{'{first name}'} becomes their first name{r?.recipient ? ` (${r.recipient.split(' ')[0]})` : ''}.</small>
            </label>
            <label className={lab}>
              Note (optional)
              <textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={2000} rows={3} placeholder="Shown as a quote above the button" className="input-field mt-1 normal-case tracking-normal font-normal text-[13px] resize-y" />
            </label>
            <div className="rounded-xl bg-white border border-[#E7E2D9] p-3 space-y-2">
              <label className={lab}>
                Send a test to
                <input type="email" value={toValue} onChange={(e) => setTo(e.target.value)} placeholder="you@teton.ai" className="input-field mt-1 normal-case tracking-normal font-normal text-[13px]" />
                <small className="mt-0.5 block normal-case tracking-normal font-normal text-[11px]">Defaults to the deal owner{r?.ownerEmail ? '' : ' (none set)'}. The subject starts with [Test].</small>
              </label>
              <button type="button" disabled={sending || !toValue.trim() || !r} onClick={() => void send()} className="btn-primary w-full disabled:opacity-40">{sending ? 'Sending…' : '✉ Send test email'}</button>
              {sent && <p role="status" className="text-[12.5px] text-[#1F6B3A] [animation:fadeIn_.2s_ease-out]">✓ Sent to {sent}.</p>}
            </div>
            {err && <p role="alert" className="rounded-lg bg-[#FDF0EE] px-3 py-2 text-[12.5px] text-[#B4442C]">{err}</p>}
            {r && !r.shared && <p className="rounded-lg bg-[#FFF3D6] px-3 py-2 text-[12px] text-[#5E3E00]">The proposal isn’t shared yet, so the button in the email doesn’t open their link.</p>}
          </div>
          <Preview r={r} device={device} setDevice={setDevice} to={toValue} />
        </div>
      </div>
    </div>,
    document.body,
  );
}

function Preview({ r, device, setDevice, to }: { r: Rendered | null; device: 'desktop' | 'phone'; setDevice: (d: 'desktop' | 'phone') => void; to: string }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const [boxW, setBoxW] = useState(600);
  const [height, setHeight] = useState(900);
  const width = device === 'phone' ? 375 : 660;
  const scale = device === 'phone' ? Math.min(1, (boxW - 24) / width) : Math.min(1, boxW / width);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setBoxW(el.clientWidth));
    ro.observe(el);
    setBoxW(el.clientWidth);
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    const doc = frame.current?.contentDocument;
    if (!doc || !r) return;
    doc.open();
    doc.write(r.html.replace('</head>', `<style>${FRAME_CSS}</style></head>`));
    doc.close();
    const measure = () => setHeight(doc.documentElement.scrollHeight);
    measure();
    doc.querySelectorAll('img').forEach((im) => im.addEventListener('load', measure));
  }, [r, width]);
  return (
    <div className="md:overflow-y-auto p-4 sm:p-5 min-w-0">
      <div className="flex items-center gap-3 pb-2.5">
        <p className="text-[14px] font-bold">Preview</p>
        <SegGroup className="ml-auto inline-flex rounded-[9px] bg-[#ECE9E3] p-[3px] gap-0.5" thumbClass="bg-white shadow-sm rounded-[7px]" label="Preview width">
          {(['desktop', 'phone'] as const).map((d) => (
            <button key={d} type="button" role="radio" aria-checked={device === d} onClick={() => setDevice(d)} className={`px-3 min-h-[30px] rounded-[7px] text-[12px] font-semibold transition-colors duration-200 ${device === d ? 'text-teton-ink' : 'text-teton-ui-gray'}`}>{d === 'desktop' ? 'Desktop' : 'Phone'}</button>
          ))}
        </SegGroup>
      </div>
      <div className="rounded-xl border border-[#E3DFD8] bg-white shadow-[0_6px_18px_rgba(0,0,0,.05)] overflow-hidden">
        <div className="px-4 py-3 border-b border-[#EFECE6] text-[12px]">
          <p className="text-[14px] font-bold leading-snug break-words">{r ? `[Test] ${r.subject}` : 'Loading…'}</p>
          <p className="mt-1 text-teton-ui-gray break-words">to {to || '…'}{r?.recipient ? ` · written as it goes to ${r.recipient}` : ''}</p>
        </div>
        <div ref={box} className="bg-[#F4F1EC] overflow-hidden transition-[height] duration-200 motion-reduce:transition-none" style={{ height: height * scale }}>
          <div className={device === 'phone' ? 'mx-auto' : ''} style={{ width: width * scale }}>
            <iframe ref={frame} title="Email preview" className="block border-0 origin-top-left" style={{ width, height, transform: `scale(${scale})` }} sandbox="allow-same-origin" />
          </div>
        </div>
      </div>
    </div>
  );
}
