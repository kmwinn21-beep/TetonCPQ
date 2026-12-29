'use client';

/**
 * The Agreement tab on the shared link: rounds, people and files on the left; the round's document and Teton's replies
 * on the right; a line on top saying whose turn it is. What someone can do depends on their level: view (read and
 * download), comment, redline (upload a redlined Word file), lead reviewer (send it to Teton, accept Teton's changes).
 * Signatories are lead reviewers and can invite reviewers when Teton allows it. Several documents (MSA, Order Form):
 * a switcher on top; each moves on its own. After Teton responds, a summary lists what it did with their changes.
 */
import { RoundNotePill, useProspectRoundNotes } from '@/components/agreement/RoundNotes';
import type { RoomVideo } from '@/lib/resources/roomVideo';
import { ProspectSigning } from './ProspectSigning';
import { ScrollPanel } from '@/components/form/ScrollPanel';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Collapse } from '@/components/form/fields';
import type { AgreementView, Level, NoteView, RoundView } from '@/lib/data/agreementDocs';
import { DocSwitcher, docNeedingYou, shortName } from '@/components/agreement/DocSwitcher';
import { ChangeText, DocView, cellLabel, kindLabel } from '@/components/agreement/DocView';

export interface AgreementTabData {
  access: boolean;
  ready?: boolean;
  view?: AgreementView;
  notes?: NoteView[];
  /** Teton's shared walkthroughs on sent rounds. */
  videos?: RoomVideo[];
  me?: { email: string; name: string | null; level: Level; signatory: boolean };
  team?: boolean;
  tabs: { proposal: boolean; resources: boolean };
}

/** The tab's data for one document (loaded once; refreshed after each action). Opens on ?doc=, else the one waiting for them. */
export function useAgreementTab(token: string) {
  const [data, setData] = useState<AgreementTabData | null>(null);
  const doc = useRef<number | null>(null);
  const ver = useRef<number | null>(null);
  const fetchDoc = useCallback(
    async (id: number | null, version: number | null = null) => {
      const q = new URLSearchParams({ ...(id ? { doc: String(id) } : {}), ...(version ? { version: String(version) } : {}) });
      const r = await fetch(`/api/share/${token}/agreement-doc${q.size ? `?${q}` : ''}`, { cache: 'no-store' });
      if (!r.ok) return null;
      const j = (await r.json()) as AgreementTabData;
      doc.current = j.view?.doc?.id ?? id;
      ver.current = j.view?.readOnly ? j.view.version : null;
      return j;
    },
    [token],
  );
  const load = useCallback(async () => {
    const j = await fetchDoc(doc.current, ver.current);
    setData(j ?? { access: false, tabs: { proposal: true, resources: true } });
  }, [fetchDoc]);
  /** Open a document (its current version, or a previous one, read-only). */
  const pick = useCallback(
    async (id: number, version: number | null = null) => {
      const j = await fetchDoc(id, version);
      if (j) setData(j);
    },
    [fetchDoc],
  );
  useEffect(() => {
    void (async () => {
      const fromUrl = Number(new URLSearchParams(window.location.search).get('doc')) || null;
      let j = await fetchDoc(fromUrl);
      if (j?.view && !fromUrl) {
        const want = docNeedingYou(j.view.documents, 'prospect');
        if (want && want !== j.view.doc?.id) j = (await fetchDoc(want)) ?? j;
      }
      setData(j ?? { access: false, tabs: { proposal: true, resources: true } });
    })();
  }, [fetchDoc]);
  return { data, load, pick, ready: !!data?.ready };
}
export type AgreementTab = ReturnType<typeof useAgreementTab>;

