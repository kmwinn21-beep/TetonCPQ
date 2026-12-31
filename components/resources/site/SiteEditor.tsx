'use client';

/**
 * The rep's editor for a website-style deal room: the room as the prospect will see it, changed in place (see
 * SiteView), with a drawer to add sections and a picker for the cards a section shows. Changes save as you go.
 */
import type { RoiLive } from './RoiSection';
import { isRoomVideo } from '@/lib/resources/roomVideo';
import { DrawerTuck, NoteBar, NoteRecorder, NoteTool, RoomVideoPanel, noteDrawerWord, useVideoApi, type NoteMode } from './VideoEditor';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Profile } from '@/lib/data/profiles';
import type { RoomPerson } from '@/lib/data/dealRooms';
import type { Resource, RoomSettings } from '@/lib/resources/model';
import { LIVE_TYPES, SECTION_TYPES, newBody, sectionCards, withPicks, type RoomFacts, type RoomPage, type RoomSection, type SectionType, type SiteHeader } from '@/lib/resources/site';
import { cardLook } from '../CardIcon';
import { EmbedForm } from '../EmbedForm';
import { metaOf, type ViewCtx } from '../Viewers';
import { SiteView, type SiteEdit } from './SiteView';
import { AddSection, SaveSectionDialog } from './AddSection';
import { showsInline } from './parts';
import { fitPng, squareJpeg } from '@/lib/resources/images';

