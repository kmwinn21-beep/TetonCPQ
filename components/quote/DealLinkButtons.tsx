'use client';

/**
 * The Deal card's tiles (right panel of the deal page): Deal Room first, then Agreement. A tile is one big button
 * (it opens the deal room editor or the agreement workspace) with a status pill, a detail line, and small links
 * under it (here: Share… and Copy link, which used to be header buttons).
 *
 * Deal Room: "Not shared" (nobody sees it until it's shared), "Team only" (a link nobody outside Teton is on yet), or
 * "Shared · N people", with how many items it holds and when the prospect last opened it. Share… opens the Share
 * dialog while there's no proposal on the link (the proposal is shared from the proposal page); Copy link copies the
 * public link once there is one.
 */
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ShareDialog } from '@/components/share/ShareDialog';
import { ResourcesEditor } from '@/components/resources/ResourcesEditor';
import { TypePills, useStakeholderTypes } from './Stakeholders';

type Link = { token: string; versionId: number; content?: 'both' | 'room'; calcOnly?: boolean; matrixOnly?: boolean; people?: Array<{ email: string }> };

/** "today", "yesterday", "3 days ago", or the date. */
export function sinceLabel(at: string | null): string {
  if (!at) return '';
  const t = Date.parse(`${at.replace(' ', 'T')}${at.length <= 10 ? 'T12:00:00' : ''}Z`);
  if (Number.isNaN(t)) return '';
  const days = Math.floor((Date.now() - t) / 86400000);
  if (days <= 0) return 'today';
  if (days === 1) return 'yesterday';
  if (days < 7) return `${days} days ago`;
  return new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export const TILE_TONES = {
  grey: { box: 'border-[#E7E2D9] bg-[#FBFAF7] hover:bg-white', pill: 'bg-[#F1EEE8] text-[#6E737B]' },
  blue: { box: 'border-[#DCE7F7] bg-[#F6F9FE] hover:bg-[#EEF4FD]', pill: 'bg-[#E8F1FD] text-[#1F5FB5]' },
  coral: { box: 'border-[#F3C9BF] bg-[#FDF6F4] hover:bg-[#FCEFEB]', pill: 'bg-[#FDE3DD] text-[#B23A26]' },
  violet: { box: 'border-[#DCD3F3] bg-[#F8F6FE] hover:bg-[#F2EEFC]', pill: 'bg-[#EEE9FB] text-[#5B3FA8]' },
  green: { box: 'border-[#CFE8D7] bg-[#F4FBF6] hover:bg-[#EAF7EE]', pill: 'bg-[#E3F4E8] text-[#1F6B3A]' },
} as const;
export type TileTone = keyof typeof TILE_TONES;

/**
 * One tile: the whole card opens it; the links are their own buttons. headRight: the pill and the links sit on the
 * title row, aligned right (they wrap under the title when the tile is too narrow), with the detail line below.
 */
/** The Deal card collapsed: its tiles show as compact pills in the card's header (same instances, so their dialogs stay). */
export const TileCompactContext = createContext(false);
/** In the deal page's header row: a button the height of its neighbours (Comments, View results), with just the status pill. */
export const TileHeaderContext = createContext(false);

export function DealTile({ icon, label, pill, tone, dot = false, detail, onOpen, title, links, headRight = false, headerPill }: { icon: React.ReactNode; label: string; pill: string; tone: TileTone; dot?: boolean; detail?: string; onOpen?: () => void; title?: string; links?: React.ReactNode; headRight?: boolean; /** In the header row: this in place of the status pill. */ headerPill?: React.ReactNode }) {
  const t = TILE_TONES[tone];
  const compact = useContext(TileCompactContext);
  const header = useContext(TileHeaderContext);
  if (header)
    return (
      <button type="button" data-tile={label} onClick={onOpen} disabled={!onOpen} title={headerPill ? undefined : `${title ?? label}${detail ? ` · ${detail}` : ''}`} aria-label={`${label}: ${pill}${detail ? ` · ${detail}` : ''}`} className={`btn-secondary inline-flex flex-none items-center gap-2 whitespace-nowrap disabled:cursor-default disabled:opacity-100 [&_svg]:h-4 [&_svg]:w-4 ${t.box.replace(/hover:\S+/g, '')} hover:brightness-[.98]`}>
        {icon}
        <span className="max-sm:hidden">{label}</span>
        <span className="sm:hidden">{label.replace(/^Deal /, '')}</span>
        {headerPill ?? (
          <span className={`inline-flex items-center gap-1 rounded-full px-1.5 py-px text-[11px] font-bold transition-colors duration-200 ${t.pill}`}>
            {dot && <span aria-hidden="true" className="h-1.5 w-1.5 shrink-0 rounded-full bg-current" />}
            {/* Just the status: "Not started", not the detail (that's in the tooltip). */}
            {pill.split(' · ')[0]}
          </span>
        )}
      </button>
    );
  if (compact)
    return (
      <button type="button" onClick={onOpen} disabled={!onOpen} title={`${label}: ${pill}`} aria-label={`${label}: ${pill}`} className={`inline-flex max-w-full min-h-[24px] items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold whitespace-nowrap transition-colors duration-200 disabled:cursor-default [animation:fadeIn_.25s_ease-out] motion-reduce:[animation:none] [&_svg]:h-3 [&_svg]:w-3 ${t.pill}`}>
        {icon}
        {/* Icon + status (the icon says which: house = deal room, page = agreement); the name is in the tooltip. */}
        <span className="truncate">{pill}</span>
      </button>
    );
  const pillEl = (
    <span className={`inline-flex max-w-full items-center gap-1 rounded-full px-1.5 py-px text-[10.5px] font-bold transition-colors duration-200 ${t.pill}`}>
      {dot && <span aria-hidden="true" className="h-1.5 w-1.5 shrink-0 rounded-full bg-current" />}
      <span className="truncate">{pill}</span>
    </span>
  );
  const open = (children: React.ReactNode, cls: string) => (
    <button type="button" onClick={onOpen} disabled={!onOpen} title={title} aria-label={`${label}: ${pill}${detail ? ` · ${detail}` : ''}`} className={`${cls} text-left disabled:cursor-default after:absolute after:inset-0 after:content-['']`}>
      {children}
    </button>
  );
  const name = (
    <span className="flex items-center gap-1.5 text-[13px] font-bold text-teton-ink">
      {icon}
      {label}
    </span>
  );
  return (
    <div className={`relative min-w-0 rounded-[11px] border px-2.5 py-2 transition-colors duration-200 motion-reduce:transition-none ${t.box}`}>
      {headRight ? (
        <>
          <div className="flex min-h-[32px] items-center gap-1.5">
            {open(name, 'shrink-0')}
            {/* One row, aligned right; on a very narrow panel the links drop under the pill (never cut off). */}
            <span className="relative z-10 ml-auto flex min-w-0 flex-wrap items-center justify-end gap-x-1.5 gap-y-0.5 [&>button]:shrink-0 [&>button]:whitespace-nowrap [&>button]:text-[11px]">
              <span className="flex shrink-0 whitespace-nowrap">{pillEl}</span>
              {links}
            </span>
          </div>
          {detail && <span className="mt-0.5 block truncate text-[11px] text-teton-ui-gray" title={detail}>{detail}</span>}
        </>
      ) : (
        <>
          {open(
            <>
              {name}
              <span className="mt-1 flex">{pillEl}</span>
              {detail && <span className="mt-0.5 block truncate text-[11px] text-teton-ui-gray" title={detail}>{detail}</span>}
            </>,
            'block w-full min-h-[44px]',
          )}
          {links && <span className="relative z-10 mt-1 flex flex-wrap gap-x-3 gap-y-1">{links}</span>}
        </>
      )}
    </div>
  );
}
/**
 * A circular badge with the status's initials ("PR") that spreads into the full text ("Prospect Review") on hover,
 * like the Shared badges on the Deals table. It grows leftwards over the button's label, so the row never moves.
 */
export function StatusBadge({ short, full, cls }: { short: string; full: string; cls: string }) {
  return (
    <span className="relative inline-block h-[22px] w-[22px] flex-none">
      <span className={`group/sb absolute right-0 top-0 z-10 inline-flex h-[22px] max-w-[22px] items-center overflow-hidden whitespace-nowrap rounded-full text-[10px] font-bold ring-2 ring-transparent transition-[max-width,padding,box-shadow] duration-300 ease-out hover:max-w-[12rem] hover:px-2 hover:shadow-[0_3px_10px_rgba(20,24,30,.14)] hover:ring-white motion-reduce:transition-none ${cls}`}>
        <span className="w-[22px] flex-none text-center group-hover/sb:hidden">{short}</span>
        <span className="hidden group-hover/sb:inline">{full}</span>
      </span>
    </span>
  );
}

export interface SharedPerson {
  email: string;
  name: string;
  title: string | null;
  types: string[];
  /** YYYY-MM-DD: when it was shared with them. */
  at: string;
}
const mdy = (d: string) => `${d.slice(5, 7)}/${d.slice(8, 10)}/${d.slice(2, 4)}`;

/** The Deal Room button's "Shared" pill; hovering it (desktop) lists who it's shared with, one row each. */
function SharedPill({ people, note, cls }: { people: SharedPerson[]; note?: string; cls: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  const [shown, setShown] = useState(false);
  const types = useStakeholderTypes();
  const gone = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => void (gone.current && clearTimeout(gone.current)), []);
  const hide = () => {
    setShown(false);
    gone.current = setTimeout(() => setAt(null), 200);
  };
  const show = (e: React.PointerEvent) => {
    if (gone.current) clearTimeout(gone.current);
    if (e.pointerType !== 'mouse' || !window.matchMedia('(min-width: 768px)').matches || !ref.current) return;
    const r = ref.current.getBoundingClientRect();
    setAt({ x: r.left, y: r.bottom + 8 });
    setShown(true);
  };
  return (
    <span ref={ref} onPointerEnter={show} onPointerLeave={hide} className={`inline-flex items-center rounded-full px-1.5 py-px text-[11px] font-bold transition-colors duration-200 ${cls}`}>
      Shared
      {at && createPortal(<SharedTip people={people} note={note} at={at} shown={shown} types={types} />, document.body)}
    </span>
  );
}

function SharedTip({ people, note, at, shown, types }: { people: SharedPerson[]; note?: string; at: { x: number; y: number }; shown: boolean; types: ReturnType<typeof useStakeholderTypes> }) {
  const ref = useRef<HTMLDivElement>(null);
  const [x, setX] = useState(at.x);
  // Kept on screen: slid left when it would run past the right edge.
  useLayoutEffect(() => {
    const w = ref.current?.offsetWidth ?? 0;
    setX(Math.max(12, Math.min(at.x, window.innerWidth - w - 12)));
  }, [at.x, people.length]);
  return (
    <div
      ref={ref}
      role="tooltip"
      style={{ left: x, top: at.y }}
      className={`pointer-events-none fixed z-[80] w-max max-w-[calc(100vw-24px)] rounded-[10px] border border-[#E7E2D9] bg-white p-2.5 text-left shadow-[0_10px_30px_rgba(20,24,30,.16)] transition-[opacity,transform] duration-150 motion-reduce:transition-none ${shown ? 'translate-y-0 opacity-100 [animation:fadeIn_.15s_ease-out] motion-reduce:[animation:none]' : '-translate-y-1 opacity-0'}`}
    >
      <div className="mb-1.5 px-1 text-[10px] font-bold uppercase tracking-[1.2px] text-[#8A919C]">
        Shared with {people.length} {people.length === 1 ? 'person' : 'people'}{note ? ` · ${note}` : ''}
      </div>
      <table className="border-separate border-spacing-x-1 border-spacing-y-0.5 text-[12px]">
        <tbody>
          {people.map((p) => (
            <tr key={p.email}>
              <td className="whitespace-nowrap font-semibold text-teton-ink">{p.name}</td>
              <td className="whitespace-nowrap text-[#6B7380]">{p.title ?? ''}</td>
              <td className="whitespace-nowrap">
                <span className="inline-flex gap-1">
                  <TypePills p={p} all={types.all} order={types.order} small />
                </span>
              </td>
              <td className="whitespace-nowrap pl-2 text-right tabular-nums text-[#8A919C]">{mdy(p.at)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Ask the deal room tile to open the Share dialog. */
export const OPEN_SHARE = 'teton:open-share';
export const openShare = () => window.dispatchEvent(new CustomEvent(OPEN_SHARE));
export const tileLink = 'min-h-[28px] text-[11.5px] font-semibold text-[#1F5FB5] hover:underline';

const HouseIcon = () => (
  <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M3 10.5 12 4l9 6.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" />
  </svg>
);

export function DealRoomTile({ quoteId, version, canShare = true }: { quoteId: number; /** The active saved version (none yet: only the deal room can be shared). */ version?: { id: number; versionNo: number } | null; canShare?: boolean }) {
  const [link, setLink] = useState<Link | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [room, setRoom] = useState(false);
  const [items, setItems] = useState(0);
  const [opened, setOpened] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [editing, setEditing] = useState(false);
  // The stage stepper's "Share proposal" opens this dialog.
  useEffect(() => {
    const on = () => canShare && setSharing(true);
    window.addEventListener(OPEN_SHARE, on);
    return () => window.removeEventListener(OPEN_SHARE, on);
  }, [canShare]);
  // Arriving from the Deals page's Resend / Extend (?share=1): open the Share dialog once.
  useEffect(() => {
    if (!canShare || typeof window === 'undefined') return;
    const u = new URL(window.location.href);
    if (u.searchParams.get('share') !== '1') return;
    setSharing(true);
    u.searchParams.delete('share');
    window.history.replaceState(null, '', u.pathname + (u.search ? u.search : '') + u.hash);
  }, [canShare]);
  const [roomVersion, setRoomVersion] = useState<number | null>(null);
  const [sharedWith, setSharedWith] = useState<SharedPerson[]>([]);
  const load = useCallback(() => {
    void fetch(`/api/quotes/${quoteId}/share`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { sharedWith?: SharedPerson[]; link?: Link | null; canRoom?: boolean; roomVersionId?: number | null; room?: { resources: number }; lastOpened?: string | null } | null) => {
        setLink(j?.link ?? null);
        setSharedWith(j?.sharedWith ?? []);
        // The deal room can be built from the start (before there's a link), by people who can edit it.
        setRoom(!!j?.canRoom);
        setRoomVersion(j?.roomVersionId ?? null);
        setItems(j?.room?.resources ?? 0);
        setOpened(j?.lastOpened ?? null);
        setLoaded(true);
      });
  }, [quoteId]);
  useEffect(load, [load]);
  const roomOnly = link?.content === 'room';
  const canOpen = room && roomVersion != null;
  // From a notification (?room=activity, ?room=1 with ?comment=…, ?resources=1): open the deal room editor once.
  const [startActivity, setStartActivity] = useState(false);
  useEffect(() => {
    if (!canOpen || typeof window === 'undefined') return;
    const u = new URL(window.location.href);
    const want = u.searchParams.get('room') ?? (u.searchParams.get('resources') === '1' ? '1' : null);
    if (!want) return;
    setStartActivity(want === 'activity');
    setEditing(true);
    u.searchParams.delete('room');
    u.searchParams.delete('resources');
    window.history.replaceState(null, '', u.pathname + u.search + u.hash);
  }, [canOpen]);
  if (!loaded || (!canOpen && !link && !canShare)) return null;
  const copy = async () => {
    if (!link) return;
    const url = `${window.location.origin}/p/${link.token}`;
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      window.prompt('Copy the link:', url);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };
  const people = link?.people?.length ?? 0;
  const pill = !link ? 'Not shared' : !people ? 'Team only' : `Shared${link.calcOnly ? ' · ROI calculator only' : link.matrixOnly ? ' · Decision matrix only' : ''} · ${people} ${people === 1 ? 'person' : 'people'}`;
  const itemsText = items ? `${items} item${items === 1 ? '' : 's'}` : 'No items yet';
  const detail = !link ? '' : [itemsText, opened ? `opened ${sinceLabel(opened)}` : people ? 'not opened yet' : ''].filter(Boolean).join(' · ');
  // Sharing the proposal happens on the proposal page; here only while there's no proposal on the link yet.
  const showShare = canShare && (!version || !link || roomOnly);
  return (
    <>
      <DealTile
        headRight
        icon={<HouseIcon />}
        label="Deal Room"
        pill={pill}
        tone={link && people ? 'blue' : 'grey'}
        headerPill={link && people ? <SharedPill people={sharedWith} note={link.calcOnly ? 'ROI calculator only' : link.matrixOnly ? 'Decision matrix only' : undefined} cls={TILE_TONES.blue.pill} /> : undefined}
        detail={detail}
        onOpen={canOpen ? () => setEditing(true) : showShare ? () => setSharing(true) : undefined}
        title={!link ? 'Build the deal room; nobody sees it until you share it' : !people ? 'Only your team can open the link so far' : 'Open the deal room editor'}
        links={
          showShare || link ? (
            <>
              {showShare && (
                <button type="button" className={tileLink} onClick={() => setSharing(true)} aria-haspopup="dialog" title={version ? 'Share the proposal and deal room with your prospect' : 'Share the deal room now; add the proposal once a version is saved'}>
                  Share…
                </button>
              )}
              {link && (
                <button type="button" className={`${tileLink} transition-colors duration-200 ${copied ? '!text-[#2E9E5B]' : ''}`} onClick={() => void copy()} title={link.calcOnly ? 'Copy the public link to the ROI calculator' : link.matrixOnly ? 'Copy the public link to the decision matrix' : roomOnly ? 'Copy the public link to the deal room (no proposal on it yet)' : 'Copy the public link to the proposal'}>
                  {copied ? '✓ Copied' : 'Copy link'}
                </button>
              )}
            </>
          ) : undefined
        }
      />
      {sharing && createPortal(<ShareDialog quoteId={quoteId} versionId={version?.id ?? null} versionNo={version?.versionNo ?? null} onClose={() => (setSharing(false), load())} />, document.body)}
      {editing && createPortal(
        <ResourcesEditor
          quoteId={quoteId}
          versionId={link?.versionId ?? roomVersion ?? 0}
          linkUrl={link ? `${window.location.origin}/p/${link.token}` : null}
          startWithActivity={startActivity}
          onClose={() => (setEditing(false), setStartActivity(false), load())}
        />,
        document.body,
      )}
    </>
  );
}