const emailDay = (s: string) => new Date(`${s}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const LEVEL_LABEL: Record<Level, string> = { none: '', view: 'View', comment: 'Comment', redline: 'Upload', lead: 'Lead reviewer' };
const ago = (s: string) => {
  const d = new Date(s.includes('T') ? s : s.replace(' ', 'T') + 'Z');
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
};

export function ProspectAgreementTab({ token, a }: { token: string; a: AgreementTab }) {
  const d = a.data!;
  const v = d.view!;
  const me = d.me!;
  const notes = d.notes ?? [];
  const [roundId, setRoundId] = useState<number | null>(null);
  const [sel, setSel] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [inviting, setInviting] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const [picked, setPicked] = useState<File | null>(null);
  const [returning, setReturning] = useState(false);
  const [backNote, setBackNote] = useState('');
  const round = v.rounds.find((r) => r.id === roundId) ?? v.rounds[v.rounds.length - 1];
  const last = v.rounds[v.rounds.length - 1];
  const rn = useProspectRoundNotes(token, d.videos);
  // The walkthrough on the round they're looking at, else on Teton's latest round that has one.
  const walk = (round && rn.noteOn(round.id)) || [...v.rounds].reverse().map((r) => rn.noteOn(r.id)).find(Boolean) || null;
  const walkRound = walk ? v.rounds.find((r) => walk.target === `round:${r.id}`) ?? null : null;
  const live = v.status !== 'final' && v.status !== 'signed' && !v.readOnly;
  const myTurn = v.status === 'with_prospect' && !v.readOnly;
  const draft = last && last.side === 'prospect' && !last.sent ? last : null;
  const canAccept = !d.team && me.level === 'lead' && myTurn && !draft && last?.side === 'teton' && last.sent;
  const canUpload = !d.team && myTurn && (me.level === 'redline' || me.level === 'lead');
  // Lead reviewers on their side (other than me): who an uploader can ask to review first.
  const leads = v.people.filter((p) => p.level === 'lead' && p.email !== me.email);
  const reviewingMe = !!draft?.review && draft.review.by === me.email;
  const canComment = !d.team && live && (me.level === 'comment' || me.level === 'redline' || me.level === 'lead');

  async function act(body: Record<string, unknown>) {
    setBusy(true);
    setErr(null);
    try {
      const r = await fetch(`/api/share/${token}/agreement-doc`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ docId: v.doc?.id ?? null, ...body }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? 'Something went wrong');
      await a.load();
      return true;
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
      return false;
    } finally {
      setBusy(false);
    }
  }
  async function upload(f: File, choice: { mode: 'send' | 'review' | 'draft'; reviewer?: string; note?: string }) {
    setBusy(true);
    setErr(null);
    try {
      const q = new URLSearchParams({ name: f.name, mode: choice.mode, ...(v.doc ? { doc: String(v.doc.id) } : {}), ...(choice.reviewer ? { reviewer: choice.reviewer } : {}), ...(choice.note?.trim() ? { note: choice.note.trim() } : {}) });
      const r = await fetch(`/api/share/${token}/agreement-doc/upload?${q}`, { method: 'POST', body: f });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? 'Couldn’t upload that file');
      await a.load();
      setRoundId(null);
      setPicked(null);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  const name = v.doc?.name ?? 'agreement';
  const short = v.doc ? shortName(v.doc) : 'agreement';
  const started = v.rounds.some((r) => r.side === 'teton' && r.sent);
  // What Teton did with their last round (shown once Teton's response to it is out).
  const answered = last?.side === 'teton' && last.sent ? [...v.rounds].reverse().find((r) => r.side === 'prospect' && r.sent && r.no < last.no) ?? null : null;
  const tally = answered ? { accepted: answered.changes.filter((c) => c.decision === 'accepted').length, rejected: answered.changes.filter((c) => c.decision === 'rejected').length, edits: last!.changes.length } : null;
  const oldMeta = v.readOnly ? v.versions.find((x) => x.version === v.version) : undefined;
  const status = oldMeta
    ? { title: `Previous version ${v.version} of the ${name} · read-only`, body: `Teton started it over ${ago(oldMeta.retiredAt)}: “${oldMeta.reason}”` }
    : !started
    ? v.restart
      ? { title: `Teton started the ${name} over`, body: `“${v.restart.reason}” Teton will send the new draft here. The earlier negotiation is under Previous versions.` }
      : { title: `Teton is preparing the ${name}`, body: 'You’ll get an email when it’s ready to review.' }
    : !live
    ? v.status === 'signed'
      ? { title: 'Signed', body: 'Thank you. The final agreement is below.' }
      : { title: `The ${name} is final`, body: v.documents.length > 1 ? 'Teton sends everything for signature once every document is final. You can download the final copy.' : 'Teton is sending it for signature. You can download the final copy.' }
    : draft
      ? reviewingMe
        ? { title: `${draft.uploadedBy} asked you to review their redlines before they go to Teton`, body: draft.review?.note ? `“${draft.review.note}”` : 'Check their changes below, then send them to Teton or send them back with a note.' }
        : draft.review
          ? { title: `Waiting for ${draft.review.byName} to review`, body: `${draft.uploadedBy === (me.name || me.email) || draft.uploadedEmail === me.email ? 'You' : draft.uploadedBy} sent these redlines for review. Teton doesn’t see them until they’re sent.` }
          : draft.returned
            ? { title: `${draft.returned.by} sent these redlines back`, body: `“${draft.returned.note}” Replace the file, or send it to Teton as it is.` }
            : { title: 'Your redlines are saved as a draft', body: 'Teton doesn’t see them until they’re sent. Send them now, or upload a newer file to replace them.' }
      : myTurn
        ? {
            title: answered ? `Prospect Review: Teton responded to your round ${answered.no}` : `Prospect Review: review Teton’s ${short}`,
            body: `${tally ? `${tally.accepted} of your changes accepted, ${tally.rejected} not accepted, ${tally.edits} Teton edit${tally.edits === 1 ? '' : 's'}. ` : ''}${canUpload ? `Download the Word file, redline it with Track Changes on, and upload it here. Or accept the ${short} as it is.` : 'Download and read it; your reviewers upload redlines.'}`,
          }
        : { title: `Teton Review: they’re reviewing your ${short}`, body: v.prospectAccepted ? (v.prospectAccepted.byEmail ? `${v.prospectAccepted.by}’s acceptance of Teton’s ${short} was received by Teton by email on ${emailDay(v.prospectAccepted.byEmail.on)}. Teton will mark it final.` : `You accepted Teton’s ${short}. Teton will mark it final.`) : 'You’ll get an email when Teton responds. You can still read and comment.' };
  const changesOf = (r: RoundView) => r.changes;

  return (
    <div className="min-h-[calc(100vh-60px)] bg-[#F7F4EE]" style={{ fontFamily: 'Inter, system-ui, sans-serif' }}>
    <ProspectSigning token={token} />
    {rn.dock((x) => {
      if (x.target === 'agreement') return { label: 'The whole agreement', reply: null };
      const r = v.rounds.find((y) => x.target === `round:${y.id}`);
      return {
        label: `${short === 'agreement' ? 'Agreement' : short} · round ${r?.no ?? ''}`,
        go: r ? () => setRoundId(r.id) : undefined,
        reply: r && canComment ? { label: 'Comment on this round', open: () => { setRoundId(r.id); setTimeout(() => { const el = document.getElementById('round-comments'); el?.scrollIntoView({ block: 'center', behavior: 'smooth' }); el?.querySelector<HTMLTextAreaElement>('textarea')?.focus({ preventScroll: true }); }, 60); } } : null,
      };
    })}
    {rn.whole && (
      <div className="flex flex-wrap items-center gap-2.5 px-4 sm:px-5 pt-3">
        <RoundNotePill v={rn.whole} on={rn.playing?.id === rn.whole.id} onPlay={() => rn.play(rn.whole!)} label="the agreement" />
        {v.documents.length > 1 && <span className="text-[12px] text-teton-ui-gray">About all {v.documents.length} documents</span>}
      </div>
    )}
    {v.documents.length > 1 && (
      <div className="flex px-4 sm:px-5 pt-3">
        <DocSwitcher docs={v.documents} current={v.doc?.id ?? null} onPick={(id) => void a.pick(id).then(() => (setRoundId(null), setSel(null), setErr(null)))} side="prospect" />
      </div>
    )}
    <div className="grid grid-cols-[minmax(0,1fr)] md:grid-cols-[270px_minmax(0,1fr)]">
      <aside className="border-b md:border-b-0 md:border-r border-[#E7E2D9] p-3.5 flex flex-col gap-2">
        {v.readOnly && v.doc && <button type="button" onClick={() => void a.pick(v.doc!.id).then(() => (setRoundId(null), setSel(null)))} className="rounded-xl border border-[#CFE0F7] bg-[#EEF5FE] px-3 py-2 text-left text-[12.5px] font-semibold text-[#1F5FB5]">← Back to the current {short}</button>}
        <Eb>Rounds{v.documents.length > 1 ? ` · ${short}` : ''}{v.versions.length ? ` · version ${v.version}` : ''}</Eb>
        <div className="flex md:flex-col gap-2 overflow-x-auto md:overflow-visible no-scrollbar">
          {[...v.rounds].reverse().map((r) => (
            <button key={r.id} type="button" onClick={() => (setRoundId(r.id), setSel(null))} className={`flex-shrink-0 text-left rounded-xl bg-white border px-3 py-2.5 min-w-[180px] md:min-w-0 ${round?.id === r.id ? 'border-2 border-teton-ink px-[11px] py-[9px]' : 'border-[#E7E2D9] hover:bg-[#FBFAF7]'}`}>
              <b className="block text-[12.5px]">Round {r.no} · {r.side === 'teton' ? 'Teton' : r.uploadedBy === me.email ? 'Your redlines' : 'Your side'}</b>
              <small className="block text-[11.5px] text-teton-ui-gray truncate">{r.byEmail ? (r.side === 'teton' ? `Sent by Teton by email on ${emailDay(r.byEmail.on)}` : `${r.uploadedBy} · received by Teton by email on ${emailDay(r.byEmail.on)}`) : `${r.uploadedBy} · ${ago(r.createdAt)}`}</small>
              {!r.sent && <small className="block text-[11px] font-semibold text-[#8A5A00]">{r.review ? (r.review.by === me.email ? 'Waiting for your review' : `With ${r.review.byName.split(' ')[0]} for review`) : r.returned ? 'Sent back' : 'Draft · not sent to Teton'}</small>}
            </button>
          ))}
        </div>
        {v.versions.length > 0 && v.doc && (
          <>
            <Eb>Previous versions</Eb>
            {[...v.versions].reverse().map((x) => (
              <button key={x.version} type="button" onClick={() => void a.pick(v.doc!.id, x.version).then(() => (setRoundId(null), setSel(null)))} className={`text-left rounded-xl border border-dashed px-3 py-2 ${v.readOnly && v.version === x.version ? 'border-teton-ink bg-white' : 'border-[#D5CFC5] bg-[#FBFAF7] hover:bg-white'}`}>
                <b className="block text-[12.5px]">Version {x.version} · {x.rounds} round{x.rounds === 1 ? '' : 's'}</b>
                <small className="block text-[11.5px] text-teton-ui-gray truncate" title={x.reason}>{ago(x.retiredAt)} · “{x.reason}”</small>
              </button>
            ))}
          </>
        )}
        <Eb>People</Eb>
        <div className="rounded-xl bg-white border border-[#E7E2D9] px-3 py-2.5">
          <div className="flex items-start gap-2">
            <p className="flex-1 min-w-0 text-[12px] text-teton-dark-gray">{v.people.map((p) => p.name || p.email).join(', ')}</p>
            {me.signatory && v.settings.signatoryCanInvite && live && <button type="button" className="btn-secondary py-0.5 px-2 text-[11.5px]" onClick={() => setInviting(true)}>Invite</button>}
          </div>
          <p className="mt-1 text-[11px] text-teton-ui-gray">You: {me.signatory ? 'Signatory · lead reviewer' : LEVEL_LABEL[me.level]}</p>
        </div>
        <Eb>Files</Eb>
        {round && (
          <a href={`/api/share/${token}/agreement-doc/file?round=${round.id}`} className="rounded-xl bg-white border border-[#E7E2D9] px-3 py-2.5 text-[12.5px] hover:bg-[#FBFAF7]">
            <b className="block">⤓ Download round {round.no}</b>
            <small className="text-teton-ui-gray">Word file with its tracked changes</small>
          </a>
        )}
        {v.final && (
          <a href={`/api/share/${token}/agreement-doc/file?final=1${v.doc ? `&doc=${v.doc.id}` : ''}`} className="rounded-xl bg-white border border-[#CFE8D7] px-3 py-2.5 text-[12.5px] hover:bg-[#F4FBF6]">
            <b className="block text-[#1F6B3A]">⤓ Final {short}</b>
            <small className="text-teton-ui-gray">Clean Word file</small>
          </a>
        )}
        {canUpload && (
          <>
            <input ref={fileRef} type="file" accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document" className="hidden" onChange={(e) => e.target.files?.[0] && setPicked(e.target.files[0])} />
            <button type="button" disabled={busy} onClick={() => fileRef.current?.click()} className="rounded-xl border-[1.5px] border-dashed border-[#CFC8BC] py-2.5 text-[12.5px] font-semibold text-teton-dark-gray hover:bg-white disabled:opacity-50">
              ⤒ {draft ? 'Replace your redlined file' : 'Upload a redlined Word file'}
            </button>
          </>
        )}
      </aside>
      <main className="p-4 sm:p-6 min-w-0">
        <p className="text-[11px] font-extrabold uppercase tracking-[1.6px] text-[#E8664A]">Agreement{v.documents.length > 1 ? ` · ${name}` : ''}</p>
        <h2 className="text-[20px] font-semibold">{(started && v.title) || name}</h2>
        <div className="mt-3 mb-4 flex flex-wrap items-center gap-2.5 rounded-xl bg-white border border-[#E7E2D9] px-3.5 py-3 shadow-[inset_4px_0_0_#E8664A]">
          <div className="flex-1 min-w-[220px] text-[12.5px] text-teton-dark-gray">
            <b className="block text-[13.5px] text-teton-ink">{status.title}</b>
            {status.body}
            {walk && walkRound && (
              <span className="mt-2 flex">
                <RoundNotePill v={walk} on={rn.playing?.id === walk.id} onPlay={() => (setRoundId(walkRound.id), rn.play(walk))} label={`round ${walkRound.no}`} />
              </span>
            )}
          </div>
          {draft && canUpload && <button type="button" disabled={busy} className="btn-primary text-sm max-sm:w-full" onClick={() => void act({ action: 'send' })}>{reviewingMe ? 'Send to Teton →' : draft.review ? 'Send to Teton instead →' : 'Send to Teton →'}</button>}
          {draft && reviewingMe && <button type="button" disabled={busy} className="btn-secondary text-sm max-sm:w-full" onClick={() => setReturning((x) => !x)}>Send back to {draft.uploadedBy.split(' ')[0]}</button>}
          {draft && canUpload && <button type="button" disabled={busy} className="btn-secondary text-sm max-sm:w-full" onClick={() => fileRef.current?.click()}>{reviewingMe ? '⤒ Upload my version' : '⤒ Replace file'}</button>}
          {draft && canUpload && !reviewingMe && (draft.returned || (!draft.review && me.level !== 'lead')) && leads.length > 0 && <button type="button" disabled={busy} className="btn-ghost text-sm" onClick={() => void act({ action: 'askReview', reviewer: (draft.returned && leads.find((l) => (l.name || l.email) === draft.returned!.by)?.email) || leads[0].email })}>{draft.returned ? 'Ask again' : `Ask ${(leads[0].name || leads[0].email).split(' ')[0]} to review`}</button>}
          {draft && canUpload && !reviewingMe && <button type="button" disabled={busy} className="btn-ghost text-sm" onClick={() => window.confirm('Withdraw these redlines? They haven’t been sent to Teton.') && void act({ action: 'deleteRound' })}>Withdraw</button>}
          {canAccept && <button type="button" disabled={busy} className="btn-primary text-sm max-sm:w-full" onClick={() => window.confirm(`Accept Teton’s ${short} as it is? Teton will then mark it final.`) && void act({ action: 'accept' })}>Accept Teton’s {short}</button>}
          {canUpload && !draft && <button type="button" disabled={busy} className="btn-secondary text-sm max-sm:w-full" onClick={() => fileRef.current?.click()}>⤒ Upload a redlined file</button>}
        </div>
        <Collapse open={returning && reviewingMe}>
          <div className="mb-4 rounded-xl border border-[#E7E2D9] bg-white p-3">
            <label className="block text-[12px] font-semibold text-teton-dark-gray">What should {draft?.uploadedBy.split(' ')[0] ?? 'they'} change? <span className="font-normal text-teton-ui-gray">Only your side sees this; Teton never does.</span>
              <textarea value={backNote} onChange={(e) => setBackNote(e.target.value)} maxLength={2000} rows={2} className="input-field mt-1.5 font-normal text-[13px] resize-y" placeholder="e.g. Drop the payment change, keep the term." />
            </label>
            <div className="mt-2 flex justify-end gap-2">
              <button type="button" className="btn-ghost text-sm" onClick={() => setReturning(false)}>Cancel</button>
              <button type="button" className="btn-primary text-sm" disabled={busy || !backNote.trim()} onClick={async () => { if (await act({ action: 'returnRound', note: backNote })) { setReturning(false); setBackNote(''); } }}>Send back</button>
            </div>
          </div>
        </Collapse>
        {err && <p role="alert" className="mb-3 rounded-lg bg-[#FDF0EE] px-3 py-2 text-[13px] text-[#B4442C]">{err}</p>}
        {d.team && <p className="mb-3 rounded-lg bg-[#EEF5FE] px-3 py-2 text-[12.5px] text-[#1F4F96]">You’re viewing as the Teton team: this is what the prospect sees. Work on the agreement from the deal page.</p>}
        {round && (
          <div className="grid grid-cols-[minmax(0,1fr)] lg:grid-cols-[minmax(0,1fr)_320px] gap-4">
            <DocView
              paragraphs={round.doc.paragraphs}
              partOf={round.doc.partOf}
              changes={changesOf(round)}
              selected={sel}
              onSelect={setSel}
              renderCard={(id) => {
                const k = changesOf(round).findIndex((x) => x.id === id);
                const c = changesOf(round)[k];
                return c ? <ChangeCard bare c={c} n={k + 1} where={cellLabel(round.doc.paragraphs, c.paragraph)} notes={notes.filter((x) => x.changeId === c.id)} selected onSelect={() => undefined} canComment={canComment} act={act} busy={busy} /> : null;
              }}
            />
            <ScrollPanel label="Changes and comments" className="max-lg:order-first lg:sticky lg:top-[72px] lg:self-start" innerClassName="flex flex-col gap-2.5 lg:max-h-[calc(100vh-90px)] lg:overflow-y-auto lg:overscroll-contain">
              {answered && round.id === last?.id && <TetonDid answered={answered} edits={last.changes.length} notes={notes} />}
              {changesOf(round).map((c, k) => (
                <ChangeCard key={c.id} c={c} n={k + 1} where={cellLabel(round.doc.paragraphs, c.paragraph)} notes={notes.filter((x) => x.changeId === c.id)} selected={sel === c.id} onSelect={() => setSel(c.id)} canComment={canComment} act={act} busy={busy} />
              ))}
              <div id="round-comments" className="rounded-xl bg-white border border-[#E7E2D9] px-3 py-2.5">
                <p className="text-[10.5px] font-extrabold uppercase tracking-[.8px] text-teton-ui-gray mb-1">Comments on round {round.no}</p>
                {notes.filter((n) => n.roundId === round.id && n.changeId == null).map((n) => <NoteBubble key={n.id} n={n} />)}
                {canComment ? <Composer onSend={(body) => act({ action: 'note', roundId: round.id, body })} busy={busy} /> : <p className="text-[12px] text-teton-ui-gray">No comments.</p>}
              </div>
            </ScrollPanel>
          </div>
        )}
      </main>
    </div>
      {picked && <UploadChoice file={picked} docName={name} lead={me.level === 'lead'} leads={leads} busy={busy} onCancel={() => { setPicked(null); if (fileRef.current) fileRef.current.value = ''; }} onUpload={(c) => void upload(picked, c)} />}
      {inviting && <InviteDialog token={token} settings={v.settings} onClose={() => setInviting(false)} onDone={() => (setInviting(false), void a.load())} />}
    </div>
  );
}

/**
 * After picking a redlined file: where it goes. Uploaders choose "Send to Teton now" or "Ask a lead reviewer first"
 * (the default when there's one to ask); lead reviewers send it, or keep it as a draft.
 */
function UploadChoice({ file, docName, lead, leads, busy, onCancel, onUpload }: { file: File; docName: string; lead: boolean; leads: AgreementView['people']; busy: boolean; onCancel: () => void; onUpload: (c: { mode: 'send' | 'review' | 'draft'; reviewer?: string; note?: string }) => void }) {
  const [mode, setMode] = useState<'send' | 'review'>(!lead && leads.length ? 'review' : 'send');
  const [reviewer, setReviewer] = useState(leads[0]?.email ?? '');
  const [note, setNote] = useState('');
  const [leaving, setLeaving] = useState(false);
  const close = () => {
    setLeaving(true);
    setTimeout(onCancel, 180);
  };
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && !busy && close();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [busy]);
  const who = leads.find((l) => l.email === reviewer);
  const first = (who?.name || who?.email || 'them').split(' ')[0];
  const option = (m: 'send' | 'review', title: string, body: string) => (
    <button type="button" role="radio" aria-checked={mode === m} onClick={() => setMode(m)} className={`w-full grid grid-cols-[18px_1fr] gap-2.5 rounded-xl border px-3 py-2.5 text-left transition-shadow duration-200 ${mode === m ? 'border-teton-ink shadow-[0_0_0_1px_#0F1720]' : 'border-[#E7E2D9] hover:bg-[#FBFAF7]'}`}>
      <span className={`mt-0.5 w-[18px] h-[18px] rounded-full transition-all duration-200 ${mode === m ? 'border-[5px] border-teton-ink' : 'border-2 border-[#C9C2B6]'}`} aria-hidden="true" />
      <span><b className="block text-[13.5px] font-semibold">{title}</b><small className="text-[12px] text-teton-ui-gray">{body}</small></span>
    </button>
  );
  return createPortal(
    <div className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center bg-black/40 sm:p-3" role="dialog" aria-modal="true" aria-label="Upload redlines" onClick={() => !busy && close()} style={{ fontFamily: 'Inter, system-ui, sans-serif' }}>
      <div className={`w-full sm:max-w-md max-h-[92vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl bg-white p-5 shadow-xl ${leaving ? 'sheet-out' : '[animation:fadeScale_.2s_ease-out]'} motion-reduce:[animation:none]`} onClick={(e) => e.stopPropagation()}>
        <p className="text-[17px] font-semibold">{lead ? 'Send your redlines to Teton?' : `Your redlines to the ${docName}`}</p>
        {!lead && <p className="text-[12.5px] text-teton-ui-gray">Where should they go?</p>}
        <div className="mt-3 flex items-center gap-2.5 rounded-xl border border-[#E7E2D9] px-3 py-2.5">
          <span className="grid place-items-center w-8 h-10 rounded-md bg-[#E8F1FD] text-[9px] font-extrabold text-[#1F5FB5]">DOCX</span>
          <span className="min-w-0"><b className="block text-[13px] font-semibold truncate">{file.name}</b><small className="text-[11.5px] text-teton-ui-gray">Tracked changes are read when it uploads</small></span>
        </div>
        {!lead && (
          <div role="radiogroup" aria-label="Where should they go?" className="mt-3 space-y-2">
            {leads.length > 0 && option('review', 'Ask a lead reviewer to review first', 'They can send it to Teton as is, or send it back to you with a note. Teton doesn’t see it until it’s sent.')}
            {option('send', 'Send to Teton now', 'Teton sees your changes and responds. It’s their turn until they do.')}
          </div>
        )}
        <Collapse open={!lead && mode === 'review'}>
          <label className="mt-3 block text-[11.5px] font-semibold text-teton-dark-gray">Reviewer
            <select value={reviewer} onChange={(e) => setReviewer(e.target.value)} className="input-field mt-1 font-normal text-[13px]">
              {leads.map((l) => <option key={l.email} value={l.email}>{l.name || l.email}{l.title ? ` · ${l.title}` : ''}{l.signatory ? ' (signatory)' : ''}</option>)}
            </select>
          </label>
        </Collapse>
        <label className="mt-3 block text-[11.5px] font-semibold text-teton-dark-gray">Note for {!lead && mode === 'review' ? first : 'Teton'} (optional)
          <textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} rows={2} className="input-field mt-1 font-normal text-[13px] resize-y" placeholder={!lead && mode === 'review' ? 'e.g. Two changes on term and payment. Please check before it goes over.' : 'e.g. Our counsel’s comments are in the Word file.'} />
        </label>
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <button type="button" className="btn-ghost py-2" onClick={close} disabled={busy}>Cancel</button>
          {lead && <button type="button" className="btn-secondary py-2" disabled={busy} onClick={() => onUpload({ mode: 'draft', note })}>Save as draft</button>}
          <button type="button" className="btn-primary py-2" disabled={busy || (mode === 'review' && !lead && !reviewer)} onClick={() => onUpload(!lead && mode === 'review' ? { mode: 'review', reviewer, note } : { mode: 'send', note })}>
            {busy ? 'Uploading…' : !lead && mode === 'review' ? `Send to ${first} for review →` : 'Send to Teton →'}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

/** A change as the prospect sees it: the words, Teton's decision, the notes, and a comment box. `bare`: inside the
 * card that opens from the document (no frame of its own; the comment box always open). */
function ChangeCard({ c, n, where, notes, selected, onSelect, canComment, act, busy, bare = false }: { c: RoundView['changes'][number]; n: number; where: string | null; notes: NoteView[]; selected: boolean; onSelect: () => void; canComment: boolean; act: (b: Record<string, unknown>) => Promise<boolean>; busy: boolean; bare?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  // Brought into view inside the right column (which scrolls on its own), leaving the document where it is.
  useEffect(() => {
    if (!selected || bare) return;
    const el = ref.current;
    const rail = el?.closest<HTMLElement>('[data-rail]');
    if (!el || !rail || rail.scrollHeight <= rail.clientHeight) return;
    const a = el.getBoundingClientRect();
    const b = rail.getBoundingClientRect();
    if (a.top < b.top || a.bottom > b.bottom) rail.scrollTo({ top: rail.scrollTop + a.top - b.top - 12, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }, [selected, bare]);
  return (
    <div ref={ref} onClick={onSelect} className={bare ? '' : `rounded-xl bg-white border px-3 py-2.5 transition-shadow duration-200 ${selected ? 'border-[#3F8CEA] shadow-[0_0_0_3px_rgba(63,140,234,.15)]' : 'border-[#E7E2D9]'}`}>
      <div className="flex items-center gap-1.5">
        <span className={`inline-grid place-items-center w-5 h-5 rounded-full text-[10px] font-extrabold text-white ${c.decision === 'accepted' ? 'bg-[#1F6B3A]' : c.decision === 'rejected' ? 'bg-[#B4442C]' : 'bg-[#E8664A]'}`}>{n}</span>
        <b className="text-[12px]">{kindLabel(c.kind)}</b>
        <span className="ml-auto text-[11px] text-teton-ui-gray truncate max-w-[50%]">{c.author}</span>
      </div>
      <p className="mt-1.5"><ChangeText c={c} /></p>
      {where && <p className="mt-1 text-[11px] text-teton-ui-gray truncate" title={where}>{where}</p>}
      {c.decision && <p className={`mt-1 text-[11.5px] font-semibold ${c.decision === 'accepted' ? 'text-[#1F6B3A]' : 'text-[#B4442C]'}`}>{c.decision === 'accepted' ? '✓ Accepted by Teton' : '✕ Not accepted by Teton'}</p>}
      {notes.map((x) => <NoteBubble key={x.id} n={x} />)}
      {canComment && <Collapse open={bare || selected}><Composer onSend={(body) => act({ action: 'note', changeId: c.id, body })} busy={busy} /></Collapse>}
    </div>
  );
}

/** "What Teton did with your changes": each change in their last round, and Teton's own edits in its response. */
function TetonDid({ answered, edits, notes }: { answered: RoundView; edits: number; notes: NoteView[] }) {
  const [open, setOpen] = useState(true);
  const label = (c: RoundView['changes'][number]) => (c.inserted || c.deleted).replace(/\s+/g, ' ').trim();
  return (
    <div className="rounded-xl bg-white border border-[#E7E2D9] px-3 py-2.5">
      <button type="button" aria-expanded={open} onClick={() => setOpen((x) => !x)} className="w-full flex items-center text-left min-h-[32px]">
        <span className="flex-1 text-[10.5px] font-extrabold uppercase tracking-[.8px] text-teton-ui-gray">What Teton did with your changes</span>
        <span aria-hidden="true" className={`text-teton-ui-gray transition-transform duration-200 motion-reduce:transition-none ${open ? 'rotate-180' : ''}`}>⌄</span>
      </button>
      <Collapse open={open}>
        <ol className="mt-1 space-y-1.5">
          {answered.changes.map((c, i) => {
            const note = [...notes].reverse().find((n) => n.changeId === c.id && n.team);
            return (
              <li key={c.id} className="flex items-start gap-2 text-[12.5px]">
                <span className={`mt-px inline-grid place-items-center w-5 h-5 shrink-0 rounded-full text-[10px] font-extrabold text-white ${c.decision === 'accepted' ? 'bg-[#1F6B3A]' : c.decision === 'rejected' ? 'bg-[#8A919C]' : 'bg-[#C9C2B6]'}`}>{i + 1}</span>
                <span className="min-w-0 flex-1">
                  <span className={`block truncate ${c.decision === 'rejected' ? 'line-through text-teton-ui-gray' : ''}`}>{label(c) || kindLabel(c.kind)}</span>
                  <small className={`font-semibold ${c.decision === 'accepted' ? 'text-[#1F6B3A]' : 'text-teton-ui-gray'}`}>{c.decision === 'accepted' ? 'Accepted' : c.decision === 'rejected' ? `Not accepted${note ? ' · see Teton’s note' : ''}` : 'Not decided'}</small>
                  {c.decision === 'rejected' && note && <small className="block text-[11.5px] text-[#163F78]">“{note.body}”</small>}
                </span>
              </li>
            );
          })}
          {edits > 0 && (
            <li className="flex items-start gap-2 text-[12.5px]">
              <span className="mt-px inline-grid place-items-center w-5 h-5 shrink-0 rounded-full bg-[#5B3FA8] text-[10px] font-extrabold text-white">+</span>
              <span><span className="block">{edits} edit{edits === 1 ? '' : 's'} by Teton in this round</span><small className="font-semibold text-[#5B3FA8]">Teton edit{edits === 1 ? '' : 's'} · marked in the document</small></span>
            </li>
          )}
        </ol>
      </Collapse>
    </div>
  );
}

const Eb = ({ children }: { children: React.ReactNode }) => <p className="mt-1 px-1 text-[10.5px] font-extrabold uppercase tracking-[1px] text-teton-ui-gray">{children}</p>;

function NoteBubble({ n }: { n: NoteView }) {
  return (
    <div className={`mt-1.5 rounded-lg px-2.5 py-1.5 text-[12px] ${n.team ? 'bg-[#E8F1FD] text-[#163F78]' : 'bg-[#F0EBFB] text-[#3B2873]'}`}>
      <span className="flex text-[10.5px] font-bold">{n.author}{n.team && <span className="ml-1 font-semibold opacity-75">· Teton</span>}<span className="ml-auto font-normal opacity-60">{ago(n.createdAt)}</span></span>
      <p className="whitespace-pre-wrap">{n.body}</p>
    </div>
  );
}

function Composer({ onSend, busy }: { onSend: (body: string) => Promise<boolean>; busy: boolean }) {
  const [body, setBody] = useState('');
  return (
    <div className="mt-2 flex gap-1.5" onClick={(e) => e.stopPropagation()}>
      <textarea value={body} onChange={(e) => setBody(e.target.value)} placeholder="Comment for Teton" maxLength={2000} aria-label="Comment" className="input-field min-h-[2.25rem] text-[12.5px] py-1.5 resize-y flex-1" />
      <button type="button" disabled={!body.trim() || busy} className="btn-primary py-1 px-2.5 text-[12px] self-end" onClick={async () => (await onSend(body)) && setBody('')}>Send</button>
    </div>
  );
}

function InviteDialog({ token, settings, onClose, onDone }: { token: string; settings: AgreementView['settings']; onClose: () => void; onDone: () => void }) {
  const [f, setF] = useState({ name: '', email: '', organization: '', level: 'lead' as Level, showProposal: settings.inviteesSeeProposal, showResources: settings.inviteesSeeResources });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && !busy && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [busy, onClose]);
  const opt = (l: Level, title: string, sub: string) => (
    <button key={l} type="button" role="radio" aria-checked={f.level === l} onClick={() => setF({ ...f, level: l })} className={`w-full grid grid-cols-[16px_1fr] gap-2.5 rounded-xl border px-3 py-2 text-left ${f.level === l ? 'border-teton-ink shadow-[0_0_0_1px_#0F1720]' : 'border-[#E7E2D9]'}`}>
      <span className={`mt-0.5 w-4 h-4 rounded-full ${f.level === l ? 'border-[5px] border-teton-ink' : 'border-2 border-[#C9C2B6]'}`} aria-hidden="true" />
      <span><b className="block text-[13px] font-semibold">{title}</b><small className="text-[11.5px] text-teton-ui-gray">{sub}</small></span>
    </button>
  );
  async function send() {
    setBusy(true);
    setErr(null);
    try {
      const r = await fetch(`/api/share/${token}/agreement-doc`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'invite', ...f }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? 'Couldn’t invite them');
      onDone();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  }
  const link = typeof window !== 'undefined' ? window.location.href.split('?')[0] : '';
  return createPortal(
    <div className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center bg-black/40 sm:p-3 [animation:fadeIn_.15s_ease-out] motion-reduce:[animation:none]" role="dialog" aria-modal="true" aria-label="Invite a reviewer" onClick={() => !busy && onClose()} style={{ fontFamily: 'Inter, system-ui, sans-serif' }}>
      <div className="w-full sm:max-w-md max-h-[92vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl bg-white p-5 shadow-xl [animation:fadeScale_.2s_ease-out] motion-reduce:[animation:none]" onClick={(e) => e.stopPropagation()}>
        <p className="text-[16px] font-semibold">Invite a reviewer</p>
        <p className="text-[12.5px] text-teton-ui-gray">They sign in to this link with their email. Teton is told who you invited.</p>
        <div className="mt-3 space-y-2.5">
          <div><label className="label" htmlFor="inv-name">Name</label><input id="inv-name" className="input-field" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></div>
          <div><label className="label" htmlFor="inv-email">Email</label><input id="inv-email" type="email" className="input-field" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></div>
          <div><label className="label" htmlFor="inv-org">Organization or role</label><input id="inv-org" className="input-field" placeholder="e.g. Outside counsel" value={f.organization} onChange={(e) => setF({ ...f, organization: e.target.value })} /></div>
          <div role="radiogroup" aria-label="What can they do?" className="space-y-1.5">
            <span className="label">What can they do?</span>
            {opt('comment', 'Comment', 'Read and ask questions')}
            {opt('redline', 'Upload', 'Upload redlines, and send them to Teton or to you first')}
            {opt('lead', 'Lead reviewer', 'Upload redlines and send them to Teton for you')}
          </div>
          {settings.signatoryCanGiveTabs && (
            <div className="space-y-1">
              <label className="flex items-center gap-2 text-[12.5px]"><input type="checkbox" checked={f.showProposal} onChange={(e) => setF({ ...f, showProposal: e.target.checked })} /> Also let them see the proposal</label>
              <label className="flex items-center gap-2 text-[12.5px]"><input type="checkbox" checked={f.showResources} onChange={(e) => setF({ ...f, showResources: e.target.checked })} /> Also let them see the deal room</label>
            </div>
          )}
          <p className="rounded-lg bg-[#F7F4EE] px-3 py-2 text-[11.5px] text-teton-dark-gray break-all">Send them this link: <b>{link}</b></p>
          {err && <p role="alert" className="rounded-lg bg-[#FDF0EE] px-3 py-2 text-[12.5px] text-[#B4442C]">{err}</p>}
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" className="btn-ghost py-2" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="button" className="btn-primary py-2" disabled={busy || !f.email.trim()} onClick={() => void send()}>{busy ? 'Inviting…' : 'Send invite'}</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
