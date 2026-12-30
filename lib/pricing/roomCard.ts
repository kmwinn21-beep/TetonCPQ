/**
 * A price book item's "Deal room card": the words a List pricing card in a deal room starts with for it (an eyebrow,
 * the billing line, a description, and what's included, in groups). Reps can type over any of it on a deal; what they
 * haven't typed over follows the price book. Built-in items have standard wording until the price book sets its own.
 */
import { SKU } from './catalog';

export interface RoomCardGroup {
  head: string;
  items: string[];
}
export interface RoomCard {
  eyebrow: string;
  /** How it bills, in words ("Per bed, billed monthly"). */
  note: string;
  desc: string;
  groups: RoomCardGroup[];
}

const line = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');

/** Included-line groups as saved: up to 6 groups of up to 12 lines; empty lines and empty groups dropped. */
export function groupsOf(v: unknown): RoomCardGroup[] {
  if (!Array.isArray(v)) return [];
  return v
    .slice(0, 6)
    .map((g) => {
      const o = g && typeof g === 'object' ? (g as Record<string, unknown>) : {};
      return { head: line(o.head, 60), items: (Array.isArray(o.items) ? o.items : []).map((x) => line(x, 120)).filter(Boolean).slice(0, 12) };
    })
    .filter((g) => g.head || g.items.length);
}

/** A saved Deal room card (null: nothing set). */
export function normalizeRoomCard(v: unknown): RoomCard | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  const c = { eyebrow: line(o.eyebrow, 40), note: line(o.note, 80), desc: line(o.desc, 300), groups: groupsOf(o.groups) };
  return c.eyebrow || c.note || c.desc || c.groups.length ? c : null;
}

/** The column's JSON, read. */
export function roomCardCol(v: unknown): RoomCard | null {
  if (v == null) return null;
  try {
    return normalizeRoomCard(JSON.parse(String(v)));
  } catch {
    return null;
  }
}

/**
 * Included lines as typed in one box: one per line; a line ending in ":" starts a group ("Care:"). Lines before any
 * group head go in a group with no head.
 */
export function parseIncluded(text: string): RoomCardGroup[] {
  const out: RoomCardGroup[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const l = raw.replace(/^[\s•\-–*✓]+/, '').trim();
    if (!l) continue;
    if (l.endsWith(':')) out.push({ head: l.slice(0, -1).trim(), items: [] });
    else (out[out.length - 1] ?? (out.push({ head: '', items: [] }), out[0])).items.push(l);
  }
  return groupsOf(out);
}
export const includedText = (g: RoomCardGroup[]) => g.map((x) => [...(x.head ? [`${x.head}:`] : []), ...x.items].join('\n')).join('\n');

