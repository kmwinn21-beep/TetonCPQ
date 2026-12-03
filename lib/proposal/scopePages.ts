/**
 * Scope pages a rep can add to a proposal (the floor plans & scope group in + Add): the all-communities summary, a
 * community's summary, and each floor plan page. They're drawn from the version's scope (room types, tags, common
 * areas) and the deal's floor plan files, so they follow the scope rather than holding text of their own.
 *
 * Page ids: "sc-all", "sc-sum-{community key}", "sc-plan-{floor plan id}-{page}".
 */
import { bedKeyOf, badgeOf, careLabel, caSensorScope, monitoredTypes, normalizeAllowance, normalizeCommonAreas, normalizeRoomTypes, pendantScope, pendantsPerRoom, roomScope, sensorsPerRoom, typeEdges, typeResidents, typeSensors, wallPerRoom, CARE_SHORT } from '@/lib/quote/roomTypes';
import { bedsByCare, productsOf, type DraftCommunity } from '@/lib/quote/draft';

export const SCOPE_ALL = 'sc-all';
/** A community id as it goes in a page id (letters, digits, - and _). */
export const scopeKey = (communityId: string) => communityId.replace(/[^a-z0-9_-]/gi, '_').slice(0, 60) || '_';
export const scopeSumId = (communityId: string) => `sc-sum-${scopeKey(communityId)}`;
export const scopePlanId = (planId: number, page: number) => `sc-plan-${planId}-${page}`;

const RE = /^sc-(?:(all)|sum-([a-z0-9_-]{1,60})|plan-(\d{1,9})-(\d{1,4}))$/i;
export const isScopePage = (id: string) => RE.test(id);

export type ScopePage = { kind: 'all' } | { kind: 'sum'; key: string } | { kind: 'plan'; planId: number; page: number };
export function parseScopePage(id: string): ScopePage | null {
  const m = RE.exec(id);
  if (!m) return null;
  if (m[1]) return { kind: 'all' };
  if (m[2]) return { kind: 'sum', key: m[2] };
  return { kind: 'plan', planId: Number(m[3]), page: Number(m[4]) };
}

/** Plan files a proposal's pages show (to allow them on a shared link). */
export const scopePlanIds = (pages: string[]) => Array.from(new Set(pages.map(parseScopePage).flatMap((p) => (p?.kind === 'plan' ? [p.planId] : []))));

/** A floor plan as the picker and pages know it. */
export interface ScopePlanInfo {
  id: number;
  communityId: string;
  name: string;
  mime: string;
}

/** Every scope page the deal can have, in reading order: the all-communities summary, then each community's summary and its plans' pages. */
export function scopePageOrder(communities: Array<Pick<DraftCommunity, 'id'>>, plans: ScopePlanInfo[], pageCounts: Record<number, number>): string[] {
  const out = [SCOPE_ALL];
  for (const c of communities) {
    out.push(scopeSumId(c.id));
    for (const p of plans.filter((x) => x.communityId === c.id)) for (let n = 1; n <= (pageCounts[p.id] ?? 1); n++) out.push(scopePlanId(p.id, n));
  }
  return out;
}

/** Where scope pages go when none are in yet: after the Scope page, else the nearest page before it. */
const ANCHORS = ['sitescope', 'contents', 'execsum', 'cover'];

/**
 * The page list with exactly `wanted` as its scope pages: unticked ones come out, ones already in stay where the rep
 * put them, and new ones go in reading order (`order`) beside their neighbours, or after `after` (default: the Scope
 * page) when none of their group is in yet.
 */
