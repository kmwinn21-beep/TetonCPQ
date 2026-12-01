'use client';

/**
 * The proposal toolbar's options control. With no comparison yet: "Compare options", which adds the standard scenarios
 * (with E-Call, as a purchase, or both) and the comparison pages. After that: "Options (n)", a drawer with the
 * Scenarios editor (the same one as the deal inputs) and the choice of a full comparison (three pages) or one page.
 * Scenarios edited here are this proposal's own (the saved version's inputs can't change).
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { pricedDraft } from '@/lib/pricing/lineup';
import { createPortal } from 'react-dom';
import type { PriceBook } from '@/lib/pricing/catalog';
import type { QuoteDraft } from '@/lib/quote/draft';
import { shownOptions, type Scenario } from '@/lib/quote/scenarios';
import { bcPagesOf } from '@/lib/proposal/bcPages';
import { cmpMode, scenariosOf, withCmpPages } from '@/lib/proposal/comparison';
import type { ProposalLayout } from '@/lib/proposal/layout';
import { Collapse } from '@/components/form/fields';
import { SegGroup } from '@/components/form/SegGroup';
import { CompareOptions, ScenariosEditor, newScenario } from '@/components/quote/ScenariosEditor';
import { useProposalText } from './EditableText';

const btn = 'inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium border whitespace-nowrap';

export function ProposalOptions({ draft: raw, book }: { draft: QuoteDraft; book: PriceBook }) {
  // Priced as the proposal shows it (items the line-up takes away are free).
  const draft = useMemo(() => pricedDraft(raw), [raw]);
  const { layout, setLayout } = useProposalText();
  const scenarios = scenariosOf(draft, layout);
  const pages = bcPagesOf(layout);
  const mode = cmpMode(pages);
  const n = shownOptions(draft, scenarios).length;
  const [pop, setPop] = useState(false);
  const [popOut, setPopOut] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [drawerOut, setDrawerOut] = useState(false);
  const [compare, setCompare] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const closePop = () => {
    setPopOut(true);
    setTimeout(() => {
      setPop(false);
      setPopOut(false);
    }, 150);
  };
  const closeDrawer = () => {
    setDrawerOut(true);
    setTimeout(() => {
      setDrawer(false);
      setDrawerOut(false);
    }, 200);
  };
  useEffect(() => {
    if (!pop) return;
    const away = (e: MouseEvent) => !box.current?.contains(e.target as Node) && closePop();
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && closePop();
    document.addEventListener('mousedown', away);
    window.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', away);
      window.removeEventListener('keydown', esc);
    };
  }, [pop]);
  useEffect(() => {
    if (!drawer) return;
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && closeDrawer();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [drawer]);

  const setScenarios = (list: Scenario[]) => setLayout((l) => ({ ...l, bcScenarios: list }));
  const setMode = (m: 'full' | 'one' | null) => setLayout((l): ProposalLayout => ({ ...l, bcPages: withCmpPages(bcPagesOf(l), m) }));
  const has = scenarios.length > 0 || !!mode;

  const goToPages = () =>
    setTimeout(() => {
      const el = document.querySelector<HTMLElement>('[data-bc-page="cmp-1"], [data-bc-page="cmp-one"]');
      el?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
    }, 250);

  if (!has)
    return (
      <div ref={box} className="relative">
        <button type="button" aria-haspopup="dialog" aria-expanded={pop} onClick={() => (pop ? closePop() : setPop(true))} aria-label="Compare options" className={`${btn} border-white/30 hover:bg-white/10`} title="Add other options to compare with the deal">
          <span aria-hidden="true">⇄</span>
          <span className="hidden sm:inline lg:hidden xl:inline" data-hide-at="2">Compare options</span>
        </button>
        {pop && (
          <div
            role="dialog"
            aria-label="Compare options"
            className={`absolute left-0 lg:left-auto lg:right-0 top-full mt-1.5 z-50 whitespace-normal text-left w-[min(380px,calc(100vw-24px))] rounded-xl bg-white text-teton-ink shadow-[0_14px_34px_rgba(0,0,0,.25)] p-3 ${popOut ? 'opacity-0 scale-[.98] transition duration-150' : '[animation:fadeScale_.15s_ease-out]'} motion-reduce:[animation:none] motion-reduce:transition-none`}
          >
            <p className="text-[14px] font-bold mb-1.5">Compare options</p>
            <CompareOptions
              base={draft}
              scenarios={scenarios}
              onCancel={closePop}
              onAdd={(list) => {
                setLayout((l) => ({ ...l, bcScenarios: list, bcPages: withCmpPages(bcPagesOf(l), 'full') }));
                closePop();
                goToPages();
              }}
            />
          </div>
        )}
      </div>
    );

  return (
    <>
      <button type="button" aria-haspopup="dialog" aria-expanded={drawer} onClick={() => (drawer ? closeDrawer() : setDrawer(true))} aria-label={`Options (${n})`} className={`${btn} border-[#E8A13A] bg-[#FFF7E8] text-teton-ink font-semibold hover:bg-white`} title="The options compared with the deal">
        <span aria-hidden="true">⇄</span>
        <span className="hidden sm:inline lg:hidden xl:inline" data-hide-at="2">Options</span>
        <span className="min-w-[18px] h-[18px] px-1.5 rounded-full bg-[#D9553F] text-white text-[10.5px] font-extrabold grid place-items-center">{n}</span>
      </button>
      {drawer &&
        createPortal(
          <div className="fixed inset-0 z-[60] pointer-events-none" data-edit-ui>
            <div className={`absolute inset-0 bg-black/20 pointer-events-auto transition-opacity duration-200 motion-reduce:transition-none ${drawerOut ? 'opacity-0' : 'opacity-100'}`} onClick={closeDrawer} aria-hidden="true" />
            <div
              ref={panel}
              role="dialog"
              aria-label="Options"
              className={`pointer-events-auto absolute right-0 top-0 h-full w-[min(720px,100vw)] bg-white text-teton-ink shadow-[-12px_0_32px_rgba(21,24,29,.18)] flex flex-col ${drawerOut ? 'drawer-out' : 'drawer-in'}`}
              style={{ fontFamily: 'Inter, system-ui, sans-serif' }}
            >
              <div className="flex items-center gap-2 px-5 pt-4 pb-3 border-b border-teton-off-white">
                <h3 className="flex-1 text-[16px] font-bold">Scenarios</h3>
                <button type="button" className="w-9 h-9 rounded-lg border border-teton-pale-gray text-teton-ui-gray" onClick={closeDrawer} aria-label="Close">
                  ✕
                </button>
              </div>
              <div className="flex-1 overflow-y-auto overscroll-contain px-5 py-4 space-y-5">
                <section>
                  <p className="text-[10.5px] font-bold uppercase tracking-[.8px] text-teton-ui-gray mb-1.5">How the comparison is laid out</p>
                  <SegGroup label="Comparison pages" thumbClass="bg-teton-ink" className="inline-flex flex-wrap rounded-lg bg-[#F1EEE8] p-0.5 text-[12.5px]">
                    {([['full', 'Full comparison · 3 pages'], ['one', 'One page'], ['off', 'Not in the proposal']] as const).map(([v, label]) => {
                      const on = (mode ?? 'off') === v;
                      return (
                        <button key={v} type="button" role="radio" aria-checked={on} onClick={() => setMode(v === 'off' ? null : v)} className={`px-3 py-1.5 rounded-md transition-colors duration-200 motion-reduce:transition-none ${on ? 'text-white font-semibold' : 'text-teton-dark-gray hover:bg-white/60'}`}>
                          {label}
                        </button>
                      );
                    })}
                  </SegGroup>
                  <p className="mt-1.5 text-[12px] text-teton-ui-gray">
                    Both use the one pagers’ layout: the scope cards, what gets installed, the pilot and the pricing tables. The full version adds What’s included, the line items and the year-by-year comparison. Option cards are added from the Add menu.
                  </p>
                </section>
                <section>
                  <div className="flex flex-wrap items-center gap-2 mb-2">
                    <p className="flex-1 text-[10.5px] font-bold uppercase tracking-[.8px] text-teton-ui-gray">In this proposal</p>
                    <button type="button" className="h-8 px-3 rounded-lg border border-teton-pale-gray text-[12.5px] font-semibold hover:bg-teton-almost-white" aria-expanded={compare} onClick={() => setCompare((v) => !v)}>
                      ⇄ Compare options
                    </button>
                    <button type="button" className="h-8 px-3 rounded-lg bg-teton-ink text-white text-[12.5px] font-semibold" onClick={() => setScenarios([...scenarios, newScenario(draft)])}>
                      + Add scenario
                    </button>
                  </div>
                  <Collapse open={compare}>
                    <div className="mb-3 rounded-xl border border-teton-off-white p-3">
                      <CompareOptions
                        base={draft}
                        scenarios={scenarios}
                        onCancel={() => setCompare(false)}
                        onAdd={(list) => {
                          setScenarios(list);
                          setCompare(false);
                        }}
                      />
                    </div>
                  </Collapse>
                  <ScenariosEditor base={draft} book={book} scenarios={scenarios} onChange={setScenarios} />
                  <p className="mt-3 text-[11.5px] text-teton-ui-gray">
                    These scenarios belong to this proposal. To make one the deal, use the Scenarios section in the deal inputs (Products &amp; pricing).
                    {layout.bcScenarios && draft.scenarios?.length ? (
                      <>
                        {' '}
                        <button type="button" className="underline font-semibold" onClick={() => setLayout((l) => ({ ...l, bcScenarios: undefined }))}>
                          Use the deal’s scenarios instead
                        </button>
                      </>
                    ) : null}
                  </p>
                </section>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
