/**
 * The commission calculator's data: the plan's defaults and each rep's numbers (Settings → Commission, kept by RevOps),
 * and a rep's deals with the figures the calculator starts from. Nothing here changes a deal.
 */
import type { Client } from '@libsql/client';
import { allowed } from '@/lib/auth/permissions';
import { grantsForRole } from './permissions';
import { cleanTiers, type Tier } from '@/lib/commission/plan';
import { normalizeDraft, type QuoteDraft } from '@/lib/quote/draft';
import { headerFigures } from '@/lib/quote/headerFigures';
import { toModelInputs } from '@/lib/quote/toModelInputs';
import { pricedDraft } from '@/lib/pricing/lineup';
import { stageView } from '@/lib/quote/stages';
import { stageFacts } from './dealStage';
import { loadPriceBook } from './quotes';
import { dealMoney } from './markets';

const bad = (m: string) => Object.assign(new Error(m), { status: 400 });

export interface CommissionPlan {
  /** Percent (5 = 5%). Null: not set. */
  arrRate: number | null;
  pointValue: number | null;
  tiers: Tier[];
  updatedAt: string;
  updatedBy: string | null;
}

export interface RepNumbers {
  userId: number;
  name: string;
  email: string;
  /** Their own; null: the plan's. */
  arrRate: number | null;
  pointValue: number | null;
  ytdArr: number | null;
  ytdPoints: number | null;
  updatedAt: string | null;
  updatedBy: string | null;
}

const num = (v: unknown) => (v == null ? null : Number(v));

export async function getPlan(db: Client): Promise<CommissionPlan> {
  const r = (await db.execute('SELECT p.*, u.name AS by_name FROM commission_plan p LEFT JOIN users u ON u.id = p.updated_by WHERE p.id = 1')).rows[0];
  return { arrRate: num(r?.arr_rate), pointValue: num(r?.point_value), tiers: r ? (JSON.parse(String(r.tiers_json)) as Tier[]) : [], updatedAt: String(r?.updated_at ?? ''), updatedBy: r?.by_name == null ? null : String(r.by_name) };
}

/** A typed amount: blank is null; otherwise a number from 0 up to `max`. */
function amount(v: unknown, label: string, max: number): number | null {
  if (v == null || (typeof v === 'string' && !v.trim())) return null;
  const n = typeof v === 'number' ? v : Number(String(v).replace(/[$,%\s]/g, ''));
  if (!Number.isFinite(n) || n < 0 || n > max) throw bad(`${label} must be a number from 0 to ${max.toLocaleString('en-US')}`);
  return n;
}

export async function savePlan(db: Client, userId: number, input: { arrRate?: unknown; pointValue?: unknown; tiers?: unknown }): Promise<CommissionPlan> {
  const arrRate = amount(input.arrRate, 'The ARR rate', 100);
  const pointValue = amount(input.pointValue, 'A Logo Point’s value', 1_000_000);
  const tiers = cleanTiers(input.tiers ?? []);
  await db.execute({ sql: "UPDATE commission_plan SET arr_rate = ?, point_value = ?, tiers_json = ?, updated_at = datetime('now'), updated_by = ? WHERE id = 1", args: [arrRate, pointValue, JSON.stringify(tiers), userId] });
  return getPlan(db);
}

/** Active people who can open the calculator (Admin included), with their numbers. */
export async function listReps(db: Client): Promise<RepNumbers[]> {
  const rs = await db.execute(`SELECT u.id, u.name, u.email, COALESCE(u.role_key, u.role) AS role, c.arr_rate, c.point_value, c.ytd_arr, c.ytd_points, c.updated_at, b.name AS by_name
    FROM users u LEFT JOIN commission_reps c ON c.user_id = u.id LEFT JOIN users b ON b.id = c.updated_by WHERE u.active = 1 ORDER BY u.name`);
  const grants = new Map<string, Awaited<ReturnType<typeof grantsForRole>>>();
  const out: RepNumbers[] = [];
  for (const r of rs.rows) {
    const role = String(r.role);
    if (!grants.has(role)) grants.set(role, await grantsForRole(db, role));
    if (!allowed({ role, grants: grants.get(role) }, 'commission.calculator')) continue;
    out.push(repOf(r));
  }
  return out;
}

const repOf = (r: Record<string, unknown>): RepNumbers => ({
  userId: Number(r.id),
  name: String(r.name),
  email: String(r.email),
  arrRate: num(r.arr_rate),
  pointValue: num(r.point_value),
  ytdArr: num(r.ytd_arr),
  ytdPoints: num(r.ytd_points),
  updatedAt: r.updated_at == null ? null : String(r.updated_at),
  updatedBy: r.by_name == null ? null : String(r.by_name),
});

