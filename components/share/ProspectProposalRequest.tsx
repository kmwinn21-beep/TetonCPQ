'use client';

/**
 * "Request a proposal" on a deal-room-only link: the same corner button as "Request agreement" (a round button that
 * grows to show its label; bottom-right on phones), reading "Request a proposal" until someone asks and "Proposal
 * requested" after. The form: products (required), communities with floor plans (optional, starting from what the
 * deal has), the preferred pricing structure, people to copy, and notes. Nothing is written to the deal; the deal's
 * owner is told. Once the proposal is shared the link shows "Request agreement" instead.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Collapse } from '@/components/form/fields';
import { SegGroup } from '@/components/form/SegGroup';
import { uploadTo } from '@/lib/resources/upload';
import { CARE, PRICING, PRODUCTS, type Beds, type Care, type PricingKey, type ProductKey, type ProposalPayload, type ProposalRequestInfo } from '@/lib/data/proposalRequestModel';

interface Info {
  communities: Array<{ id: string; name: string; place: string; beds: Beds }>;
  latest: ProposalRequestInfo | null;
  content: 'both' | 'room';
  me: string;
  ownerName: string;
  ownerEmail: string;
  dealName: string;
}
export interface ProposalRequestState {
  info: Info | null;
  open: boolean;
  setOpen: (v: boolean) => void;
  sent: ProposalPayload | null;
  submit: (body: unknown) => Promise<string | null>;
  resetSent: () => void;
  token: string;
}

export function useProposalRequest(token: string, enabled: boolean): ProposalRequestState {
  const [info, setInfo] = useState<Info | null>(null);
  const [open, setOpen] = useState(false);
  const [sent, setSent] = useState<ProposalPayload | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    void fetch(`/api/share/${token}/proposal-request`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => live && j && setInfo(j as Info))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [token, enabled]);
  const submit = useCallback(
    async (body: unknown) => {
      const r = await fetch(`/api/share/${token}/proposal-request`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      const j = (await r.json().catch(() => ({}))) as Partial<Info> & { error?: string; payload?: ProposalPayload };
      if (!r.ok) return j.error ?? 'Couldn’t send. Try again.';
      setInfo((i) => ({ ...(i as Info), ...j }));
      setSent(j.payload ?? null);
      return null;
    },
    [token],
  );
  return { info, open, setOpen, sent, submit, resetSent: () => setSent(null), token };
}

const Mark = ({ className }: { className: string }) => (
  // eslint-disable-next-line @next/next/no-img-element
  <img src="/TetonWhiteSymbol.png" alt="" className={`${className} object-contain flex-shrink-0`} />
);
const labelOf = (s: ProposalRequestState) => (s.info?.latest ? 'Proposal requested' : 'Request a proposal');

/** Desktop: the corner button. */
export function ProposalFab({ s }: { s: ProposalRequestState }) {
  if (!s.info || s.info.content !== 'room') return null;
  const asked = !!s.info.latest;
  const label = labelOf(s);
  return (
    <div data-corner-fab className="no-print hidden sm:block fixed right-6 bottom-6 z-40 group" style={{ fontFamily: 'Inter, system-ui, sans-serif' }}>
      <button
        type="button"
        onClick={() => s.setOpen(true)}
        aria-label={label}
        className={`flex items-center h-[54px] rounded-full text-white text-[14px] font-semibold whitespace-nowrap overflow-hidden shadow-[0_10px_28px_rgba(28,36,48,.28),0_2px_6px_rgba(28,36,48,.18)] transition-[max-width,gap,padding] duration-300 ease-[cubic-bezier(.2,.8,.2,1)] motion-reduce:transition-none ${
          asked ? 'bg-[#256B41] max-w-[340px] gap-[11px] pl-[16px] pr-[22px]' : 'bg-teton-ink max-w-[54px] group-hover:max-w-[340px] group-focus-within:max-w-[340px] pl-[14px] pr-[14px] group-hover:pr-[22px] group-focus-within:pr-[22px] gap-0 group-hover:gap-[11px] group-focus-within:gap-[11px]'
        }`}
      >
        {asked ? <span className="w-[22px] h-[22px] rounded-full bg-white/20 grid place-items-center text-[13px]" aria-hidden="true">✓</span> : <Mark className="w-[26px] h-[26px]" />}
        <span className={asked ? '' : 'opacity-0 -translate-x-1.5 group-hover:opacity-100 group-hover:translate-x-0 group-focus-within:opacity-100 group-focus-within:translate-x-0 transition duration-200 group-hover:delay-75 motion-reduce:transition-none'}>{label}</span>
      </button>
      {!asked && <span className="absolute -top-0.5 -right-0.5 w-4 h-4 rounded-full bg-[#E5484D] border-[2.5px] border-white shadow-[0_1px_3px_rgba(0,0,0,.25)] pointer-events-none" aria-label="New" />}
    </div>
  );
}

