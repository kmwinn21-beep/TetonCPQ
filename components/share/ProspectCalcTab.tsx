'use client';

/**
 * The ROI calculator as its own tab on the prospect's link (the rep ticked it in Share beside the proposal or the deal
 * room): this person's numbers, saved for them, on the shared version's figures.
 */
import type { QuoteDraft } from '@/lib/quote/draft';
import type { StoredOutputs } from '@/lib/quote/outputs';
import { RoiCalcPage } from '@/components/roiCalc/RoiCalcPage';
import { useCalcNumbers } from '@/components/roiCalc/useCalcNumbers';
import { useProspectCalcNotes } from '@/components/roiCalc/CalcNotes';

export interface CalcTabData {
  title: string;
  resourceId: number;
  draft: QuoteDraft;
  outputs: StoredOutputs;
}

export function ProspectCalcTab({ token, c, onDownload }: { token: string; c: CalcTabData; onDownload: () => void }) {
  const cn = useCalcNumbers(token, true);
  const notes = useProspectCalcNotes(token);
  return (
    <main className="min-w-0 [animation:fadeIn_.2s_ease-out] motion-reduce:[animation:none]">
      {cn.ready ? (
        <RoiCalcPage
          draft={c.draft}
          outputs={c.outputs}
          overrides={cn.canEdit ? cn.overrides : {}}
          onChange={cn.canEdit ? cn.change : undefined}
          standalone={!cn.canEdit}
          lockPerf={cn.lockPerf}
          title={c.title}
          welcome={cn.welcome}
          onWelcomeDone={cn.doneWelcome}
          person={cn.name}
          pdfFile={(o) => `/api/share/${encodeURIComponent(token)}/calculator/pdf?o=${encodeURIComponent(JSON.stringify(o))}`}
          onDownload={onDownload}
          notes={notes.slots}
        />
      ) : (
        <p className="px-8 pt-8 text-[14px] text-teton-ui-gray">Loading your numbers…</p>
      )}
      {notes.ui}
    </main>
  );
}
