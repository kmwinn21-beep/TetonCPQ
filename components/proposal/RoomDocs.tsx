'use client';

/**
 * Documents in the deal room, on the rep's side: whether the open document has a card in the deal's room, adding it
 * (section, download, tell the people on the link), taking it out, and whether the version the link shares has it
 * as it is now. Cards are deal_resources of kind 'document' whose pageId is the document's id; the prospect sees the
 * document as it is in the shared version.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { BcDoc } from '@/lib/proposal/layout';
import type { Resource, RoomSettings } from '@/lib/resources/model';
import type { Activity } from '@/lib/data/dealRooms';
import { Collapse } from '@/components/form/fields';
import { ResourcesEditor, docState, type RoomDocOption, type SharedDocs } from '@/components/resources/ResourcesEditor';
import { engagementLine } from '@/components/resources/ActivityView';

export interface RoomData {
  resources: Resource[];
  settings: RoomSettings;
  canEdit: boolean;
  customer: string;
  hasLink: boolean;
  docs: RoomDocOption[];
  sharedDocs: SharedDocs | null;
}
export interface RoomApi {
  quoteId: number;
  data: RoomData | null;
  activity: Activity | null;
  /** The document's card, if it's in the room. */
  cardOf: (docId: string) => Resource | null;
  add: (doc: BcDoc, opts: { sectionId: string; allowDownload: boolean; notify: boolean }) => Promise<{ emailed: number } | null>;
  remove: (id: number) => Promise<void>;
  patch: (id: number, p: Partial<Resource>) => Promise<void>;
  reload: () => void;
  openSettings: (id: number) => void;
  error: string | null;
}

/** Ask the toolbar's Share button to open the dialog set to show the version being worked on. */
export const SHARE_THIS_VERSION = 'teton:share-this-version';
export const shareThisVersion = () => window.dispatchEvent(new CustomEvent(SHARE_THIS_VERSION));

