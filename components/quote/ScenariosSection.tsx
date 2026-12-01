'use client';

/**
 * Deal inputs, Products & pricing: the Scenarios section. Other options shown alongside the deal, each worked out from
 * it (so they follow every change to communities, beds and the pilot), saved with each version. The same editor as the
 * proposal's Options drawer, plus "Make this the deal".
 */
import { useState } from 'react';
import { useFormContext, useWatch } from 'react-hook-form';
import type { PriceBook } from '@/lib/pricing/catalog';
import type { QuoteDraft } from '@/lib/quote/draft';
import { makeScenarioDeal, normalizeScenarios, type Scenario } from '@/lib/quote/scenarios';
import { Collapse, ReadOnlyContext, Section } from '@/components/form/fields';
import { useContext } from 'react';
import { CompareOptions, ScenariosEditor, newScenario } from './ScenariosEditor';

export function ScenariosSection({ book }: { book: PriceBook }) {
  const { control, setValue, getValues } = useFormContext<QuoteDraft>();
  const d = useWatch({ control }) as QuoteDraft;
  const readOnly = useContext(ReadOnlyContext);
  const scenarios = normalizeScenarios(d.scenarios);
  const [compare, setCompare] = useState(false);
  const set = (list: Scenario[]) => setValue('scenarios', list, { shouldDirty: true });
  const makeDeal = (id: string) => {
    const now = getValues();
    const next = makeScenarioDeal(now, id, book);
    // Every input the scenario changes (products, how they buy, prices), then the scenarios themselves.
    for (const k of Object.keys(next) as Array<keyof QuoteDraft>) {
      if (JSON.stringify(next[k]) !== JSON.stringify(now[k])) setValue(k, next[k] as never, { shouldDirty: true });
    }
  };
  const on = scenarios.filter((s) => s.on).length;
  return (
    <Section
      id="scenarios"
      title="Scenarios"
      description="Other options to show alongside the deal: worked out from it, so they follow every change to communities, beds and the pilot."
      summary={scenarios.length ? `${scenarios.length} scenario${scenarios.length === 1 ? '' : 's'}${on < scenarios.length ? ` · ${on} shown` : ''}` : undefined}
      interactive
      aside={
        <div className="flex flex-wrap gap-2">
          <button type="button" className="h-8 px-3 rounded-lg border border-teton-pale-gray bg-white text-[12.5px] font-semibold hover:bg-teton-almost-white" aria-expanded={compare} onClick={() => setCompare((v) => !v)}>
            ⇄ Compare options
          </button>
          <button type="button" className="h-8 px-3 rounded-lg bg-teton-ink text-white text-[12.5px] font-semibold" onClick={() => set([...scenarios, newScenario(d)])}>
            + Add scenario
          </button>
        </div>
      }
    >
      <Collapse open={compare && !readOnly}>
        <div className="mb-3 rounded-xl border border-teton-off-white p-3">
          <CompareOptions
            base={d}
            scenarios={scenarios}
            onCancel={() => setCompare(false)}
            onAdd={(list) => {
              set(list);
              setCompare(false);
            }}
          />
        </div>
      </Collapse>
      <ScenariosEditor base={d} book={book} scenarios={scenarios} onChange={set} onMakeDeal={readOnly ? undefined : makeDeal} readOnly={readOnly} />
      <p className="mt-3 text-[11.5px] text-teton-ui-gray">
        Scenarios are saved with each version, so a sent proposal keeps its figures. In the proposal, Compare options adds the comparison pages.
      </p>
    </Section>
  );
}