/** Phones: bottom-right; the first tap widens it to show what it does, a second opens the form. */
export function ProposalPhoneFab({ s }: { s: ProposalRequestState }) {
  const [wide, setWide] = useState(false);
  useEffect(() => {
    if (!wide) return;
    const t = setTimeout(() => setWide(false), 3000);
    return () => clearTimeout(t);
  }, [wide]);
  if (!s.info || s.info.content !== 'room') return null;
  const asked = !!s.info.latest;
  const label = labelOf(s);
  return (
    <div data-corner-fab className="no-print sm:hidden fixed right-4 bottom-[calc(16px+env(safe-area-inset-bottom))] z-40" style={{ fontFamily: 'Inter, system-ui, sans-serif' }}>
      <div className={`relative ml-auto transition-[width] duration-300 ease-[cubic-bezier(.2,.8,.2,1)] motion-reduce:transition-none ${wide ? 'w-[calc(100vw-32px)] max-w-[330px]' : 'w-14'}`}>
        <button
          type="button"
          aria-label={label}
          aria-expanded={wide}
          onClick={() => {
            if (wide) {
              setWide(false);
              s.setOpen(true);
            } else setWide(true);
          }}
          className={`w-full h-14 flex items-center rounded-full text-white text-[14.5px] font-semibold whitespace-nowrap overflow-hidden shadow-[0_10px_24px_rgba(28,36,48,.3)] transition-[gap,padding] duration-300 motion-reduce:transition-none ${asked ? 'bg-[#256B41]' : 'bg-teton-ink'} ${wide ? 'gap-3 pl-3.5 pr-5' : 'gap-0 px-[13px]'}`}
        >
          {asked ? <span className="w-[30px] h-[30px] flex-shrink-0 rounded-full bg-white/20 grid place-items-center text-[15px]" aria-hidden="true">✓</span> : <Mark className="w-[30px] h-[30px] flex-shrink-0" />}
          <span className={`min-w-0 truncate transition-opacity duration-200 ${wide ? 'opacity-100 delay-100' : 'opacity-0'}`}>{label}</span>
          <span className={`ml-auto text-[20px] leading-none transition-opacity duration-200 ${wide ? 'opacity-100 delay-100' : 'opacity-0'}`} aria-hidden="true">
            ›
          </span>
        </button>
        {!asked && <span className={`absolute top-0 right-0 w-[15px] h-[15px] rounded-full bg-[#E5484D] border-[2.5px] border-white pointer-events-none [animation:agPulse_1.6s_infinite] motion-reduce:[animation:none] transition-opacity duration-200 ${wide ? 'opacity-0' : 'opacity-100'}`} aria-label="New" />}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- the form

const input = 'w-full h-10 rounded-[10px] border border-[#D5D9DE] bg-white px-3 text-[14px] text-teton-ink outline-none focus:border-[#3F8CEA] focus:ring-[3px] focus:ring-[#3F8CEA]/15';
const lab = 'block text-[11.5px] font-semibold text-[#5A6270] mb-1';
const sectionTitle = 'text-[13px] font-bold text-teton-ink';
const CARE_LABEL: Record<Care, string> = { al: 'AL', mc: 'MC', snf: 'SNF', il: 'IL' };
const zeroBeds = (): Beds => ({ al: 0, mc: 0, snf: 0, il: 0 });
const bedsText = (b: Beds) => CARE.filter((k) => b[k]).map((k) => `${CARE_LABEL[k]} ${b[k]}`).join(' · ');
const size = (n: number) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
let seq = 0;
const key = () => `k${++seq}`;

interface Upload {
  key: string;
  name: string;
  size: number;
  progress: number;
  file?: { id: number; sig: string };
  error?: string;
}
interface Com {
  key: string;
  id: string | null;
  name: string;
  place: string;
  beds: Beds;
  files: Upload[];
}
interface Copy {
  key: string;
  name: string;
  title: string;
  email: string;
}

export function ProposalRequestDialog({ s }: { s: ProposalRequestState }) {
  const [shown, setShown] = useState(false);
  const [closing, setClosing] = useState(false);
  useEffect(() => {
    if (s.open) {
      setShown(true);
      setClosing(false);
    } else if (shown) {
      setClosing(true);
      const t = setTimeout(() => (setShown(false), setClosing(false), s.resetSent()), 220);
      return () => clearTimeout(t);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.open]);
  useEffect(() => {
    if (!s.open) return;
    const k = (e: KeyboardEvent) => e.key === 'Escape' && s.setOpen(false);
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [s]);
  if (!shown || !s.info) return null;
  return (
    <div className="no-print fixed inset-0 z-[80] flex items-end sm:items-center justify-center sm:p-6" role="dialog" aria-modal="true" aria-label="Request a proposal" style={{ fontFamily: 'Inter, system-ui, sans-serif' }}>
      <button type="button" tabIndex={-1} aria-label="Close" className={`absolute inset-0 bg-[rgba(20,24,30,.45)] transition-opacity duration-200 motion-reduce:transition-none ${closing ? 'opacity-0' : 'opacity-100 [animation:fadeIn_.2s_ease-out]'}`} onClick={() => s.setOpen(false)} />
      <div
        className={`relative w-full sm:w-[600px] max-h-[100dvh] sm:max-h-[calc(100dvh-48px)] overflow-y-auto overflow-x-hidden overscroll-contain bg-white rounded-t-[18px] sm:rounded-[18px] shadow-[0_24px_60px_rgba(0,0,0,.25)] transition-[transform,opacity] duration-200 ease-in motion-reduce:transition-none ${
          closing ? 'translate-y-full sm:translate-y-0 sm:scale-[.97] sm:opacity-0' : '[animation:sheetUp_.28s_cubic-bezier(.2,.8,.2,1)] sm:[animation:fadeScale_.2s_ease-out] motion-reduce:[animation:none]'
        }`}
      >
        <div className="sm:hidden w-[38px] h-1 rounded bg-[#D5D9DE] mx-auto mt-2" aria-hidden="true" />
        {s.sent ? <Sent s={s} p={s.sent} /> : <Form s={s} />}
      </div>
    </div>
  );
}

function Form({ s }: { s: ProposalRequestState }) {
  const info = s.info!;
  const owner = info.ownerName.split(/\s+/)[0] || 'We';
  const latest = info.latest;
  const mine = latest?.email === info.me;
  // Updating your own request starts from what you sent; anyone else starts from the deal.
  const from = mine ? latest!.payload : null;
  const [products, setProducts] = useState<ProductKey[]>(from?.products ?? []);
  const [nurseCall, setNurseCall] = useState(from?.nurseCall ?? '');
  const [coms, setComs] = useState<Com[]>(() =>
    from
      ? from.communities.map((c) => ({ key: key(), id: c.id, name: c.name, place: c.place, beds: { ...c.beds }, files: [] }))
      : info.communities.map((c) => ({ key: key(), id: c.id, name: c.name, place: c.place, beds: { ...c.beds }, files: [] })),
  );
  const [editing, setEditing] = useState<string | null>(null);
  const [adding, setAdding] = useState<Com | null>(null);
  const [pricing, setPricing] = useState<PricingKey | null>(from?.pricing ?? null);
  const [copies, setCopies] = useState<Copy[]>(() => (from?.copies.length ? from.copies.map((c) => ({ key: key(), ...c })) : [{ key: key(), name: '', title: '', email: '' }]));
  const [note, setNote] = useState(from?.note ?? '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const toggle = (k: ProductKey) => setProducts((p) => (p.includes(k) ? p.filter((x) => x !== k) : [...p, k]));
  const uploading = [...coms, ...(adding ? [adding] : [])].some((c) => c.files.some((f) => !f.file && !f.error));

  // Files upload as soon as they're picked.
  const upload = (comKey: string, files: FileList | null, into: 'list' | 'adding') => {
    if (!files?.length) return;
    const ups: Upload[] = [...files].map((f) => ({ key: key(), name: f.name, size: f.size, progress: 0 }));
    const patch = (k: string, fn: (u: Upload) => Upload) => {
      const map = (c: Com) => (c.key === comKey ? { ...c, files: c.files.map((u) => (u.key === k ? fn(u) : u)) } : c);
      if (into === 'adding') setAdding((a) => (a ? map(a) : a));
      else setComs((cs) => cs.map(map));
    };
    const add = (c: Com) => (c.key === comKey ? { ...c, files: [...c.files, ...ups] } : c);
    if (into === 'adding') setAdding((a) => (a ? add(a) : a));
    else setComs((cs) => cs.map(add));
    [...files].forEach((f, i) => {
      const u = ups[i];
      void uploadTo<{ id: number; sig: string }>(`/api/share/${s.token}/proposal-request/upload`, f, (p) => patch(u.key, (x) => ({ ...x, progress: p })))
        .then((r) => patch(u.key, (x) => ({ ...x, progress: 1, file: { id: r.id, sig: r.sig } })))
        .catch((e: Error) => patch(u.key, (x) => ({ ...x, error: e.message || 'Upload failed' })));
    });
  };
  const removeFile = (comKey: string, k: string, into: 'list' | 'adding') => {
    const map = (c: Com) => (c.key === comKey ? { ...c, files: c.files.filter((u) => u.key !== k) } : c);
    if (into === 'adding') setAdding((a) => (a ? map(a) : a));
    else setComs((cs) => cs.map(map));
  };

  const send = async () => {
    setBusy(true);
    setErr(null);
    const e = await s.submit({
      products,
      nurseCall,
      communities: coms.map((c) => ({ id: c.id, name: c.name, place: c.place, beds: c.beds, files: c.files.filter((f) => f.file).map((f) => f.file) })),
      pricing,
      copies: copies.map(({ name, title, email }) => ({ name, title, email })),
      note,
    });
    setBusy(false);
    if (e) setErr(e);
  };

  return (
    <>
      <div className="relative px-4 sm:px-6 pt-5 sm:pt-[22px] pb-1.5">
        <button type="button" className="absolute right-3.5 top-3.5 sm:right-4 sm:top-4 w-9 h-9 rounded-[9px] border border-[#E3E6EA] bg-white text-[#5A6270] grid place-items-center hover:bg-teton-almost-white" aria-label="Close" onClick={() => s.setOpen(false)}>
          ✕
        </button>
        <p className="text-[10.5px] font-extrabold uppercase tracking-[2px] text-[#1F5FB5]">Next step</p>
        <h2 className="text-[21px] font-bold leading-tight text-teton-ink mt-1.5 mb-1.5 pr-10">{mine ? 'Update your request' : 'Request your proposal'}</h2>
        <p className="text-[13.5px] leading-normal text-[#5A6270]">
          {mine
            ? `${owner} has your request. Change anything below and send it as an update.`
            : `${owner} will put together pricing and a business case for ${info.dealName}. Pick the products you’re interested in; anything else you add helps us get it right the first time.`}
        </p>
        {latest && (
          <div className="mt-3.5 rounded-[14px] border border-[#BFE3CC] bg-[#F2FAF5] px-3.5 py-3 text-[13px] text-[#256B41] [animation:fadeUp_.25s_ease-out] motion-reduce:[animation:none]" role="status">
            <b className="font-bold">✓ {mine ? 'You' : latest.who} asked for a proposal</b> · {askedWhen(latest.createdAt)} · {owner} is on it.
            {!mine && <span className="block mt-1 text-[12.5px] text-[#3A3F47]">You don’t need to ask again. Have something to add? Send it below and {owner} gets it too.</span>}
          </div>
        )}
      </div>

      <div className="px-4 sm:px-6 pt-3 pb-1 space-y-5">
        {/* Products */}
        <section>
          <p className={sectionTitle}>
            Select Product(s) <span className="text-[#C4371F]">*</span>
          </p>
          <p className="text-[12px] text-[#8A919C] mt-0.5">Choose one or more.</p>
          <div className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-2">
            {(Object.keys(PRODUCTS) as ProductKey[]).map((k) => {
              const on = products.includes(k);
              return (
                <button
                  key={k}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggle(k)}
                  className={`flex items-center gap-2.5 min-h-[48px] rounded-[12px] border px-3.5 text-left text-[14px] font-semibold transition-[background-color,border-color,box-shadow] duration-200 motion-reduce:transition-none ${on ? 'border-teton-ink bg-white shadow-[0_0_0_1px_#1C2430] text-teton-ink' : 'border-[#D5D9DE] bg-white text-[#3A3F47] hover:bg-teton-almost-white'}`}
                >
                  <span className={`w-5 h-5 flex-shrink-0 rounded-md border grid place-items-center text-[12px] transition-colors duration-200 ${on ? 'bg-teton-ink border-teton-ink text-white' : 'border-[#C5CAD1] text-transparent'}`} aria-hidden="true">
                    ✓
                  </span>
                  {PRODUCTS[k]}
                </button>
              );
            })}
          </div>
          <Collapse open={products.includes('ecall')}>
            <label className="block pt-2.5">
              <span className={lab}>
                Current nurse call system <span className="font-normal text-[#8A919C]">(optional)</span>
              </span>
              <input className={input} value={nurseCall} onChange={(e) => setNurseCall(e.target.value)} placeholder="e.g. Inovonics, about 8 years old" />
            </label>
          </Collapse>
        </section>

        {/* Communities */}
        <section>
          <p className={sectionTitle}>
            Communities <span className="font-normal text-[#8A919C]">(optional)</span>
          </p>
          <p className="text-[12px] text-[#8A919C] mt-0.5">{info.communities.length ? `From what ${owner} has so far. Correct anything, add the rest, and attach floor plans.` : 'Add the communities you’d like priced, with their beds. Attach floor plans if you have them.'}</p>
          <div className="mt-2 space-y-2">
            {coms.map((c) => (
              <div key={c.key} className={`rounded-[12px] border px-3 py-2.5 transition-[border-color,box-shadow] duration-200 ${editing === c.key ? 'border-teton-ink shadow-[0_0_0_1px_#1C2430]' : 'border-[#E8E4DC]'}`}>
                <div className="flex items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="text-[14px] font-semibold text-teton-ink break-words">{c.name || 'Unnamed community'}</p>
                    <p className="text-[12px] text-[#6B7380]">{[c.place, bedsText(c.beds)].filter(Boolean).join(' · ') || 'No beds yet'}</p>
                  </div>
                  <button type="button" className="h-9 px-2.5 rounded-[10px] border border-[#D5D9DE] bg-white text-[12.5px] font-semibold text-teton-ink hover:bg-teton-almost-white flex-shrink-0" aria-expanded={editing === c.key} onClick={() => setEditing(editing === c.key ? null : c.key)}>
                    {editing === c.key ? 'Done' : '✎ Edit'}
                  </button>
                  <button type="button" className="w-9 h-9 rounded-[10px] text-[#8A919C] hover:text-[#B23A26] hover:bg-[#FFF4F1] flex-shrink-0" aria-label={`Remove ${c.name || 'community'}`} onClick={() => setComs((cs) => cs.filter((x) => x.key !== c.key))}>
                    ✕
                  </button>
                </div>
                <Collapse open={editing === c.key}>
                  <div className="pt-2.5">
                    <ComFields c={c} set={(n) => setComs((cs) => cs.map((x) => (x.key === c.key ? n : x)))} />
                  </div>
                </Collapse>
                <Files c={c} onPick={(f) => upload(c.key, f, 'list')} onRemove={(k) => removeFile(c.key, k, 'list')} />
              </div>
            ))}
            <Collapse open={!!adding}>
              {adding && (
                <div className="rounded-[12px] border border-teton-ink shadow-[0_0_0_1px_#1C2430] px-3 py-3">
                  <p className="text-[10px] font-extrabold uppercase tracking-[1.4px] text-[#8A919C] mb-2">New community</p>
                  <ComFields c={adding} set={setAdding} />
                  <Files c={adding} onPick={(f) => upload(adding.key, f, 'adding')} onRemove={(k) => removeFile(adding.key, k, 'adding')} />
                  <div className="flex justify-end gap-1.5 mt-3">
                    <button type="button" className="h-10 px-3.5 rounded-[10px] border border-[#D5D9DE] bg-white text-[13px] font-semibold text-teton-ink hover:bg-teton-almost-white" onClick={() => setAdding(null)}>
                      Cancel
                    </button>
                    <button
                      type="button"
                      className="h-10 px-3.5 rounded-[10px] bg-teton-ink text-white text-[13px] font-semibold disabled:opacity-50"
                      disabled={!adding.name.trim()}
                      onClick={() => {
                        setComs((cs) => [...cs, adding]);
                        setAdding(null);
                      }}
                    >
                      Add community
                    </button>
                  </div>
                </div>
              )}
            </Collapse>
            {!adding && (
              <button type="button" className="w-full min-h-[44px] rounded-[12px] border border-dashed border-[#C5CAD1] text-[13px] font-semibold text-[#1F5FB5] hover:bg-[#F5F9FE]" onClick={() => setAdding({ key: key(), id: null, name: '', place: '', beds: zeroBeds(), files: [] })}>
                ＋ Add a community
              </button>
            )}
          </div>
          <p className="mt-2 rounded-[10px] bg-[#EEF5FE] px-3 py-2 text-[12.5px] text-[#1F4F96]">Providing floor plans will help us propose accurate numbers.</p>
        </section>

        {/* Pricing */}
        <section>
          <p className={sectionTitle}>Preferred Pricing Structure</p>
          <SegGroup className="mt-2 flex flex-col sm:flex-row rounded-[12px] bg-[#F1EEE8] p-[3px] gap-0.5" thumbClass="bg-white shadow-sm rounded-[10px]" label="Preferred pricing structure">
            {(Object.keys(PRICING) as PricingKey[]).map((k) => (
              <button key={k} type="button" role="radio" aria-checked={pricing === k} onClick={() => setPricing(pricing === k ? null : k)} className={`flex-1 min-h-[42px] px-3 rounded-[10px] text-[13px] font-semibold transition-colors duration-200 ${pricing === k ? 'text-teton-ink' : 'text-[#6B7380] hover:text-teton-ink'}`}>
                {PRICING[k]}
              </button>
            ))}
          </SegGroup>
        </section>

        {/* Copies */}
        <section>
          <p className={sectionTitle}>Send a copy to:</p>
          <div className="mt-2 space-y-2">
            {copies.map((c, i) => (
              <div key={c.key} className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_minmax(0,.8fr)_minmax(0,1.2fr)_36px] gap-2 items-end rounded-[12px] sm:rounded-none border sm:border-0 border-[#E8E4DC] p-2.5 sm:p-0">
                <label className="block min-w-0">
                  <span className={lab}>Name</span>
                  <input className={input} value={c.name} onChange={(e) => setCopies((cs) => cs.map((x) => (x.key === c.key ? { ...x, name: e.target.value } : x)))} autoComplete="off" />
                </label>
                <label className="block min-w-0">
                  <span className={lab}>Title</span>
                  <input className={input} value={c.title} onChange={(e) => setCopies((cs) => cs.map((x) => (x.key === c.key ? { ...x, title: e.target.value } : x)))} autoComplete="off" />
                </label>
                <label className="block min-w-0">
                  <span className={lab}>Email</span>
                  <input className={input} type="email" value={c.email} onChange={(e) => setCopies((cs) => cs.map((x) => (x.key === c.key ? { ...x, email: e.target.value } : x)))} autoComplete="off" />
                </label>
                <button type="button" className={`h-10 w-full sm:w-9 rounded-[10px] text-[#8A919C] hover:text-[#B23A26] hover:bg-[#FFF4F1] text-[13px] ${copies.length === 1 && i === 0 && !c.name && !c.title && !c.email ? 'invisible' : ''}`} aria-label="Remove this person" onClick={() => setCopies((cs) => (cs.length === 1 ? [{ key: key(), name: '', title: '', email: '' }] : cs.filter((x) => x.key !== c.key)))}>
                  <span className="sm:hidden">Remove</span>
                  <span className="hidden sm:inline">✕</span>
                </button>
              </div>
            ))}
            <button type="button" className="min-h-[40px] text-[13px] font-semibold text-[#1F5FB5] hover:underline" onClick={() => setCopies((cs) => [...cs, { key: key(), name: '', title: '', email: '' }])}>
              ＋ Add another person
            </button>
            <p className="text-[12px] text-[#8A919C]">They get access to this deal room right away, and see the proposal once it’s shared.</p>
          </div>
        </section>

        {/* Notes */}
        <section>
          <label className={sectionTitle} htmlFor="pr-note">
            Additional Notes
          </label>
          <textarea id="pr-note" className="mt-2 w-full min-h-[92px] rounded-xl border border-[#D5D9DE] px-3 py-2.5 text-[14px] leading-snug text-teton-ink outline-none resize-y focus:border-[#3F8CEA] focus:ring-[3px] focus:ring-[#3F8CEA]/15" placeholder="e.g. Budget is set in January. We’d like to start with one community." value={note} onChange={(e) => setNote(e.target.value)} />
        </section>
      </div>
      {err && <p className="px-4 sm:px-6 mt-2 text-[12.5px] text-[#B23A26]" role="alert">{err}</p>}
      <div className="sticky bottom-0 bg-white flex flex-col-reverse sm:flex-row sm:items-center gap-3 px-4 sm:px-6 pt-3.5 pb-[max(16px,env(safe-area-inset-bottom))] sm:pb-5 border-t border-[#F0EDE7] mt-4">
        <p className="flex-1 text-[12px] leading-snug text-[#8A919C]">{!products.length ? 'Pick at least one product to send.' : uploading ? 'Waiting for floor plans to finish uploading…' : `${owner} gets this right away and will be in touch.`}</p>
        <button type="button" disabled={busy || !products.length || uploading || !!adding} onClick={() => void send()} className="h-11 px-5 rounded-[10px] bg-teton-ink text-white text-[14px] font-semibold disabled:opacity-50 transition-opacity">
          {busy ? 'Sending…' : mine ? 'Send update' : 'Request my proposal'}
        </button>
      </div>
    </>
  );
}

function ComFields({ c, set }: { c: Com; set: (c: Com) => void }) {
  return (
    <div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <label className="block min-w-0">
          <span className={lab}>Community name</span>
          <input className={input} value={c.name} onChange={(e) => set({ ...c, name: e.target.value })} />
        </label>
        <label className="block min-w-0">
          <span className={lab}>City, state</span>
          <input className={input} value={c.place} onChange={(e) => set({ ...c, place: e.target.value })} placeholder="e.g. Lenexa, KS" />
        </label>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-2">
        {CARE.map((k) => (
          <label key={k} className="block min-w-0">
            <span className={lab}>{CARE_LABEL[k]} beds</span>
            <input className={input} type="number" inputMode="numeric" min={0} value={c.beds[k] || ''} placeholder="0" onChange={(e) => set({ ...c, beds: { ...c.beds, [k]: Math.max(0, Math.round(Number(e.target.value) || 0)) } })} />
          </label>
        ))}
      </div>
    </div>
  );
}

function Files({ c, onPick, onRemove }: { c: Com; onPick: (f: FileList | null) => void; onRemove: (key: string) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  return (
    <div className="mt-2 space-y-1.5">
      {c.files.map((f) => (
        <div key={f.key} className={`flex items-center gap-2 rounded-[10px] px-2.5 py-1.5 text-[12.5px] ${f.error ? 'bg-[#FFF4F1] text-[#9A2E1C]' : 'bg-[#FBF8F3] text-[#3A3F47]'}`}>
          <span className="flex-shrink-0 rounded bg-[#E8664A] px-1 text-[9.5px] font-bold text-white">{/\.pdf$/i.test(f.name) ? 'PDF' : 'IMG'}</span>
          <span className="min-w-0 flex-1 truncate font-semibold">{f.name}</span>
          <span className="flex-shrink-0 whitespace-nowrap text-[11.5px] text-[#8A919C]">{f.error ? f.error : f.file ? `${size(f.size)} · uploaded` : `uploading ${Math.round(f.progress * 100)}%`}</span>
          <button type="button" className="w-8 h-8 flex-shrink-0 rounded-lg text-[#8A919C] hover:text-[#B23A26]" aria-label={`Remove ${f.name}`} onClick={() => onRemove(f.key)}>
            ✕
          </button>
        </div>
      ))}
      <button
        type="button"
        onClick={() => ref.current?.click()}
        onDragOver={(e) => (e.preventDefault(), setOver(true))}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          onPick(e.dataTransfer.files);
        }}
        className={`w-full min-h-[44px] rounded-[10px] border border-dashed px-3 text-left text-[12.5px] transition-colors duration-200 ${over ? 'border-[#1F5FB5] bg-[#F1F7FE]' : 'border-[#D5D9DE] hover:bg-teton-almost-white'}`}
      >
        <b className="font-semibold text-teton-ink">⤒ {c.files.length ? 'Add more floor plans' : 'Add floor plans'}</b> <span className="text-[#8A919C]">PDF or image · drop files here</span>
      </button>
      <input
        ref={ref}
        type="file"
        multiple
        accept="application/pdf,image/*"
        className="hidden"
        onChange={(e) => {
          onPick(e.target.files);
          e.target.value = '';
        }}
      />
    </div>
  );
}

function Sent({ s, p }: { s: ProposalRequestState; p: ProposalPayload }) {
  const info = s.info!;
  const owner = info.ownerName.split(/\s+/)[0] || 'We';
  const plans = p.communities.reduce((n, c) => n + c.files.length, 0);
  const rows: Array<[string, string]> = [
    ['Products', p.products.map((k) => PRODUCTS[k]).join(', ')],
    ...(p.communities.length ? ([['Communities', `${p.communities.length}${plans ? ` · ${plans} floor plan${plans === 1 ? '' : 's'}` : ''}`]] as Array<[string, string]>) : []),
    ...(p.pricing ? ([['Pricing structure', PRICING[p.pricing]]] as Array<[string, string]>) : []),
    ...(p.copies.length ? ([['Copies', p.copies.map((c) => c.name || c.email).join(', ')]] as Array<[string, string]>) : []),
  ];
  return (
    <div className="px-6 sm:px-7 pt-8 pb-[max(24px,env(safe-area-inset-bottom))] sm:pb-6 text-center [animation:fadeUp_.25s_ease-out] motion-reduce:[animation:none]">
      <div className="w-16 h-16 rounded-full bg-teton-pale-green text-[#2E9A5B] text-[30px] grid place-items-center mx-auto mb-3.5">✓</div>
      <h2 className="text-[21px] font-bold text-teton-ink">Request sent</h2>
      <p className="text-[13.5px] leading-normal text-[#5A6270] mt-1.5">{owner} has your request and will be in touch about your proposal.</p>
      <div className="mt-4 text-left rounded-xl border border-[#ECE8DF] px-3.5 py-1">
        {rows.map(([k, v], i) => (
          <div key={k} className={`flex gap-2.5 py-2.5 text-[13px] text-[#3A3F47] ${i ? 'border-t border-[#F3F0EA]' : ''}`}>
            <span className="flex-shrink-0">{k}</span>
            <span className="ml-auto text-right font-semibold text-teton-ink min-w-0 break-words">{v}</span>
          </div>
        ))}
      </div>
      {info.ownerEmail && (
        <p className="mt-4 text-[13px] text-[#5A6270]">
          Questions? Email {owner} at{' '}
          <a className="font-semibold text-teton-ink hover:underline break-all" href={`mailto:${info.ownerEmail}`}>
            {info.ownerEmail}
          </a>
        </p>
      )}
      <button type="button" className="mt-4 w-full h-11 rounded-[10px] bg-teton-ink text-white text-[14px] font-semibold" onClick={() => s.setOpen(false)}>
        Done
      </button>
    </div>
  );
}

const askedWhen = (at: string) => {
  const d = new Date(`${at.replace(' ', 'T')}Z`);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
};
