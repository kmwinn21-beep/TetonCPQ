/**
 * The commission calculator's math: the 2026 US plan (New Logo ARR and Logo Points with their kickers, expansions at
 * 1%). Pure and browser-safe. The rates that differ per rep (the at-target ARR rate, a Logo Point's value, the points
 * per account size) come from Settings → Commission, and a rep can change them for their own session.
 *
 * - New Logo ARR: the pilot annualized (a 3-month pilot's value × 4; a longer one, its first 12 months).
 * - Commissionable ARR: New Logo ARR less any installation waiver deduction (case by case; 0 unless entered).
 * - Both components are paid on a year-to-date basis: what's owed with this deal, less what was owed before it. Past
 *   a kicker, the kicker rate applies to everything this year (the catch-up), and only then.
 * - Paid in two halves: at signature and at pilot conversion (an expansion: at community go-live), once cash is in.
 */

export const PLAN = {
  arrKicker: 625_000,
  arrKickerRate: 0.065,
  pointsKicker: 45,
  pointsKickerMultiple: 1.25,
  expansionRate: 0.01,
  minBeds: 20,
  standardPilotMonths: 3,
  largeDealReview: 50_000,
  largeDealOverride: 5_000_000,
} as const;

/** Logo Points by account size: from `minBeds` beds (AL + MC at the account) up, this many points. */
export interface Tier {
  minBeds: number;
  points: number;
}

/** The points for an account of `som` beds: the highest tier it reaches (0 below the first). */
export function pointsFor(tiers: Tier[], som: number): number {
  let out = 0;
  for (const t of [...tiers].sort((a, b) => a.minBeds - b.minBeds)) if (som >= t.minBeds) out = t.points;
  return out;
}

/** Tiers as typed in Settings: whole numbers, at least 0, one per size, in order. */
export function cleanTiers(input: unknown): Tier[] {
  if (!Array.isArray(input)) throw Object.assign(new Error('Tiers must be a list'), { status: 400 });
  const out: Tier[] = [];
  for (const x of input) {
    const minBeds = Number((x as Tier)?.minBeds);
    const points = Number((x as Tier)?.points);
    if (!Number.isFinite(minBeds) || !Number.isFinite(points) || minBeds < 0 || points < 0) throw Object.assign(new Error('Each tier needs beds and points of 0 or more'), { status: 400 });
    if (out.some((t) => t.minBeds === Math.round(minBeds))) throw Object.assign(new Error(`Two tiers start at ${Math.round(minBeds)} beds`), { status: 400 });
    out.push({ minBeds: Math.round(minBeds), points: Math.round(points * 100) / 100 });
  }
  return out.sort((a, b) => a.minBeds - b.minBeds);
}

export type DealKind = 'pilot' | 'expansion';

export interface CalcInput {
  kind: DealKind;
  beds: number;
  /** Per bed per month (the pilot rate for a pilot). */
  rate: number;
  /** Pilot length (pilots only). */
  months: number;
  /** Taken off New Logo ARR before rates apply (pilots only). */
  waiverDeduction: number;
  /** Logo Points this deal earns (pilots only). */
  points: number;
  /** The at-target (1x) New Logo ARR rate, as a fraction (0.05 = 5%). */
  arrRate: number;
  pointValue: number;
  /** This year before this deal. */
  ytdArr: number;
  ytdPoints: number;
  /** At 50%+ of the year-to-date target this quarter (below: $0 this quarter, paid later). */
  pacing: boolean;
}

export interface Flag {
  tone: 'ok' | 'warn' | 'stop';
  text: string;
}

export interface CalcResult {
  kind: DealKind;
  /** The pilot's contract value (beds × rate × months); expansions: 0. */
  contract: number;
  /** New Logo ARR (pilots) or First-Year ARR (expansions). */
  arr: number;
  commissionableArr: number;
  /** At the rate in effect before any catch-up. */
  arrCommission: number;
  arrRateUsed: number;
  /** The extra on this year's earlier ARR when this deal passes the kicker. */
  arrCatchUp: number;
  pointsCommission: number;
  pointsCatchUp: number;
  total: number;
  /** What's paid at each half (0 when pacing is under 50%). */
  firstHalf: number;
  secondHalf: number;
  arrKicker: { before: number; after: number; reached: boolean; crossed: boolean };
  pointsKicker: { before: number; after: number; reached: boolean; crossed: boolean };
  flags: Flag[];
}

const nz = (n: number) => (Number.isFinite(n) && n > 0 ? n : 0);

