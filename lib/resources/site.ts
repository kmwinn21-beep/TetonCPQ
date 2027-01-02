/**
 * Website-style deal rooms, shared by the server and the browser: the page tabs, the header (title, subtitle and the
 * Status card) and the sections on each page, with how each is checked. A room is 'classic' (the cards list, as every
 * room was before) or 'website'; the cards themselves (deal_resources) are the same in both, and website sections
 * point at them.
 */
import { safeUrl } from './model';
import { pricingBodyOf, type PricingBody } from './pricing';

export type RoomStyle = 'classic' | 'website';
export const ROOM_STYLES: RoomStyle[] = ['classic', 'website'];

export interface RoomPage {
  id: string;
  name: string;
}
export interface SiteStatus {
  show: boolean;
  stage: string;
  next: string;
  decision: string;
}
export interface SiteHeader {
  /** {customer} is the customer's name. */
  title: string;
  subtitle: string;
  status: SiteStatus;
}

export type SectionType = 'welcome' | 'text' | 'embed' | 'cards' | 'team' | 'cta' | 'plan' | 'proposal' | 'agreement' | 'people' | 'qa' | 'booking' | 'carousel' | 'layout' | 'picks' | 'implementation' | 'roi' | 'pricing';
/** A mutual action plan's step: done or not is kept apart (room_plan_checks), so either side can check it off. */
export interface PlanStep {
  id: string;
  text: string;
  /** Who does it, in words (a name or a team). */
  owner: string;
  /** When, in words ("Jan 16", "Week 2"). */
  due: string;
}
export interface PlanPhase {
  id: string;
  name: string;
  steps: PlanStep[];
}
/** A block in a layout row: text, one of the deal's cards, or a button (or nothing yet). */
export interface LayoutBlock {
  id: string;
  kind: 'empty' | 'text' | 'card' | 'button';
  /** text: a heading; button: a line above the button. */
  title: string;
  /** text: the paragraph(s). */
  text: string;
  resourceId: number | null;
  label: string;
  /** What the button does: the booking page, the proposal, a link, or another page of the room. */
  action: 'book' | 'proposal' | 'link' | 'page';
  url: string | null;
  pageId: string | null;
}
export interface LayoutRow {
  id: string;
  /** 1 to 3 side by side (one column on phones). */
  blocks: LayoutBlock[];
}
/** An Implementation plan's pieces, in order: three from the deal's inputs, and the rep's own text blocks. */
export type ImplBlockKind = 'text' | 'gantt' | 'stages' | 'resources';
export interface ImplBlock {
  id: string;
  kind: ImplBlockKind;
  /** Kept in place but not shown to the prospect. */
  hidden: boolean;
  /** Text blocks: light formatting (**bold**, *italic*, - bullets, 1. numbers, ## headings, [links](https://…)). */
  text: string;
}
export const IMPL_DEAL_BLOCKS: ReadonlyArray<{ kind: Exclude<ImplBlockKind, 'text'>; name: string; head: string }> = [
  { kind: 'gantt', name: 'Timeline', head: 'Timeline' },
  { kind: 'stages', name: 'Stages', head: 'The stages' },
  { kind: 'resources', name: 'Resources', head: 'Who’s needed, and when' },
];
export interface SectionBodies {
  /** A note from the room's main contact, beside their photo. */
  welcome: { message: string };
  text: { body: string };
  /** One card shown full width: an embedded deck, video or page, an uploaded video, PDF or image. */
  embed: { resourceId: number | null };
  /** Cards (files, recordings, links, the ROI calculator…), each opening on its own page. */
  cards: { resourceIds: number[]; layout: 'grid' | 'list' };
  team: Record<string, never>;
  /** One next step with a button. */
  cta: { text: string; label: string; action: 'book' | 'proposal' | 'link'; url: string | null };
  /** Mutual action plan: phases of steps either side checks off. */
  plan: { phases: PlanPhase[] };
  /** The shared proposal's totals (and, with lines, what's in it), live from the deal. */
  /** `ov`: words and figures the rep typed over, by element (the deal's own show where there's none). */
  proposal: { lines: boolean; ov: Record<string, string> };
  /** Where the agreement stands, live from the deal. */
  agreement: { text: string };
  /** The people on the deal: the customer's (from the agreement's people) and Teton's. */
  people: Record<string, never>;
  /** The prospect asks; the room's owner is told and answers from the deal's comments. */
  qa: { text: string };
  /** The main contact's booking page, in place. */
  booking: { text: string };
  /** Cards one at a time in a large viewer, with a list to jump between them. */
  carousel: { resourceIds: number[]; titles: Record<string, string> };
  /** Rows of one to three blocks side by side. */
  layout: { rows: LayoutRow[] };
  /**
   * The rep's recommendations: cards (starred: recommended) and whole sections, in `order` (keys 'c<card id>' and
   * 's<section id>'), each with a line on why (keyed by card id, or 's<section id>').
   */
  picks: { resourceIds: number[]; sectionIds: number[]; order: string[]; notes: Record<string, string>; text: string };
  /**
   * The implementation plan, from the deal's inputs (the version the link shows): its Gantt chart, stage cards and
   * resource allocation, each shown or hidden, between the rep's own text blocks. `dates`: the timeline in calendar
   * months, or Month 1, 2… with no dates. `fromKickoff`: the stage cards leave out the stages before kick-off.
   */
  implementation: { blocks: ImplBlock[]; dates: 'dates' | 'relative'; fromKickoff: boolean };
  /**
   * The ROI calculator's Measuring success and ROI scenarios, view only, with a button to the calculator. `numbers`:
   * the prospect's own numbers (once they've changed some) or always Teton's case.
   */
  roi: { text: string; measuring: boolean; scenarios: boolean; table: boolean; label: string; numbers: 'theirs' | 'teton'; /** The line beside the calculator button, under the numbers. */ more: string };
  /** The deal's unit prices against list, as cards (lib/resources/pricing). */
  pricing: PricingBody;
}
/** The ROI snapshot's button, unless the rep words it otherwise. */
export const ROI_LABEL = 'Open the ROI calculator';
export const ROI_MORE = 'Want to try your own numbers? The calculator shows how each line is worked out.';
/** Sections whose content comes from the deal. */
export const LIVE_TYPES: ReadonlySet<SectionType> = new Set(['proposal', 'roi', 'pricing', 'agreement', 'people', 'qa', 'booking', 'implementation']);
export type RoomSection = {
  [T in SectionType]: { id: number; pageId: string; position: number; type: T; title: string; hidden: boolean; body: SectionBodies[T]; updatedAt: string };
}[SectionType];

