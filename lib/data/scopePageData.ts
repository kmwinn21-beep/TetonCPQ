/**
 * What a proposal's scope pages need from the deal (beyond the version's own scope): its floor plan files and the
 * notes on them. A rep gets every plan (the picker lists them all); a prospect only the plans the proposal's pages
 * show, and notes only when the rep left them on.
 */
import type { Client } from '@libsql/client';
import { listFloorPlans } from './floorPlans';
import { initialsOf } from './planNotes';
import { bcPagesOf } from '@/lib/proposal/bcPages';
import type { ProposalLayout } from '@/lib/proposal/layout';
import { parseScopePage, scopeKey, type ScopePlanInfo } from '@/lib/proposal/scopePages';

/** A note as a scope page shows it (no comments, no ids of people). */
export interface ScopeNote {
  id: number;
  planId: number;
  number: number;
  page: number;
  x: number;
  y: number;
  box: { x: number; y: number; w: number; h: number };
  body: string;
  roomTypeId: string | null;
  color: string;
  onPlan: boolean;
  author: { id: number; name: string; initials: string };
}

export interface ScopePageData {
  plans: ScopePlanInfo[];
  notes: ScopeNote[];
}

/** Plans whose pages, or whose community's summary, are in the proposal. */
export function plansOnPages(plans: ScopePlanInfo[], pages: string[]): ScopePlanInfo[] {
  const parsed = pages.map(parseScopePage).filter((x) => x != null);
  const ids = new Set(parsed.flatMap((p) => (p.kind === 'plan' ? [p.planId] : [])));
  const sums = new Set(parsed.flatMap((p) => (p.kind === 'sum' ? [p.key] : [])));
  const all = parsed.some((p) => p.kind === 'all');
  return plans.filter((p) => all || ids.has(p.id) || sums.has(scopeKey(p.communityId)));
}

export async function scopePageData(db: Client, quoteId: number, layout: ProposalLayout, prospect: boolean): Promise<ScopePageData> {
  const pages = bcPagesOf(layout);
  if (prospect && !pages.some((p) => parseScopePage(p))) return { plans: [], notes: [] };
  const every: ScopePlanInfo[] = (await listFloorPlans(db, quoteId)).map((f) => ({ id: f.id, communityId: f.communityId, name: f.name, mime: f.mime }));
  const plans = prospect ? plansOnPages(every, pages) : every;
  if (!plans.length || (prospect && layout.bcScopeNotes === 'off')) return { plans, notes: [] };
  const ids = plans.map((p) => p.id);
  const r = await db.execute({
    sql: `SELECT n.*, u.name AS author_name FROM plan_notes n JOIN users u ON u.id = n.author_id WHERE n.floor_plan_id IN (${ids.map(() => '?').join(',')}) ORDER BY n.floor_plan_id, n.number`,
    args: ids,
  });
  const notes = r.rows.map((x) => ({
    id: Number(x.id),
    planId: Number(x.floor_plan_id),
    number: Number(x.number),
    page: Number(x.page),
    x: Number(x.x),
    y: Number(x.y),
    box: { x: Number(x.box_x), y: Number(x.box_y), w: Number(x.box_w), h: Number(x.box_h) },
    body: String(x.body),
    roomTypeId: x.room_type_id == null ? null : String(x.room_type_id),
    color: String(x.color),
    onPlan: Number(x.on_plan) === 1,
    author: { id: 0, name: String(x.author_name ?? ''), initials: initialsOf(String(x.author_name ?? '')) },
  }));
  return { plans, notes };
}