async function call<T>(url: string, method = 'GET', body?: unknown): Promise<T> {
  const r = await fetch(url, { method, cache: 'no-store', headers: body ? { 'content-type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined });
  const j = (await r.json().catch(() => ({}))) as T & { error?: string };
  if (!r.ok) throw new Error(j.error ?? 'Something went wrong');
  return j;
}

/** The deal room as the open proposal sees it (null without a deal). Refreshes after the proposal saves. */
export function useRoom(quoteId: number | undefined, versionId: number, saving: boolean): { api: RoomApi | null; editor: React.ReactNode } {
  const [data, setData] = useState<RoomData | null>(null);
  const [activity, setActivity] = useState<Activity | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<number | null>(null);
  const base = quoteId ? `/api/quotes/${quoteId}/resources` : null;
  const reload = useCallback(() => {
    if (!base) return;
    void call<RoomData>(`${base}?version=${versionId}`).then(setData, () => {});
    void call<{ activity: Activity }>(`${base}/activity?days=90`).then((j) => setActivity(j.activity), () => {});
  }, [base, versionId]);
  useEffect(reload, [reload]);
  // A save changes the documents' fingerprints: look again once it's done.
  const wasSaving = useRef(false);
  useEffect(() => {
    if (wasSaving.current && !saving) {
      const t = window.setTimeout(reload, 400);
      wasSaving.current = false;
      return () => window.clearTimeout(t);
    }
    wasSaving.current = saving;
  }, [saving, reload]);
  if (!base || !quoteId) return { api: null, editor: null };
  const api: RoomApi = {
    quoteId,
    data,
    activity,
    error,
    cardOf: (id) => data?.resources.find((r) => r.kind === 'document' && r.pageId === id) ?? null,
    add: async (doc, o) => {
      setError(null);
      try {
        const j = await call<{ resource: Resource; emailed: number }>(`${base}/items`, 'POST', { kind: 'document', pageId: doc.id, title: doc.name, sectionId: o.sectionId, allowDownload: o.allowDownload, notify: o.notify });
        setData((x) => (x ? { ...x, resources: [...x.resources, j.resource] } : x));
        return { emailed: j.emailed };
      } catch (e) {
        setError((e as Error).message);
        return null;
      }
    },
    remove: async (id) => {
      setError(null);
      await call(`${base}/items/${id}`, 'DELETE').catch((e: Error) => setError(e.message));
      setData((x) => (x ? { ...x, resources: x.resources.filter((r) => r.id !== id) } : x));
    },
    patch: async (id, p) => {
      setData((x) => (x ? { ...x, resources: x.resources.map((r) => (r.id === id ? { ...r, ...p } : r)) } : x));
      await call(`${base}/items/${id}`, 'PATCH', p).catch((e: Error) => setError(e.message));
    },
    reload,
    openSettings: setEditing,
  };
  const editor = editing != null && typeof document !== 'undefined' ? createPortal(<ResourcesEditor quoteId={quoteId} versionId={versionId} linkUrl={null} focusId={editing} onClose={() => (setEditing(null), reload())} />, document.body) : null;
  return { api, editor };
}

const sectionOf = (d: RoomData, id: string) => d.settings.sections.find((s) => s.id === id)?.name ?? '';
/** The section a new document card goes in: one about decks or documents, else the first. */
const defaultSection = (d: RoomData) => (d.settings.sections.find((s) => /doc|deck/i.test(s.name)) ?? d.settings.sections[0])?.id ?? '';
const firstName = (p: { name: string | null; email: string }) => (p.name || p.email).split(/[\s@]/)[0];
const listNames = (n: string[]) => (n.length <= 2 ? n.join(' and ') : `${n.slice(0, 2).join(', ')} and ${n.length - 2} more`);

function Switch({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)} className={`relative h-5 w-[34px] flex-none rounded-full transition-colors duration-200 motion-reduce:transition-none ${on ? 'bg-[#3F8CEA]' : 'bg-[#D5D9DE]'}`}>
      <span className={`absolute top-0.5 left-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform duration-200 motion-reduce:transition-none ${on ? 'translate-x-[14px]' : ''}`} />
    </button>
  );
}

/** The strip's deal room part: "Add to deal room" (with its pop-up), or "● In the deal room" with settings / take it out. */
export function RoomStripPart({ doc, room, editable, part }: { doc: BcDoc; room: RoomApi; editable: boolean; part: 'info' | 'actions' }) {
  const d = room.data;
  const [pop, setPop] = useState(false);
  const [closing, setClosing] = useState(false);
  const [sectionId, setSectionId] = useState('');
  const [download, setDownload] = useState(true);
  const [notify, setNotify] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<string | null>(null);
  const ref = useRef<HTMLSpanElement>(null);
  const close = useCallback(() => {
    setClosing(true);
    window.setTimeout(() => (setPop(false), setClosing(false)), 150);
  }, []);
  useEffect(() => {
    if (!pop) return;
    const down = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && close();
    const key = (e: KeyboardEvent) => e.key === 'Escape' && close();
    document.addEventListener('mousedown', down);
    document.addEventListener('keydown', key);
    return () => (document.removeEventListener('mousedown', down), document.removeEventListener('keydown', key));
  }, [pop, close]);
  if (!d) return null;
  const card = room.cardOf(doc.id);
  const shared = d.sharedDocs;
  const emailed = (room.activity?.people ?? []).filter((p) => p.emailedAt);
  const can = editable && d.canEdit;
  if (!card) {
    if (part === 'info') return <span className="text-[#6B6390]">· Not in the deal room</span>;
    if (!can) return null;
    return (
      <span ref={ref} className="relative">
        <button
          type="button"
          aria-expanded={pop}
          aria-haspopup="dialog"
          className="inline-flex min-h-[30px] items-center gap-1 rounded-lg border border-[#D5CCF2] bg-white px-2.5 text-[12.5px] font-semibold text-teton-ink hover:bg-[#F3EFFD]"
          onClick={() => {
            if (pop) return close();
            setSectionId(defaultSection(d));
            setDownload(true);
            setNotify(false);
            setPop(true);
          }}
        >
          ⊕ Add to deal room
        </button>
        {pop && (
          <span
            role="dialog"
            aria-label={`Add “${doc.name}” to the deal room`}
            className={`absolute right-0 top-full z-40 mt-2 block w-[min(330px,calc(100vw-32px))] rounded-[14px] border border-[#ECE8DF] bg-white p-4 text-left text-[12.5px] text-teton-ink shadow-[0_18px_44px_rgba(0,0,0,.18)] ${closing ? 'opacity-0 scale-[.97] transition duration-150' : '[animation:fadeScale_.15s_ease-out]'} motion-reduce:[animation:none] motion-reduce:transition-none`}
          >
            <b className="block text-[14px] leading-snug">Add “{doc.name}” to the deal room</b>
            <span className="mt-0.5 block text-[11.5px] text-teton-ui-gray">
              {d.customer ? `${d.customer}’s room` : 'The deal room'}
              {shared ? ` · the link shares v${shared.versionNo}` : ' · no link yet'}
            </span>
            <label className="mt-3 block">
              <span className="mb-1 block text-[11.5px] font-semibold">Section</span>
              <select className="h-9 w-full rounded-[9px] border border-[#D5D9DE] bg-white px-2.5 text-[13px]" value={sectionId} onChange={(e) => setSectionId(e.target.value)}>
                {d.settings.sections.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
            <span className="mt-2 flex items-center justify-between gap-3 border-t border-[#F1EEE7] py-2.5">
              <span>
                <b className="block font-semibold">Let them download a PDF</b>
                <small className="block text-[11px] text-teton-ui-gray">Off: read online only</small>
              </span>
              <Switch on={download} onChange={setDownload} label="Let them download a PDF" />
            </span>
            <span className="flex items-center justify-between gap-3 border-t border-[#F1EEE7] py-2.5">
              <span>
                <b className="block font-semibold">Tell people with the link</b>
                <small className="block text-[11px] text-teton-ui-gray">{emailed.length ? `Email ${listNames(emailed.map(firstName))} that it’s there` : 'No one has been emailed the link yet'}</small>
              </span>
              <Switch on={notify && emailed.length > 0} onChange={(v) => emailed.length && setNotify(v)} label="Tell people with the link" />
            </span>
            <span className="mt-1 block rounded-[10px] bg-[#F6F3FC] px-3 py-2 text-[11.5px] leading-snug text-[#4C4470]">
              {shared ? (
                shared.prints[doc.id] ? (
                  <>They’ll see this document as it is in <b>v{shared.versionNo}</b>, the version the link shares. Changes you make in a newer version reach them when you update the link.</>
                ) : (
                  <>v{shared.versionNo}, the version the link shares, doesn’t have this document. The card shows once you update the link.</>
                )
              ) : (
                <>It shows in the deal room once you share the link.</>
              )}
            </span>
            {room.error && <span role="alert" className="mt-2 block text-[12px] text-[#B4442C]">{room.error}</span>}
            <span className="mt-3 flex justify-end gap-2">
              <button type="button" className="h-9 rounded-[9px] border border-[#D5D9DE] px-3 font-semibold" onClick={close}>
                Cancel
              </button>
              <button
                type="button"
                disabled={busy || !sectionId}
                className="h-9 rounded-[9px] bg-teton-ink px-3 font-semibold text-white disabled:opacity-50"
                onClick={async () => {
                  setBusy(true);
                  const r = await room.add(doc, { sectionId, allowDownload: download, notify: notify && emailed.length > 0 });
                  setBusy(false);
                  if (!r) return;
                  if (r.emailed) setSent(`Emailed ${r.emailed} ${r.emailed === 1 ? 'person' : 'people'}`);
                  close();
                }}
              >
                {busy ? 'Adding…' : 'Add to deal room'}
              </button>
            </span>
          </span>
        )}
      </span>
    );
  }
  if (part === 'actions')
    return can ? (
      <>
        <button type="button" className="underline hover:text-teton-ink" onClick={() => room.openSettings(card.id)}>
          Deal room settings
        </button>
        <button type="button" className="underline hover:text-[#C2412D]" onClick={() => void room.remove(card.id)}>
          Take it out
        </button>
      </>
    ) : null;
  const st = docState(card, d.docs, shared);
  const eng = room.activity ? engagementLine(room.activity, `r${card.id}`) : null;
  return (
    <>
      <span className="inline-flex items-center rounded-full bg-[#E3F4EA] px-2 py-0.5 text-[11.5px] font-bold text-[#23804B]">● In the deal room</span>
      {card.hidden && <span className="inline-flex items-center rounded-full bg-[#F1EEE8] px-2 py-0.5 text-[11.5px] font-bold text-[#6B7380]">Hidden</span>}
      {st.warn && <span className="inline-flex items-center rounded-full bg-[#FFF1D6] px-2 py-0.5 text-[11.5px] font-bold text-[#8A5A0B]">{st.line.split(':')[0]}</span>}
      <span className="text-[#6B6390]">
        {sectionOf(d, card.sectionId)}
        {eng && eng.text !== 'Not opened yet' ? ` · ${eng.text}` : ''}
        {sent ? ` · ${sent}` : ''}
      </span>
    </>
  );
}

/** Above the strip: the document changed since the version the link shares (or isn't in it). */
export function RoomDocBanner({ doc, room, versionNo }: { doc: BcDoc; room: RoomApi; versionNo: number }) {
  const d = room.data;
  const card = room.cardOf(doc.id);
  const st = d && card ? docState(card, d.docs, d.sharedDocs) : null;
  const show = !!st?.warn && !!d?.sharedDocs && d.sharedDocs.versionNo !== versionNo;
  const names = (room.activity?.people ?? []).filter((p) => p.firstOpenedAt).map(firstName);
  return (
    <Collapse open={show}>
      {show && d?.sharedDocs && (
        <div role="status" className="no-print mx-4 sm:mx-auto mt-4 max-w-[8.5in] flex gap-2.5 rounded-xl border border-[#F1D9A6] bg-[#FFF8E8] px-3 py-2.5 text-[12.5px] leading-snug text-[#6B4A0E]">
          <span aria-hidden="true">⚠</span>
          <span>
            {d.sharedDocs.prints[doc.id] ? (
              <>
                <b>{doc.name} changed since you shared v{d.sharedDocs.versionNo}.</b> {names.length ? `${listNames(names)} still see` : 'People on the link see'} the v{d.sharedDocs.versionNo} copy.{' '}
              </>
            ) : (
              <>
                <b>v{d.sharedDocs.versionNo}, the version the link shares, doesn’t have {doc.name}.</b> Its card stays hidden until then.{' '}
              </>
            )}
            <button type="button" className="font-bold underline" onClick={shareThisVersion}>
              Update the link to v{versionNo}
            </button>{' '}
            to send them this one, or keep working and update later.
          </span>
        </div>
      )}
    </Collapse>
  );
}