/** The section types a rep can add, in the add drawer's order. */
export const SECTION_TYPES: Array<{ type: SectionType; name: string; hint: string; title: string }> = [
  { type: 'embed', name: 'Large embed', hint: 'A deck, video, PDF or any site’s embed, full width', title: 'Overview' },
  { type: 'cards', name: 'Links and media', hint: 'Files, recordings, case studies and links, as cards', title: 'Resources' },
  { type: 'carousel', name: 'Carousel', hint: 'Screenshots, decks or videos one at a time, with a list to jump between', title: 'A closer look' },
  { type: 'picks', name: 'Recommendations', hint: 'Your picks of the deal’s cards, in order, with a line on why each', title: 'Recommended for you' },
  { type: 'layout', name: 'Layout', hint: 'Rows of one to three columns: text, cards and buttons side by side', title: 'Highlights' },
  { type: 'text', name: 'Text', hint: 'An agenda, a recap of the last call, context', title: 'Notes' },
  { type: 'welcome', name: 'Welcome', hint: 'A personal note from the room’s main contact', title: 'Welcome, {customer}' },
  { type: 'team', name: 'Team', hint: 'The people working on this deal, and how to reach them', title: 'Your Teton team' },
  { type: 'cta', name: 'Call to action', hint: 'One clear next step with a button', title: 'Ready for next steps?' },
  { type: 'plan', name: 'Mutual action plan', hint: 'Phases, steps, owners and dates both sides can check off', title: 'Our plan together' },
  { type: 'implementation', name: 'Implementation plan', hint: 'Your timeline, stages and who’s needed, from the deal’s inputs, plus your own text', title: 'Your implementation plan' },
  { type: 'proposal', name: 'Proposal summary', hint: 'Live totals and products from the shared proposal', title: '{customer}’s Proposal Summary' },
  { type: 'pricing', name: 'List pricing', hint: 'Each product’s rate per unit, with the list price struck through; every word editable', title: 'Pricing Overview' },
  { type: 'roi', name: 'ROI snapshot', hint: 'Your calculator’s annual return and scenarios, with a button to the full calculator', title: 'Projected Return on Teton Investment' },
  { type: 'agreement', name: 'Agreement status', hint: 'Where each agreement document stands, live', title: 'Agreement' },
  { type: 'people', name: 'Stakeholders', hint: 'Who’s involved on both sides, with titles', title: 'Who’s involved' },
  { type: 'qa', name: 'Questions', hint: 'The prospect asks here; you’re told and answer from Teton', title: 'Questions and answers' },
  { type: 'booking', name: 'Book a meeting', hint: 'Your booking page, right in the room', title: 'Book time with us' },
];
export const sectionTypeName = (t: SectionType) => SECTION_TYPES.find((x) => x.type === t)?.name ?? t;

