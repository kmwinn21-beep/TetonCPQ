'use client';

/**
 * Beside "View proposal" on the deal page: "Share" (the Share dialog, which also works before any version is saved:
 * the deal room can go out on its own), and once the deal has a shared link, "Copy Proposal Link" ("Copy Deal Room
 * Link" while it has no proposal) and, when its Resources tab is on, "Deal Room" (the deal room editor).
 */
import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { ShareDialog } from '@/components/share/ShareDialog';
import { ResourcesEditor } from '@/components/resources/ResourcesEditor';

type Link = { token: string; versionId: number; content?: 'both' | 'room'; people?: Array<{ email: string }> };

export function DealLinkButtons({ quoteId, version, canShare = true }: { quoteId: number; /** The active saved version (none yet: only the deal room can be shared). */ version?: { id: number; versionNo: number } | null; canShare?: boolean }) {
  const [link, setLink] = useState<Link | null>(null);
  const [room, setRoom] = useState(false);
  const [copied, setCopied] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [editing, setEditing] = useState(false);
  const [roomVersion, setRoomVersion] = useState<number | null>(null);
  const load = useCallback(() => {
    void fetch(`/api/quotes/${quoteId}/share`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { link?: Link | null; canRoom?: boolean; roomVersionId?: number | null } | null) => {
        setLink(j?.link ?? null);
        // The deal room can be built from the start (before there's a link), by people who can edit it.
        setRoom(!!j?.canRoom);
        setRoomVersion(j?.roomVersionId ?? null);
      });
  }, [quoteId]);
  useEffect(load, [load]);
  const roomOnly = link?.content === 'room';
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
  return (
    <>
      {/* Sharing the proposal happens on the proposal page; here only while there's no proposal on the link yet. */}
      {canShare && (!version || !link || roomOnly) && (
        <button type="button" className="btn-secondary whitespace-nowrap" onClick={() => setSharing(true)} aria-haspopup="dialog" title={version ? 'Share the proposal and deal room with your prospect' : 'Share the deal room now; add the proposal once a version is saved'}>
          Share
        </button>
      )}
      {link && (
        <button type="button" className={`btn-secondary whitespace-nowrap transition-colors duration-200 motion-reduce:transition-none ${copied ? '!bg-[#2E9E5B] !text-white !border-[#2E9E5B]' : ''}`} onClick={() => void copy()} title={roomOnly ? 'Copy the public link to the deal room (no proposal on it yet)' : 'Copy the public link to the proposal'}>
          {copied ? '✓ Copied' : (
            <>
              <span className="sm:hidden">Copy link</span>
              <span className="hidden sm:inline">{roomOnly ? 'Copy Deal Room Link' : 'Copy Proposal Link'}</span>
            </>
          )}
        </button>
      )}
      {room && roomVersion != null && (
        <button type="button" className="btn-secondary whitespace-nowrap inline-flex items-center gap-1.5" onClick={() => setEditing(true)} title={!link ? 'Build the deal room; nobody sees it until you share it' : !link.people?.length ? 'Only your team can open the link so far' : 'Open the deal room editor'}>
          Deal Room
          {(!link || !link.people?.length) && <span className="rounded-full bg-[#F1EEE8] px-2 py-px text-[10.5px] font-bold text-[#6E737B]">{!link ? 'Not shared' : 'Team only'}</span>}
        </button>
      )}
      {/* On the page itself: the header these buttons sit in would otherwise hold the dialogs. */}
      {sharing && createPortal(<ShareDialog quoteId={quoteId} versionId={version?.id ?? null} versionNo={version?.versionNo ?? null} onClose={() => (setSharing(false), load())} />, document.body)}
      {editing && createPortal(
        <ResourcesEditor
          quoteId={quoteId}
          versionId={link?.versionId ?? roomVersion ?? 0}
          linkUrl={link ? `${window.location.origin}/p/${link.token}` : null}
          onClose={() => (setEditing(false), load())}
          onAddPeople={canShare ? () => (setEditing(false), load(), setSharing(true)) : undefined}
        />,
        document.body,
      )}
    </>
  );
}
