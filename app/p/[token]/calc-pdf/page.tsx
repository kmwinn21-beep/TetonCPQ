import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getDb } from '@/lib/db/client';
import { linkByToken, linkState } from '@/lib/data/shareLinks';
import { prospectSession } from '@/lib/auth/prospect';
import { calcForLink, numbersFor } from '@/lib/data/roiCalc';
import { sanitizeOverrides } from '@/lib/roiCalc/calc';
import { CalcPdf } from '@/components/roiCalc/RoiCalcPage';
import { MoneyProvider } from '@/components/money';
import { dealMoney } from '@/lib/data/markets';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'ROI calculator — Teton', robots: { index: false, follow: false } };

/**
 * The calculator's two landscape pages and nothing else, for the headless browser that makes its PDF
 * (`/api/share/[token]/calculator/pdf`). ?o= carries the numbers on screen; without it, the person's saved ones.
 */
export default async function CalcPdfPage({ params, searchParams }: { params: { token: string }; searchParams: { o?: string } }) {
  const db = await getDb();
  const l = await linkByToken(db, params.token);
  const who = l && linkState(l) === 'ok' ? await prospectSession(l) : null;
  if (!l || !who) notFound();
  const c = await calcForLink(db, l, who);
  if (!c) notFound();
  let overrides = {};
  if (c.canEdit) {
    let raw: unknown = null;
    try {
      raw = searchParams.o ? JSON.parse(searchParams.o) : null;
    } catch {
      raw = null;
    }
    overrides = raw ? sanitizeOverrides(raw, { lockPerf: c.lockPerf }) : who.team ? {} : await numbersFor(db, l.dealId, who.email, c.lockPerf);
  }
  const person = c.canEdit ? l.people.find((x) => x.email === who.email.trim().toLowerCase())?.name ?? null : null;
  return (
    <MoneyProvider format={await dealMoney(db, l.dealId)}>
      <CalcPdf draft={c.draft} outputs={c.outputs} overrides={overrides} person={person} standalone={l.calcOnly || !c.canEdit} />
    </MoneyProvider>
  );
}
