'use client';

/** The deal room editor's Page view for a document card: its real pages, as the prospect will read them. */
import { useEffect, useState } from 'react';
import type { BcDoc } from '@/lib/proposal/layout';
import { DocPages, type DocReadCtx } from '@/components/share/ProspectDocReader';

type Got = { doc: BcDoc | null; from?: 'shared' | 'working'; ctx?: DocReadCtx };

export function RepDocPreview({ quoteId, docId, versionId, stamp }: { quoteId: number; docId: string; versionId: number | null; /** Changes when the room data reloads, to fetch again. */ stamp: unknown }) {
  const [got, setGot] = useState<Got | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    let live = true;
    setError(false);
    fetch(`/api/quotes/${quoteId}/resources/doc?doc=${encodeURIComponent(docId)}${versionId ? `&version=${versionId}` : ''}`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((j: Got) => live && setGot(j))
      .catch(() => live && setError(true));
    return () => {
      live = false;
    };
  }, [quoteId, docId, versionId, stamp]);

  if (error) return <p className="mt-4 rounded-[14px] border border-[#E8E4DC] bg-white p-6 text-center text-[13px] text-teton-ui-gray">Couldn&apos;t load this document. Try again in a moment.</p>;
  if (!got) return <p className="mt-4 p-6 text-center text-[13px] text-teton-ui-gray">Loading the document…</p>;
  if (!got.doc || !got.ctx) return <p className="mt-4 rounded-[14px] border border-[#E8E4DC] bg-white p-6 text-center text-[13px] text-teton-ui-gray">This document isn&apos;t in a saved version with figures yet. Save a version of the proposal and it shows here.</p>;
  return (
    <div className="mt-4">
      <p className="mb-3 text-[12px] text-teton-ui-gray">
        {got.from === 'shared' ? `What the prospect reads: the copy in v${got.ctx.versionNo}, the version the link shares.` : `The copy in v${got.ctx.versionNo}. The prospect sees the copy in the version the link shares.`} Change its pages in the proposal.
      </p>
      <div className="overflow-x-auto rounded-[18px] border border-[#E8E4DC] bg-[#F1EEE8] p-2 sm:p-4">
        <div className="proposal-doc mx-auto max-w-[8.5in]">
          <DocPages doc={got.doc} c={got.ctx} id="room-doc-rep" />
        </div>
      </div>
    </div>
  );
}