export const DEFAULT_SITE: SiteHeader = {
  title: '{customer} & Teton',
  subtitle: 'Everything from your evaluation in one place: decks, recordings and your proposal, always current.',
  status: { show: false, stage: '', next: '', decision: '' },
};
export const DEFAULT_PAGES: RoomPage[] = [
  { id: 'overview', name: 'Overview' },
  { id: 'resources', name: 'Resources' },
];

const str = (v: unknown, max: number) => String(v ?? '').replace(/\r\n?/g, '\n').trim().slice(0, max);
const line = (v: unknown, max: number) => str(v, max).replace(/\s+/g, ' ');
/** Typed-over words, by element key: at most 200 of them, keys up to 40 characters, words up to 200. */
const overridesOf = (v: unknown): Record<string, string> => {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return {};
  const out: Record<string, string> = {};
  for (const [k, x] of Object.entries(v as Record<string, unknown>).slice(0, 200)) if (/^[\w.-]{1,40}$/.test(k) && typeof x === 'string') out[k] = line(x, 200);
  return out;
};
export const fillCustomer = (s: string, customer: string) => s.replace(/\{customer\}/gi, customer);

export const isStyle = (v: unknown): v is RoomStyle => v === 'classic' || v === 'website';

export function normalizePages(v: unknown): RoomPage[] {
  const out: RoomPage[] = [];
  for (const p of (Array.isArray(v) ? v : []).slice(0, 8)) {
    const id = line((p as RoomPage)?.id, 24).replace(/[^\w-]/g, '');
    const name = line((p as RoomPage)?.name, 40);
    if (id && name && !out.some((x) => x.id === id)) out.push({ id, name });
  }
  return out;
}

export function normalizeSite(v: unknown, cur: SiteHeader = DEFAULT_SITE): SiteHeader {
  const o = v && typeof v === 'object' ? (v as Record<string, unknown>) : {};
  const s = o.status && typeof o.status === 'object' ? (o.status as Record<string, unknown>) : {};
  return {
    title: 'title' in o ? line(o.title, 120) || DEFAULT_SITE.title : cur.title,
    subtitle: 'subtitle' in o ? str(o.subtitle, 300) : cur.subtitle,
    status: {
      show: 'show' in s ? s.show === true : cur.status.show,
      stage: 'stage' in s ? line(s.stage, 60) : cur.status.stage,
      next: 'next' in s ? line(s.next, 100) : cur.status.next,
      decision: 'decision' in s ? line(s.decision, 60) : cur.status.decision,
    },
  };
}

const ids = (v: unknown) => [...new Set((Array.isArray(v) ? v : []).map(Number).filter((n) => Number.isInteger(n) && n > 0))].slice(0, 60);

