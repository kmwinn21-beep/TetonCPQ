'use client';

/**
 * Teton's agreement workspace (full screen, from the deal page): rounds on the left (upload, send, activity, people),
 * the selected round in the middle, and its changes on the right to accept or reject, with Teton-only notes and
 * replies the prospect sees. Compare any two rounds. When nothing is open: mark final (a clean Word file), then signed.
 * What each person can do comes from the roles & permissions matrix. A switcher at the top picks the document (MSA,
 * Order Form, any added); everything below it is that document's. Signed is deal-wide and waits for every needed one.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Collapse } from '@/components/form/fields';
import { SegGroup } from '@/components/form/SegGroup';
import type { AgreementView, ChangeView, DocMeta, Level, NoteView, PersonView, RoundView, Settings, TeamCaps } from '@/lib/data/agreementDocs';
import { DocSwitcher, docNeedingYou, docState, shortName } from './DocSwitcher';
import { TestEmail } from './TestEmail';
import { SendDialog } from './SendDialog';
import { ActivityPanel } from './ActivityPanel';
import { OutsideStepDialog, type OutsideKind } from './OutsideStepDialog';
import { FinalPdfRow, SigningBox, SigningCtx, useSigning } from './Signing';
import { FinalPdfsBanner } from './FinalPdfs';
import { ScrollPanel } from '@/components/form/ScrollPanel';
import { acceptedTextOf, compareRounds } from './compare';
import { ChangeText, DocView, cellLabel, kindLabel } from './DocView';
import { useTrack } from '@/lib/usage/track';
import { AgreementNoteControls, RepRoundNotes, RoundNoteControls, RoundNoteTag } from './RoundNotes';

interface State {
  view: AgreementView;
  notes: NoteView[];
  blockers: string[];
  caps: TeamCaps;
  shared?: boolean;
}

const ago = (s: string) => {
  const d = new Date(s.includes('T') ? s : s.replace(' ', 'T') + 'Z');
  const m = Math.round((Date.now() - d.getTime()) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  if (m < 60 * 24) return `${Math.round(m / 60)} h ago`;
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
};
const emailDay = (s: string) => new Date(`${s}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const LEVEL_LABEL: Record<Level, string> = { none: 'No agreement access', view: 'View', comment: 'Comment', redline: 'Upload', lead: 'Lead reviewer' };

export function AgreementWorkspace({ quoteId, dealName, onClose }: { quoteId: number; dealName: string; onClose: () => void }) {
  useTrack('agreement', quoteId);
  const [st, setSt] = useState<State | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [roundId, setRoundId] = useState<number | null>(null);
  const [sel, setSel] = useState<number | null>(null);
  const [mode, setMode] = useState<'round' | 'compare' | 'people'>('round');
  const [busy, setBusy] = useState(false);
  // The file being uploaded (reading a .docx's tracked changes takes a while): shown as a spinner.
  const [uploading, setUploading] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [adding, setAdding] = useState(false);
  const [emailing, setEmailing] = useState(false);
  const [activity, setActivity] = useState(false);
  const [outside, setOutside] = useState<OutsideKind | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const docRef = useRef<number | null>(null);
  // A previous version being looked at (read-only); null: the current one.
  const verRef = useRef<number | null>(null);
  const [startingOver, setStartingOver] = useState<'doc' | 'all' | null>(null);
  // Several documents' rounds waiting: send them together.
  const [sendingAll, setSendingAll] = useState(false);
  const [sentAll, setSentAll] = useState<{ names: string[]; people: number } | null>(null);
  // E-signature: where signing stands (final PDFs, the request), shared with the boxes below.
  const signing = useSigning(quoteId);

  const load = useCallback(
    async (doc: number | null = docRef.current, version: number | null = verRef.current) => {
      const q = new URLSearchParams({ ...(doc ? { doc: String(doc) } : {}), ...(version ? { version: String(version) } : {}) });
      const r = await fetch(`/api/quotes/${quoteId}/agreement-doc${q.size ? `?${q}` : ''}`, { cache: 'no-store' });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? 'Couldn’t load the agreement');
      docRef.current = (j as State).view.doc?.id ?? null;
      verRef.current = (j as State).view.readOnly ? (j as State).view.version : null;
      setSt(j as State);
      return j as State;
    },
    [quoteId],
  );
  /** Open a previous version of this document (read-only), or null for the current one. */
  const openVersion = async (version: number | null) => {
    setErr(null);
    try {
      const j = await load(docRef.current, version);
      setRoundId(j.view.rounds[j.view.rounds.length - 1]?.id ?? null);
      setMode('round');
      setSel(null);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  };
  // Opens on the document that needs Teton (its turn first, then the one furthest from final).
  useEffect(() => {
    load(null)
      .then(async (j) => {
        const want = docNeedingYou(j.view.documents, 'team');
        if (want && want !== j.view.doc?.id) j = await load(want);
        setRoundId(j.view.rounds[j.view.rounds.length - 1]?.id ?? null);
      })
      .catch((e) => setErr(e instanceof Error ? e.message : String(e)));
  }, [load]);
  const pickDoc = async (id: number) => {
    if (id === docRef.current && !verRef.current) return;
    setErr(null);
    try {
      const j = await load(id, null);
      setRoundId(j.view.rounds[j.view.rounds.length - 1]?.id ?? null);
      setMode((m) => (m === 'people' ? m : 'round'));
      setSel(null);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  };
  // Esc leaves (with the slide-out).
  const close = useCallback(() => {
    setLeaving(true);
    setTimeout(onClose, 180);
  }, [onClose]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && !busy && !(e.target as HTMLElement)?.closest?.('textarea, input, [role=dialog] [role=dialog]') && close();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [busy, close]);

  async function act(body: Record<string, unknown>) {
    setBusy(true);
    setErr(null);
    try {
      const r = await fetch(`/api/quotes/${quoteId}/agreement-doc`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ docId: docRef.current, ...body }) });
      verRef.current = null;
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? 'Something went wrong');
      const next = (j as State).view.doc?.id ?? null;
      if (next !== docRef.current) {
        docRef.current = next;
        setRoundId((j as State).view.rounds[(j as State).view.rounds.length - 1]?.id ?? null);
        setMode((m) => (m === 'people' ? m : 'round'));
      }
      setSt((s) => ({ ...(s as State), ...(j as State) }));
      void signing.load();
      return true;
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
      return false;
    } finally {
      setBusy(false);
    }
  }
  async function upload(f: File, doc: number | null = docRef.current) {
    setBusy(true);
    setUploading(f.name);
    setErr(null);
    try {
      const r = await fetch(`/api/quotes/${quoteId}/agreement-doc/upload?name=${encodeURIComponent(f.name)}${doc ? `&doc=${doc}` : ''}`, { method: 'POST', body: f });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? 'Couldn’t upload that file');
      const s = await load(doc);
      setRoundId(s.view.rounds[s.view.rounds.length - 1]?.id ?? null);
      setMode('round');
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
      setUploading(null);
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  const v = st?.view;
  const caps = st?.caps;
  const round = v?.rounds.find((r) => r.id === roundId) ?? v?.rounds[v.rounds.length - 1] ?? null;
  const last = v?.rounds[v.rounds.length - 1] ?? null;
  const live = v ? v.status !== 'final' && v.status !== 'signed' && !v.readOnly : false;
  const skipped = !!v?.doc?.skipped;
  const canUpload = !!caps?.upload && live && !skipped && v?.status !== 'with_prospect';
  const needed = v?.documents.filter((d) => !d.skipped) ?? [];
  const finals = needed.filter((d) => d.status === 'final' || d.status === 'signed').length;
  const docLabel = v?.doc ? shortName(v.doc) : 'Agreement';
  const waiting = last && !last.sent ? last : null;
  const ready = caps?.review && v && v.status !== 'signed' ? needed.filter((d) => d.ready) : [];
  const sendAll = ready.length > 1;

  const roundLabel = (rid: number) => `${docLabel} · round ${v?.rounds.find((r) => r.id === rid)?.no ?? ''}`;
  return createPortal(
    <SigningCtx.Provider value={signing}>
    <RepRoundNotes quoteId={quoteId} label={roundLabel}>
    <div className={`fixed inset-0 z-[85] flex flex-col bg-[#F7F4EE] ${leaving ? 'drawer-out' : 'drawer-in'}`} role="dialog" aria-modal="true" aria-label="Agreement">
      <div className="flex flex-wrap items-center gap-2 sm:gap-3 px-4 sm:px-5 py-3 bg-[#14191F] text-white">
        <div className="min-w-0 flex-1">
          <b className="block text-[15px] truncate">Agreement{v?.doc ? ` · ${v.doc.name}` : v?.title ? ` · ${v.title}` : ''}</b>
          <small className="block text-[12px] text-[#9AA3AE] truncate">{dealName} · {!v ? 'Loading…' : v.status === 'signed' ? 'Signed' : needed.length > 1 ? `${finals} of ${needed.length} final · ${v.turn}` : v.turn}</small>
        </div>
        {round && (
          <a href={`/api/quotes/${quoteId}/agreement-doc/file?round=${round.id}`} className="inline-flex items-center h-8 px-3 rounded-lg border border-[#3A434E] text-[12.5px] font-semibold hover:bg-white/10">
            ⤓ <span className="hidden sm:inline ml-1">Round {round.no} .docx</span>
          </a>
        )}
        <button type="button" onClick={close} className="inline-flex items-center h-8 px-3.5 rounded-lg bg-white text-teton-ink text-[12.5px] font-bold">Done</button>
      </div>
      {v && (
        <div className="flex flex-wrap items-center gap-2 px-4 sm:px-5 py-2.5 border-b border-[#E7E2D9] bg-[#FBF9F5]">
          {v.documents.length > 1 ? <DocSwitcher docs={v.documents} current={v.doc?.id ?? null} onPick={(id) => void pickDoc(id)} side="team" /> : <b className="text-[13px]">{v.doc?.name ?? 'Agreement'}</b>}
          <span className="flex-1" />
          {caps?.upload && v.status !== 'signed' && (
            <button type="button" disabled={busy} onClick={() => setAdding(true)} className="min-h-[36px] px-3 rounded-lg border border-[#E7E2D9] bg-white text-[12.5px] font-semibold hover:bg-[#FBFAF7]">＋ Add document</button>
          )}
          {caps?.log && live && !skipped && v.doc && <EmailMenu withProspect={v.status === 'with_prospect'} round={last?.side === 'teton' && last.sent ? last.no : null} onPick={setOutside} />}
          {(caps?.upload || caps?.finish) && v.doc && v.status !== 'signed' && !v.readOnly && <DocMenu doc={v.doc} count={v.documents.length} neededCount={needed.length} act={act} busy={busy} canUpload={!!caps?.upload} canStartOver={!!caps?.finish} onStartOver={() => setStartingOver('doc')} />}
          <button type="button" onClick={() => setActivity(true)} className="min-h-[36px] px-3 rounded-lg border border-[#E7E2D9] bg-white text-[12.5px] font-semibold hover:bg-[#FBFAF7]">◷ Activity</button>
          {sendAll && (
            <button type="button" disabled={busy} onClick={() => setSendingAll(true)} className="min-h-[36px] px-3.5 rounded-lg bg-teton-ink text-white text-[12.5px] font-bold hover:bg-black [animation:fadeIn_.2s_ease-out] motion-reduce:[animation:none]">
              Send all to the prospect · {ready.length} →
            </button>
          )}
          {caps?.review && (
            <button type="button" onClick={() => setEmailing(true)} className="min-h-[36px] px-3 rounded-lg border border-[#E7E2D9] bg-white text-[12.5px] font-semibold hover:bg-[#FBFAF7]" title="Preview the emails the prospect will get, edit them, and send a test">✉ Test email</button>
          )}
        </div>
      )}
      <Collapse open={sendAll && !sendingAll}>
        <div className="mx-4 sm:mx-5 mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-[#F2D29B] bg-[#FFF8EC] px-4 py-2.5 text-[13px] text-[#7A4A00]">
          <span aria-hidden="true">✉</span>
          <span className="flex-1 min-w-[200px]">
            <b>{ready.length} documents are ready to send:</b> {ready.map((d) => `${shortName(d)} round ${d.ready!.no}`).join(', ')}.
          </span>
          <button type="button" disabled={busy} onClick={() => setSendingAll(true)} className="min-h-[34px] px-3.5 rounded-full bg-teton-ink text-white text-[12.5px] font-bold">Send all {ready.length} →</button>
        </div>
      </Collapse>
      <Collapse open={!!sentAll}>
        {sentAll && (
          <div role="status" className="mx-4 sm:mx-5 mt-3 flex items-center gap-3 rounded-xl border border-[#BFE5CD] bg-[#EEF8F2] px-4 py-2.5 text-[13px] text-[#1F5B3A]">
            <span aria-hidden="true" className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-[#3FA672] text-[12px] font-bold text-white">✓</span>
            <span className="flex-1">
              <b>{sentAll.names.length} documents sent to {sentAll.people} {sentAll.people === 1 ? 'person' : 'people'}.</b> {sentAll.names.join(', ')}. Each person gets one email listing them all.
            </span>
            <button type="button" aria-label="Dismiss" onClick={() => setSentAll(null)} className="w-8 h-8 shrink-0 rounded-lg hover:bg-black/5">✕</button>
          </div>
        )}
      </Collapse>
      {sendingAll && v && (
        <SendDialog
          quoteId={quoteId}
          docId={ready[0]?.id ?? null}
          docName={ready[0]?.name ?? 'agreement'}
          dealName={dealName}
          round={ready[0]?.ready ?? { no: 1, fileName: '' }}
          docs={ready.map((d) => ({ id: d.id, name: d.name, round: d.ready! }))}
          canAddPeople={!!caps?.people}
          onClose={() => setSendingAll(false)}
          onSent={(names, people) => setSentAll({ names, people })}
          act={act}
        />
      )}
      {adding && v && <AddDocument onClose={() => setAdding(false)} act={act} upload={upload} busy={busy} />}
      {startingOver && v && <StartOverDialog scope={startingOver} doc={v.doc} docs={v.documents.filter((d) => !d.skipped)} act={act} upload={upload} onClose={() => setStartingOver(null)} />}
      {activity && <ActivityPanel quoteId={quoteId} dealName={dealName} canLog={!!caps?.log} onClose={() => setActivity(false)} />}
      <OutsideStepDialog quoteId={quoteId} kind={outside} docId={v?.doc?.id ?? null} onClose={() => setOutside(null)} onDone={() => void load()} />
      {emailing && v && <TestEmail quoteId={quoteId} docs={v.documents} current={v.doc?.id ?? null} onClose={() => setEmailing(false)} />}
      <UploadingToast name={uploading} />
      {err && <p role="alert" className="mx-4 sm:mx-5 mt-3 rounded-lg bg-[#FDF0EE] px-3 py-2 text-[13px] text-[#B4442C] [animation:fadeIn_.2s_ease-out]">{err}</p>}
      {!v ? (
        <p className="m-auto text-sm text-teton-ui-gray">{err ? '' : 'Loading…'}</p>
      ) : (
        <div className="flex-1 min-h-0 grid grid-cols-[minmax(0,1fr)] md:grid-cols-[270px_minmax(0,1fr)] overflow-hidden">
          {/* Rail */}
          <aside className="overflow-y-auto border-b md:border-b-0 md:border-r border-[#E7E2D9] p-3.5 flex flex-col gap-2 max-md:max-h-[40vh]">
            {v.readOnly && (
              <button type="button" onClick={() => void openVersion(null)} className="rounded-xl border border-[#CFE0F7] bg-[#EEF5FE] px-3 py-2 text-left text-[12.5px] font-semibold text-[#1F5FB5] hover:bg-[#E3EEFD]">← Back to the current {docLabel}</button>
            )}
            <Eb>Rounds · {docLabel}{v.versions.length ? ` · version ${v.version}` : ''}</Eb>
            {v.rounds.length === 0 && <p className="text-[12.5px] text-teton-ui-gray px-1">{skipped ? 'Not needed for this deal.' : <>No rounds yet. {caps?.upload ? 'Upload Teton’s draft (.docx) to start.' : 'RevOps uploads Teton’s draft to start.'}</>}</p>}
            {[...v.rounds].reverse().map((r) => (
              <button key={r.id} type="button" onClick={() => (setRoundId(r.id), setMode('round'), setSel(null))} className={`text-left rounded-xl bg-white border px-3 py-2.5 transition-colors ${mode === 'round' && round?.id === r.id ? 'border-2 border-teton-ink px-[11px] py-[9px]' : 'border-[#E7E2D9] hover:bg-[#FBFAF7]'}`}>
                <b className="block text-[12.5px]">Round {r.no} · {r.side === 'teton' ? 'Teton' : 'Prospect'}</b>
                <small className="block text-[11.5px] text-teton-ui-gray truncate">{r.uploadedBy} · {r.byEmail ? `by email ${emailDay(r.byEmail.on)}` : ago(r.createdAt)}</small>
                <small className={`block text-[11px] font-semibold mt-0.5 ${!r.sent ? 'text-[#8A5A00]' : r.side === 'prospect' && r.changes.some((c) => !c.decision) && r.id === last?.id ? 'text-[#A63A22]' : 'text-[#1F6B3A]'}`}>
                  {!r.sent ? 'Not sent yet' : r.side === 'prospect' ? `${r.changes.filter((c) => !c.decision).length} of ${r.changes.length} open` : v.prospectAccepted?.round === r.no ? (v.prospectAccepted.byEmail ? '✓ Accepted · logged by email' : '✓ Accepted by the prospect') : 'Sent'}
                </small>
                <RoundNoteTag roundId={r.id} />
              </button>
            ))}
            {canUpload && (
              <>
                <input ref={fileRef} type="file" accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document" className="hidden" onChange={(e) => e.target.files?.[0] && void upload(e.target.files[0])} />
                <button type="button" disabled={busy} onClick={() => fileRef.current?.click()} className="rounded-xl border-[1.5px] border-dashed border-[#CFC8BC] py-2.5 text-[12.5px] font-semibold text-teton-dark-gray hover:bg-white disabled:opacity-50">
                  {uploading ? (
                    <span className="inline-flex items-center gap-2"><Spinner />Uploading…</span>
                  ) : (
                    <>⤒ {v.rounds.length ? (waiting?.side === 'teton' ? 'Replace Teton’s round' : 'Upload Teton’s response') : 'Upload Teton’s draft'} (.docx)</>
                  )}
                </button>
              </>
            )}
            {v.versions.length > 0 && (
              <>
                <Eb>Previous versions</Eb>
                {[...v.versions].reverse().map((x) => (
                  <button key={x.version} type="button" onClick={() => void openVersion(x.version)} className={`text-left rounded-xl border border-dashed px-3 py-2 transition-colors ${v.readOnly && v.version === x.version ? 'border-teton-ink bg-white' : 'border-[#D5CFC5] bg-[#FBFAF7] hover:bg-white'}`}>
                    <b className="block text-[12.5px]">Version {x.version} · {x.rounds} round{x.rounds === 1 ? '' : 's'}{x.final ? ' · was final' : ''}</b>
                    <small className="block text-[11.5px] text-teton-ui-gray truncate" title={x.reason}>Retired {ago(x.retiredAt)} · “{x.reason}”</small>
                    {!x.prospectSees && <small className="block text-[11px] font-semibold text-[#8A5A00]">🔒 Teton only</small>}
                  </button>
                ))}
              </>
            )}
            {v.rounds.length > 1 && (
              <button type="button" onClick={() => setMode('compare')} className={`rounded-xl border px-3 py-2 text-left text-[12.5px] font-semibold ${mode === 'compare' ? 'border-2 border-teton-ink bg-white' : 'border-[#E7E2D9] bg-white hover:bg-[#FBFAF7]'}`}>⇄ Compare rounds</button>
            )}
            <Eb>People · every document</Eb>
            <button type="button" onClick={() => setMode('people')} className={`rounded-xl border bg-white px-3 py-2.5 text-left ${mode === 'people' ? 'border-2 border-teton-ink' : 'border-[#E7E2D9] hover:bg-[#FBFAF7]'}`}>
              <b className="block text-[12.5px]">{v.people.filter((p) => p.level !== 'none').length} with agreement access</b>
              <small className="block text-[11.5px] text-teton-ui-gray truncate">{v.people.filter((p) => p.level !== 'none').map((p) => p.name || p.email).join(', ') || 'Add the signatory in Deal details'}</small>
            </button>
            {v.events.length > 0 && (
              <>
                <div className="flex items-center"><Eb>Recent</Eb><button type="button" onClick={() => setActivity(true)} className="ml-auto mt-1.5 px-1 text-[11.5px] font-semibold text-[#1F5FB5] hover:underline">All activity →</button></div>
                <ul className="rounded-xl border border-[#E7E2D9] bg-white px-3 py-2 space-y-1.5 text-[11.5px] text-teton-dark-gray">
                  {v.events.slice(0, 6).map((e) => (
                    <li key={e.id} className="flex gap-2">
                      <span className="flex-1 min-w-0"><b className="font-semibold">{e.who}</b> {e.message}</span>
                      <span className="text-teton-light-gray whitespace-nowrap">{ago(e.createdAt)}</span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </aside>
          {/* Main */}
          <main className="overflow-y-auto p-4 sm:p-6">
            {/* The final PDFs for every document, in one place (once any document is final). */}
            <div className="max-w-[1180px] mx-auto">
              <FinalPdfsBanner sg={signing} quoteId={quoteId} dealName={dealName} place="workspace" onChanged={() => void load()} />
            </div>
            {mode === 'people' ? (
              <People st={st!} act={act} busy={busy} />
            ) : mode === 'compare' ? (
              <Compare rounds={v.rounds} />
            ) : skipped ? (
              <Skipped doc={v.doc!} can={!!caps?.upload && v.status !== 'signed'} act={act} busy={busy} />
            ) : !round ? (
              <>
                <Empty name={v.doc?.name ?? 'agreement'} canUpload={canUpload} onUpload={() => fileRef.current?.click()} restart={v.restart} uploading={uploading} />
                {v.documents.length > 1 && <SignBox st={st!} quoteId={quoteId} act={act} busy={busy} pick={(id) => void pickDoc(id)} onStartOver={() => setStartingOver('all')} />}
              </>
            ) : (
              <RoundPanel reload={() => void load()} quoteId={quoteId} dealName={dealName} st={st!} round={round} last={last} sel={sel} setSel={setSel} act={act} busy={busy} pick={(id) => void pickDoc(id)} onStartOver={() => setStartingOver('all')} />
            )}
          </main>
        </div>
      )}
    </div>
    </RepRoundNotes>
    </SigningCtx.Provider>,
    document.body,
  );
}

/** A small spinning ring (static under reduced motion). */
const Spinner = ({ light = false }: { light?: boolean }) => (
  <span className={`inline-block h-3.5 w-3.5 flex-shrink-0 rounded-full border-2 animate-spin motion-reduce:animate-none ${light ? 'border-white/40 border-t-white' : 'border-teton-ink/25 border-t-teton-ink'}`} aria-hidden="true" />
);

/** While a file uploads, wherever it was started from (the rounds list, Add document, Start over). */
function UploadingToast({ name }: { name: string | null }) {
  const [shown, setShown] = useState<string | null>(name);
  useEffect(() => {
    if (name) return setShown(name);
    const t = setTimeout(() => setShown(null), 180);
    return () => clearTimeout(t);
  }, [name]);
  if (!shown) return null;
  return (
    <div role="status" aria-live="polite" className={`fixed bottom-5 left-1/2 z-[95] -translate-x-1/2 max-w-[calc(100vw-32px)] flex items-center gap-2.5 rounded-full bg-teton-ink px-4 py-2.5 text-[13px] text-white shadow-xl ${name ? 'drawer-in' : 'drawer-out'}`}>
      <Spinner light />
      <span className="truncate">Uploading <b className="font-semibold">{shown}</b>…</span>
    </div>
  );
}

const Eb = ({ children }: { children: React.ReactNode }) => <p className="mt-1.5 px-1 text-[10.5px] font-extrabold uppercase tracking-[1px] text-teton-ui-gray">{children}</p>;

function Empty({ name, canUpload, onUpload, restart, uploading = null }: { name: string; canUpload: boolean; onUpload: () => void; restart?: AgreementView['restart']; uploading?: string | null }) {
  return (
    <div className="max-w-md mx-auto mt-10 text-center">
      {restart && <p className="mb-4 rounded-xl border border-[#F2D9A6] bg-[#FFF8EA] px-3 py-2.5 text-left text-[12.5px] text-[#5E3E00]"><b className="block">Started over {ago(restart.at)} by {restart.by}</b>“{restart.reason}”. Version {restart.version} is kept under Previous versions.</p>}
      <p className="text-[16px] font-semibold">{restart ? `Upload the new ${name}` : `Start the ${name}`}</p>
      <p className="mt-1 text-[13px] text-teton-ui-gray">Upload Teton’s draft as a Word file (.docx). The prospect sees it once it’s sent, on the Agreement tab of the shared proposal link.</p>
      {canUpload && (
        <button type="button" onClick={onUpload} disabled={!!uploading} className="btn-primary mt-4 inline-flex items-center gap-2 disabled:opacity-80">
          {uploading ? <><Spinner light />Uploading…</> : '⤒ Upload Teton’s draft'}
        </button>
      )}
      {uploading && <p className="mt-2 text-[12.5px] text-teton-ui-gray [animation:fadeIn_.2s_ease-out] motion-reduce:[animation:none]">Reading the tracked changes in {uploading}. This can take a little while.</p>}
    </div>
  );
}

function RoundPanel({ reload, quoteId, dealName, st, round, last, sel, setSel, act, busy, pick, onStartOver }: { reload: () => void; onStartOver: () => void; quoteId: number; dealName: string; st: State; round: RoundView; last: RoundView | null; sel: number | null; setSel: (n: number | null) => void; act: (b: Record<string, unknown>) => Promise<boolean>; busy: boolean; pick: (id: number) => void }) {
  const { view: v, caps, notes, blockers } = st;
  const isLast = last?.id === round.id;
  const live = v.status !== 'final' && v.status !== 'signed' && !v.readOnly;
  const reviewable = round.side === 'prospect' && isLast && live && round.sent;
  const open = round.changes.filter((c) => !c.decision).length;
  const [confirm, setConfirm] = useState(false);
  const [sending, setSending] = useState(false);
  const [goTo, setGoTo] = useState<{ id: number; at: number } | null>(null);
  const goToChange = (id: number) => (setSel(id), setGoTo({ id, at: Date.now() }));
  const roundNotes = notes.filter((n) => n.roundId === round.id && n.changeId == null);
  const status = v.readOnly
    ? { tone: 'blue', title: `${round.side === 'teton' ? 'Teton’s' : 'The prospect’s'} round ${round.no} · previous version ${v.version}`, body: 'Read-only: kept for reference after this document was started over.' }
    : !live && isLast
    ? { tone: 'green', title: v.status === 'signed' ? 'Signed' : 'Final', body: v.status === 'signed' ? 'The agreement is signed and the deal is won.' : `The clean Word file and signing are in the right panel. The prospect’s ${v.doc?.name ?? 'agreement'} is read-only.` }
    : !round.sent
    ? { tone: 'amber', title: round.side === 'teton' ? 'Not sent yet' : 'The prospect hasn’t sent this yet', body: round.side === 'teton' ? (caps.review ? 'Check it, then send it to the prospect.' : 'Someone who can send rounds (usually the deal owner) sends it.') : 'Their lead reviewer sends it to Teton.' }
    : reviewable
      ? { tone: open ? 'coral' : 'blue', title: open ? `Teton Review: ${open} of ${round.changes.length} changes open` : 'Every change is decided', body: open ? 'Accept or reject each change. Download the response with your decisions applied, write any counters in Word, and upload it as Teton’s next round.' : `Download Teton’s response, add any counters in Word, and upload it as the next round, or mark the ${v.doc ? shortName(v.doc) : 'agreement'} final if nothing was rejected.` }
      : round.side === 'teton'
        ? { tone: 'blue', title: v.prospectAccepted?.round === round.no ? (v.prospectAccepted.byEmail ? `${v.prospectAccepted.by} accepted this round by email (${emailDay(v.prospectAccepted.byEmail.on)}, logged)` : 'The prospect accepted this round') : isLast ? 'Prospect Review' : 'Teton’s round', body: v.prospectAccepted?.round === round.no ? v.doc?.kind === 'order_form' ? 'Mark the Order Form final when the deal’s active version matches.' : `Mark the ${v.doc ? shortName(v.doc) : 'agreement'} final.` : isLast ? 'Waiting for their redlines or their acceptance.' : '' }
        : { tone: 'blue', title: `Round ${round.no} · the prospect’s redlines`, body: 'A later round answers it.' };
  // Mark final and the whole agreement sit in the right panel: under the notes while negotiating, at the top once final.
  const done = isLast && !live && !v.readOnly;
  const finish = isLast && !v.readOnly && (
    <div className="flex flex-col gap-2.5 [&>*]:!mt-0">
      {(live ? caps.finish : true) && <FinishBox st={st} quoteId={quoteId} confirm={confirm} setConfirm={setConfirm} act={act} busy={busy} />}
      <SigningBox quoteId={quoteId} dealName={dealName} onSigned={reload} />
      <SignBox st={st} quoteId={quoteId} act={act} busy={busy} pick={pick} onStartOver={onStartOver} />
    </div>
  );
  const tone = { amber: 'shadow-[inset_4px_0_0_#B5762A]', coral: 'shadow-[inset_4px_0_0_#E8664A]', blue: 'shadow-[inset_4px_0_0_#3F8CEA]', green: 'shadow-[inset_4px_0_0_#1F6B3A]' }[status.tone];
  return (
    <div className="max-w-[1180px] mx-auto">
      {v.readOnly && (
        <div className="mb-4 rounded-xl border border-[#D5CFC5] bg-[#FBFAF7] px-3.5 py-3 text-[12.5px] text-teton-dark-gray">
          <b className="block text-[13.5px] text-teton-ink">Previous version {v.version} · read-only</b>
          Retired {ago(v.versions.find((x) => x.version === v.version)?.retiredAt ?? '')} by {v.versions.find((x) => x.version === v.version)?.retiredBy}: “{v.versions.find((x) => x.version === v.version)?.reason}”
        </div>
      )}
      <p className="text-[11px] font-extrabold uppercase tracking-[1.6px] text-[#E8664A]">Round {round.no} · {round.side === 'teton' ? 'Teton' : 'Prospect'} · {round.fileName}</p>
      <h2 className="text-[20px] font-semibold mt-0.5">{v.title || v.doc?.name || 'Agreement'}</h2>
      <div className={`mt-3 mb-4 flex flex-wrap items-center gap-2.5 rounded-xl bg-white border border-[#E7E2D9] px-3.5 py-3 ${tone}`}>
        <div className="flex-1 min-w-[220px] text-[12.5px] text-teton-dark-gray">
          <b className="block text-[13.5px] text-teton-ink">{status.title}</b>
          {status.body}
        </div>
        {!round.sent && round.side === 'teton' && caps.review && <button type="button" disabled={busy} className="btn-primary text-sm" onClick={() => setSending(true)}>{v.documents.filter((d) => !d.skipped && d.ready).length > 1 ? 'Send this one only →' : `Send round ${round.no} to the prospect →`}</button>}
        {sending && <SendDialog quoteId={quoteId} docId={v.doc?.id ?? null} docName={v.doc?.name ?? 'agreement'} dealName={dealName} round={{ no: round.no, fileName: round.fileName }} canAddPeople={caps.people} onClose={() => setSending(false)} act={act} />}
        {!round.sent && round.side === 'teton' && (caps.upload || caps.review) && <button type="button" disabled={busy} className="btn-ghost text-sm" onClick={() => window.confirm(`Remove round ${round.no}? It hasn’t been sent.`) && void act({ action: 'deleteRound' })}>Remove</button>}
        {reviewable && caps.review && open > 0 && (
          <>
            <button type="button" disabled={busy} className="btn-secondary text-sm" onClick={() => window.confirm(`Accept all ${open} open changes?`) && void act({ action: 'decideAll', roundId: round.id, decision: 'accepted' })}>Accept all</button>
          </>
        )}
        {round.side === 'prospect' && round.sent && (
          <a href={`/api/quotes/${quoteId}/agreement-doc/file?round=${round.id}&decisions=1`} className="btn-secondary text-sm whitespace-nowrap" title="The prospect’s file with your decisions applied (open changes stay tracked)">⤓ Teton response .docx</a>
        )}
      </div>
      {round.side === 'prospect' && round.changes.some((c) => c.kind === 'untracked' && c.decision === 'rejected') && (
        <p className="mb-4 rounded-lg bg-[#FFF3D6] px-3 py-2 text-[12.5px] text-[#5E3E00]">Rejected edits made without Track Changes aren’t undone in the downloaded file: undo them in Word before uploading Teton’s response.</p>
      )}
      <div className="grid grid-cols-[minmax(0,1fr)] lg:grid-cols-[minmax(0,1fr)_340px] gap-4">
        <DocView
          paragraphs={round.doc.paragraphs}
          partOf={round.doc.partOf}
          changes={round.changes}
          selected={sel}
          onSelect={setSel}
          goTo={goTo}
          renderCard={(id) => {
            const i = round.changes.findIndex((x) => x.id === id);
            const c = round.changes[i];
            return c ? <ChangeCard bare n={i + 1} c={c} where={cellLabel(round.doc.paragraphs, c.paragraph)} notes={notes.filter((x) => x.changeId === c.id)} selected onSelect={() => undefined} canDecide={reviewable && caps.review} canReply={caps.review && live} canNote={caps.view && !v.readOnly} act={act} busy={busy} /> : null;
          }}
        />
        <ScrollPanel label="Changes and notes" className="lg:sticky lg:top-0 lg:self-start" innerClassName="flex flex-col gap-2.5 lg:max-h-[calc(100vh-150px)] lg:overflow-y-auto lg:overscroll-contain">
          {done && finish}
          {round.changes.length === 0 && <p className="rounded-xl bg-white border border-[#E7E2D9] px-3 py-3 text-[12.5px] text-teton-ui-gray">No tracked changes in this round.</p>}
          {round.changes.map((c, i) => (
            <ChangeCard key={c.id} n={i + 1} c={c} where={cellLabel(round.doc.paragraphs, c.paragraph)} notes={notes.filter((x) => x.changeId === c.id)} selected={sel === c.id} onSelect={() => setSel(c.id)} onGoTo={c.kind !== 'untracked' || c.paragraph != null ? () => goToChange(c.id) : undefined} canDecide={reviewable && caps.review} canReply={caps.review && live} canNote={caps.view && !v.readOnly} act={act} busy={busy} />
          ))}
          {round.doc.comments.length > 0 && (
            <div className="rounded-xl bg-white border border-[#E7E2D9] px-3 py-2.5">
              <p className="text-[10.5px] font-extrabold uppercase tracking-[.8px] text-teton-ui-gray mb-1.5">Comments in the Word file</p>
              {round.doc.comments.map((k) => (
                <div key={k.id} className="py-1.5 border-t border-[#F1EEE7] first:border-t-0 text-[12.5px]">
                  <b className="font-semibold">{k.author}</b> <span className="text-teton-ui-gray">on “{k.anchor.slice(0, 60)}{k.anchor.length > 60 ? '…' : ''}”</span>
                  <p className="text-teton-dark-gray">{k.text}</p>
                </div>
              ))}
            </div>
          )}
          <NotesBox notes={roundNotes} roundId={round.id} canReply={caps.review && live} canNote={caps.view && !v.readOnly} act={act} busy={busy} label="Notes on this round" video={<RoundNoteControls roundId={round.id} label={`${v.doc ? shortName(v.doc) : 'Agreement'} · round ${round.no}`} canRecord={caps.review && !v.readOnly} />} />
          {!done && finish}
        </ScrollPanel>
      </div>
    </div>
  );
}

function ChangeCard({ n, c, where, notes, selected, onSelect, onGoTo, canDecide, canReply, canNote, act, busy, bare = false }: { bare?: boolean; /** Scrolls the document to the change. */ onGoTo?: () => void; n: number; c: ChangeView; where: string | null; notes: NoteView[]; selected: boolean; onSelect: () => void; canDecide: boolean; canReply: boolean; canNote: boolean; act: (b: Record<string, unknown>) => Promise<boolean>; busy: boolean }) {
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
  const [noting, setNoting] = useState(false);
  return (
    <div ref={ref} onClick={onSelect} className={bare ? '' : `rounded-xl bg-white border px-3 py-2.5 transition-shadow duration-200 ${selected ? 'border-[#3F8CEA] shadow-[0_0_0_3px_rgba(63,140,234,.15)]' : 'border-[#E7E2D9]'}`}>
      <div className="flex flex-wrap items-center gap-1.5">
        {(() => {
          const look = `inline-grid place-items-center w-5 h-5 rounded-full text-[10px] font-extrabold ${c.kind === 'untracked' ? 'border border-dashed border-[#B5762A] text-[#8A5A00] bg-[#FFF3D6]' : c.decision === 'accepted' ? 'bg-[#1F6B3A] text-white' : c.decision === 'rejected' ? 'bg-[#B4442C] text-white' : 'bg-[#E8664A] text-white'}`;
          return onGoTo && !bare ? (
            <button type="button" title="Go to this change in the document" aria-label={`Go to change ${n} in the document`} onClick={(e) => (e.stopPropagation(), onGoTo())} className={`${look} relative transition-transform duration-150 hover:scale-110 motion-reduce:hover:scale-100 before:absolute before:-inset-2.5 before:content-['']`}>{n}</button>
          ) : (
            <span className={look}>{n}</span>
          );
        })()}
        <b className="text-[12px]">{kindLabel(c.kind)}</b>
        {c.commercial && <span className="rounded-full bg-[#FDEDE8] px-1.5 py-px text-[10px] font-bold text-[#A63A22]" title="Mentions price, term, pilot or other commercial terms: check it against the price book’s rules">◆ Commercial terms</span>}
        <span className="ml-auto text-[11px] text-teton-ui-gray truncate max-w-[45%]">{c.author}</span>
      </div>
      <p className="mt-1.5"><ChangeText c={c} /></p>
      {where && <p className="mt-1 text-[11px] text-teton-ui-gray truncate" title={where}>{where}</p>}
      {!where && (c.before || c.after) && c.kind !== 'untracked' && <p className="mt-1 text-[11px] text-teton-light-gray truncate">…{c.before.slice(-40).trimEnd()} <b className="text-teton-ui-gray">[{n}]</b> {c.after.slice(0, 40).trimStart()}…</p>}
      {c.decision && <p className={`mt-1.5 text-[11.5px] font-semibold ${c.decision === 'accepted' ? 'text-[#1F6B3A]' : 'text-[#B4442C]'}`}>{c.decision === 'accepted' ? '✓ Accepted' : '✕ Rejected'}{c.decidedBy ? ` · ${c.decidedBy}` : ''}</p>}
      {canDecide && (
        <div className="mt-2 flex flex-wrap gap-1.5" onClick={(e) => e.stopPropagation()}>
          <button type="button" disabled={busy} onClick={() => void act({ action: 'decide', changeId: c.id, decision: c.decision === 'accepted' ? null : 'accepted' })} className={`h-7 px-2.5 rounded-lg text-[12px] font-semibold border ${c.decision === 'accepted' ? 'bg-[#1F6B3A] border-[#1F6B3A] text-white' : 'border-[#CFE8D7] text-[#1F6B3A] hover:bg-[#E3F4E8]'}`}>Accept</button>
          <button type="button" disabled={busy} onClick={() => void act({ action: 'decide', changeId: c.id, decision: c.decision === 'rejected' ? null : 'rejected' })} className={`h-7 px-2.5 rounded-lg text-[12px] font-semibold border ${c.decision === 'rejected' ? 'bg-[#B4442C] border-[#B4442C] text-white' : 'border-[#F2C5B8] text-[#B4442C] hover:bg-[#FDEDE8]'}`}>Reject</button>
          {canNote && <button type="button" onClick={() => setNoting((x) => !x)} className="h-7 px-2.5 rounded-lg text-[12px] font-semibold border border-[#E7E2D9] hover:bg-[#FBFAF7]">Note{notes.length ? ` (${notes.length})` : ''}</button>}
          {onGoTo && !bare && <button type="button" onClick={onGoTo} className="ml-auto h-7 px-2.5 rounded-lg text-[12px] font-semibold border border-[#BCD4F5] bg-[#EAF2FD] text-[#1E5BB0] hover:bg-[#DCE9FB]">↓ Go to</button>}
        </div>
      )}
      {!canDecide && onGoTo && !bare && (
        <div className="mt-2 flex" onClick={(e) => e.stopPropagation()}>
          {onGoTo && !bare && <button type="button" onClick={onGoTo} className="ml-auto h-7 px-2.5 rounded-lg text-[12px] font-semibold border border-[#BCD4F5] bg-[#EAF2FD] text-[#1E5BB0] hover:bg-[#DCE9FB]">↓ Go to</button>}
        </div>
      )}
      {(notes.length > 0 || noting || (!canDecide && canNote)) && (
        <div onClick={(e) => e.stopPropagation()}>
          <Collapse open={notes.length > 0 || noting || (!canDecide && selected)}>
            <NotesBox notes={notes} changeId={c.id} canReply={canReply} canNote={canNote} act={act} busy={busy} compact />
          </Collapse>
        </div>
      )}
    </div>
  );
}

function NotesBox({ notes, roundId, changeId, canReply, canNote, act, busy, compact = false, label, video }: { notes: NoteView[]; roundId?: number; changeId?: number; canReply: boolean; canNote: boolean; act: (b: Record<string, unknown>) => Promise<boolean>; busy: boolean; compact?: boolean; label?: string; /** A round's walkthrough (or 🎥 / 🎙 to record one). */ video?: React.ReactNode }) {
  const [body, setBody] = useState('');
  const [vis, setVis] = useState<'internal' | 'shared'>('internal');
  if (!canNote && !notes.length) return null;
  return (
    <div className={compact ? 'mt-2 space-y-1.5' : 'rounded-xl bg-white border border-[#E7E2D9] px-3 py-2.5 space-y-1.5'}>
      {label && <p className="text-[10.5px] font-extrabold uppercase tracking-[.8px] text-teton-ui-gray">{label}</p>}
      {video}
      {notes.map((n) => (
        <div key={n.id} className={`rounded-lg px-2.5 py-1.5 text-[12px] ${n.visibility === 'internal' ? 'bg-[#FFF3D6] text-[#5E3E00]' : n.team ? 'bg-[#E8F1FD] text-[#163F78]' : 'bg-[#F0EBFB] text-[#3B2873]'}`}>
          <span className="flex items-center gap-1.5 text-[10.5px] font-bold">
            {n.author}
            <span className="font-semibold opacity-75">{n.visibility === 'internal' ? '🔒 Teton only' : n.team ? 'Shared with the prospect' : 'Prospect'}</span>
            <span className="ml-auto font-normal opacity-60">{ago(n.createdAt)}</span>
          </span>
          <p className="whitespace-pre-wrap">{n.body}</p>
        </div>
      ))}
      {canNote && (
        <div className="space-y-1.5">
          <textarea value={body} onChange={(e) => setBody(e.target.value)} placeholder={vis === 'internal' ? 'A note for Teton only' : 'A reply the prospect sees'} maxLength={2000} className="input-field min-h-[2.5rem] text-[12.5px] py-1.5 resize-y" aria-label="Note" />
          <div className="flex items-center gap-1.5">
            {canReply && (
              <SegGroup thumbClass="bg-teton-ink" className="inline-flex rounded-lg bg-[#F1EEE8] p-0.5 gap-0.5" label="Who sees it">
                {(['internal', 'shared'] as const).map((x) => (
                  <button key={x} type="button" role="radio" aria-checked={vis === x} onClick={() => setVis(x)} className={`h-6 px-2 rounded-md text-[11px] font-semibold transition-colors duration-200 ${vis === x ? 'text-white' : 'text-teton-ui-gray'}`}>{x === 'internal' ? '🔒 Teton only' : 'Prospect sees'}</button>
                ))}
              </SegGroup>
            )}
            <span className="flex-1" />
            <button type="button" disabled={!body.trim() || busy} className="btn-primary py-1 px-2.5 text-[12px]" onClick={async () => (await act({ action: 'note', roundId, changeId, visibility: canReply ? vis : 'internal', body })) && setBody('')}>Add</button>
          </div>
        </div>
      )}
    </div>
  );
}

function FinishBox({ st, quoteId, confirm, setConfirm, act, busy }: { st: State; quoteId: number; confirm: boolean; setConfirm: (b: boolean) => void; act: (b: Record<string, unknown>) => Promise<boolean>; busy: boolean }) {
  const { view: v, caps, blockers } = st;
  const name = v.doc ? shortName(v.doc) : 'agreement';
  const asksVersion = v.doc?.kind === 'order_form';
  const finalHref = `/api/quotes/${quoteId}/agreement-doc/file?final=1${v.doc ? `&doc=${v.doc.id}` : ''}`;
  if (v.status === 'signed') return <Box tone="green" title={`Signed · ${ago(v.signedAt ?? '')}`} body="The deal is marked won."><a className="btn-secondary text-sm" href={finalHref}>⤓ Final .docx</a></Box>;
  if (v.status === 'final')
    return (
      <Box tone="green" title={`${v.doc?.name ?? 'Agreement'} is final`} body="The clean Word file is ready. This document is read-only for the prospect.">
        <a className="btn-secondary text-sm" href={finalHref}>⤓ Final .docx</a>
        {v.doc && <FinalPdfRow quoteId={quoteId} docId={v.doc.id} docName={name} canEdit={caps.finish || caps.sign} act={act} />}
        {caps.finish && <button type="button" disabled={busy} className="btn-ghost text-sm" onClick={() => window.confirm(`Reopen the ${name}? Its final file is set aside.`) && void act({ action: 'reopen' })}>Reopen</button>}
      </Box>
    );
  return (
    <div className="mt-6 rounded-xl bg-white border border-[#E7E2D9] px-4 py-3.5">
      <p className="text-[13.5px] font-semibold">Mark the {name} final</p>
      <ul className="mt-1.5 space-y-1 text-[12.5px]">
        {blockers.length ? blockers.map((b) => <li key={b} className="text-[#8A5A00]">• {b}</li>) : <li className="text-[#1F6B3A]">✓ Nothing open, and the prospect has the latest terms.</li>}
      </ul>
      {asksVersion && (
        <label className="mt-2.5 flex items-start gap-2 text-[12.5px] cursor-pointer">
          <input type="checkbox" checked={confirm} onChange={(e) => setConfirm(e.target.checked)} className="mt-0.5" />
          <span>The deal’s active version matches the agreed price, term, pilot and rooms (update the deal first if not).</span>
        </label>
      )}
      <button type="button" disabled={!!blockers.length || (asksVersion && !confirm) || busy} className="btn-primary text-sm mt-2.5 disabled:opacity-40" onClick={() => void act({ action: 'final', versionMatches: asksVersion ? true : undefined })}>Mark final</button>
      <p className="mt-1.5 text-[11.5px] text-teton-ui-gray">Makes a clean Word file (every change applied, comments removed) and locks this document for the prospect.</p>
    </div>
  );
}

/** Deal-wide: each needed document's state, Mark signed (waits for all of them), and every final in one zip. */
function SignBox({ st, quoteId, act, busy, pick, onStartOver }: { st: State; quoteId: number; act: (b: Record<string, unknown>) => Promise<boolean>; busy: boolean; pick: (id: number) => void; onStartOver?: () => void }) {
  const { view: v, caps } = st;
  const needed = v.documents.filter((d) => !d.skipped);
  const anyFinal = needed.some((d) => d.status === 'final' || d.status === 'signed');
  const signed = v.signBlockers.length === 1 && /already signed/.test(v.signBlockers[0]);
  if (needed.length < 2 && !signed && !caps.finish && !caps.review) return null;
  return (
    <div className={`mt-4 rounded-xl border px-4 py-3.5 ${signed ? 'bg-[#F4FBF6] border-[#CFE8D7]' : 'bg-white border-[#E7E2D9]'}`}>
      <p className="text-[10.5px] font-extrabold uppercase tracking-[1px] text-teton-ui-gray">The whole agreement</p>
      <ul className="mt-1.5 divide-y divide-[#F1EEE7]">
        {needed.map((d) => {
          const s = docState(d, 'team');
          return (
            <li key={d.id} className="flex flex-wrap items-center gap-2 py-1.5 text-[12.5px]">
              <button type="button" onClick={() => pick(d.id)} className="font-semibold hover:underline text-left">{d.name}</button>
              <span className={`text-[11.5px] ${s.tone === 'done' ? 'text-[#1F6B3A]' : 'text-teton-ui-gray'}`}>{s.label}</span>
              <span className="flex-1" />
              {(d.status === 'final' || d.status === 'signed') && <a className="text-[12px] font-semibold text-teton-dark-gray hover:underline min-h-[32px] inline-flex items-center" href={`/api/quotes/${quoteId}/agreement-doc/file?final=1&doc=${d.id}`}>⤓ Final</a>}
            </li>
          );
        })}
      </ul>
      <AgreementNoteControls canRecord={caps.review} />
      <div className="mt-2.5 flex flex-wrap items-center gap-2">
        {!signed && caps.finish && (
          <button type="button" disabled={busy || v.signBlockers.length > 0} className="btn-primary text-sm disabled:opacity-40" onClick={() => window.confirm('Mark the agreement signed? The deal is marked won.') && void act({ action: 'signed' })}>Mark signed (deal → Won)</button>
        )}
        {anyFinal && needed.length > 1 && <a className="btn-secondary text-sm" href={`/api/quotes/${quoteId}/agreement-doc/file?zip=1`}>⤓ All finals (.zip)</a>}
        {!signed && caps.finish && onStartOver && <button type="button" disabled={busy} className="btn-ghost text-sm" onClick={onStartOver}>↻ Start the agreement over…</button>}
        {signed && <span className="text-[12.5px] font-semibold text-[#1F6B3A]">✓ Signed · {ago(v.signedAt ?? '')}</span>}
      </div>
      {!signed && caps.finish && v.signBlockers.length > 0 && <p className="mt-1.5 text-[11.5px] text-teton-ui-gray">{v.signBlockers[0]}</p>}
    </div>
  );
}

function Skipped({ doc, can, act, busy }: { doc: DocMeta; can: boolean; act: (b: Record<string, unknown>) => Promise<boolean>; busy: boolean }) {
  return (
    <div className="max-w-md mx-auto mt-10 text-center">
      <p className="text-[16px] font-semibold">{doc.name}: not needed for this deal</p>
      <p className="mt-1 text-[13px] text-teton-ui-gray">{doc.skipNote ? `“${doc.skipNote}”. ` : ''}Hidden from the prospect, and signing doesn’t wait for it.</p>
      {can && <button type="button" disabled={busy} className="btn-secondary mt-4" onClick={() => void act({ action: 'skipDocument', docId: doc.id, skip: false })}>Mark it needed again</button>}
    </div>
  );
}

/** "⋯ Document": rename, not needed for this deal (with a note), remove (only before its first round is sent). */
/** Steps that happened by email: the prospect's redlines or acceptance (while it's with them), or Teton's round sent directly. */
function EmailMenu({ withProspect, round, onPick }: { withProspect: boolean; round: number | null; onPick: (k: OutsideKind) => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const off = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener('mousedown', off);
    return () => document.removeEventListener('mousedown', off);
  }, [open]);
  const item = 'w-full text-left px-3 py-2 min-h-[40px] rounded-lg hover:bg-[#F7F4EE]';
  const pick = (k: OutsideKind) => (setOpen(false), onPick(k));
  if (!withProspect) {
    return <button type="button" onClick={() => onPick('sent')} className="min-h-[36px] px-3 rounded-lg border border-[#E7E2D9] bg-white text-[12.5px] font-semibold hover:bg-[#FBFAF7]" title="Teton’s round went to the prospect by email, outside the app">✉ Sent by email…</button>;
  }
  return (
    <div ref={ref} className="relative">
      <button type="button" aria-expanded={open} aria-haspopup="menu" onClick={() => setOpen((x) => !x)} className="min-h-[36px] px-3 rounded-lg border border-[#E7E2D9] bg-white text-[12.5px] font-semibold hover:bg-[#FBFAF7]">✉ Received by email <span aria-hidden="true" className={`inline-block transition-transform duration-200 motion-reduce:transition-none ${open ? 'rotate-180' : ''}`}>▾</span></button>
      <div role="menu" className={`absolute right-0 top-full mt-1 z-10 w-[min(18rem,calc(100vw-2rem))] rounded-xl border border-[#E7E2D9] bg-white p-1 shadow-lg text-[12.5px] origin-top-right transition-all duration-200 motion-reduce:transition-none ${open ? 'opacity-100 scale-100' : 'opacity-0 scale-95 pointer-events-none'}`}>
        <button role="menuitem" type="button" className={item} onClick={() => pick('received')}>
          Log their redlines…
          <small className="block text-[11px] text-teton-ui-gray">They sent back a marked-up Word file</small>
        </button>
        <button role="menuitem" type="button" className={item} onClick={() => pick('accepted')}>
          Log their acceptance…
          <small className="block text-[11px] text-teton-ui-gray">They accepted {round ? `round ${round}` : 'Teton’s round'} as it is, by email</small>
        </button>
      </div>
    </div>
  );
}

function DocMenu({ doc, count, neededCount, act, busy, canUpload, canStartOver, onStartOver }: { doc: DocMeta; count: number; neededCount: number; act: (b: Record<string, unknown>) => Promise<boolean>; busy: boolean; canUpload: boolean; canStartOver: boolean; onStartOver: () => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const off = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener('mousedown', off);
    return () => document.removeEventListener('mousedown', off);
  }, [open]);
  const item = 'w-full text-left px-3 py-2 min-h-[40px] rounded-lg hover:bg-[#F7F4EE] disabled:opacity-40 disabled:hover:bg-transparent';
  return (
    <div ref={ref} className="relative">
      <button type="button" aria-expanded={open} aria-haspopup="menu" onClick={() => setOpen((x) => !x)} className="min-h-[36px] px-3 rounded-lg border border-[#E7E2D9] bg-white text-[12.5px] font-semibold hover:bg-[#FBFAF7]">⋯ Document</button>
      <div role="menu" className={`absolute right-0 top-full mt-1 z-10 w-[min(18rem,calc(100vw-2rem))] rounded-xl border border-[#E7E2D9] bg-white p-1 shadow-lg text-[12.5px] origin-top-right transition-all duration-200 motion-reduce:transition-none ${open ? 'opacity-100 scale-100' : 'opacity-0 scale-95 pointer-events-none'}`}>
        {canStartOver && (
          <button role="menuitem" type="button" disabled={busy || !doc.started} className={item} onClick={() => { setOpen(false); onStartOver(); }}>
            ↻ Start over…
            <small className="block text-[11px] text-teton-ui-gray">{doc.started ? 'Keep this negotiation as a previous version and begin again at round 1.' : 'Once it’s been sent: there’s nothing to start over yet.'}</small>
          </button>
        )}
        <button role="menuitem" type="button" disabled={busy || !canUpload} className={item} onClick={() => { setOpen(false); const n = window.prompt('Name shown to everyone', doc.name); if (n && n.trim() && n.trim() !== doc.name) void act({ action: 'renameDocument', docId: doc.id, name: n }); }}>✎ Rename…</button>
        {doc.skipped ? (
          <button role="menuitem" type="button" disabled={busy || !canUpload} className={item} onClick={() => { setOpen(false); void act({ action: 'skipDocument', docId: doc.id, skip: false }); }}>↺ Needed for this deal</button>
        ) : (
          <button role="menuitem" type="button" disabled={busy || neededCount <= 1 || !canUpload} className={item} onClick={() => { setOpen(false); const note = window.prompt(`Mark the ${doc.name} not needed? Add a note (optional), e.g. “MSA signed 3/2025, on file”.`, ''); if (note !== null) void act({ action: 'skipDocument', docId: doc.id, skip: true, note }); }}>
            ⊘ Not needed for this deal
            <small className="block text-[11px] text-teton-ui-gray">Hidden from the prospect; doesn’t block signing.</small>
          </button>
        )}
        <button role="menuitem" type="button" disabled={busy || doc.started || count <= 1 || !canUpload} className={`${item} text-[#B4442C]`} onClick={() => { setOpen(false); if (window.confirm(`Remove the ${doc.name}? Any unsent round goes with it.`)) void act({ action: 'removeDocument', docId: doc.id }); }}>
          🗑 Remove document
          <small className="block text-[11px] text-teton-ui-gray">{doc.started ? 'It’s been sent: mark it not needed instead.' : 'Only before its first round is sent.'}</small>
        </button>
      </div>
    </div>
  );
}

/**
 * Start over: one document, or every document still needed. Each one's negotiation so far is kept as a previous
 * version (read-only; shown to the prospect unless unticked); anything unsent is dropped; it starts again at round 1
 * with Teton's draft (upload it now for a single document, or later). Deal owner and RevOps.
 */
function StartOverDialog({ scope: initial, doc, docs, act, upload, onClose }: { scope: 'doc' | 'all'; doc: DocMeta | null; docs: DocMeta[]; act: (b: Record<string, unknown>) => Promise<boolean>; upload: (f: File, doc?: number | null) => Promise<void>; onClose: () => void }) {
  const [scope, setScope] = useState<'doc' | 'all'>(doc?.started ? initial : 'all');
  const [reason, setReason] = useState('');
  const [prospectSees, setProspectSees] = useState(true);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const close = () => {
    setLeaving(true);
    setTimeout(onClose, 180);
  };
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && !busy && (e.stopPropagation(), close());
    window.addEventListener('keydown', k, true);
    return () => window.removeEventListener('keydown', k, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [busy]);
  const started = docs.filter((d) => d.started);
  const name = doc ? doc.name : 'document';
  const go = async () => {
    setBusy(true);
    const ok = await act({ action: 'startOver', ...(scope === 'all' ? { all: true } : { docId: doc?.id }), reason, prospectSees });
    if (ok && file && scope === 'doc') await upload(file, doc?.id ?? null);
    setBusy(false);
    if (ok) close();
  };
  return (
    <div className="fixed inset-0 z-[90] grid place-items-center bg-black/30 p-4" onMouseDown={(e) => e.target === e.currentTarget && !busy && close()}>
      <div role="dialog" aria-modal="true" aria-label="Start over" className={`w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-2xl bg-white p-5 shadow-xl ${leaving ? 'drawer-out' : 'drawer-in'}`}>
        <p className="text-[17px] font-semibold">{scope === 'all' ? 'Start the agreement over' : `Start the ${name} over`}</p>
        <p className="mt-1 text-[12.5px] text-teton-ui-gray">The negotiation so far is kept as a previous version (read-only), and {scope === 'all' ? 'each document' : 'it'} starts again at round 1 with Teton’s new draft. People and access stay as they are.</p>
        {started.length > 1 && doc?.started && (
          <SegGroup thumbClass="bg-teton-ink" className="mt-3 flex rounded-lg bg-[#F1EEE8] p-0.5 gap-0.5" label="What to start over">
            {([['doc', `Just the ${shortName(doc)}`], ['all', `All ${started.length} documents`]] as const).map(([k, l]) => (
              <button key={k} type="button" role="radio" aria-checked={scope === k} onClick={() => setScope(k)} className={`flex-1 min-h-[36px] px-2.5 rounded-md text-[12.5px] font-semibold transition-colors duration-200 motion-reduce:transition-none ${scope === k ? 'text-white' : 'text-teton-ui-gray'}`}>{l}</button>
            ))}
          </SegGroup>
        )}
        {scope === 'all' && <p className="mt-2 text-[12px] text-teton-dark-gray">Starts over: {started.map((d) => d.name).join(', ') || 'nothing has been sent yet'}.</p>}
        <label className="mt-3 block text-[11.5px] font-semibold text-teton-dark-gray">Why are you starting over? <span className="text-[#B4442C]">*</span>
          <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} placeholder="e.g. ABC wants to use their own MSA template" className="input-field mt-1 font-normal text-[13px]" autoFocus />
          <small className="block mt-0.5 font-normal text-[11px] text-teton-ui-gray">Recorded in activity{prospectSees ? ', and the prospect sees it' : ''}.</small>
        </label>
        <Collapse open={scope === 'doc'}>
          <label className="mt-3 flex items-center gap-2 rounded-xl border-[1.5px] border-dashed border-[#CFC8BC] px-3 py-2.5 text-[12.5px] cursor-pointer hover:bg-[#FBFAF7]">
            <input type="file" accept=".docx" className="sr-only" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
            <span className="font-semibold">⤒ {file ? file.name : `Upload the new ${name} (.docx)`}</span>
            {!file && <span className="text-teton-ui-gray">optional now</span>}
          </label>
        </Collapse>
        <label className="mt-3 flex items-start gap-2 text-[12.5px] cursor-pointer">
          <input type="checkbox" checked={prospectSees} onChange={(e) => setProspectSees(e.target.checked)} className="mt-0.5 accent-[#14191F]" />
          <span>Let the prospect see the previous version<small className="block text-[11.5px] text-teton-ui-gray">Read-only, under Previous versions on their Agreement tab. Untick to keep it Teton-only.</small></span>
        </label>
        <p className="mt-3 rounded-lg bg-[#FFF3D6] px-3 py-2 text-[12px] text-[#5E3E00]">Anything unsent is dropped: Teton’s round waiting to be sent, and any draft or review on the prospect’s side. A final file stays with the previous version.</p>
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" className="btn-ghost" disabled={busy} onClick={close}>Cancel</button>
          <button type="button" disabled={busy || !reason.trim() || (scope === 'all' ? !started.length : !doc?.started)} onClick={() => void go()} className="inline-flex items-center rounded-lg bg-[#B4442C] px-4 py-2 text-[13px] font-semibold text-white hover:bg-[#9C3A25] disabled:opacity-40">{busy ? <span className="inline-flex items-center gap-2"><Spinner light />{file && scope === 'doc' ? 'Starting over and uploading…' : 'Starting over…'}</span> : '↻ Start over'}</button>
        </div>
      </div>
    </div>
  );
}

const ADD_KINDS: Array<[string, string]> = [['baa', 'BAA'], ['pilot_addendum', 'Pilot addendum'], ['sow', 'SOW'], ['other', 'Other…']];

function AddDocument({ onClose, act, upload, busy }: { onClose: () => void; act: (b: Record<string, unknown>) => Promise<boolean>; upload: (f: File, doc?: number | null) => Promise<void>; busy: boolean }) {
  const [kind, setKind] = useState('baa');
  const [name, setName] = useState('Business Associate Agreement');
  const [file, setFile] = useState<File | null>(null);
  const [working, setWorking] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const close = () => {
    setLeaving(true);
    setTimeout(onClose, 180);
  };
  const DEF: Record<string, string> = { baa: 'Business Associate Agreement', pilot_addendum: 'Pilot Addendum', sow: 'Statement of Work', other: '' };
  return (
    <div className="fixed inset-0 z-[90] grid place-items-center bg-black/30 p-4" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div role="dialog" aria-modal="true" aria-label="Add a document" className={`w-full max-w-md rounded-2xl bg-white p-5 shadow-xl ${leaving ? 'drawer-out' : 'drawer-in'}`}>
        <p className="text-[16px] font-semibold">Add a document</p>
        <p className="text-[12.5px] text-teton-ui-gray">It gets its own rounds and is marked final on its own. The deal can’t be signed until it’s final too.</p>
        <p className="mt-3 text-[11px] font-extrabold uppercase tracking-[.8px] text-teton-ui-gray">Type</p>
        <SegGroup thumbClass="bg-teton-ink" className="mt-1 flex flex-wrap rounded-lg bg-[#F1EEE8] p-0.5 gap-0.5" label="Type">
          {ADD_KINDS.map(([k, l]) => (
            <button key={k} type="button" role="radio" aria-checked={kind === k} onClick={() => { setKind(k); setName(DEF[k]); }} className={`min-h-[34px] px-2.5 rounded-md text-[12.5px] font-semibold transition-colors duration-200 ${kind === k ? 'text-white' : 'text-teton-ui-gray'}`}>{l}</button>
          ))}
        </SegGroup>
        <label className="mt-3 block text-[11px] font-extrabold uppercase tracking-[.8px] text-teton-ui-gray">Name shown to everyone
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} className="input-field mt-1 normal-case tracking-normal font-normal text-[13.5px]" autoFocus />
        </label>
        <p className="mt-3 text-[11px] font-extrabold uppercase tracking-[.8px] text-teton-ui-gray">First round (optional)</p>
        <label className="mt-1 flex items-center gap-2 rounded-xl border-[1.5px] border-dashed border-[#CFC8BC] px-3 py-2.5 text-[12.5px] cursor-pointer hover:bg-[#FBFAF7]">
          <input type="file" accept=".docx" className="sr-only" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          <span className="font-semibold">⤒ {file ? file.name : 'Upload Teton’s draft (.docx)'}</span>
          {!file && <span className="text-teton-ui-gray">or add it empty and upload later</span>}
        </label>
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" className="btn-ghost" onClick={close}>Cancel</button>
          <button
            type="button"
            className="btn-primary inline-flex items-center gap-2"
            disabled={busy || working || !name.trim()}
            onClick={async () => {
              setWorking(true);
              try {
                if (!(await act({ action: 'addDocument', name, kind, docId: null }))) return;
                if (file) await upload(file);
                close();
              } finally {
                setWorking(false);
              }
            }}
          >
            {working ? <><Spinner light />{file ? 'Uploading…' : 'Adding…'}</> : 'Add document'}
          </button>
        </div>
      </div>
    </div>
  );
}

const Box = ({ tone, title, body, children }: { tone: 'green'; title: string; body: string; children: React.ReactNode }) => (
  <div className={`mt-6 rounded-xl border px-4 py-3.5 ${tone === 'green' ? 'bg-[#F4FBF6] border-[#CFE8D7]' : ''}`}>
    <p className="text-[13.5px] font-semibold text-[#1F6B3A]">✓ {title}</p>
    <p className="text-[12.5px] text-teton-dark-gray">{body}</p>
    <div className="mt-2.5 flex flex-wrap gap-2">{children}</div>
  </div>
);

function Compare({ rounds }: { rounds: RoundView[] }) {
  const [a, setA] = useState(rounds[rounds.length - 2]?.id ?? rounds[0].id);
  const [b, setB] = useState(rounds[rounds.length - 1].id);
  const ra = rounds.find((r) => r.id === a)!;
  const rb = rounds.find((r) => r.id === b)!;
  const rows = useMemo(() => compareRounds(acceptedTextOf(ra.doc.paragraphs), acceptedTextOf(rb.doc.paragraphs)), [ra, rb]);
  const [onlyChanges, setOnly] = useState(true);
  const pick = (val: number, set: (n: number) => void, label: string) => (
    <select aria-label={label} className="input-field py-1 text-[13px] w-auto" value={val} onChange={(e) => set(Number(e.target.value))}>
      {rounds.map((r) => <option key={r.id} value={r.id}>Round {r.no} · {r.side === 'teton' ? 'Teton' : 'Prospect'}</option>)}
    </select>
  );
  const shown = onlyChanges ? rows.filter((r) => r.changed) : rows;
  return (
    <div className="max-w-[1180px] mx-auto">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-[18px] font-semibold mr-2">Compare rounds</h2>
        {pick(a, setA, 'First round')}
        <span className="text-teton-ui-gray">→</span>
        {pick(b, setB, 'Second round')}
        <span className="flex-1" />
        <SegGroup thumbClass="bg-teton-ink" className="inline-flex rounded-lg bg-[#F1EEE8] p-0.5 gap-0.5" label="Show">
          {([[true, 'Changes only'], [false, 'Everything']] as const).map(([k, l]) => (
            <button key={l} type="button" role="radio" aria-checked={onlyChanges === k} onClick={() => setOnly(k)} className={`h-7 px-2.5 rounded-md text-[12px] font-semibold transition-colors duration-200 ${onlyChanges === k ? 'text-white' : 'text-teton-ui-gray'}`}>{l}</button>
          ))}
        </SegGroup>
      </div>
      <p className="mt-1 text-[12px] text-teton-ui-gray">Each round as it reads with its changes accepted.</p>
      <div className="mt-3 rounded-xl bg-white border border-[#E7E2D9] overflow-hidden">
        {shown.length === 0 && <p className="px-4 py-6 text-center text-[13px] text-teton-ui-gray">No differences.</p>}
        {shown.map((r, i) => (
          <div key={i} className="grid sm:grid-cols-2 border-t border-[#F1EEE7] first:border-t-0 text-[13.5px] leading-[1.65]" style={{ fontFamily: "'Source Serif 4', Georgia, serif" }}>
            <div className={`px-4 py-2.5 ${r.changed ? 'bg-[#FFFBF4]' : ''}`}>{r.left.map((s, j) => (s.del ? <del key={j} className="bg-[#FBE6E1] text-[#B4442C]">{s.text}</del> : <span key={j}>{s.text}</span>))}</div>
            <div className={`px-4 py-2.5 sm:border-l border-[#F1EEE7] ${r.changed ? 'bg-[#F7FCF8]' : ''}`}>{r.right.map((s, j) => (s.ins ? <ins key={j} className="bg-[#E3F4E8] text-[#1F6B3A] no-underline">{s.text}</ins> : <span key={j}>{s.text}</span>))}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

function People({ st, act, busy }: { st: State; act: (b: Record<string, unknown>) => Promise<boolean>; busy: boolean }) {
  const { view: v, caps } = st;
  const [email, setEmail] = useState('');
  const can = caps.people;
  const setting = (k: keyof Settings, label: string, sub: string) => (
    <label className="flex items-start gap-3 py-2 border-t border-[#F1EEE7] first:border-t-0 cursor-pointer">
      <span className="flex-1 text-[13px]">{label}<small className="block text-[11.5px] text-teton-ui-gray">{sub}</small></span>
      <Switch on={v.settings[k]} disabled={!can || busy} onChange={(on) => void act({ action: 'settings', settings: { [k]: on } })} label={label} />
    </label>
  );
  return (
    <div className="max-w-3xl mx-auto space-y-4">
      <div>
        <h2 className="text-[18px] font-semibold">People and access</h2>
        <p className="text-[12.5px] text-teton-ui-gray">Who on the prospect’s side can see and work on the agreement, and which other tabs of the shared link they see. Signatories (from Deal details) are always lead reviewers.</p>
      </div>
      {!st.shared && <p className="rounded-lg bg-[#FFF3D6] px-3 py-2 text-[12.5px] text-[#5E3E00]">The proposal isn’t shared yet: share it first, so people can open the Agreement tab.</p>}
      <div className="rounded-xl bg-white border border-[#E7E2D9] overflow-x-auto">
        <table className="w-full text-[12.5px] min-w-[620px]">
          <thead>
            <tr className="text-left text-[10px] uppercase tracking-[.8px] text-teton-ui-gray">
              <th className="px-3 py-2 font-extrabold">Person</th>
              <th className="px-2 py-2 font-extrabold text-center">Proposal</th>
              <th className="px-2 py-2 font-extrabold text-center">Deal room</th>
              <th className="px-2 py-2 font-extrabold">Agreement</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {v.people.map((p) => (
              <PersonRow key={p.email} p={p} can={can} busy={busy} act={act} />
            ))}
          </tbody>
        </table>
      </div>
      {can && (
        <form
          className="flex flex-wrap gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            if (await act({ action: 'person', email, level: 'view' })) setEmail('');
          }}
        >
          <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="someone@prospect.com" className="input-field flex-1 min-w-[200px]" aria-label="Email to give agreement access" />
          <button type="submit" disabled={busy} className="btn-secondary">Give agreement access</button>
        </form>
      )}
      {can && <p className="text-[11.5px] text-teton-ui-gray -mt-2">People also need to be on the shared link to sign in: add them in the Share dialog.</p>}
      <ul className="grid gap-1.5 sm:grid-cols-2 text-[12px] text-teton-dark-gray">
        <li className="rounded-lg bg-white border border-[#E7E2D9] px-3 py-2"><b>View · Comment</b> read the documents (and comment on changes).</li>
        <li className="rounded-lg bg-white border border-[#E7E2D9] px-3 py-2"><b>Upload</b> uploads redlined files and sends them to Teton, or to a lead reviewer first.</li>
        <li className="rounded-lg bg-white border border-[#E7E2D9] px-3 py-2 sm:col-span-2"><b>Lead reviewer</b> also reviews what uploaders send them, and accepts Teton’s documents. Signatories always are.</li>
      </ul>
      <div className="rounded-xl bg-white border border-[#E7E2D9] px-3.5 py-1.5">
        {setting('signatoryCanInvite', 'Signatory can invite reviewers', 'You’re notified and can remove anyone')}
        {setting('inviteesSeeProposal', 'People they invite see the proposal', 'Off: the Agreement tab only')}
        {setting('inviteesSeeResources', 'People they invite see the deal room', 'Off: the Agreement tab only')}
        {setting('signatoryCanGiveTabs', 'The signatory can give them the proposal and deal room', 'When inviting someone')}
      </div>
    </div>
  );
}

function PersonRow({ p, can, busy, act }: { p: PersonView; can: boolean; busy: boolean; act: (b: Record<string, unknown>) => Promise<boolean> }) {
  return (
    <tr className="border-t border-[#F1EEE7]">
      <td className="px-3 py-2">
        <b className="block font-semibold">{p.name || p.email}{p.signatory && <span className="ml-1.5 rounded-full bg-[#F0EBFB] px-1.5 py-px text-[10px] font-bold text-[#5B3FA8]">Signatory</span>}</b>
        <small className="text-teton-ui-gray">{[p.name ? p.email : null, p.organization, p.invitedBy ? `invited by ${p.invitedBy}` : null, p.onLink ? null : 'not on the link'].filter(Boolean).join(' · ')}</small>
      </td>
      <td className="px-2 py-2 text-center"><Switch on={p.showProposal} disabled={!can || busy} onChange={(on) => void act({ action: 'person', email: p.email, showProposal: on })} label={`Proposal for ${p.email}`} /></td>
      <td className="px-2 py-2 text-center"><Switch on={p.showResources} disabled={!can || busy} onChange={(on) => void act({ action: 'person', email: p.email, showResources: on })} label={`Deal room for ${p.email}`} /></td>
      <td className="px-2 py-2">
        <select aria-label={`Agreement access for ${p.email}`} disabled={!can || busy || p.signatory} className="input-field py-1 text-[12.5px]" value={p.level} onChange={(e) => void act({ action: 'person', email: p.email, level: e.target.value })}>
          {(['none', 'view', 'comment', 'redline', 'lead'] as Level[]).map((l) => <option key={l} value={l}>{LEVEL_LABEL[l]}</option>)}
        </select>
      </td>
      <td className="px-2 py-2 text-right">{can && !p.signatory && (p.invitedBy || p.level !== 'none') && <button type="button" disabled={busy} className="text-[12px] text-[#B4442C] hover:underline" onClick={() => window.confirm(`Remove ${p.email}’s agreement access?`) && void act({ action: 'removePerson', email: p.email })}>Remove</button>}</td>
    </tr>
  );
}

function Switch({ on, disabled, onChange, label }: { on: boolean; disabled?: boolean; onChange: (on: boolean) => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={() => onChange(!on)} className={`relative inline-block w-9 h-5 rounded-full transition-colors duration-200 motion-reduce:transition-none disabled:opacity-50 ${on ? 'bg-teton-ink' : 'bg-[#D5CFC5]'}`}>
      <span className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform duration-200 motion-reduce:transition-none ${on ? 'translate-x-4' : ''}`} />
    </button>
  );
}
