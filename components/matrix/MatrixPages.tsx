'use client';

import { useEffect, useState } from 'react';
import { DecisionMatrix } from './DecisionMatrix';
import type { MxScores, MxSetup, MxShare, MxState } from '@/lib/matrix/model';
import { useTrack } from '@/lib/usage/track';

async function send(url: string, body: unknown) {
  const res = await fetch(url, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error ?? 'Couldn’t save');
}

function useMatrix(url: string) {
  const [m, setM] = useState<MxState | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    fetch(url, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : { matrix: null }))
      .then((j: { matrix: MxState | null }) => live && setM(j.matrix))
      .catch(() => live && setM(null));
    return () => {
      live = false;
    };
  }, [url]);
  return m;
}

/** The decision matrix in the prospect's deal room: their team's setup, everyone's scores, theirs to change. */
export function ProspectMatrix({ token }: { token: string }) {
  const url = `/api/share/${encodeURIComponent(token)}/matrix`;
  const m = useMatrix(url);
  if (m === undefined) return <p className="px-8 pt-8 text-[14px] text-teton-ui-gray">Loading the decision matrix…</p>;
  if (!m) return <p className="px-8 pt-8 text-[14px] text-teton-ui-gray">The decision matrix isn’t available right now.</p>;
  return (
    <div className="px-3 sm:px-6 lg:px-8 pt-4 sm:pt-6 pb-28 sm:pb-16 max-w-[1240px] mx-auto">
      <DecisionMatrix
        initial={m}
        api={
          m.canEdit && !m.rep
            ? {
                saveSetup: (setup: MxSetup) => send(url, { setup }),
                saveMine: (p: { scores?: MxScores; share?: MxShare }) => send(url, p),
              }
            : null
        }
      />
    </div>
  );
}

/** The deal room editor's Page tab: the prospect's matrix as Teton may see it (read only). */
export function RepMatrix({ quoteId }: { quoteId: number }) {
  useTrack('matrix', quoteId);
  const m = useMatrix(`/api/quotes/${quoteId}/resources/matrix`);
  if (m === undefined) return <p className="mt-4 text-[13px] text-teton-ui-gray">Loading…</p>;
  if (!m) return <p className="mt-4 text-[13px] text-teton-ui-gray">No decision matrix in this deal room.</p>;
  return (
    <div className="mt-4">
      <DecisionMatrix initial={m} api={null} />
    </div>
  );
}