/** A section's content as saved, for its type. */
export function normalizeBody<T extends SectionType>(type: T, v: unknown): SectionBodies[T] {
  const o = v && typeof v === 'object' ? (v as Record<string, unknown>) : {};
  const out = ((): SectionBodies[SectionType] => {
    switch (type) {
      case 'welcome':
        return { message: str(o.message, 3000) };
      case 'text':
        return { body: str(o.body, 6000) };
      case 'embed': {
        const n = Number(o.resourceId);
        return { resourceId: Number.isInteger(n) && n > 0 ? n : null };
      }
      case 'cards':
        return { resourceIds: ids(o.resourceIds), layout: o.layout === 'list' ? 'list' : 'grid' };
      case 'team':
        return {};
      case 'plan':
        return { phases: phasesOf(o.phases) };
      case 'proposal':
        return { lines: o.lines !== false, ov: overridesOf(o.ov) };
      case 'agreement':
      case 'qa':
      case 'booking':
        return { text: str(o.text, 1200) };
      case 'people':
        return {};
      case 'carousel': {
        const list = ids(o.resourceIds).slice(0, 30);
        const t = o.titles && typeof o.titles === 'object' ? (o.titles as Record<string, unknown>) : {};
        return { resourceIds: list, titles: titlesOf(t, list) };
      }
      case 'layout':
        return { rows: rowsOf(o.rows) };
      case 'picks': {
        const list = ids(o.resourceIds).slice(0, 12);
        const secs = ids(o.sectionIds).slice(0, 12);
        const t = o.notes && typeof o.notes === 'object' ? (o.notes as Record<string, unknown>) : {};
        const notes = { ...notesOf(t, list), ...Object.fromEntries(secs.flatMap((id) => (str(t[`s${id}`], 280).trim() ? [[`s${id}`, str(t[`s${id}`], 280)]] : []))) };
        return { resourceIds: list, sectionIds: secs, order: pickOrder(o.order, list, secs), notes, text: line(o.text, 160) };
      }
      case 'roi':
        return { text: str(o.text, 1200), measuring: o.measuring !== false, scenarios: o.scenarios !== false, table: o.table !== false, label: line(o.label, 40) || ROI_LABEL, numbers: o.numbers === 'teton' ? 'teton' : 'theirs', more: typeof o.more === 'string' ? str(o.more, 300) : ROI_MORE };
      case 'pricing':
        return pricingBodyOf(o);
      case 'implementation':
        return { blocks: implBlocksOf(o.blocks), dates: o.dates === 'relative' ? 'relative' : 'dates', fromKickoff: o.fromKickoff === true };
      case 'cta': {
        const action = o.action === 'proposal' || o.action === 'link' ? o.action : 'book';
        return { text: str(o.text, 600), label: line(o.label, 40) || 'Book a meeting', action, url: action === 'link' ? safeUrl(o.url) : null };
      }
    }
    return {};
  })();
  return out as SectionBodies[T];
}

const IMPL_DEFAULT: ImplBlock[] = [
  { id: 'intro', kind: 'text', hidden: false, text: 'Here’s how we’ll get {customer} live. The dates move with your signature date; we’ll confirm them together at kick-off.' },
  { id: 'gantt', kind: 'gantt', hidden: false, text: '' },
  { id: 'stages', kind: 'stages', hidden: false, text: '' },
  { id: 'resources', kind: 'resources', hidden: false, text: '' },
];
/** An Implementation plan's blocks as saved: each deal piece once (missing ones added, hidden, at the end), up to 12 text blocks. */
function implBlocksOf(v: unknown): ImplBlock[] {
  if (!Array.isArray(v)) return IMPL_DEFAULT.map((b) => ({ ...b }));
  const out: ImplBlock[] = [];
  for (const x of v.slice(0, 20)) {
    const o = x && typeof x === 'object' ? (x as Record<string, unknown>) : {};
    const kind = o.kind === 'gantt' || o.kind === 'stages' || o.kind === 'resources' ? o.kind : o.kind === 'text' ? 'text' : null;
    if (!kind) continue;
    if (kind !== 'text' && out.some((b) => b.kind === kind)) continue;
    if (kind === 'text' && out.filter((b) => b.kind === 'text').length >= 12) continue;
    const id = sid(o.id) || `${kind}${out.length}`;
    if (out.some((b) => b.id === id)) continue;
    out.push({ id, kind, hidden: o.hidden === true, text: kind === 'text' ? str(o.text, 4000) : '' });
  }
  for (const k of ['gantt', 'stages', 'resources'] as const) if (!out.some((b) => b.kind === k)) out.push({ id: k, kind: k, hidden: true, text: '' });
  return out;
}

/** A carousel's own names for its items (the card keeps its title elsewhere), for the items it has. */
/** The picks' order: the keys given that it has, then any it has that weren't given (cards, then sections). */
function pickOrder(v: unknown, cards: number[], secs: number[]): string[] {
  const all = [...cards.map((n) => `c${n}`), ...secs.map((n) => `s${n}`)];
  const have = new Set(all);
  const out = [...new Set((Array.isArray(v) ? v : []).map(String))].filter((k) => have.has(k));
  return [...out, ...all.filter((k) => !out.includes(k))];
}

/** A Recommendations body with these picks (keys 'c<card>' / 's<section>'), in this order; notes kept for the ones left. */
export function withPicks(b: SectionBodies['picks'], keys: string[]): SectionBodies['picks'] {
  const order = [...new Set(keys)];
  const resourceIds = order.filter((k) => k[0] === 'c').map((k) => Number(k.slice(1)));
  const sectionIds = order.filter((k) => k[0] === 's').map((k) => Number(k.slice(1)));
  const keep = new Set([...resourceIds.map(String), ...sectionIds.map((n) => `s${n}`)]);
  return { ...b, resourceIds, sectionIds, order, notes: Object.fromEntries(Object.entries(b.notes).filter(([k]) => keep.has(k))) };
}

