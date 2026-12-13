'use client';

/**
 * Logging an agreement step that happened by email, with its audit record: Teton's round emailed directly ("sent"),
 * the prospect's redlines received by email ("received"), their acceptance received by email ("accepted"), or a
 * correction of an earlier record ("correct"). Used by the Agreement workspace and the deal's stage panel.
 *
 * Who it came from is picked from everyone on the deal (agreement access, the proposal link, the deal room, people
 * Teton added), or "Someone else" (saved as a deal contact). Title and email fill in from the person and stay editable.
 */
import { useEffect, useMemo, useState } from 'react';
import { Collapse } from '@/components/form/fields';
import { Modal } from '@/components/library/LibraryParts';
import type { ContactSource, DealContact, OutsideView, Status } from '@/lib/data/agreementDocs';

export type OutsideKind = 'sent' | 'received' | 'accepted' | 'correct';
interface Doc {
  id: number;
  name: string;
  status: Status;
  last: { no: number; side: 'teton' | 'prospect'; sent: boolean; sentAt: string | null } | null;
}
interface Ctx {
  contacts: DealContact[];
  docs: Doc[];
  today: string;
}

const GROUPS: Array<[ContactSource, string]> = [
  ['agreement', 'Agreement access'],
  ['proposal', 'Proposal link'],
  ['room', 'Deal room'],
  ['teton', 'Added by Teton'],
];
const LEVEL: Record<string, string> = { lead: 'Lead reviewer', redline: 'Upload', comment: 'Comment', view: 'View' };
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const OTHER = '__other__';
/** The Document picker's "All documents" choice (Mark sent only). */
const ALL = -1;
const PROOF_MAX = 2 * 1024 * 1024;
// A stored UTC time ('YYYY-MM-DD HH:MM:SS'), shown as Teton's (Central) date.
const shortDay = (s: string | null) => (s ? new Date(s.replace(' ', 'T') + (s.includes('Z') ? '' : 'Z')).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'America/Chicago' }) : '');
const longDay = (s: string) => (s ? new Date(`${s}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }) : '');
const lbl = 'mt-3 block text-[10.5px] font-bold uppercase tracking-[.08em] text-teton-ui-gray';
const fileCls = 'mt-1 block w-full text-[13px] file:mr-3 file:min-h-[36px] file:rounded-[9px] file:border file:border-[#DCD6CC] file:bg-white file:px-3 file:text-[12.5px] file:font-semibold';

/** A document whose latest round is Teton's, uploaded and not sent yet: it can be marked sent without a file. */
const readyToSend = (d: Doc) => !!d.last && d.last.side === 'teton' && !d.last.sent;
const fits = (k: OutsideKind, d: Doc) => (k === 'sent' ? d.status === 'draft' || d.status === 'with_teton' : k === 'correct' ? true : d.status === 'with_prospect');

export function OutsideStepDialog({ quoteId, kind, docId, correcting, onClose, onDone }: { quoteId: number; kind: OutsideKind | null; docId?: number | null; correcting?: { record: OutsideView; docId: number | null; docName: string | null } | null; onClose: () => void; onDone: () => void }) {
  const [ctx, setCtx] = useState<Ctx | null>(null);
  const [last, setLast] = useState<OutsideKind>('received');
  const k = kind ?? last;
  const [doc, setDoc] = useState<number | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [proof, setProof] = useState<File | null>(null);
  const [on, setOn] = useState('');
  const [pick, setPick] = useState('');
  const [first, setFirst] = useState('');
  const [lastName, setLastName] = useState('');
  const [org, setOrg] = useState('');
  const [title, setTitle] = useState('');
  const [email, setEmail] = useState('');
  const [grant, setGrant] = useState(false);
  const [note, setNote] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!kind) return;
    setLast(kind);
    setCtx(null);
    setError(null);
    setFile(null);
    setProof(null);
    setNote('');
    setConfirm(false);
    setGrant(false);
    setFirst('');
    setLastName('');
    setOrg('');
    fetch(`/api/quotes/${quoteId}/agreement-doc/outside`, { cache: 'no-store' })
      .then(async (r) => {
        const j = await r.json();
        if (!r.ok) throw new Error(j.error ?? 'Couldn’t load the deal’s people');
        const c = j as Ctx;
        setCtx(c);
        const fit = c.docs.filter((d) => fits(kind, d));
        setDoc(correcting?.docId ?? (docId && fit.some((d) => d.id === docId) ? docId : fit[0]?.id ?? null));
        const rec = correcting?.record;
        setOn(rec?.on ?? c.today);
        const who = rec?.person ? c.contacts.find((x) => x.email === rec.person!.email) : null;
        setPick(who ? who.email : '');
        setTitle(rec?.person?.title ?? who?.title ?? '');
        setEmail(rec?.person?.email ?? '');
        setNote(rec?.note ?? '');
      })
      .catch((e) => setError(e instanceof Error ? e.message : String(e)));
  }, [kind, quoteId, docId, correcting]);

  const fit = useMemo(() => (ctx?.docs ?? []).filter((d) => fits(k, d)), [ctx, k]);
  const all = k === 'sent' && doc === ALL;
  const d = all ? null : ctx?.docs.find((x) => x.id === doc) ?? null;
  // Mark all sent: every document with Teton's round uploaded and not sent yet; the rest need their file first.
  const allReady = all ? fit.filter(readyToSend) : [];
  const allWaiting = all ? fit.filter((x) => !readyToSend(x)) : [];
  const person = ctx?.contacts.find((c) => c.email === pick) ?? null;
  const other = pick === OTHER;
  const name = other ? `${first.trim()} ${lastName.trim()}`.trim() : (person?.name ?? correcting?.record.person?.name ?? '');
  const rec = correcting?.record;
  const ck = rec ? (rec.kind === 'sent_outside' ? 'sent' : rec.kind === 'redlines_received' ? 'received' : 'accepted') : k;
  const roundNo = rec ? rec.roundNo : d?.last?.no ?? null;
  const deciders = (ctx?.contacts ?? []).filter((c) => c.signatory || c.level === 'lead');
  const notDecider = ck === 'accepted' && !!person && !person.signatory && person.level !== 'lead';

  function choose(v: string) {
    setPick(v);
    const p = ctx?.contacts.find((c) => c.email === v);
    if (p) {
      setTitle(p.title ?? '');
      setEmail(p.email);
    } else if (v === OTHER) {
      setTitle('');
      setEmail('');
    }
  }
  // Someone else whose email is already on the deal: switch to that person.
  function checkEmail() {
    const e = email.trim().toLowerCase();
    const p = other && ctx?.contacts.find((c) => c.email === e);
    if (p) choose(p.email);
  }

  const proofTooBig = !!proof && proof.size > PROOF_MAX;
  const needPerson = ck !== 'sent';
  const personOk = !needPerson && !pick ? true : !!name && !!title.trim() && EMAIL_RE.test((other ? email : person?.email ?? email).trim());
  const ready = !!ctx && !!on && on <= (ctx?.today ?? on) && personOk && !proofTooBig && (k === 'correct' || !!doc) && (!all || allReady.length > 0) && (k !== 'received' || !!file) && (ck !== 'accepted' || ((!!proof || (k === 'correct' && !!rec?.proof)) && confirm));
  const docName = rec ? correcting?.docName ?? 'document' : d?.name ?? 'document';

  // The same record for each document, one at a time; stops at the first that fails and says which went through.
  async function saveAll() {
    setBusy(true);
    setError(null);
    const done: string[] = [];
    try {
      for (const x of allReady) {
        const f = new FormData();
        f.set('kind', 'sent');
        f.set('doc', String(x.id));
        f.set('on', on);
        if (pick) {
          f.set('email', (other ? email : person?.email ?? email).trim());
          f.set('name', name);
          f.set('title', title.trim());
          if (other) {
            // Added to the deal's people once; the next documents find them there.
            if (!done.length) f.set('newPerson', 'true');
            if (org.trim()) f.set('organization', org.trim());
            if (grant && !done.length) f.set('grantAccess', 'true');
          }
        }
        if (note.trim()) f.set('note', note.trim());
        const r = await fetch(`/api/quotes/${quoteId}/agreement-doc/outside`, { method: 'POST', body: f });
        if (!r.ok) throw new Error(`${x.name}: ${(await r.json().catch(() => ({}))).error || 'couldn’t mark it sent'}`);
        done.push(x.name);
      }
      onDone();
      onClose();
    } catch (e) {
      if (done.length) onDone();
      setError(`${done.length ? `Marked sent: ${done.join(', ')}. ` : ''}${e instanceof Error ? e.message : 'Couldn’t mark them sent'}`);
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    setBusy(true);
    setError(null);
    try {
      const f = new FormData();
      f.set('kind', k);
      if (doc) f.set('doc', String(doc));
      if (rec) f.set('step', String(rec.id));
      if (file) f.set('file', file);
      if (proof) f.set('proof', proof);
      f.set('on', on);
      if (pick) {
        f.set('email', (other ? email : person?.email ?? email).trim());
        f.set('name', name);
        f.set('title', title.trim());
        if (other) {
          f.set('newPerson', 'true');
          if (org.trim()) f.set('organization', org.trim());
          if (grant) f.set('grantAccess', 'true');
        }
      }
      if (note.trim()) f.set('note', note.trim());
      if (ck === 'accepted') {
        f.set('confirm', confirm ? 'true' : 'false');
        if (roundNo && k !== 'correct') f.set('round', String(roundNo));
      }
      const r = await fetch(`/api/quotes/${quoteId}/agreement-doc/outside`, { method: 'POST', body: f });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'Couldn’t log it');
      onDone();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Couldn’t log it');
    } finally {
      setBusy(false);
    }
  }

  const heading = k === 'correct' ? 'Correct this record' : k === 'sent' ? 'Mark sent to the prospect' : k === 'received' ? 'Log the prospect’s redlines' : 'Log the prospect’s acceptance';
  const lede =
    k === 'correct'
      ? 'The record stays as it was logged; this adds a correction next to it on the timeline.'
      : k === 'sent'
        ? 'For a round you emailed directly. Upload the Word file you sent so the next redlines compare against it. Nobody gets an email from the app.'
        : k === 'received'
          ? 'For redlines that came back by email. Their changes show up for Teton Review like any round. Nobody gets an email from the app.'
          : 'For a prospect who accepted Teton’s round as it is, by email, instead of clicking Accept in the app.';
  const action = k === 'correct' ? 'Save correction' : k === 'sent' ? (all ? `Mark ${allReady.length === 1 ? '1 document' : `all ${allReady.length}`} sent` : 'Mark sent') : k === 'received' ? 'Log redlines' : 'Log acceptance';
  const noDoc = !!ctx && k !== 'correct' && !fit.length;
  const dayWord = ck === 'sent' ? 'Date sent' : 'Date received';

  return (
    <Modal open={!!kind} onClose={onClose} label={heading}>
      <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5">
        <h2 className="text-[17px] font-bold">{heading}</h2>
        <p className="mt-1 text-[13px] text-teton-dark-gray">{lede}</p>
        {!ctx && !error && <p className="mt-3 text-[13px] text-teton-ui-gray">Loading…</p>}
        {ctx && (
          <>
            {k !== 'correct' && (fit.length > 1 ? (
              <>
                <label className={lbl} htmlFor="out-doc">{ck === 'accepted' ? 'Document and round' : 'Document'}</label>
                <select id="out-doc" className="input-field mt-1 w-full" value={doc ?? ''} onChange={(e) => setDoc(Number(e.target.value) || null)}>
                  {k === 'sent' && <option value={ALL}>All documents ({fit.length})</option>}
                  {fit.map((x) => <option key={x.id} value={x.id}>{x.name}{ck !== 'sent' && x.last ? ` · Teton’s round ${x.last.no}` : ''}</option>)}
                </select>
                <Collapse open={all}>
                  <div className="mt-2 rounded-lg bg-[#F7F5F1] px-3 py-2 text-[12.5px] text-teton-dark-gray">
                    {allReady.length ? <>Marks Teton’s latest round of each sent, with the same date, person and note: <b className="font-semibold">{allReady.map((x) => `${x.name} (round ${x.last!.no})`).join(', ')}</b>.</> : 'No document has a round uploaded yet.'}
                    {allWaiting.length > 0 && <span className="block mt-1 text-[#8A5A00]">{allWaiting.map((x) => x.name).join(', ')} {allWaiting.length === 1 ? 'has' : 'have'} no round uploaded yet: pick {allWaiting.length === 1 ? 'it' : 'each'} on its own to attach the Word file.</span>}
                  </div>
                </Collapse>
              </>
            ) : d ? (
              <>
                <p className={lbl}>{ck === 'accepted' ? 'Document and round' : 'Document'}</p>
                <p className="mt-1 min-h-[38px] flex items-center rounded-[9px] bg-[#F7F5F1] px-3 text-[13px] text-teton-dark-gray">
                  {d.name}
                  {ck !== 'sent' && d.last ? (ck === 'accepted' ? ` · Teton’s round ${d.last.no}${d.last.sentAt ? ` (sent ${shortDay(d.last.sentAt)})` : ''}` : ` · answering Teton’s round ${d.last.no}`) : ''}
                </p>
              </>
            ) : null)}
            {k === 'correct' && rec && <p className="mt-3 rounded-lg bg-[#F7F5F1] px-3 py-2 text-[12.5px] text-teton-dark-gray">{correcting?.docName ? `${correcting.docName} · ` : ''}{rec.roundNo ? `round ${rec.roundNo} · ` : ''}logged by {rec.loggedBy}</p>}
            {noDoc && <p className="mt-3 rounded-lg bg-teton-pale-yellow px-3 py-2 text-[13px]">{k === 'sent' ? 'Every document is with the prospect or final.' : 'No document is with the prospect right now: mark Teton’s round sent first.'}</p>}
            {(k === 'received' || (k === 'sent' && !all)) && (
              <>
                <label className={lbl} htmlFor="out-file">{k === 'received' ? 'Their Word file' : 'Word file'}{k === 'sent' ? ' (optional if it’s already uploaded in the agreement)' : ''}</label>
                <input id="out-file" type="file" accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document" className={fileCls} onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
              </>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-3">
              <div>
                <label className={lbl} htmlFor="out-on">{dayWord} *</label>
                <input id="out-on" type="date" className="input-field mt-1 w-full" max={ctx.today} value={on} onChange={(e) => setOn(e.target.value)} />
                {on > ctx.today && <small className="mt-0.5 block text-[11px] text-[#B4442C]">Can’t be in the future.</small>}
              </div>
              <div>
                <label className={lbl} htmlFor="out-who">{ck === 'sent' ? 'Sent to (optional)' : ck === 'accepted' ? 'Accepted by *' : 'Received from *'}</label>
                <select id="out-who" className="input-field mt-1 w-full" value={pick} onChange={(e) => choose(e.target.value)}>
                  <option value="">{ck === 'sent' ? '—' : 'Pick a person…'}</option>
                  {GROUPS.map(([src, label]) => {
                    const list = ctx.contacts.filter((c) => c.source === src);
                    return list.length ? (
                      <optgroup key={src} label={label}>
                        {list.map((c) => <option key={c.email} value={c.email}>{c.name || c.email}{c.signatory ? ' · Signatory' : c.level !== 'none' ? ` · ${LEVEL[c.level]}` : ''}</option>)}
                      </optgroup>
                    ) : null;
                  })}
                  <option value={OTHER}>+ Someone else…</option>
                </select>
              </div>
            </div>
            <Collapse open={other}>
              <div className="mt-3 rounded-xl border border-[#E7E2D9] bg-[#FBFAF7] px-3 pb-3">
                <p className="pt-2.5 text-[12px] text-teton-ui-gray">Someone who isn’t on the deal yet (e.g. their outside counsel). They’re added to the deal’s people so they can be picked next time.</p>
                <div className="grid grid-cols-2 gap-x-3">
                  <div>
                    <label className={lbl} htmlFor="out-first">First name *</label>
                    <input id="out-first" className="input-field mt-1 w-full" maxLength={60} value={first} onChange={(e) => setFirst(e.target.value)} />
                  </div>
                  <div>
                    <label className={lbl} htmlFor="out-last">Last name *</label>
                    <input id="out-last" className="input-field mt-1 w-full" maxLength={60} value={lastName} onChange={(e) => setLastName(e.target.value)} />
                  </div>
                </div>
                <label className={lbl} htmlFor="out-org">Company</label>
                <input id="out-org" className="input-field mt-1 w-full" maxLength={160} value={org} onChange={(e) => setOrg(e.target.value)} placeholder="Leave blank for the prospect’s own company" />
                {k !== 'correct' && (
                  <label className="mt-3 flex items-start gap-2.5 text-[12.5px] leading-snug cursor-pointer">
                    <input type="checkbox" className="mt-0.5 h-4 w-4 accent-teton-ink" checked={grant} onChange={(e) => setGrant(e.target.checked)} />
                    <span>Also give them agreement access (Comment). <span className="text-teton-ui-gray">Off by default: logging them doesn’t send an email or share anything.</span></span>
                  </label>
                )}
              </div>
            </Collapse>
            <Collapse open={!!pick}>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-3">
                <div>
                  <label className={lbl} htmlFor="out-title">Title *</label>
                  <input id="out-title" className="input-field mt-1 w-full" maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. COO" />
                  {person && !person.title && <small className="mt-0.5 block text-[11px] text-teton-ui-gray">Saved to their details.</small>}
                </div>
                <div>
                  <label className={lbl} htmlFor="out-email">Email *</label>
                  <input id="out-email" type="email" className={`input-field mt-1 w-full ${person ? 'bg-[#F7F5F1] text-teton-dark-gray' : ''}`} readOnly={!!person} maxLength={200} value={person ? person.email : email} onChange={(e) => setEmail(e.target.value)} onBlur={checkEmail} />
                </div>
              </div>
            </Collapse>
            <Collapse open={notDecider}>
              <p className="mt-3 rounded-lg bg-teton-pale-yellow px-3 py-2 text-[12.5px]">
                {person?.name || person?.email} isn’t a signatory or lead reviewer{deciders.length ? ` (${deciders.slice(0, 2).map((x) => `${x.name || x.email}${x.signatory ? ' is the signatory' : ' is a lead reviewer'}`).join('; ')})` : ''}. Check that their acceptance is enough.
              </p>
            </Collapse>
            {ck === 'accepted' && k !== 'correct' && (
              <>
                <label className={lbl} htmlFor="out-proof">Their email *</label>
                <input id="out-proof" type="file" accept=".pdf,.eml,.msg,.png,.jpg,.jpeg,application/pdf,message/rfc822" className={fileCls} onChange={(e) => setProof(e.target.files?.[0] ?? null)} />
                <small className={`mt-0.5 block text-[11px] ${proofTooBig ? 'text-[#B4442C]' : 'text-teton-ui-gray'}`}>{proofTooBig ? 'Over 2 MB: save the email as a smaller PDF.' : 'Attach the email as a PDF or .eml, kept as proof (Teton only).'}</small>
              </>
            )}
            <label className={lbl} htmlFor="out-note">Note (optional)</label>
            <textarea id="out-note" rows={5} className="input-field mt-1 w-full min-h-[110px] resize-y leading-snug" maxLength={10000} value={note} onChange={(e) => setNote(e.target.value)} placeholder={k === 'correct' ? 'What was wrong' : 'Teton only. Paste the email here if you like.'} />
            {ck === 'accepted' && (
              <label className="mt-3 flex items-start gap-2.5 rounded-xl border border-[#E7E2D9] bg-[#FBFAF7] px-3 py-2.5 text-[12.5px] leading-snug cursor-pointer">
                <input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0 accent-teton-ink" checked={confirm} onChange={(e) => setConfirm(e.target.checked)} />
                <span>
                  I confirm {name || 'they'} accepted round {roundNo ?? '?'} of the {docName} <b>as it is</b>, with no other changes, in writing on {longDay(on)}.
                </span>
              </label>
            )}
          </>
        )}
        {error && <p role="alert" className="mt-3 rounded-lg bg-teton-red/30 px-3 py-2 text-[13px]">{error}</p>}
      </div>
      <div className="flex justify-end gap-2 border-t border-teton-off-white px-4 py-3 sm:px-5 pb-[max(.75rem,env(safe-area-inset-bottom))]">
        <button type="button" className="btn-ghost min-h-[40px]" onClick={onClose}>Cancel</button>
        <button type="button" className="inline-flex items-center justify-center rounded-[9px] bg-teton-ink px-4 min-h-[40px] text-[13px] font-semibold text-white disabled:opacity-40" disabled={busy || noDoc || !ready} onClick={() => void (all ? saveAll() : save())}>
          {busy ? 'Saving…' : action}
        </button>
      </div>
    </Modal>
  );
}
