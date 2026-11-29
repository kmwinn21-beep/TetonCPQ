'use client';

/**
 * The final PDFs in one place: a banner (agreement workspace, on every document's page, and the deal page) with a slot
 * per needed document, shown once any document is final. A document that isn't final yet can be marked final from
 * its slot (then its PDF goes in). Each slot takes a picked or dropped PDF; several PDFs dropped on the banner are
 * matched to documents by file name, asking when it can't tell. A PDF meant for a document that isn't final waits
 * in its slot and goes up once it's marked final. When every document has its PDF: Send for signature.
 * The per-document "Add the final PDF" in the workspace stays too.
 */
import { useRef, useState } from 'react';
import { Collapse } from '@/components/form/fields';
import { uploadTo } from '@/lib/resources/upload';
import { guessDoc } from '@/lib/agreement/pdfMatch';
import type { SigningView } from '@/lib/data/esign';
import { SendSignatureDialog, type SigningHook } from './Signing';

type Doc = SigningView['docs'][number];

const isPdf = (f: File) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name);
const short = (d: Doc) => (d.kind === 'msa' ? 'MSA' : d.name);
const size = (n: number) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

export function FinalPdfsBanner({ sg, quoteId, dealName, onChanged, place }: { sg: SigningHook; quoteId: number; dealName: string; onChanged: () => void; place: 'workspace' | 'deal' }) {
  const s = sg.data;
  const [progress, setProgress] = useState<Record<number, number>>({});
  const [errs, setErrs] = useState<Record<number, string>>({});
  // A PDF waiting for its document to be marked final.
  const [waiting, setWaiting] = useState<Record<number, File>>({});
  // Dropped files we couldn't match.
  const [unsure, setUnsure] = useState<File[]>([]);
  const [finishing, setFinishing] = useState<number | null>(null);
  const [confirmVersion, setConfirmVersion] = useState(false);
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState<number | 'all' | null>(null);
  const [sending, setSending] = useState(false);
  const pick = useRef<Record<number, HTMLInputElement | null>>({});

  if (!s || s.mode === 'off' || s.signed) return null;
  if (!s.caps.finish && !s.caps.sign) return null;
  const r = s.request;
  if (r && (r.status === 'sent' || r.status === 'completed')) return null;
  const docs = s.docs;
  if (!docs.some((d) => d.final)) return null;
  const withPdf = docs.filter((d) => d.pdf).length;
  const ready = docs.length > 0 && withPdf === docs.length;
  const setErr = (id: number, m: string) => setErrs((e) => ({ ...e, [id]: m }));

  const upload = async (d: Doc, f: File) => {
    setErr(d.id, '');
    if (!isPdf(f)) return setErr(d.id, `“${f.name}” isn’t a PDF. Save it as PDF first.`);
    if (f.size > 20 * 1024 * 1024) return setErr(d.id, 'The PDF can be up to 20 MB.');
    if (!d.final) {
      setWaiting((w) => ({ ...w, [d.id]: f }));
      return;
    }
    setProgress((p) => ({ ...p, [d.id]: 0 }));
    try {
      const file = await uploadTo<{ id: number }>(`/api/quotes/${quoteId}/agreement-doc/final-pdf`, f, (x) => setProgress((p) => ({ ...p, [d.id]: x })));
      const res = await fetch(`/api/quotes/${quoteId}/agreement-doc`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'finalPdf', docId: d.id, fileId: file.id }) });
      if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error ?? 'Couldn’t add the PDF');
      setWaiting((w) => {
        const n = { ...w };
        delete n[d.id];
        return n;
      });
      await sg.load();
      onChanged();
    } catch (e) {
      setErr(d.id, e instanceof Error ? e.message : String(e));
    } finally {
      setProgress((p) => {
        const n = { ...p };
        delete n[d.id];
        return n;
      });
    }
  };

  const dropMany = (files: File[]) => {
    const pdfs = files.filter(isPdf);
    const left: File[] = [];
    const taken = new Set<number>();
    for (const f of pdfs) {
      const id = guessDoc(f.name, docs.filter((d) => !taken.has(d.id)));
      const d = docs.find((x) => x.id === id);
      if (d) {
        taken.add(d.id);
        void upload(d, f);
      } else left.push(f);
    }
    // One file and one empty slot left: that's where it goes.
    const empty = docs.filter((d) => !d.pdf && !taken.has(d.id) && !waiting[d.id]);
    if (left.length === 1 && empty.length === 1) {
      void upload(empty[0], left[0]);
      left.length = 0;
    }
    setUnsure(left);
  };

  const markFinal = async (d: Doc) => {
    setBusy(true);
    setErr(d.id, '');
    const res = await fetch(`/api/quotes/${quoteId}/agreement-doc`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'final', docId: d.id, versionMatches: d.kind === 'order_form' ? true : undefined }) });
    setBusy(false);
    if (!res.ok) return setErr(d.id, ((await res.json().catch(() => ({}))) as { error?: string }).error ?? 'Couldn’t mark it final');
    setFinishing(null);
    setConfirmVersion(false);
    await sg.load();
    onChanged();
    const f = waiting[d.id];
    if (f) void upload({ ...d, final: true }, f);
  };

  const finals = docs.filter((d) => d.final).length;
  const title = ready
    ? 'Ready for signatures'
    : finals === docs.length
      ? docs.length > 1
        ? `${docs.length === 2 ? 'Both' : 'All'} documents are final: add their PDFs to send for signature`
        : `The ${short(docs[0])} is final: add its PDF to send for signature`
      : `${finals} of ${docs.length} documents final: add the PDFs as each one is finished`;

  return (
    <div
      className={`${place === 'deal' ? 'mb-4' : 'mb-4'} rounded-2xl border px-3.5 py-3 transition-colors duration-200 [animation:fadeIn_.25s_ease-out] motion-reduce:[animation:none] ${ready ? 'border-[#CFE8D7] bg-[#F4FBF6]' : over === 'all' ? 'border-[#5B3FA8] bg-[#EEE9FB]' : 'border-[#DCD3F3] bg-[#F6F3FD]'}`}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return;
        e.preventDefault();
        if (over === null) setOver('all');
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(null);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setOver(null);
        dropMany(Array.from(e.dataTransfer.files));
      }}
    >
      <div className="flex flex-wrap items-start gap-2.5">
        <span aria-hidden="true" className={`grid h-9 w-9 shrink-0 place-items-center rounded-full text-[15px] ${ready ? 'bg-[#E3F4E8] text-[#1F6B3A]' : 'bg-[#EEE9FB] text-[#5B3FA8]'}`}>{ready ? '✓' : '⤒'}</span>
        <div className="min-w-[200px] flex-1">
          <p className={`text-[13.5px] font-semibold ${ready ? 'text-[#1F6B3A]' : 'text-[#3E2A7A]'}`}>{title}</p>
          <p className="text-[12px] text-teton-dark-gray">
            {ready ? 'Send them together, in one signing session.' : 'Export each from its clean Word file (File → Save as PDF) so it matches word for word. Teton adds the signature page.'}
          </p>
        </div>
        {ready ? (
          s.caps.sign ? (
            <button type="button" className="btn-primary text-sm !bg-[#5B3FA8]" onClick={() => setSending(true)}>✍ {r && (r.status === 'declined' || r.status === 'expired') ? 'Send again…' : 'Send for signature…'}</button>
          ) : (
            <span className="text-[12px] text-teton-ui-gray">Someone with “Send for signature” sends it.</span>
          )
        ) : (
          <span className="whitespace-nowrap rounded-full bg-white px-2.5 py-1 text-[11.5px] font-bold text-[#5B3FA8]">{withPdf} of {docs.length} PDF{docs.length === 1 ? '' : 's'}</span>
        )}
      </div>

      <div className="mt-2.5 grid grid-cols-[repeat(auto-fit,minmax(240px,1fr))] gap-2">
        {docs.map((d) => {
          const pct = progress[d.id];
          const wait = waiting[d.id];
          const err = errs[d.id];
          const slotOver = over === d.id;
          const box = d.pdf ? 'border border-[#CFE8D7] bg-white' : err ? 'border-[1.5px] border-dashed border-[#E8A08F] bg-[#FDF5F3]' : slotOver ? 'border-[1.5px] border-dashed border-[#5B3FA8] bg-[#EEE9FB]' : d.final ? 'border-[1.5px] border-dashed border-[#B9A9E8] bg-white' : 'border border-[#E7E2D9] bg-white';
          return (
            <div
              key={d.id}
              className={`rounded-xl px-2.5 py-2 transition-colors duration-200 ${box}`}
              onDragOver={(e) => {
                if (!e.dataTransfer.types.includes('Files')) return;
                e.preventDefault();
                e.stopPropagation();
                setOver(d.id);
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver('all');
              }}
              onDrop={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setOver(null);
                const f = e.dataTransfer.files?.[0];
                if (f) void upload(d, f);
              }}
            >
              <input ref={(el) => void (pick.current[d.id] = el)} type="file" accept="application/pdf,.pdf" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload(d, f); e.target.value = ''; }} />
              <div className="flex min-h-[44px] items-center gap-2.5">
                <span aria-hidden="true" className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg text-[9px] font-extrabold ${d.pdf ? 'bg-[#FDECEA] text-[#B23A26]' : 'bg-[#F1EEFB] text-[14px] text-[#5B3FA8]'}`}>{d.pdf ? 'PDF' : d.final ? '⤒' : '…'}</span>
                <span className="min-w-0 flex-1">
                  <b className="block truncate text-[12.5px] font-semibold">{d.name}</b>
                  <small className={`block truncate text-[11px] ${err ? 'text-[#B23A26]' : d.pdf ? 'text-[#1F6B3A]' : 'text-teton-ui-gray'}`}>
                    {err
                      ? err
                      : pct != null
                        ? `Uploading ${Math.round(pct * 100)}%`
                        : d.pdf
                          ? `✓ ${d.pdf.name} · ${size(d.pdf.size)}`
                          : wait
                            ? `${wait.name} · goes in once it’s final`
                            : d.final
                              ? 'Drop the PDF here, or pick it'
                              : 'Not final yet'}
                  </small>
                  {pct != null && (
                    <span className="mt-1 block h-1 overflow-hidden rounded-full bg-[#EEE9FB]">
                      <span className="block h-full rounded-full bg-[#5B3FA8] transition-[width] duration-200" style={{ width: `${Math.round(pct * 100)}%` }} />
                    </span>
                  )}
                </span>
                {pct == null && d.pdf && (
                  <>
                    <a href={`/api/quotes/${quoteId}/signature?pdf=${d.id}`} target="_blank" rel="noreferrer" className="inline-flex min-h-[36px] items-center rounded-lg px-2 text-[12px] font-semibold text-[#1F5FB5] hover:bg-[#EEF5FE]">View</a>
                    <button type="button" onClick={() => pick.current[d.id]?.click()} className="min-h-[36px] rounded-lg px-2 text-[12px] font-semibold text-teton-dark-gray hover:bg-[#F3F1EC]">Replace</button>
                  </>
                )}
                {pct == null && !d.pdf && d.final && (
                  <button type="button" onClick={() => pick.current[d.id]?.click()} className="min-h-[36px] rounded-lg bg-[#5B3FA8] px-3 text-[12px] font-bold text-white">{err ? 'Try again' : 'Add PDF'}</button>
                )}
                {!d.final && s.caps.finish && (
                  <button type="button" onClick={() => (setFinishing(finishing === d.id ? null : d.id), setConfirmVersion(false))} aria-expanded={finishing === d.id} className="min-h-[36px] whitespace-nowrap rounded-lg border border-[#E7E2D9] bg-white px-2.5 text-[12px] font-semibold text-teton-ink hover:bg-[#FBFAF7]">Mark final…</button>
                )}
                {!d.final && !wait && (
                  <button type="button" onClick={() => pick.current[d.id]?.click()} title="Pick the PDF now: it goes in once the document is final" className="min-h-[36px] rounded-lg px-2 text-[12px] font-semibold text-[#5B3FA8] hover:bg-[#F1EEFB]">PDF</button>
                )}
              </div>
              {!d.final && (
                <Collapse open={finishing === d.id}>
                  <div className="mt-2 border-t border-[#F1EEE7] pt-2">
                    <p className="text-[12px] text-teton-dark-gray">Marks the {short(d)} final: a clean Word file, locked for the prospect. Anything still open on it stops this.</p>
                    {d.kind === 'order_form' && (
                      <label className="mt-1.5 flex cursor-pointer items-start gap-2 text-[12px]">
                        <input type="checkbox" checked={confirmVersion} onChange={(e) => setConfirmVersion(e.target.checked)} className="mt-0.5" />
                        <span>The deal’s active version matches the agreed price, term, pilot and rooms.</span>
                      </label>
                    )}
                    <div className="mt-2 flex gap-2">
                      <button type="button" disabled={busy || (d.kind === 'order_form' && !confirmVersion)} onClick={() => void markFinal(d)} className="btn-primary text-sm disabled:opacity-40">{busy ? 'Marking…' : `Mark the ${short(d)} final`}</button>
                      <button type="button" className="btn-ghost text-sm" onClick={() => setFinishing(null)}>Cancel</button>
                    </div>
                  </div>
                </Collapse>
              )}
            </div>
          );
        })}
      </div>

      <Collapse open={unsure.length > 0}>
        <div className="mt-2 rounded-xl border border-[#F0D9A8] bg-[#FFF8E8] px-3 py-2 text-[12px]">
          <p className="font-semibold text-[#5E3E00]">Which document is each file?</p>
          {unsure.map((f, i) => (
            <div key={`${f.name}-${i}`} className="mt-1.5 flex flex-wrap items-center gap-2">
              <span className="min-w-0 flex-1 truncate">{f.name}</span>
              <select
                aria-label={`Document for ${f.name}`}
                defaultValue=""
                onChange={(e) => {
                  const d = docs.find((x) => x.id === Number(e.target.value));
                  if (!d) return;
                  void upload(d, f);
                  setUnsure((u) => u.filter((_, j) => j !== i));
                }}
                className="rounded-lg border border-[#DCD6CC] bg-white px-2 py-1.5 text-[12.5px]"
              >
                <option value="" disabled>Pick…</option>
                {docs.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
              <button type="button" onClick={() => setUnsure((u) => u.filter((_, j) => j !== i))} className="min-h-[32px] px-1 text-[12px] text-teton-ui-gray">Skip</button>
            </div>
          ))}
        </div>
      </Collapse>

      {!ready && <p className="mt-2 text-[11px] text-teton-ui-gray">PDF only · up to 20 MB each · drop several at once and Teton matches them by file name.</p>}
      {sending && <SendSignatureDialog quoteId={quoteId} dealName={dealName} docs={docs.map((d) => d.name)} onClose={() => setSending(false)} onSent={() => (void sg.load(), onChanged())} />}
    </div>
  );
}