const notesOf = (t: Record<string, unknown>, list: number[]) => Object.fromEntries(list.flatMap((id) => (str(t[id], 280).trim() ? [[String(id), str(t[id], 280)]] : [])));
const titlesOf = (t: Record<string, unknown>, list: number[]) => Object.fromEntries(list.flatMap((id) => (line(t[id], 80) ? [[String(id), line(t[id], 80)]] : [])));

const sid = (v: unknown) => line(v, 24).replace(/[^\w-]/g, '');
let seq = 0;
/** A fresh id for a phase or step. */
export const planId = (p: string) => `${p}${Date.now().toString(36)}${(seq++ % 1296).toString(36)}`;

function phasesOf(v: unknown): PlanPhase[] {
  const out: PlanPhase[] = [];
  const seen = new Set<string>();
  const fresh = (raw: unknown, p: string) => {
    let id = sid(raw);
    if (!id || seen.has(id)) id = `${p}${out.length}x${seen.size}`;
    seen.add(id);
    return id;
  };
  for (const ph of (Array.isArray(v) ? v : []).slice(0, 12)) {
    const o = (ph ?? {}) as Record<string, unknown>;
    const steps: PlanStep[] = [];
    for (const st of (Array.isArray(o.steps) ? o.steps : []).slice(0, 40)) {
      const x = (st ?? {}) as Record<string, unknown>;
      steps.push({ id: fresh(x.id, 's'), text: line(x.text, 200), owner: line(x.owner, 60), due: line(x.due, 40) });
    }
    out.push({ id: fresh(o.id, 'p'), name: line(o.name, 60), steps });
  }
  return out;
}

export const emptyBlock = (id = planId('b')): LayoutBlock => ({ id, kind: 'empty', title: '', text: '', resourceId: null, label: '', action: 'link', url: null, pageId: null });

function rowsOf(v: unknown): LayoutRow[] {
  const seen = new Set<string>();
  const fresh = (raw: unknown, p: string) => {
    let id = sid(raw);
    if (!id || seen.has(id)) id = `${p}${seen.size}x`;
    seen.add(id);
    return id;
  };
  return (Array.isArray(v) ? v : []).slice(0, 12).map((r) => {
    const o = (r ?? {}) as Record<string, unknown>;
    const blocks = (Array.isArray(o.blocks) ? o.blocks : []).slice(0, 3).map((b): LayoutBlock => {
      const x = (b ?? {}) as Record<string, unknown>;
      const kind = x.kind === 'text' || x.kind === 'card' || x.kind === 'button' ? x.kind : 'empty';
      const n = Number(x.resourceId);
      const action = x.action === 'book' || x.action === 'proposal' || x.action === 'page' ? x.action : 'link';
      return {
        id: fresh(x.id, 'b'),
        kind,
        title: line(x.title, 120),
        text: str(x.text, 2000),
        resourceId: kind === 'card' && Number.isInteger(n) && n > 0 ? n : null,
        label: line(x.label, 40),
        action,
        url: action === 'link' ? safeUrl(x.url) : null,
        pageId: action === 'page' ? sid(x.pageId) || null : null,
      };
    });
    return { id: fresh(o.id, 'r'), blocks: blocks.length ? blocks : [emptyBlock(fresh(null, 'b'))] };
  });
}

const STARTER_PLAN = (): PlanPhase[] => [
  { id: 'p1', name: 'Evaluate', steps: [{ id: 's1', text: 'Intro call and demo', owner: 'Teton', due: '' }, { id: 's2', text: 'Internal review', owner: '{customer}', due: '' }] },
  { id: 'p2', name: 'Pilot', steps: [{ id: 's3', text: 'Pick the pilot communities', owner: '{customer}', due: '' }, { id: 's4', text: 'Site survey and Wi-Fi check', owner: 'Teton', due: '' }, { id: 's5', text: 'Pilot agreement signed', owner: '{customer}', due: '' }] },
  { id: 'p3', name: 'Decide', steps: [{ id: 's6', text: 'Pilot results review', owner: 'Teton', due: '' }, { id: 's7', text: 'Decision', owner: '{customer}', due: '' }] },
];