export function calculate(raw: CalcInput): CalcResult {
  const i = { ...raw, beds: nz(raw.beds), rate: nz(raw.rate), months: nz(raw.months), waiverDeduction: nz(raw.waiverDeduction), points: nz(raw.points), arrRate: nz(raw.arrRate), pointValue: nz(raw.pointValue), ytdArr: nz(raw.ytdArr), ytdPoints: nz(raw.ytdPoints) };
  const flags: Flag[] = [];
  const noKicker = { before: 0, after: 0, reached: false, crossed: false };

  if (i.kind === 'expansion') {
    const arr = i.beds * i.rate * 12;
    const total = arr * PLAN.expansionRate;
    flags.push({ tone: 'ok', text: 'Counts if signed within 12 months of the pilot contract signature, with a 36-month minimum term' });
    if (arr > PLAN.largeDealOverride) flags.push({ tone: 'stop', text: 'First-Year ARR over $5M: rates are agreed in writing with VP Sales and the CEO before signing' });
    else if (total > PLAN.largeDealReview) flags.push({ tone: 'warn', text: 'Over $50K: Large Deal Review before payout' });
    return { kind: 'expansion', contract: 0, arr, commissionableArr: arr, arrCommission: total, arrRateUsed: PLAN.expansionRate, arrCatchUp: 0, pointsCommission: 0, pointsCatchUp: 0, total, firstHalf: total / 2, secondHalf: total / 2, arrKicker: noKicker, pointsKicker: noKicker, flags };
  }

  const contract = i.beds * i.rate * i.months;
  // A 3-month pilot × 4; any length: its monthly value over 12 months.
  const arr = i.beds * i.rate * 12;
  const commissionableArr = Math.max(0, arr - i.waiverDeduction);

  // Year to date, before and after this deal; the kicker rate covers the whole year once reached.
  const arrAfter = i.ytdArr + commissionableArr;
  const arrRateAt = (ytd: number) => (ytd >= PLAN.arrKicker ? PLAN.arrKickerRate : i.arrRate);
  const arrRateUsed = arrRateAt(i.ytdArr);
  const arrCommission = commissionableArr * arrRateUsed;
  const arrOwed = arrAfter * arrRateAt(arrAfter) - i.ytdArr * arrRateAt(i.ytdArr);
  const arrCatchUp = Math.max(0, arrOwed - arrCommission);

  const ptsAfter = i.ytdPoints + i.points;
  const ptValueAt = (ytd: number) => (ytd >= PLAN.pointsKicker ? i.pointValue * PLAN.pointsKickerMultiple : i.pointValue);
  const pointsCommission = i.points * ptValueAt(i.ytdPoints);
  const ptsOwed = ptsAfter * ptValueAt(ptsAfter) - i.ytdPoints * ptValueAt(i.ytdPoints);
  const pointsCatchUp = Math.max(0, ptsOwed - pointsCommission);

  const total = arrCommission + arrCatchUp + pointsCommission + pointsCatchUp;
  const paid = i.pacing ? total : 0;

  flags.push(i.beds >= PLAN.minBeds ? { tone: 'ok', text: `At least ${PLAN.minBeds} live beds (${i.beds.toLocaleString('en-US')})` } : { tone: 'warn', text: `Under ${PLAN.minBeds} live beds: needs VP Sales / CEO approval first` });
  if (i.rate === 0) flags.push({ tone: 'stop', text: 'An unpaid pilot doesn’t qualify' });
  flags.push(i.months === PLAN.standardPilotMonths ? { tone: 'ok', text: 'Standard 3-month paid pilot' } : { tone: 'warn', text: `A ${i.months}-month pilot isn’t standard: needs VP Sales / CEO approval` });
  if (i.waiverDeduction > 0) flags.push({ tone: 'warn', text: 'Installation waived or credited: needs written VP Sales / CEO approval' });
  if (arr > PLAN.largeDealOverride) flags.push({ tone: 'stop', text: 'New Logo ARR over $5M: rates are agreed in writing with VP Sales and the CEO before signing' });
  else if (total > PLAN.largeDealReview) flags.push({ tone: 'warn', text: 'Over $50K: Large Deal Review before payout' });

  return {
    kind: 'pilot',
    contract,
    arr,
    commissionableArr,
    arrCommission,
    arrRateUsed,
    arrCatchUp,
    pointsCommission,
    pointsCatchUp,
    total,
    firstHalf: paid / 2,
    secondHalf: paid / 2,
    arrKicker: { before: i.ytdArr, after: arrAfter, reached: arrAfter >= PLAN.arrKicker, crossed: i.ytdArr < PLAN.arrKicker && arrAfter >= PLAN.arrKicker },
    pointsKicker: { before: i.ytdPoints, after: ptsAfter, reached: ptsAfter >= PLAN.pointsKicker, crossed: i.ytdPoints < PLAN.pointsKicker && ptsAfter >= PLAN.pointsKicker },
    flags,
  };
}
