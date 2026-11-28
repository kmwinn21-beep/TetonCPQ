'use client';

/**
 * Teton's Activity panel for a deal's agreement: everyone on the prospect's side (their access, and when they last
 * opened the shared link and how often), then everything that happened, newest first: sends, uploads, acceptances,
 * comments, opening a document on the Agreement tab, downloads, people and document changes, final and signed.
 * Filter by side and document. What the prospect does on their side before sending never shows here.
 */
import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { SegGroup } from '@/components/form/SegGroup';
import type { ActivityPerson, EventView, Level } from '@/lib/data/agreementDocs';

interface Data {
  people: ActivityPerson[];
  events: EventView[];
  documents: Array<{ id: number; name: string }>;
}

const toDate = (s: string) => new Date(s.includes('T') ? s : s.replace(' ', 'T') + 'Z');
const ago = (s: string) => {
  const m = Math.round((Date.now() - toDate(s).getTime()) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  if (m < 60 * 24) return `${Math.round(m / 60)} h ago`;
  const d = Math.round(m / 1440);
  return d < 7 ? `${d} day${d === 1 ? '' : 's'} ago` : toDate(s).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
};
const dayOf = (s: string) => {
  const d = toDate(s);
  const t = new Date();
  const y = new Date(Date.now() - 86400000);
  if (d.toDateString() === t.toDateString()) return 'Today';
  if (d.toDateString() === y.toDateString()) return 'Yesterday';
  return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
};
const timeOf = (s: string) => toDate(s).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
const LEVEL: Record<Level, string> = { none: 'No access', view: 'View', comment: 'Comment', redline: 'Upload', lead: 'Lead reviewer' };
const initials = (s: string) => s.split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('');

const ICON: Record<string, [string, string]> = {
  teton_send: ['↗', 'bg-teton-ink text-white'],
  prospect_send: ['↗', 'bg-[#E8F1FD] text-[#1F5FB5]'],
  teton_upload: ['⤒', 'bg-[#F1EEE8] text-teton-dark-gray'],
  prospect_accept: ['✓', 'bg-[#E3F4E8] text-[#1F6B3A]'],
  final: ['✓', 'bg-[#E3F4E8] text-[#1F6B3A]'],
  signed: ['✍', 'bg-[#E3F4E8] text-[#1F6B3A]'],
  reopened: ['↺', 'bg-[#FFF3D6] text-[#8A5A00]'],
  restarted: ['↻', 'bg-[#FFF3D6] text-[#8A5A00]'],
  prospect_comment: ['💬', 'bg-[#F0EBFB] text-[#5B3FA8]'],
  prospect_view: ['👁', 'bg-[#F4F1EC] text-teton-ui-gray'],
  prospect_download: ['⤓', 'bg-[#F4F1EC] text-teton-ui-gray'],
  invite: ['+', 'bg-[#F0EBFB] text-[#5B3FA8]'],
  person_set: ['⚙', 'bg-[#F1EEE8] text-teton-dark-gray'],
  person_removed: ['−', 'bg-[#F1EEE8] text-teton-dark-gray'],
  round_removed: ['✕', 'bg-[#F1EEE8] text-teton-dark-gray'],
};
const iconOf = (k: string): [string, string] => ICON[k] ?? (k.startsWith('doc_') ? ['📄', 'bg-[#F1EEE8] text-teton-dark-gray'] : ['•', 'bg-[#F1EEE8] text-teton-dark-gray']);

export function ActivityPanel({ quoteId, dealName, onClose }: { quoteId: number; dealName: string; onClose: () => void }) {
  const [data, setData] = useState<Data | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [side, setSide] = useState<'all' | 'prospect' | 'team'>('all');
  const [doc, setDoc] = useState<number | 'all'>('all');
  const [leaving, setLeaving] = useState(false);
  const close = () => {
    setLeaving(true);
    setTimeout(onClose, 180);
  };
  useEffect(() => {
    fetch(`/api/quotes/${quoteId}/agreement-doc/activity`, { cache: 'no-store' })
      .then(async (r) => {
        const j = await r.json();
        if (!r.ok) throw new Error(j.error ?? 'Couldn’t load the activity');
        setData(j as Data);
      })
      .catch((e) => setErr(e instanceof Error ? e.message : String(e)));
  }, [quoteId]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && (e.stopPropagation(), close());
    window.addEventListener('keydown', k, true);
    return () => window.removeEventListener('keydown', k, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const shown = useMemo(() => (data?.events ?? []).filter((e) => (side === 'all' || (side === 'prospect') === e.prospect) && (doc === 'all' || e.docId === doc)), [data, side, doc]);
  const days = useMemo(() => {
    const out: Array<{ day: string; items: EventView[] }> = [];
    for (const e of shown) {
      const d = dayOf(e.createdAt);
      if (out[out.length - 1]?.day !== d) out.push({ day: d, items: [] });
      out[out.length - 1].items.push(e);
    }
    return out;
  }, [shown]);
  const seg = (on: boolean) => `px-2.5 min-h-[30px] rounded-md text-[12px] font-semibold whitespace-nowrap transition-colors duration-200 motion-reduce:transition-none ${on ? 'text-white' : 'text-teton-ui-gray'}`;

  return createPortal(
    <div className="fixed inset-0 z-[92]" role="presentation">
      <button type="button" tabIndex={-1} aria-label="Close activity" onClick={close} className={`absolute inset-0 bg-black/25 transition-opacity duration-200 motion-reduce:transition-none ${leaving ? 'opacity-0' : 'opacity-100 [animation:fadeIn_.2s_ease-out]'}`} />
      <aside role="dialog" aria-modal="true" aria-label="Agreement activity" className={`absolute right-0 top-0 bottom-0 w-full sm:w-[420px] bg-white shadow-2xl flex flex-col ${leaving ? 'drawer-out' : 'drawer-in'}`}>
        <div className="px-4 pt-4 pb-3 border-b border-[#F1EEE7]">
          <div className="flex items-center gap-2">
            <div className="min-w-0 flex-1">
              <p className="text-[15px] font-semibold">Activity</p>
              <p className="text-[12px] text-teton-ui-gray truncate">{dealName} · agreement</p>
            </div>
            <button type="button" onClick={close} aria-label="Close" className="w-9 h-9 rounded-lg text-teton-ui-gray hover:bg-[#F3F1EC] text-[16px]">✕</button>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <SegGroup thumbClass="bg-teton-ink" className="inline-flex rounded-lg bg-[#F1EEE8] p-0.5 gap-0.5" label="Whose activity">
              {([['all', 'Everything'], ['prospect', 'Prospect'], ['team', 'Teton']] as const).map(([k, l]) => (
                <button key={k} type="button" role="radio" aria-checked={side === k} onClick={() => setSide(k)} className={seg(side === k)}>{l}</button>
              ))}
            </SegGroup>
            {(data?.documents.length ?? 0) > 1 && (
              <div className="max-w-full overflow-x-auto">
                <SegGroup thumbClass="bg-teton-ink" className="inline-flex rounded-lg bg-[#F1EEE8] p-0.5 gap-0.5" label="Document">
                  {[{ id: 'all' as const, name: 'All documents' }, ...data!.documents].map((d) => (
                    <button key={d.id} type="button" role="radio" aria-checked={doc === d.id} onClick={() => setDoc(d.id)} className={seg(doc === d.id)}>{d.id === 'all' ? d.name : /^master services agreement$/i.test(d.name) ? 'MSA' : d.name}</button>
                  ))}
                </SegGroup>
              </div>
            )}
          </div>
        </div>
        <div className="flex-1 overflow-y-auto overscroll-contain">
          {err && <p role="alert" className="m-4 rounded-lg bg-[#FDF0EE] px-3 py-2 text-[12.5px] text-[#B4442C]">{err}</p>}
          {!data && !err && <p className="m-4 text-[12.5px] text-teton-ui-gray">Loading…</p>}
          {data && (
            <>
              <section className="px-4 py-3 border-b border-[#F1EEE7]">
                <p className="text-[10.5px] font-extrabold uppercase tracking-[1px] text-teton-ui-gray mb-1">People</p>
                {data.people.length === 0 && <p className="text-[12.5px] text-teton-ui-gray">No one on the prospect’s side yet.</p>}
                {data.people.map((p) => (
                  <div key={p.email} className="grid grid-cols-[32px_minmax(0,1fr)_auto] items-center gap-2.5 py-1.5">
                    <span className="w-8 h-8 rounded-full bg-[#EEE9FB] text-[#5B3FA8] grid place-items-center text-[11px] font-bold">{initials(p.name || p.email)}</span>
                    <span className="min-w-0">
                      <b className="block text-[12.5px] font-semibold truncate">{p.name || p.email}</b>
                      <small className="block text-[11.5px] text-teton-ui-gray truncate">{p.lastOpened ? `Last opened the link ${ago(p.lastOpened)} · ${p.visits} visit${p.visits === 1 ? '' : 's'}` : p.onLink ? 'Hasn’t opened the link yet' : 'Not on the shared link'}</small>
                    </span>
                    <span className={`rounded-full px-2 py-0.5 text-[10.5px] font-bold ${p.level === 'lead' ? 'bg-[#F0EBFB] text-[#5B3FA8]' : p.level === 'redline' ? 'bg-[#E8F1FD] text-[#1F5FB5]' : 'bg-[#F1EEE8] text-teton-ui-gray'}`}>{p.signatory ? 'Signatory' : LEVEL[p.level]}</span>
                  </div>
                ))}
              </section>
              <section className="px-4 pb-6">
                {days.length === 0 && <p className="mt-4 text-[12.5px] text-teton-ui-gray">Nothing yet{side !== 'all' || doc !== 'all' ? ' for this filter' : ''}.</p>}
                {days.map((g) => (
                  <div key={g.day}>
                    <p className="mt-4 mb-1 text-[10.5px] font-extrabold uppercase tracking-[1px] text-teton-ui-gray">{g.day}</p>
                    {g.items.map((e) => {
                      const [ic, tone] = iconOf(e.kind);
                      return (
                        <div key={e.id} className="grid grid-cols-[26px_minmax(0,1fr)] gap-2.5 py-2 border-b border-[#F6F3EE] text-[12.5px] leading-snug">
                          <span className={`w-[26px] h-[26px] rounded-full grid place-items-center text-[12px] ${tone}`} aria-hidden="true">{ic}</span>
                          <span className="min-w-0">
                            <b className="font-semibold">{e.who}</b> {e.message}
                            {e.doc && doc === 'all' && <span className="ml-1 inline-block rounded border border-[#E7E2D9] px-1 text-[10.5px] font-semibold text-teton-dark-gray">{/^master services agreement$/i.test(e.doc) ? 'MSA' : e.doc}</span>}
                            <small className="block mt-0.5 text-[11px] text-teton-ui-gray">{timeOf(e.createdAt)} · {ago(e.createdAt)}</small>
                          </span>
                        </div>
                      );
                    })}
                  </div>
                ))}
              </section>
            </>
          )}
        </div>
      </aside>
    </div>,
    document.body,
  );
}