/** A new section's content. */
export function newBody<T extends SectionType>(type: T): SectionBodies[T] {
  const start: Partial<Record<SectionType, unknown>> = {
    welcome: { message: 'Hi {customer} team,\n\nThis room keeps everything we’ve shared in one place, and it stays up to date as things change. Reach out any time.' },
    cta: { text: 'Pick a time that works and we’ll walk through the next steps together.' },
    plan: { phases: STARTER_PLAN() },
    agreement: { text: 'Each document’s status updates here as it moves between us.' },
    qa: { text: 'Ask anything about the proposal, the product or the rollout. We’ll answer right here.' },
    booking: { text: 'Pick a time that works for you.' },
    roi: { text: 'A snapshot of your ROI calculator. Open it to see how each number is worked out, or change any of them.' },
    picks: { text: 'The things worth your time first.' },
    layout: { rows: [{ id: 'r1', blocks: [emptyBlock('b1'), emptyBlock('b2'), emptyBlock('b3')] }] },
  };
  return normalizeBody(type, start[type] ?? {});
}

/**
 * A booking page that can show inside the room (the scheduling sites that allow it), as the address to frame. Null:
 * not one we know frames (Microsoft Bookings, say, refuses): the section shows a button to open it instead.
 */
export function bookingEmbed(url: string | null | undefined): string | null {
  if (!url) return null;
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  if (u.protocol !== 'https:') return null;
  const h = u.hostname.toLowerCase().replace(/^www\./, '');
  if (h === 'calendly.com') {
    u.searchParams.set('hide_gdpr_banner', '1');
    return u.toString();
  }
  if (h === 'meetings.hubspot.com' || /^meetings(-[a-z0-9]+)?\.hubspot\.com$/.test(h)) {
    u.searchParams.set('embed', 'true');
    return u.toString();
  }
  if (h === 'cal.com' || h.endsWith('.cal.com') || h === 'savvycal.com' || h === 'tidycal.com' || h === 'zcal.co') return u.toString();
  if (h === 'calendar.google.com' && u.pathname.includes('/appointments/')) {
    u.searchParams.set('gv', 'true');
    return u.toString();
  }
  if (h === 'calendar.app.google') return u.toString();
  return null;
}

/** The {customer} placeholders in a section's text, filled. */
export function fillBody(s: RoomSection, customer: string): RoomSection {
  switch (s.type) {
    case 'welcome':
      return { ...s, body: { message: fillCustomer(s.body.message, customer) } };
    case 'text':
      return { ...s, body: { body: fillCustomer(s.body.body, customer) } };
    case 'cta':
      return { ...s, body: { ...s.body, text: fillCustomer(s.body.text, customer) } };
    case 'agreement':
    case 'qa':
    case 'booking':
      return { ...s, body: { text: fillCustomer(s.body.text, customer) } } as RoomSection;
    case 'picks':
      return { ...s, body: { ...s.body, text: fillCustomer(s.body.text, customer), notes: Object.fromEntries(Object.entries(s.body.notes).map(([k, v]) => [k, fillCustomer(v, customer)])) } };
    case 'layout':
      return { ...s, body: { rows: s.body.rows.map((r) => ({ ...r, blocks: r.blocks.map((b) => ({ ...b, title: fillCustomer(b.title, customer), text: fillCustomer(b.text, customer) })) })) } };
    case 'roi':
      return { ...s, body: { ...s.body, text: fillCustomer(s.body.text, customer), more: fillCustomer(s.body.more, customer) } };
    case 'proposal':
      return { ...s, body: { ...s.body, ov: Object.fromEntries(Object.entries(s.body.ov).map(([k, v]) => [k, fillCustomer(v, customer)])) } };
    case 'pricing':
      return { ...s, body: { ...s.body, text: fillCustomer(s.body.text, customer), capexText: fillCustomer(s.body.capexText, customer) } };
    case 'implementation':
      return { ...s, body: { ...s.body, blocks: s.body.blocks.map((b) => (b.kind === 'text' ? { ...b, text: fillCustomer(b.text, customer) } : b)) } };
    case 'plan':
      return { ...s, body: { phases: s.body.phases.map((p) => ({ ...p, name: fillCustomer(p.name, customer), steps: p.steps.map((x) => ({ ...x, text: fillCustomer(x.text, customer), owner: fillCustomer(x.owner, customer) })) })) } };
    default:
      return s;
  }
}