export function setScopePages(pages: string[], wanted: string[], order: string[], after?: string | null): string[] {
  const want = new Set(wanted);
  let out = pages.filter((p) => !isScopePage(p) || want.has(p));
  for (const id of order) {
    if (!want.has(id) || out.includes(id)) continue;
    const k = order.indexOf(id);
    // After the nearest scope page before it that's in, else before the nearest one after it.
    const prev = order.slice(0, k).reverse().find((x) => out.includes(x));
    if (prev) {
      const at = out.indexOf(prev) + 1;
      out = [...out.slice(0, at), id, ...out.slice(at)];
      continue;
    }
    const next = order.slice(k + 1).find((x) => out.includes(x));
    if (next) {
      const at = out.indexOf(next);
      out = [...out.slice(0, at), id, ...out.slice(at)];
      continue;
    }
    const anchor = (after && out.includes(after) ? after : null) ?? ANCHORS.find((p) => out.includes(p));
    const at = anchor ? out.indexOf(anchor) + 1 : out.length;
    out = [...out.slice(0, at), id, ...out.slice(at)];
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Devices by room type                                                 */
/* ------------------------------------------------------------------ */

export interface DeviceRow {
  id: string;
  name: string;
  care: string;
  badge: { color: string; initials: string };
  rooms: number;
  residents: number;
  /** Sensors in each room of the type (null: no resident monitoring there). */
  sensorsPer: number | null;
  sensors: number;
  edges: number;
  wear: number;
  wall: number;
}

export interface DeviceTotals {
  rooms: number;
  residents: number;
  sensors: number;
  edges: number;
  wear: number;
  wall: number;
}

export interface CommunityDevices {
  id: string;
  name: string;
  rows: DeviceRow[];
  /** Common areas: how many, their sensors and E-Call devices (null when the community has none). */
  areas: { count: number; sensors: number; wall: number } | null;
  /** Spares: the sensor contingency and the E-Call device contingency. */
  contingency: { sensors: number; ecall: number; pct: number };
  total: DeviceTotals & { ecallSpare: number };
  /** Whether any of its rooms has resident monitoring / E-Call. */
  monitoring: boolean;
  ecall: boolean;
  /** Care settings with rooms, for the summary's subtitle. */
  cares: string[];
}

/**
 * A community's equipment by room type: rooms, residents, sensors, Edge units and E-Call devices (wearables or
 * pendants, wall buttons or pull-cords) for each priced room type, then its common areas and the contingency, with
 * totals that match the scope cards. Without room types, one row per care setting from its beds.
 */
export function communityDevices(c: DraftCommunity, ecallOn: boolean): CommunityDevices {
  const p = productsOf(c);
  const types = normalizeRoomTypes(c.roomTypes);
  const rows: DeviceRow[] = [];
  const cares = new Set<string>();
  if (types.length) {
    types.forEach((t, k) => {
      const mon = p[bedKeyOf(t)].monitoring;
      const ec = ecallOn && p[bedKeyOf(t)].ecall;
      // Priced on this deal: some product here (E-Call only counts when the deal has it).
      if (!(mon || ec) || !t.rooms) return;
      cares.add(t.care === 'custom' ? careLabel(t) : CARE_SHORT[t.care]);
      rows.push({
        id: t.id,
        name: t.name || 'Room type',
        care: careLabel(t),
        badge: badgeOf(t, k),
        rooms: t.rooms,
        residents: typeResidents(t),
        sensorsPer: mon ? sensorsPerRoom(t, p) : null,
        sensors: mon ? typeSensors(t) : 0,
        edges: mon ? typeEdges(t) : 0,
        wear: ec ? (t.pendants != null ? t.rooms * pendantsPerRoom(t, p) : typeResidents(t)) : 0,
        wall: ec ? t.rooms * wallPerRoom(t, p) : 0,
      });
    });
  } else {
    const beds = bedsByCare(c);
    for (const k of ['il', 'al', 'mc', 'snf'] as const) {
      const n = beds[k];
      if (!n || !(p[k].monitoring || (ecallOn && p[k].ecall))) continue;
      cares.add(CARE_SHORT[k]);
      const ec = ecallOn && p[k].ecall;
      rows.push({ id: k, name: CARE_SHORT[k], care: CARE_SHORT[k], badge: { color: '#8A919C', initials: k.toUpperCase() }, rooms: n, residents: n, sensorsPer: p[k].monitoring ? 1 : null, sensors: p[k].monitoring ? n : 0, edges: p[k].monitoring ? n : 0, wear: ec ? n : 0, wall: ec ? n : 0 });
    }
  }
  const pct = normalizeAllowance(c.sensorAllowancePct);
  // The sensor contingency: on the monitored room types' sensors (typed-in additional sensors without room types).
  const spareSensors = types.length ? roomScope(monitoredTypes(types, c), pct).allowance : Math.max(0, Math.round(Number(c.additionalSensors) || 0));
  const ca = caSensorScope(c);
  const pend = pendantScope(c, ecallOn);
  const areaCount = normalizeCommonAreas(c.commonAreas).filter((a) => a.count > 0).reduce((s, a) => s + a.count, 0);
  const areas = ca.total > 0 || pend.areaPendants > 0 ? { count: areaCount, sensors: ca.total, wall: pend.areaPendants } : null;
  const sum = (f: (r: DeviceRow) => number) => rows.reduce((s, r) => s + f(r), 0);
  const total = {
    rooms: sum((r) => r.rooms),
    residents: sum((r) => r.residents),
    sensors: sum((r) => r.sensors) + (areas?.sensors ?? 0) + spareSensors,
    edges: sum((r) => r.edges),
    wear: sum((r) => r.wear),
    wall: sum((r) => r.wall) + (areas?.wall ?? 0),
    ecallSpare: pend.allowance,
  };
  return {
    id: c.id,
    name: c.name || 'Community',
    rows,
    areas,
    contingency: { sensors: spareSensors, ecall: pend.allowance, pct },
    total,
    monitoring: rows.some((r) => r.sensorsPer != null),
    ecall: rows.some((r) => r.wear + r.wall > 0) || (areas?.wall ?? 0) > 0,
    cares: Array.from(cares),
  };
}

/** Totals over several communities. */
export function sumDevices(list: CommunityDevices[]): DeviceTotals & { ecallSpare: number } {
  const z = { rooms: 0, residents: 0, sensors: 0, edges: 0, wear: 0, wall: 0, ecallSpare: 0 };
  for (const d of list) for (const k of Object.keys(z) as Array<keyof typeof z>) z[k] += d.total[k];
  return z;
}