const monthly = (per: string) => `Per ${per}, billed monthly`;
const once = (per: string) => `Per ${per}, one-time`;
/** Standard wording for the built-in items. */
export const ROOM_CARD_DEFAULTS: Record<string, RoomCard> = {
  [SKU.platform]: {
    eyebrow: 'Subscription',
    note: monthly('bed'),
    desc: 'Fall detection and prevention in every resident room, with alerts to your staff’s phones.',
    groups: [
      { head: 'Care', items: ['AI fall detection & prevention', 'Bed and room exit alerts', 'Privacy-first sensors'] },
      { head: 'Your team', items: ['Staff app & alerts', 'Insights dashboard', 'Support'] },
    ],
  },
  [SKU.snf]: { eyebrow: 'Subscription', note: monthly('bed'), desc: 'Resident monitoring for skilled nursing beds.', groups: [{ head: '', items: ['AI fall detection & prevention', 'Staff app & alerts'] }] },
  [SKU.bundleBle]: { eyebrow: 'Subscription', note: monthly('bed'), desc: 'Resident monitoring and E-Call together, on one app.', groups: [{ head: '', items: ['Resident monitoring', 'E-Call', 'One staff app'] }] },
  [SKU.bundleInovonics]: { eyebrow: 'Subscription', note: monthly('bed'), desc: 'Resident monitoring and E-Call together, on one app.', groups: [{ head: '', items: ['Resident monitoring', 'E-Call', 'One staff app'] }] },
  [SKU.ecallBle]: { eyebrow: 'Subscription', note: monthly('bed'), desc: 'A wearable and a wall button for each resident, on the same app as monitoring.', groups: [{ head: 'Devices', items: ['A wearable per resident', 'A wall button', 'Gateways included'] }] },
  [SKU.ecallInovonics]: { eyebrow: 'Subscription', note: monthly('bed'), desc: 'A pendant and a pull-cord for each resident, on the same app as monitoring.', groups: [{ head: 'Devices', items: ['A pendant per resident', 'A pull-cord', 'Network included'] }] },
  [SKU.install]: { eyebrow: 'One-time', note: once('bed'), desc: 'Our team installs, configures and tests every room, then trains your staff.', groups: [{ head: 'On site', items: ['Site survey', 'Install & testing', 'Staff training'] }] },
  [SKU.sensor]: { eyebrow: 'One-time', note: once('sensor'), desc: 'For larger rooms, bathrooms or shared suites that need a second view.', groups: [{ head: 'Hardware', items: ['Mounting hardware', 'Configured with the room'] }] },
  [SKU.commonAreaSetup]: { eyebrow: 'One-time', note: once('sensor'), desc: 'Setting up sensors in dining rooms, halls and lounges.', groups: [] },
  [SKU.commonAreaMonthly]: { eyebrow: 'Subscription', note: monthly('sensor'), desc: 'Monitoring in your common areas: dining rooms, halls and lounges.', groups: [] },
  [SKU.capexBase]: { eyebrow: 'Equipment · one-time', note: `${once('room')} · yours to keep`, desc: 'The edge unit and sensor for each room, installed. No separate installation charge.', groups: [{ head: 'In each room', items: ['Edge unit + sensor', 'Installation & testing'] }] },
  [SKU.capexBaseBle]: { eyebrow: 'Equipment · one-time', note: `${once('room')} · yours to keep`, desc: 'The edge unit and sensor, with a wearable and a wall button, installed in each room.', groups: [{ head: 'In each room', items: ['Edge unit + sensor', 'Wearable + wall button', 'Installation & testing'] }] },
  [SKU.capexBaseInovonics]: { eyebrow: 'Equipment · one-time', note: `${once('room')} · yours to keep`, desc: 'The edge unit and sensor, with a pendant and a pull-cord, installed in each room.', groups: [{ head: 'In each room', items: ['Edge unit + sensor', 'Pendant + pull-cord', 'Installation & testing'] }] },
  [SKU.capexSensor]: { eyebrow: 'Equipment · one-time', note: once('sensor'), desc: 'For rooms that need more than one sensor (bedrooms, living areas).', groups: [] },
  [SKU.capexSoftware]: { eyebrow: 'Subscription', note: monthly('bed'), desc: 'The staff app, alerts and insights, with updates and support.', groups: [{ head: 'Your team', items: ['Staff app & alerts', 'Insights dashboard', 'Updates & support'] }] },
  [SKU.capexSoftwareUpfront]: { eyebrow: 'Software · upfront', note: once('bed'), desc: 'The staff app, alerts and insights, with updates and support, paid upfront.', groups: [{ head: 'Your team', items: ['Staff app & alerts', 'Insights dashboard', 'Updates & support'] }] },
  [SKU.capexEcallSoftware]: { eyebrow: 'Subscription', note: monthly('bed'), desc: 'The E-Call app, alerts, reporting and support.', groups: [] },
  [SKU.capexEcallSoftwareUpfront]: { eyebrow: 'Software · upfront', note: once('bed'), desc: 'The E-Call app, alerts, reporting and support, paid upfront.', groups: [] },
  [SKU.capexEcallDevice]: { eyebrow: 'Equipment · one-time', note: 'Each, one-time', desc: 'E-Call devices beyond what the packages include.', groups: [] },
};

/** An item's Deal room card: the price book's own, else the standard wording, else from its billing. */
export function roomCardOf(p: { roomCard?: RoomCard | null; description?: string } | undefined, sku: string, per: string, recurring: boolean): RoomCard {
  return p?.roomCard ?? ROOM_CARD_DEFAULTS[sku] ?? { eyebrow: recurring ? 'Subscription' : 'One-time', note: recurring ? monthly(per) : once(per), desc: p?.description ?? '', groups: [] };
}