// ------------------------------------------------------------------ what the deal fills in

/** The deal's own figures and people for the sections that show them (null: not for this viewer, or nothing yet). */
export interface RoomFacts {
  proposal: ProposalFacts | null;
  /** The implementation plan, from the shown version's inputs (null: no version, or no stages). */
  implementation?: ImplementationFacts | null;
  agreement: AgreementFacts | null;
  /** The customer's people on the deal. */
  people: Array<{ name: string; title: string | null; organization: string | null; signs: boolean }>;
  /** Plan steps checked off, by `${sectionId}:${stepId}`. */
  checks: Record<string, { by: string; at: string }>;
  /** The rep's view: who has looked at each section (names), by section id. */
  seen?: Record<number, string[]>;
  /** The deal's unit prices (List pricing sections). */
  pricing?: PricingFacts | null;
}
export interface ImplementationFacts {
  versionNo: number;
  /** From the rep's draft (the editor), not a saved version. */
  draft?: boolean;
  /** The first pilot go-live (null: no date yet, so the timeline reads Month 1, 2…). */
  goLive: string | null;
  /** Kick-off, when the plan has one. */
  kickoff: string | null;
  /** The stages with any length, in order, scheduled back from the go-live. */
  stages: Array<{ id: string; name: string; description: string; weeks: number; start: string; end: string; fromWeek: number; toWeek: number }>;
  /** The plan's stage order (for the colours of added stages). */
  order: string[];
  /** The customer's estimated hours, by role and stage. */
  resources: { stages: Array<{ id: string; name: string }>; rows: Array<{ role: string; description: string; hours: Record<string, number>; total: number }>; stageTotals: Record<string, number>; total: number };
}
export interface ProposalFacts {
  /** Headline tiles, formatted ("$486,240"). */
  tiles: Array<{
    label: string;
    value: string;
    sub?: string;
    /** Under a divider, in one row: "Monthly $7,500", or with `after`, "$118,800 annual recurring". */
    foot?: Array<{ label: string; value: string; after?: boolean }>;
    main?: boolean;
  }>;
  lines: Array<{
    name: string;
    qty: number;
    monthly: string | null;
    oneTime: string | null;
    /** Its rate per unit ("$83", or "$49–$99" where communities differ; null: none). */
    unit?: string | null;
    /** What one unit is: bed, room, sensor, device, unit. */
    per?: string;
    /** Billed once, less its pilot credits (null: nothing billed once). */
    oneTimeNet?: string | null;
    /** The pilot credits taken off what's billed once (null: none). */
    credit?: string | null;
  }>;
  /** Which products the proposal takes (null on versions read before it existed). */
  scope?: { mon: boolean; ecall: 'ble' | 'inovonics' | null; common: boolean } | null;
  /** The pilot, when the deal has one: what it costs and what's in it, community by community. */
  pilot: {
    months: number;
    communities: number;
    beds: number;
    /** Per bed, per month. */
    rate: string | null;
    monthly: string | null;
    total: string;
    /** Per month once every community is live, from month `thenFrom`. */
    then: string | null;
    thenFrom: number;
    lines: Array<{ name: string; community: string; qty: number; monthly: string }>;
    /** The same, by product across the pilot communities, with the rate per unit. */
    items?: Array<{ name: string; qty: number; monthly: string; unit: string | null; per: string }>;
  } | null;
  /** The figures are for version N. */
  versionNo: number;
  /** Version N is a draft (the rep's work in progress; only the editor shows one). */
  draft?: boolean;
}
/** One unit price from the deal, for a List pricing card. */
export interface PriceCardFact {
  /** Its SKU (one card per SKU on each side). */
  key: string;
  name: string;
  /** The deal's rate per unit (rateMax above it: communities differ). Pilot rates and credits aren't in it. */
  rate: number;
  rateMax: number;
  /** The price book's list price (null: none). */
  list: number | null;
  /** What one unit is: bed, room, sensor, device, community, unit. */
  per: string;
  recurring: boolean;
  /** How many the deal has (null: not counted). */
  qty: number | null;
  /** The price book's Deal room card wording. */
  eyebrow: string;
  note: string;
  desc: string;
  groups: Array<{ head: string; items: string[] }>;
}
/** The deal's unit prices for a List pricing section: the subscription's (opex) and the purchase's (capex), as sold. */
export interface PricingFacts {
  opex: PriceCardFact[];
  capex: PriceCardFact[];
  money: import('@/lib/money').MoneyFormat;
  versionNo: number;
  draft?: boolean;
}
export interface AgreementFacts {
  signedAt: string | null;
  docs: Array<{ name: string; status: 'draft' | 'with_prospect' | 'with_teton' | 'final' | 'signed'; label: string }>;
}
export const EMPTY_FACTS: RoomFacts = { proposal: null, agreement: null, people: [], checks: {} };

