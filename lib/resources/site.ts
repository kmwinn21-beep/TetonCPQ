/**
 * Website-style deal rooms, shared by the server and the browser: the page tabs, the header (title, subtitle and the
 * Status card) and the sections on each page, with how each is checked. A room is 'classic' (the cards list, as every
 * room was before) or 'website'; the cards themselves (deal_resources) are the same in both, and website sections
 * point at them.
 */
import { safeUrl } from './model';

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

export type SectionType = 'welcome' | 'text' | 'embed' | 'cards' | 'team' | 'cta';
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
}
export type RoomSection = {
  [T in SectionType]: { id: number; pageId: string; position: number; type: T; title: string; hidden: boolean; body: SectionBodies[T]; updatedAt: string };
}[SectionType];

/** The section types a rep can add, in the add drawer's order. */
export const SECTION_TYPES: Array<{ type: SectionType; name: string; hint: string; title: string }> = [
  { type: 'embed', name: 'Large embed', hint: 'A deck, video, PDF or any site’s embed, full width', title: 'Overview' },
  { type: 'cards', name: 'Links and media', hint: 'Files, recordings, case studies and links, as cards', title: 'Resources' },
  { type: 'text', name: 'Text', hint: 'An agenda, a recap of the last call, context', title: 'Notes' },
  { type: 'welcome', name: 'Welcome', hint: 'A personal note from the room’s main contact', title: 'Welcome, {customer}' },
  { type: 'team', name: 'Team', hint: 'The people working on this deal, and how to reach them', title: 'Your Teton team' },
  { type: 'cta', name: 'Call to action', hint: 'One clear next step with a button', title: 'Ready for next steps?' },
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
      case 'cta': {
        const action = o.action === 'proposal' || o.action === 'link' ? o.action : 'book';
        return { text: str(o.text, 600), label: line(o.label, 40) || 'Book a meeting', action, url: action === 'link' ? safeUrl(o.url) : null };
      }
    }
    return {};
  })();
  return out as SectionBodies[T];
}

/** A new section's content. */
export function newBody<T extends SectionType>(type: T): SectionBodies[T] {
  return normalizeBody(type, type === 'welcome' ? { message: 'Hi {customer} team,\n\nThis room keeps everything we’ve shared in one place, and it stays up to date as things change. Reach out any time.' } : type === 'cta' ? { text: 'Pick a time that works and we’ll walk through the next steps together.' } : {});
}

/** The cards a section shows (in its order). */
export const sectionCards = (s: RoomSection): number[] => (s.type === 'cards' ? s.body.resourceIds : s.type === 'embed' && s.body.resourceId ? [s.body.resourceId] : []);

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
  return b as SectionBodies[T];
}