async function api<T>(url: string, method = 'GET', body?: unknown): Promise<T> {
  const r = await fetch(url, { method, headers: body ? { 'content-type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined, cache: 'no-store' });
  const j = (await r.json().catch(() => ({}))) as T & { error?: string };
  if (!r.ok) throw new Error(j.error ?? 'Something went wrong');
  return j;
}

export const personOf = (p: Profile, line: string | null = null): RoomPerson => ({ userId: p.userId, name: p.name, title: p.title, email: p.email, phone: p.showPhone ? p.phone : null, photoUrl: p.photoUrl, linkedin: p.linkedin, bio: p.bio, schedulingUrl: p.schedulingUrl, line });

/** A drawer from the right that slides in and back out (showing what it had while it leaves). */
export function SideDrawer({ open, onClose, label, children, wide = false }: { open: boolean; onClose: () => void; label: string; children: React.ReactNode; wide?: boolean }) {
  const [shown, setShown] = useState(open);
  const [tucked, setTucked] = useState(false);
  const last = useRef<React.ReactNode>(children);
  if (open) last.current = children;
  useEffect(() => {
    if (open) return setShown(true);
    setTucked(false);
    const t = setTimeout(() => setShown(false), 200);
    return () => clearTimeout(t);
  }, [open]);
  useEffect(() => {
    if (!open) return;
    // Tucked away, Esc brings it back rather than closing it.
    const k = (e: KeyboardEvent) => e.key === 'Escape' && (e.stopImmediatePropagation(), tucked ? setTucked(false) : onClose());
    window.addEventListener('keydown', k, true);
    return () => window.removeEventListener('keydown', k, true);
  }, [open, onClose, tucked]);
  const tuck = useMemo(() => ({ tucked, tuck: setTucked }), [tucked]);
  if (!shown) return null;
  return (
    <div data-res-modal className={`fixed inset-0 z-[110] ${tucked ? 'pointer-events-none' : ''}`} role="dialog" aria-modal={!tucked} aria-label={label}>
      <div className={`absolute inset-0 bg-black/30 ${tucked ? 'opacity-0 transition-opacity duration-200' : open ? '[animation:fadeIn_.2s_ease-out]' : 'opacity-0 transition-opacity duration-200'} motion-reduce:[animation:none]`} onClick={onClose} />
      <div aria-hidden={tucked || undefined} className={`absolute right-0 top-0 bottom-0 w-full ${wide ? 'sm:w-[560px]' : 'sm:w-[460px]'} bg-[#FBF8F3] shadow-[-16px_0_40px_rgba(0,0,0,.18)] flex flex-col ${tucked ? 'drawer-tucked' : open ? 'drawer-in' : 'drawer-out'}`}>
        <div className="flex items-center gap-3 border-b border-[#E8E4DC] px-5 py-3.5">
          <h2 className="flex-1 text-[16px] font-bold">{label}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="w-10 h-10 rounded-[10px] grid place-items-center text-[16px] hover:bg-white">
            ✕
          </button>
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-5 py-4 pb-[max(16px,env(safe-area-inset-bottom))]">
          <DrawerTuck.Provider value={tuck}>{open ? children : last.current}</DrawerTuck.Provider>
        </div>
      </div>
    </div>
  );
}

export function SiteEditor({
  quoteId,
  settings,
  sections,
  resources,
  profiles,
  customer,
  setSettings,
  setSections,
  later,
  addResource,
  upload,
  openLibrary,
  openCard,
  calcVideo = null,
  roi = null,
  ctx,
  setError,
  reload,
  notify,
  facts,
  setFacts,
  hasLink,
  me,
  logoAt,
  setLogoAt,
  setProfiles,
  sharedVersionNo,
  setRecommended,
  videoOpen = false,
  setVideoOpen = () => {},
  onRoomVideo,
}: {
  quoteId: number;
  settings: RoomSettings;
  sections: RoomSection[];
  resources: Resource[];
  profiles: Profile[];
  customer: string;
  setSettings: (p: Partial<RoomSettings>) => void;
  setSections: (s: RoomSection[]) => void;
  later: (key: string, fn: () => Promise<unknown>) => void;
  addResource: (b: Record<string, unknown>) => Promise<Resource | null>;
  upload: (f: File) => Promise<number | null>;
  /** The content library picker; calls back with the new cards' ids. */
  openLibrary: (done: (ids: number[]) => void) => void;
  /** A card's own settings and page (the Cards view). */
  openCard: (id: number) => void;
  /** The ROI calculator's numbers, for the ROI snapshot section. */
  roi?: RoiLive | null;
  /** The calculator has no walkthrough yet: its tile offers one (to its Page tab). */
  calcVideo?: (() => void) | null;
  ctx: ViewCtx;
  setError: (m: string | null) => void;
  /** Reloads the room (after sections that brought cards with them). */
  reload: () => Promise<void>;
  notify: (m: string | { text: string; actions: Array<{ label: string; run: () => void }> }) => void;
  /** What the deal-aware sections show. */
  facts: RoomFacts;
  setFacts: (f: RoomFacts) => void;
  /** The deal has a shared link (its version's proposal is what the room shows). */
  hasLink: boolean;
  /** Who's editing (only their own photo can change here). */
  me: number;
  logoAt: string | null;
  setLogoAt: (v: string | null) => void;
  setProfiles: (p: Profile[]) => void;
  /** The version the share link shows the prospect (null: no link yet). */
  sharedVersionNo: number | null;
  /** Stars a card (recommended) or takes its star off, as the card's own "Recommend this" switch does. */
  setRecommended: (id: number, on: boolean) => void;
  /** The room video's drawer (opened from Room options too). */
  videoOpen?: boolean;
  setVideoOpen?: (o: boolean) => void;
  /** Whether the room has its video (for the editor strip's button). */
  onRoomVideo?: (has: boolean) => void;
}) {
  const base = `/api/quotes/${quoteId}/resources/sections`;
  const [page, setPage] = useState(settings.pages[0]?.id ?? '');
  const [adding, setAdding] = useState<{ pageId: string; after: number } | null>(null);
  const [picking, setPicking] = useState<number | null>(null);
  // A single card for part of a section (a layout's block): where it goes.
  const pickOne = useRef<((id: number) => void) | null>(null);
  const [saving, setSaving] = useState<RoomSection | null>(null);
  const secsRef = useRef(sections);
  secsRef.current = sections;
  // The cards as they are now (an Undo runs later, from an older render).
  const resRef = useRef(resources);
  resRef.current = resources;
  const contact = profiles.find((p) => p.userId === settings.contactUserId) ?? null;
  const fail = (e: Error) => setError(e.message);
  const vapi = useVideoApi(quoteId, fail);
  // A section's note being recorded or uploaded.
  const [recording, setRecording] = useState<{ sectionId: number; mode: NoteMode } | null>(null);
  const noteOf = (id: number) => vapi.videos.find((v) => v.sectionId === id) ?? null;
  const hasRoomVideo = vapi.videos.some((v) => isRoomVideo(v));
  useEffect(() => onRoomVideo?.(hasRoomVideo), [hasRoomVideo]); // eslint-disable-line react-hooks/exhaustive-deps
  const [loadingFacts, setLoadingFacts] = useState<number | null>(null);
  const replace = (id: number, fn: (s: RoomSection) => RoomSection) => setSections(secsRef.current.map((s) => (s.id === id ? fn(s) : s)));

  const edit: SiteEdit = {
    calcVideo,
    noteTool: (sec) => <NoteTool s={sec} has={!!noteOf(sec.id)} onPick={(mode) => setRecording({ sectionId: sec.id, mode })} />,
    noteBar: (sec, play) => {
      const v = noteOf(sec.id);
      return v ? <NoteBar v={v} play={play} onTitle={(title) => vapi.patch(sec.id, { title })} onRedo={() => setRecording({ sectionId: sec.id, mode: v.kind })} onRemove={() => void vapi.remove(sec.id)} lib={{ api: vapi, vkey: sec.id, onSwap: () => setRecording({ sectionId: sec.id, mode: 'library' }) }} /> : null;
    },
    setSite: (p: Partial<SiteHeader>) => setSettings({ site: { ...settings.site, ...p } }),
    setPages: (pages: RoomPage[]) => {
      setSettings({ pages });
      setSections(secsRef.current.filter((s) => pages.some((p) => p.id === s.pageId)));
    },
    addAt: (pageId, after) => setAdding({ pageId, after }),
    patch: (id, p) => {
      // Recommendations: a card that joins one is starred; one that leaves every one loses its star.
      const was = secsRef.current.find((x) => x.id === id);
      if (was?.type === 'picks' && p.body && typeof p.body === 'object' && Array.isArray((p.body as { resourceIds?: unknown }).resourceIds)) {
        const now = new Set((p.body as { resourceIds: number[] }).resourceIds);
        const elsewhere = new Set(secsRef.current.flatMap((x) => (x.type === 'picks' && x.id !== id ? x.body.resourceIds : [])));
        for (const r of now) if (!was.body.resourceIds.includes(r) && !resources.find((x) => x.id === r)?.recommended) setRecommended(r, true);
        for (const r of was.body.resourceIds) if (!now.has(r) && !elsewhere.has(r)) setRecommended(r, false);
      }
      replace(id, (s) => ({ ...s, ...(p.title !== undefined ? { title: p.title } : {}), ...(p.hidden !== undefined ? { hidden: p.hidden } : {}), ...(p.body !== undefined ? { body: p.body } : {}) }) as RoomSection);
      const key = `sec${id}:${Object.keys(p).sort().join(',')}`;
      later(key, () => api(`${base}/${id}`, 'PATCH', p));
    },
    remove: (s) => {
      if (!window.confirm(`Delete the “${s.title}” section? ${sectionCards(s).length ? 'Its cards stay in the room.' : ''}`)) return;
      setSections(secsRef.current.filter((x) => x.id !== s.id));
      void api(`${base}/${s.id}`, 'DELETE').catch(fail);
    },
    move: (s, by) => {
      const onPage = secsRef.current.filter((x) => x.pageId === s.pageId);
      const i = onPage.findIndex((x) => x.id === s.id);
      const j = i + by;
      if (j < 0 || j >= onPage.length) return;
      [onPage[i], onPage[j]] = [onPage[j], onPage[i]];
      setSections([...secsRef.current.filter((x) => x.pageId !== s.pageId), ...onPage.map((x, k) => ({ ...x, position: k }))]);
      later(`order:${s.pageId}`, () => api(base, 'PUT', { pageId: s.pageId, ids: onPage.map((x) => x.id) }));
    },
    moveToPage: (s, pageId) => {
      void api<{ roomSections: RoomSection[] }>(`${base}/${s.id}`, 'PATCH', { pageId }).then((j) => setSections(j.roomSections), fail);
    },
    pickCards: (s, one) => ((pickOne.current = one ?? null), setPicking(s.id)),
    duplicate: (s) => {
      void api<{ roomSections: RoomSection[]; ids: number[] }>(base, 'POST', { pageId: s.pageId, after: s.id, type: s.type, title: s.title, hidden: s.hidden, body: s.body }).then((j) => {
        setSections(j.roomSections);
        reveal(j.ids[0]);
      }, fail);
    },
    save: (s) => setSaving(s),
    me,
    setLogo: async (f) => {
      try {
        const body = f ? await fitPng(f) : undefined;
        const r = await fetch(`/api/quotes/${quoteId}/resources/logo`, { method: f ? 'PUT' : 'DELETE', headers: f ? { 'content-type': 'image/png' } : undefined, body });
        const j = (await r.json().catch(() => ({}))) as { logoAt?: string | null; error?: string };
        if (!r.ok) throw new Error(j.error ?? 'Couldn’t save the logo');
        setLogoAt(j.logoAt ?? null);
      } catch (e) {
        fail(e as Error);
      }
    },
    setPhoto: async (f) => {
      try {
        const r = await fetch('/api/profile/photo', { method: 'PUT', headers: { 'content-type': 'image/jpeg' }, body: await squareJpeg(f) });
        const j = (await r.json().catch(() => ({}))) as { profile?: Profile; error?: string };
        if (!r.ok || !j.profile) throw new Error(j.error ?? 'Couldn’t upload the photo');
        setProfiles(profiles.map((p) => (p.userId === me ? { ...p, photoUrl: j.profile!.photoUrl } : p)));
        notify('Profile photo updated');
      } catch (e) {
        fail(e as Error);
      }
    },
    starOf: (kind, id) => {
      const key = `${kind}${id}`;
      for (const x of secsRef.current) if (x.type === 'picks' && x.body.order.includes(key)) return x.body.order.indexOf(key) + 1;
      return kind === 'c' && resources.find((r) => r.id === id)?.recommended ? 0 : null;
    },
    star: (kind, id) => void star(kind, id),
    goTo: (id) => {
      const t = secsRef.current.find((x) => x.id === id);
      if (!t) return;
      setPage(t.pageId);
      reveal(id);
    },
  };
  // Stars: a card or section goes into the room's (first) Recommendations, made at the top of the first page if there
  // are none; starring it again takes it out of every one (and a card's own star off).
  const star = async (kind: 'c' | 's', id: number) => {
    const resources = resRef.current;
    const key = `${kind}${id}`;
    const name = kind === 'c' ? resources.find((r) => r.id === id)?.title ?? 'The card' : secsRef.current.find((x) => x.id === id)?.title ?? 'The section';
    const holding = secsRef.current.filter((x): x is Extract<RoomSection, { type: 'picks' }> => x.type === 'picks' && x.body.order.includes(key));
    const undo = { label: 'Undo', run: () => void star(kind, id) };
    if (holding.length || (kind === 'c' && resources.find((r) => r.id === id)?.recommended)) {
      for (const x of holding) edit.patch(x.id, { body: withPicks(x.body, x.body.order.filter((k) => k !== key)) });
      if (kind === 'c' && holding.length !== 1) setRecommended(id, false);
      notify({ text: `“${name}” is no longer recommended`, actions: [undo] });
      return;
    }
    let to = secsRef.current.find((x): x is Extract<RoomSection, { type: 'picks' }> => x.type === 'picks') ?? null;
    if (to) edit.patch(to.id, { body: withPicks(to.body, [...to.body.order, key]) });
    else {
      const first = contact?.name.trim().split(/\s+/)[0];
      const pageId = settings.pages[0]?.id ?? page;
      try {
        const j = await api<{ roomSections: RoomSection[]; ids: number[] }>(base, 'POST', { pageId, after: 0, type: 'picks', ...(first ? { title: `${first}’s picks for you` } : {}), body: withPicks(newBody('picks'), [key]) });
        setSections(j.roomSections);
        to = (j.roomSections.find((x) => x.id === j.ids[0]) as Extract<RoomSection, { type: 'picks' }> | undefined) ?? null;
        if (kind === 'c') setRecommended(id, true);
      } catch (e) {
        fail(e as Error);
        return;
      }
    }
    const at = to ? withPicks(to.body, [...to.body.order, key]).order.length : 0;
    const go = to ? { label: 'Go to picks ↓', run: () => edit.goTo(to!.id) } : null;
    notify({ text: `“${name}” added to ${to?.title ?? 'your picks'}${at ? ` (#${at})` : ''}`, actions: go ? [undo, go] : [undo] });
  };

  const reveal = (id: number | undefined) => {
    if (id) setTimeout(() => document.getElementById(`site-sec-${id}`)?.scrollIntoView({ block: 'center', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }), 80);
  };

  /** Adds at the drawer's spot; true once it's in. */
  const post = async (body: Record<string, unknown>, cards: boolean) => {
    if (!adding) return false;
    try {
      const j = await api<{ roomSections: RoomSection[]; ids: number[] }>(base, 'POST', { pageId: adding.pageId, after: adding.after, ...body });
      if (cards) await reload();
      setSections(j.roomSections);
      setAdding(null);
      reveal(j.ids[0]);
      if (j.ids.length > 1) notify(`Copied ${j.ids.length} sections`);
      return true;
    } catch (e) {
      fail(e as Error);
      return false;
    }
  };

  const add = async (type: SectionType) => {
    if (!adding) return;
    try {
      // Recommendations start with the cards already starred, under the main contact's name.
      const picks = type === 'picks' ? resources.filter((x) => x.recommended && !x.hidden).map((x) => x.id) : [];
      const first = contact?.name.trim().split(/\s+/)[0];
      const extra = type === 'picks' ? { ...(first ? { title: `${first}’s picks for you` } : {}), body: { ...newBody('picks'), resourceIds: picks } } : {};
      const j = await api<{ roomSections: RoomSection[]; ids: number[] }>(base, 'POST', { pageId: adding.pageId, type, after: adding.after, ...extra });
      setSections(j.roomSections);
      setAdding(null);
      const made = j.roomSections.find((s) => s.id === j.ids[0]);
      if (made?.type === 'picks' && !picks.length) setTimeout(() => ((pickOne.current = null), setPicking(made.id)), 220);
      // A section of cards or an embed starts by picking what it shows.
      if (made && (made.type === 'cards' || made.type === 'embed' || made.type === 'carousel')) setTimeout(() => ((pickOne.current = null), setPicking(made.id)), 220);
      // A section that shows the deal's figures or people: fetch them.
      if (made && (LIVE_TYPES.has(made.type) || made.type === 'plan')) {
        setLoadingFacts(made.id);
        await reload().finally(() => setLoadingFacts(null));
      }
      reveal(made?.id);
    } catch (e) {
      fail(e as Error);
    }
  };

  const picked = sections.find((s) => s.id === picking) ?? null;
  return (
    <>
      <SiteView
        data={{
          site: settings.site,
          pages: settings.pages,
          sections,
          resources,
          contact: contact ? personOf(contact) : null,
          team: settings.team.flatMap((t) => {
            const p = profiles.find((x) => x.userId === t.userId);
            return p ? [personOf(p, t.line)] : [];
          }),
          customer,
          booking: settings.showBooking ? contact?.schedulingUrl ?? null : null,
          logoUrl: logoAt ? `/api/quotes/${quoteId}/resources/logo?v=${logoAt}` : null,
        }}
        page={page}
        setPage={setPage}
        onOpen={openCard}
        onProposal={() => {}}
        ctx={ctx}
        edit={edit}
        media={vapi.videos.length ? { videos: vapi.videos, src: vapi.fileUrl, editRoom: () => setVideoOpen(true) } : null}
        stickyTop={0}
        seen={(sec) => {
          const who = facts.seen?.[sec.id] ?? [];
          if (!who.length) return null;
          const first = who.map((w) => w.split(/[\s@]/)[0]);
          return `Seen by ${first.slice(0, 2).join(', ')}${who.length > 2 ? ` +${who.length - 2}` : ''}`;
        }}
        live={{
          facts,
          booking: settings.showBooking ? contact?.schedulingUrl ?? null : null,
          contactName: contact?.name ?? null,
          loading: loadingFacts,
          sharedVersionNo,
          inputsHref: `/quotes/${quoteId}?tab=implementation`,
          roi,
          check: async (sid, stepId, done) => {
            try {
              const j = await api<{ checks: RoomFacts['checks'] }>(`${base}/${sid}/check`, 'PUT', { stepId, done });
              const rest = Object.fromEntries(Object.entries(facts.checks).filter(([k]) => !k.startsWith(`${sid}:`)));
              setFacts({ ...facts, checks: { ...rest, ...j.checks } });
            } catch (e) {
              fail(e as Error);
            }
          },
          notes: hasLink ? {} : { proposal: 'Share the deal first: this shows the totals of the version the link shares. Until then, it stays hidden from the prospect.' },
        }}
      />
      <SideDrawer open={videoOpen} onClose={() => setVideoOpen(false)} label="Room video">
        <RoomVideoPanel api={vapi} resources={resources} sections={sections} pages={settings.pages} booking={settings.showBooking && !!contact?.schedulingUrl} contactName={contact?.name ?? ''} />
      </SideDrawer>
      <SideDrawer open={!!recording} onClose={() => setRecording(null)} label={recording ? `${noteDrawerWord(recording.mode)} on “${sections.find((x) => x.id === recording.sectionId)?.title ?? 'this section'}”` : 'Note'}>
        {recording && <NoteRecorder key={`${recording.sectionId}-${recording.mode}`} mode={recording.mode} api={vapi} sectionId={recording.sectionId} onDone={() => setRecording(null)} />}
      </SideDrawer>
      <SideDrawer open={!!adding} onClose={() => setAdding(null)} label="Add a section" wide>
        <AddSection quoteId={quoteId} post={post} unavailable={resources.some((r) => r.kind === 'calculator') ? {} : { roi: 'Add the ROI calculator to this deal first.' }} onNew={(t) => void add(t)} toLibrary={() => window.open('/library?view=sections', '_blank', 'noopener')} />
      </SideDrawer>
      <SaveSectionDialog quoteId={quoteId} section={saving} onClose={() => setSaving(null)} onSaved={(x) => (setSaving(null), notify(`Saved “${x.name}” to Library › Saved sections`))} />
      <SideDrawer open={!!picked} onClose={() => setPicking(null)} label={picked?.type === 'embed' || pickOne.current ? 'What this shows' : 'Cards in this section'} wide>
        {picked && (
          <CardPicker
            key={picked.id}
            section={picked}
            single={picked.type === 'embed' || !!pickOne.current}
            resources={resources}
            addResource={addResource}
            upload={upload}
            openLibrary={openLibrary}
            onDone={(ids) => {
              const one = pickOne.current;
              if (one) ids[0] && one(ids[0]);
              else if (picked.type === 'embed') edit.patch(picked.id, { body: { resourceId: ids[0] ?? null } });
              else if (picked.type === 'picks') edit.patch(picked.id, { body: withPicks(picked.body, [...picked.body.order.filter((k) => k[0] === 's' || ids.includes(Number(k.slice(1)))), ...ids.filter((n) => !picked.body.resourceIds.includes(n)).map((n) => `c${n}`)]) });
              else if ('resourceIds' in picked.body) edit.patch(picked.id, { body: { ...picked.body, resourceIds: ids } });
              pickOne.current = null;
              setPicking(null);
            }}
          />
        )}
      </SideDrawer>
    </>
  );
}


function CardPicker({ section, single, resources, addResource, upload, openLibrary, onDone }: { section: RoomSection; single: boolean; resources: Resource[]; addResource: (b: Record<string, unknown>) => Promise<Resource | null>; upload: (f: File) => Promise<number | null>; openLibrary: (done: (ids: number[]) => void) => void; onDone: (ids: number[]) => void }) {
  const [ids, setIds] = useState<number[]>(single && section.type !== 'embed' ? [] : sectionCards(section));
  const [form, setForm] = useState<null | 'embed' | 'link'>(null);
  const [url, setUrl] = useState('');
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const toggle = (id: number) => setIds((x) => (single ? [id] : x.includes(id) ? x.filter((y) => y !== id) : [...x, id]));
  const took = (r: Resource | null) => r && (single ? onDone([r.id]) : setIds((x) => [...x, r.id]));
  const list = single ? [...resources.filter(showsInline), ...resources.filter((r) => !showsInline(r))] : resources;
  const btn = 'min-h-[40px] px-3 rounded-[10px] border border-[#D5D9DE] bg-white text-[13px] font-semibold hover:border-teton-ink transition-colors';
  return (
    <div>
      <p className="text-[12px] font-extrabold uppercase tracking-[1.4px] text-[#8A919C]">Add something new</p>
      <div className="mt-2 flex flex-wrap gap-2">
        <button type="button" className={btn} onClick={() => setForm(form === 'embed' ? null : 'embed')} aria-expanded={form === 'embed'}>
          ⧉ Embed
        </button>
        {!single && (
          <button type="button" className={btn} onClick={() => setForm(form === 'link' ? null : 'link')} aria-expanded={form === 'link'}>
            ↗ Link
          </button>
        )}
        <button type="button" className={btn} onClick={() => fileRef.current?.click()}>
          ⤒ Upload
        </button>
        <button type="button" className={btn} onClick={() => openLibrary((added) => (single ? added[0] && onDone([added[0]]) : setIds((x) => [...x, ...added.filter((a) => !x.includes(a))])))}>
          📚 From the library
        </button>
      </div>
      <input
        ref={fileRef}
        type="file"
        className="hidden"
        accept={single ? 'application/pdf,video/mp4,video/quicktime,video/webm,image/*' : 'application/pdf,video/mp4,video/quicktime,video/webm,image/*,.ppt,.pptx,.doc,.docx,.xls,.xlsx'}
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (!f) return;
          setBusy(`Uploading ${f.name}…`);
          const id = await upload(f);
          if (id) took(await addResource({ kind: 'file', fileId: id, saveToLibrary: false }));
          setBusy(null);
        }}
      />
      {busy && <p className="mt-2 text-[12.5px] text-[#5A6270]" role="status">{busy}</p>}
      {form === 'embed' && (
        <div className="mt-2 rounded-[13px] border border-[#ECE8DF] bg-white [animation:fadeUp_.2s_ease-out] motion-reduce:[animation:none]">
          <EmbedForm libraryDefault={false} onBack={() => setForm(null)} onAdd={async (b) => {
            const r = await addResource(b);
            if (r) (took(r), setForm(null));
            return !!r;
          }} />
        </div>
      )}
      {form === 'link' && (
        <form
          className="mt-2 space-y-2 rounded-[13px] border border-[#ECE8DF] bg-white p-3 [animation:fadeUp_.2s_ease-out] motion-reduce:[animation:none]"
          onSubmit={async (e) => {
            e.preventDefault();
            const r = await addResource({ kind: 'link', url, title, saveToLibrary: false });
            if (r) (took(r), setForm(null), setUrl(''), setTitle(''));
          }}
        >
          <input autoFocus value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…" aria-label="Link" className="w-full h-10 rounded-[9px] border border-[#D5D9DE] px-2.5 text-[13px] outline-none focus:border-[#3F8CEA]" />
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Title (optional)" aria-label="Title" className="w-full h-10 rounded-[9px] border border-[#D5D9DE] px-2.5 text-[13px] outline-none focus:border-[#3F8CEA]" />
          <div className="flex justify-end">
            <button type="submit" disabled={!url.trim()} className="h-9 px-3.5 rounded-lg bg-teton-ink text-white text-[13px] font-semibold disabled:opacity-50">
              Add link
            </button>
          </div>
        </form>
      )}

      <p className="mt-5 text-[12px] font-extrabold uppercase tracking-[1.4px] text-[#8A919C]">{single ? 'Or pick one from this room' : 'From this room'}</p>
      <div className="mt-2 grid gap-1.5" role={single ? 'radiogroup' : 'group'} aria-label="Cards in this room">
        {list.map((r) => {
          const on = ids.includes(r.id);
          const look = cardLook(r);
          return (
            <button key={r.id} type="button" role={single ? 'radio' : 'checkbox'} aria-checked={on} onClick={() => (single ? onDone([r.id]) : toggle(r.id))} className={`flex items-center gap-3 rounded-[12px] border px-3 py-2.5 text-left transition-colors ${on ? 'border-[#3F8CEA] bg-[#F3F7FD]' : 'border-[#E8E4DC] bg-white hover:border-[#C9CDD3]'}`}>
              <span className="w-9 h-9 rounded-[10px] grid place-items-center flex-none overflow-hidden text-[15px]" style={{ background: look.bg, color: look.fg }} aria-hidden="true">
                {look.node}
              </span>
              <span className="min-w-0 flex-1">
                <b className="block truncate text-[13.5px]">{r.title}</b>
                <span className="block text-[12px] text-[#8A919C]">{metaOf(r).label}{r.hidden ? ' · hidden' : ''}{single && !showsInline(r) ? ' · shows as a card' : ''}</span>
              </span>
              {!single && (
                <span className={`w-5 h-5 rounded-md border-2 grid place-items-center text-[11px] text-white transition-colors ${on ? 'bg-[#3F8CEA] border-[#3F8CEA]' : 'border-[#C9CDD3]'}`} aria-hidden="true">
                  {on ? '✓' : ''}
                </span>
              )}
            </button>
          );
        })}
        {!list.length && <p className="text-[13px] text-[#5A6270]">No cards in this room yet. Add something new above.</p>}
      </div>
      {!single && (
        <div className="sticky bottom-0 mt-4 -mx-5 px-5 py-3 border-t border-[#E8E4DC] bg-[#FBF8F3] flex items-center gap-3">
          <span className="flex-1 text-[12.5px] text-[#5A6270]">{ids.length} {ids.length === 1 ? 'card' : 'cards'} · in the order you picked them</span>
          <button type="button" onClick={() => onDone(ids)} className="min-h-[40px] px-4 rounded-[10px] bg-teton-ink text-white text-[13px] font-semibold">
            Done
          </button>
        </div>
      )}
    </div>
  );
}