/** The cards a section shows (in its order). */
export const sectionCards = (s: RoomSection): number[] =>
  s.type === 'cards' || s.type === 'carousel' || s.type === 'picks'
    ? s.body.resourceIds
    : s.type === 'embed' && s.body.resourceId
      ? [s.body.resourceId]
      : s.type === 'layout'
        ? [...new Set(s.body.rows.flatMap((r) => r.blocks.flatMap((b) => (b.kind === 'card' && b.resourceId ? [b.resourceId] : []))))]
        : [];

/** A section saved to the library (Library › Saved sections), as the people who can use it see it. */
export interface SavedSection {
  id: number;
  name: string;
  type: SectionType;
  /** The title it drops in with ({customer} becomes the room's customer). */
  title: string;
  /** How many cards come with it. */
  cards: number;
  /** Everyone can use it (else only its owner). */
  shared: boolean;
  ownerId: number | null;
  ownerName: string | null;
  used: number;
  updatedAt: string;
  archived: boolean;
  /** The person asking can rename, share or retire it (its owner, or an admin for a shared one). */
  canEdit: boolean;
}

/** Another deal's room, to copy sections from. */
export interface OtherRoom {
  quoteId: number;
  customer: string;
  style: RoomStyle;
  ownerName: string | null;
  updatedAt: string;
  /** Sections to copy (a classic room's: its sections with cards). key: 's<id>' a website section, 'c<id>' a classic one. */
  sections: Array<{ key: string; title: string; type: SectionType; cards: number }>;
}

/** A section's body with its cards pointed at their copies (old id → new; cards not copied drop out). */
export function remapBody<T extends SectionType>(type: T, body: unknown, map: ReadonlyMap<number, number>): SectionBodies[T] {
  const b = normalizeBody(type, body) as Record<string, unknown>;
  if (Array.isArray(b.resourceIds)) b.resourceIds = b.resourceIds.map((x) => map.get(Number(x))).filter((x) => x != null);
  if ('resourceId' in b && b.resourceId != null) b.resourceId = map.get(Number(b.resourceId)) ?? null;
  if (Array.isArray(b.rows)) b.rows = remapRows(b.rows as LayoutRow[], map);
  if (b.titles && typeof b.titles === 'object') b.titles = remapTitles(b.titles as Record<string, string>, map);
  if (b.notes && typeof b.notes === 'object') b.notes = remapTitles(b.notes as Record<string, string>, map);
  // Recommendations: section picks point at this room's sections, so a copy elsewhere drops them (duplicateDeal remaps).
  if (Array.isArray(b.order)) b.order = remapOrder(b.order as string[], map, new Map());
  if (Array.isArray(b.sectionIds)) b.sectionIds = [];
  return b as SectionBodies[T];
}

/** A Recommendations order with its cards and sections pointed at their copies (ones not copied drop out). */
export function remapOrder(order: string[], cards: ReadonlyMap<number, number>, secs: ReadonlyMap<number, number>): string[] {
  return order.flatMap((k) => {
    const to = (k[0] === 'c' ? cards : secs).get(Number(k.slice(1)));
    return to ? [`${k[0]}${to}`] : [];
  });
}

/** A carousel's item names, keyed by the cards' copies. */
export function remapTitles(t: Record<string, string>, map: ReadonlyMap<number, number>): Record<string, string> {
  return Object.fromEntries(Object.entries(t).flatMap(([k, v]) => (map.has(Number(k)) ? [[String(map.get(Number(k))), v]] : [])));
}

/** A layout's blocks with their cards pointed at copies (a card not copied leaves its block empty). */
export function remapRows(rows: LayoutRow[], map: ReadonlyMap<number, number>): LayoutRow[] {
  return rows.map((r) => ({
    ...r,
    blocks: r.blocks.map((x) => {
      if (x.kind !== 'card' || x.resourceId == null) return x;
      const to = map.get(Number(x.resourceId));
      return to ? { ...x, resourceId: to } : { ...x, kind: 'empty' as const, resourceId: null };
    }),
  }));
}