export async function repNumbers(db: Client, userId: number): Promise<RepNumbers | null> {
  const r = (await db.execute({ sql: 'SELECT u.id, u.name, u.email, c.arr_rate, c.point_value, c.ytd_arr, c.ytd_points, c.updated_at, b.name AS by_name FROM users u LEFT JOIN commission_reps c ON c.user_id = u.id LEFT JOIN users b ON b.id = c.updated_by WHERE u.id = ?', args: [userId] })).rows[0];
  return r ? repOf(r) : null;
}

export async function saveRepNumbers(db: Client, actorId: number, userId: number, input: { arrRate?: unknown; pointValue?: unknown; ytdArr?: unknown; ytdPoints?: unknown }): Promise<RepNumbers> {
  if (!(await db.execute({ sql: 'SELECT 1 FROM users WHERE id = ?', args: [userId] })).rows.length) throw Object.assign(new Error('User not found'), { status: 404 });
  const v = [amount(input.arrRate, 'The ARR rate', 100), amount(input.pointValue, 'A Logo Point’s value', 1_000_000), amount(input.ytdArr, 'New Logo ARR this year', 1e10), amount(input.ytdPoints, 'Logo Points this year', 100_000)];
  await db.execute({
    sql: `INSERT INTO commission_reps (user_id, arr_rate, point_value, ytd_arr, ytd_points, updated_by) VALUES (?, ?, ?, ?, ?, ?)
          ON CONFLICT(user_id) DO UPDATE SET arr_rate = excluded.arr_rate, point_value = excluded.point_value, ytd_arr = excluded.ytd_arr, ytd_points = excluded.ytd_points, updated_at = datetime('now'), updated_by = excluded.updated_by`,
    args: [userId, ...v, actorId],
  });
  return (await repNumbers(db, userId))!;
}

/** A deal as the calculator's menu shows it, with the numbers it fills in. */
export interface CommissionDeal {
  dealId: number;
  name: string;
  stage: string;
  /** The deal's pilot (null: none on this deal yet). */
  pilot: { beds: number; rate: number; months: number } | null;
  /** For an expansion: every bed on the deal at its subscription rate. */
  service: { beds: number; rate: number } | null;
}

/** The rep's own open deals priced in US dollars (the plan is in US dollars), most recently changed first. */
export async function repDeals(db: Client, userId: number): Promise<{ deals: CommissionDeal[]; otherCurrency: number }> {
  const rs = await db.execute({
    sql: `SELECT d.id, d.customer_name, d.market, (SELECT inputs_json FROM quote_versions v WHERE v.quote_id = q.id AND v.status = 'draft') AS draft
          FROM deals d JOIN quotes q ON q.deal_id = d.id
          WHERE d.owner_id = ? AND d.archived_at IS NULL AND d.status = 'open' AND q.id = (SELECT MIN(id) FROM quotes WHERE deal_id = d.id)
          ORDER BY d.updated_at DESC, d.id DESC`,
    args: [userId],
  });
  const deals: CommissionDeal[] = [];
  let otherCurrency = 0;
  const books = new Map<string, Awaited<ReturnType<typeof loadPriceBook>>['book']>();
  for (const r of rs.rows) {
    const dealId = Number(r.id);
    if ((await dealMoney(db, dealId)).currency !== 'USD') {
      otherCurrency++;
      continue;
    }
    const market = String(r.market ?? 'US');
    if (!books.has(market)) books.set(market, (await loadPriceBook(db, market)).book);
    let pilot: CommissionDeal['pilot'] = null;
    let service: CommissionDeal['service'] = null;
    try {
      const d = normalizeDraft(JSON.parse(String(r.draft ?? '{}')) as QuoteDraft);
      const f = headerFigures(d, books.get(market)!);
      if (f.pilot && f.pilot.beds > 0) pilot = { beds: f.pilot.beds, rate: Number(f.pilot.rate) || 0, months: f.pilot.months };
      const beds = toModelInputs(d).communities.reduce((s, c) => s + (Number(c.units) || 0), 0);
      if (beds > 0) service = { beds, rate: Number(pricedDraft(d).commercial.platformRate) || 0 };
    } catch {
      // Not priced yet: listed without numbers.
    }
    let stage = '';
    try {
      const v = stageView((await stageFacts(db, dealId)).facts);
      stage = v.stages[v.current]?.label ?? '';
    } catch {}
    deals.push({ dealId, name: String(r.customer_name), stage, pilot, service });
  }
  return { deals, otherCurrency };
}
