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

type Link = { token: string; versionId: number; content?: 'both' | 'room' };

export function DealLinkButtons({ quoteId, version, canShare = true }: { quoteId: number; /** The active saved version (none yet: only the deal room can be shared). */ version?: { id: number; versionNo: number } | null; canShare?: boolean }) {
  const [link, setLink] = useState<Link | null>(null);
  const [room, setRoom] = useState(false);
  const [copied, setCopied] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [editing, setEditing] = useState(false);
  const load = useCallback(() => {
    void fetch(`/api/quotes/${quoteId}/share`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { link?: Link | null; roomEnabled?: boolean; canEdit?: boolean } | null) => {
        setLink(j?.link ?? null);
        // The editor opens for people who can change the deliverables.
        setRoom(!!j?.roomEnabled && j?.canEdit !== false);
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
          {version || link ? 'Share' : 'Share deal room'}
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
      {link && room && (
        <button type="button" className="btn-secondary whitespace-nowrap" onClick={() => setEditing(true)} title="Open the deal room editor">
          Deal Room
        </button>
      )}
      {/* On the page itself: the header these buttons sit in would otherwise hold the dialogs. */}
      {sharing && createPortal(<ShareDialog quoteId={quoteId} versionId={version?.id ?? null} versionNo={version?.versionNo ?? null} onClose={() => (setSharing(false), load())} />, document.body)}
      {editing && link && createPortal(<ResourcesEditor quoteId={quoteId} versionId={link.versionId} linkUrl={`${window.location.origin}/p/${link.token}`} onClose={() => setEditing(false)} />, document.body)}
    </>
  );
}
