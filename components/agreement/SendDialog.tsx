'use client';

/**
 * Before Teton sends a round: who gets it. Everyone on the prospect's side with agreement access, ticked as on the
 * document's last send; untick someone to leave them out of this send (they keep their access). Add people with first
 * name, last name, title and email (all required) and what they can do; they join the shared link. An optional note
 * is shared with them on the round. With `docs`, several documents' waiting rounds go together (each its own round),
 * to the same people with the same note, and each person gets one email listing them all.
 */
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Collapse } from '@/components/form/fields';
import type { Level, PersonView } from '@/lib/data/agreementDocs';

interface Draft {
  first: string;
  last: string;
  title: string;
  email: string;
  level: Level;
}
const EMPTY: Draft = { first: '', last: '', title: '', email: '', level: 'comment' };
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const LEVEL: Record<Level, string> = { none: 'No access', view: 'View', comment: 'Comment', redline: 'Upload', lead: 'Lead reviewer' };
const initials = (s: string) => s.split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('');

export interface SendDoc {
  id: number;
  name: string;
  round: { no: number; fileName: string };
}
export function SendDialog({ quoteId, docId, docName, dealName, round, docs, canAddPeople, onClose, onSent, act }: { quoteId: number; docId: number | null; docName: string; dealName: string; round: { no: number; fileName: string }; docs?: SendDoc[]; canAddPeople: boolean; onClose: () => void; onSent?: (names: string[], people: number) => void; act: (b: Record<string, unknown>) => Promise<boolean> }) {
  const many = !!docs && docs.length > 1;
  const [chosen, setChosen] = useState<Set<number>>(() => new Set((docs ?? []).map((d) => d.id)));
  const [people, setPeople] = useState<PersonView[] | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [adds, setAdds] = useState<Draft[]>([]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [tried, setTried] = useState(false);
  const [note, setNote] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const close = () => {
    setLeaving(true);
    setTimeout(onClose, 180);
  };
  useEffect(() => {
    fetch(`/api/quotes/${quoteId}/agreement-doc?recipients=1${docId ? `&doc=${docId}` : ''}`, { cache: 'no-store' })
      .then((r) => r.json())
      .then((j: { people: PersonView[]; picked: string[] }) => {
        setPeople(j.people ?? []);
        setPicked(new Set(j.picked ?? []));
      })
      .catch(() => setErr('Couldn’t load the people on this agreement'));
  }, [quoteId, docId]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && !busy && (e.stopPropagation(), close());
    window.addEventListener('keydown', k, true);
    return () => window.removeEventListener('keydown', k, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [busy]);

  const known = new Set([...(people ?? []).map((p) => p.email), ...adds.map((a) => a.email)]);
  const problems = (d: Draft) => ({
    first: !d.first.trim() ? 'Add their first name' : '',
    last: !d.last.trim() ? 'Add their last name' : '',
    title: !d.title.trim() ? 'Add their title' : '',
    email: !d.email.trim() ? 'Add their email' : !EMAIL.test(d.email.trim()) ? 'That email doesn’t look right' : known.has(d.email.trim().toLowerCase()) ? 'Already on the list' : '',
  });
  const addDraft = () => {
    if (!draft) return;
    setTried(true);
    if (Object.values(problems(draft)).some(Boolean)) return;
    setAdds((a) => [...a, { ...draft, first: draft.first.trim(), last: draft.last.trim(), title: draft.title.trim(), email: draft.email.trim().toLowerCase() }]);
    setDraft(null);
    setTried(false);
  };
  const count = picked.size + adds.length;
  const left = (people ?? []).filter((p) => !picked.has(p.email));
  const send = async () => {
    if (draft && Object.values(draft).some((v) => typeof v === 'string' && v.trim())) {
      setErr('Finish adding the new recipient (or cancel it) first.');
      return;
    }
    setBusy(true);
    setErr(null);
    const ids = (docs ?? []).filter((d) => chosen.has(d.id)).map((d) => d.id);
    const ok = await act(many ? { action: 'sendAll', docIds: ids, to: [...picked], add: adds, note } : { action: 'send', to: [...picked], add: adds, note });
    setBusy(false);
    if (ok) {
      if (many) onSent?.((docs ?? []).filter((d) => chosen.has(d.id)).map((d) => d.name), count);
      close();
    }
  };
  const p = draft ? problems(draft) : null;
  const field = (k: 'first' | 'last' | 'title' | 'email', label: string, type = 'text') => (
    <label className="block text-[11.5px] font-semibold text-teton-dark-gray">
      {label} <span className="text-[#B4442C]">*</span>
      <input
        type={type}
        value={draft![k]}
        onChange={(e) => setDraft({ ...draft!, [k]: e.target.value })}
        className={`input-field mt-1 font-normal text-[13px] ${tried && p![k] ? 'border-[#B4442C] bg-[#FFF8F6]' : ''}`}
        aria-invalid={tried && !!p![k]}
        autoComplete="off"
      />
      {tried && p![k] && <span className="block mt-0.5 text-[11px] font-normal text-[#B4442C]">{p![k]}</span>}
    </label>
  );

  return createPortal(
    <div className="fixed inset-0 z-[95] grid place-items-center bg-black/40 sm:p-4" onMouseDown={(e) => e.target === e.currentTarget && !busy && close()}>
      <div role="dialog" aria-modal="true" aria-label={many ? `Send ${docs!.length} documents` : `Send the ${docName}`} className={`w-full h-full sm:h-auto sm:max-h-[92vh] sm:max-w-[600px] sm:rounded-2xl bg-white shadow-2xl flex flex-col overflow-hidden ${leaving ? 'drawer-out' : 'drawer-in'}`}>
        <div className="px-5 sm:px-6 pt-5 pb-2">
          <p className="text-[18px] font-semibold">{many ? `Send ${chosen.size} ${chosen.size === 1 ? 'document' : 'documents'} to ${dealName}` : `Send the ${docName} to ${dealName}`}</p>
          <p className="text-[13px] text-teton-ui-gray">{many ? 'Each goes as its own round, as if you’d sent them one by one. Everyone you pick gets one email listing them all.' : 'Check who gets it. They’ll see it on the Agreement tab of their link.'}</p>
        </div>
        <div className="flex-1 overflow-y-auto px-5 sm:px-6 pb-2">
          <p className="mt-3 mb-1.5 text-[10.5px] font-extrabold uppercase tracking-[1px] text-teton-ui-gray">{many ? 'Documents' : 'Sending'}</p>
          {many ? (
            <div className="rounded-xl border border-[#E7E2D9] divide-y divide-[#F1EEE7]">
              {docs!.map((d) => (
                <label key={d.id} className="flex items-center gap-3 px-3 py-2.5 cursor-pointer min-h-[52px]">
                  <input type="checkbox" className="w-4 h-4 accent-[#14191F]" checked={chosen.has(d.id)} onChange={(e) => setChosen((s) => { const n = new Set(s); if (e.target.checked) n.add(d.id); else n.delete(d.id); return n; })} />
                  <span className="flex-1 min-w-0">
                    <b className="block text-[13px] font-semibold truncate">{d.name}</b>
                    <small className="block text-[11.5px] text-teton-ui-gray truncate">Round {d.round.no} · {d.round.fileName}</small>
                  </span>
                </label>
              ))}
            </div>
          ) : (
            <div className="inline-flex flex-wrap items-baseline gap-x-2 rounded-xl border border-[#E7E2D9] px-3 py-2 text-[12.5px]">
              <b className="font-semibold">{docName}</b>
              <span className="text-teton-ui-gray break-all">Round {round.no} · {round.fileName}</span>
            </div>
          )}
          <p className="mt-4 mb-1.5 text-[10.5px] font-extrabold uppercase tracking-[1px] text-teton-ui-gray">Recipients</p>
          {!people ? (
            <p className="text-[12.5px] text-teton-ui-gray">Loading…</p>
          ) : (
            <div className="rounded-xl border border-[#E7E2D9] divide-y divide-[#F1EEE7]">
              {people.length === 0 && adds.length === 0 && <p className="px-3 py-3 text-[12.5px] text-teton-ui-gray">No one on the prospect’s side has agreement access yet. Add the signatory in Deal details, or add someone below.</p>}
              {people.map((x) => (
                <label key={x.email} className="flex items-center gap-3 px-3 py-2.5 cursor-pointer min-h-[52px]">
                  <input type="checkbox" className="w-4 h-4 accent-[#14191F]" checked={picked.has(x.email)} onChange={(e) => setPicked((s) => { const n = new Set(s); if (e.target.checked) n.add(x.email); else n.delete(x.email); return n; })} />
                  <span className="max-sm:hidden w-8 h-8 shrink-0 rounded-full bg-[#EEE9FB] text-[#5B3FA8] grid place-items-center text-[11px] font-bold">{initials(x.name || x.email)}</span>
                  <span className="flex-1 min-w-0">
                    <b className="block text-[13px] font-semibold truncate">{x.name || x.email}</b>
                    <small className="block text-[11.5px] text-teton-ui-gray truncate">{[x.title, x.email].filter(Boolean).join(' · ')}</small>
                  </span>
                  <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-bold ${x.signatory || x.level === 'lead' ? 'bg-[#F0EBFB] text-[#5B3FA8]' : x.level === 'view' ? 'bg-[#F1EEE8] text-teton-ui-gray' : 'bg-[#E8F1FD] text-[#1F5FB5]'}`}>{x.signatory ? 'Signatory · lead' : LEVEL[x.level]}</span>
                </label>
              ))}
              {adds.map((a, i) => (
                <div key={a.email} className="flex items-center gap-3 px-3 py-2.5 min-h-[52px] [animation:fadeIn_.2s_ease-out] motion-reduce:[animation:none]">
                  <input type="checkbox" className="w-4 h-4 accent-[#14191F]" checked readOnly aria-label={`Send to ${a.first} ${a.last}`} />
                  <span className="max-sm:hidden w-8 h-8 shrink-0 rounded-full bg-[#E3F4E8] text-[#1F6B3A] grid place-items-center text-[11px] font-bold">{initials(`${a.first} ${a.last}`)}</span>
                  <span className="flex-1 min-w-0">
                    <b className="block text-[13px] font-semibold truncate">{a.first} {a.last}</b>
                    <small className="block text-[11.5px] text-teton-ui-gray truncate">{a.title} · {a.email}</small>
                  </span>
                  <span className="shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-bold bg-[#E3F4E8] text-[#1F6B3A]">New · {LEVEL[a.level]}</span>
                  <button type="button" aria-label={`Remove ${a.first} ${a.last}`} onClick={() => setAdds((xs) => xs.filter((_, j) => j !== i))} className="w-8 h-8 rounded-lg text-teton-ui-gray hover:bg-[#F3F1EC]">✕</button>
                </div>
              ))}
            </div>
          )}
          {canAddPeople && (
            <>
              <Collapse open={!!draft}>
                {draft && (
                  <div className="mt-2.5 rounded-xl border-[1.5px] border-dashed border-[#CFC8BC] p-3">
                    <p className="mb-2 text-[10.5px] font-extrabold uppercase tracking-[1px] text-teton-ui-gray">Add a recipient</p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {field('first', 'First name')}
                      {field('last', 'Last name')}
                      {field('title', 'Title')}
                      {field('email', 'Email', 'email')}
                    </div>
                    <div className="mt-2.5 flex flex-wrap items-center gap-2">
                      <label className="text-[11.5px] font-semibold text-teton-dark-gray">
                        They can{' '}
                        <select value={draft.level} onChange={(e) => setDraft({ ...draft, level: e.target.value as Level })} className="ml-1 rounded-lg border border-[#DCD6CC] bg-white px-2 py-1.5 text-[12.5px] font-normal">
                          {(['comment', 'view', 'redline', 'lead'] as Level[]).map((l) => <option key={l} value={l}>{LEVEL[l]}</option>)}
                        </select>
                      </label>
                      <span className="flex-1" />
                      <button type="button" className="btn-ghost text-sm" onClick={() => (setDraft(null), setTried(false))}>Cancel</button>
                      <button type="button" className="btn-secondary text-sm" onClick={addDraft}>Add</button>
                    </div>
                  </div>
                )}
              </Collapse>
              {!draft && <button type="button" onClick={() => setDraft({ ...EMPTY })} className="mt-1.5 inline-flex items-center gap-1.5 min-h-[40px] text-[12.5px] font-semibold text-[#1F5FB5] hover:underline">＋ Add {adds.length || people?.length ? 'another ' : 'a '}recipient</button>}
            </>
          )}
          <label className="block mt-3 text-[10.5px] font-extrabold uppercase tracking-[1px] text-teton-ui-gray">
            Note for them (optional)
            <textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={2000} rows={3} placeholder={many ? 'e.g. Here are all of them for your team. Happy to walk through any of them.' : `e.g. Here’s the ${docName}. Happy to walk through it.`} className="input-field mt-1.5 normal-case tracking-normal font-normal text-[13px] resize-y" />
            <small className="block mt-0.5 normal-case tracking-normal font-normal text-[11px]">{many ? 'In the email, and beside each document’s round on the Agreement tab.' : 'Shown to them beside this round on the Agreement tab.'}</small>
          </label>
          {err && <p role="alert" className="mt-3 rounded-lg bg-[#FDF0EE] px-3 py-2 text-[12.5px] text-[#B4442C]">{err}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-2 px-5 sm:px-6 py-3.5 border-t border-[#F1EEE7]">
          <span className="flex-1 min-w-[180px] text-[12px] text-teton-ui-gray">
            {count ? `Sending to ${count} ${count === 1 ? 'person' : 'people'}` : 'Pick at least one person'}
            {left.length > 0 && ` · ${left.length === 1 ? `${left[0].name || left[0].email} won’t get ${many ? 'these' : 'this one'}` : `${left.length} won’t get ${many ? 'these' : 'this one'}`}`}
          </span>
          <button type="button" className="btn-ghost" disabled={busy} onClick={close}>Cancel</button>
          <button type="button" className="btn-primary disabled:opacity-40" disabled={busy || !count || !people || (many && !chosen.size)} onClick={() => void send()}>{busy ? 'Sending…' : many ? `Send ${chosen.size} ${chosen.size === 1 ? 'document' : 'documents'} to ${count} ${count === 1 ? 'person' : 'people'} →` : `Send to ${count} ${count === 1 ? 'person' : 'people'} →`}</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
