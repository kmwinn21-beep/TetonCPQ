/**
 * The rep's videos in a website deal room: one room video (floating in the corner, with up to three buttons under it)
 * and a video or audio note on any section (played from a button beside the section's Save).
 */

export type VideoKind = 'video' | 'audio';
export type VideoAction = 'book' | 'link' | 'section' | 'comment' | 'proposal';
export interface VideoButton {
  id: string;
  label: string;
  action: VideoAction;
  /** 'link': where it goes. */
  url: string | null;
  /** 'section': the section it scrolls to; 'comment': the section whose comments it opens. */
  sectionId: number | null;
}
export interface VideoSettings {
  buttons: VideoButton[];
  /** The room video on a first visit: small in the corner, or already open (it never plays with sound by itself). */
  opens: 'small' | 'open';
  /** Only on this page (null: every page). */
  pageId: string | null;
}
export interface VideoPlay {
  email: string;
  name: string | null;
  plays: number;
  /** The furthest point reached, in seconds. */
  watched: number;
  clicks: Record<string, number>;
  lastAt: string;
}
export interface RoomVideo {
  id: number;
  /** A room section's note (both null: the room video). */
  sectionId: number | null;
  /** Or a note on a proposal page ('page:<id>', 'page:*' the whole proposal) or an agreement round ('round:<id>'). */
  target: string | null;
  /** An agreement note for Teton only. */
  internal: boolean;
  kind: VideoKind;
  title: string;
  /** Its length (recordings in some browsers don't say). */
  seconds: number;
  fileId: number;
  settings: VideoSettings;
  updatedAt: string;
  /** Who recorded it. */
  by?: { name: string; photoUrl: string | null } | null;
  /** The rep's view: who played it. */
  plays?: VideoPlay[];
  /** The rep's view: the library recording it came from, and how many rooms use that recording. */
  libraryId?: number | null;
  libraryRooms?: number;
}

/** A video or audio recording in the library (Library › Recordings), ready to use as a note in any room. */
export interface LibraryRecording {
  id: number;
  title: string;
  kind: VideoKind;
  seconds: number;
  tags: string[];
  /** The whole team can use it (else only its owner). */
  shared: boolean;
  ownerId: number | null;
  ownerName: string | null;
  /** Deal rooms that use it, plays across them, and how much of it those plays reached on average (0–100). */
  rooms: number;
  notes: number;
  plays: number;
  watched: number | null;
  lastUsed: string | null;
  updatedAt: string;
  /** Its owner, or an admin for a shared one. */
  canEdit: boolean;
}
export const MAX_RECORDING_TAGS = 8;
/** Tags: trimmed, unique (case-insensitively), at most 8 of 30 characters. */
export function normalizeTags(v: unknown): string[] {
  const out: string[] = [];
  for (const t of Array.isArray(v) ? v : []) {
    const s = String(t ?? '').replace(/\s+/g, ' ').trim().slice(0, 30);
    if (s && !out.some((o) => o.toLowerCase() === s.toLowerCase())) out.push(s);
    if (out.length >= MAX_RECORDING_TAGS) break;
  }
  return out;
}

/** One play or button tap (Activity's timeline). */
export interface VideoEvent {
  videoId: number;
  email: string;
  kind: 'play' | 'tap';
  /** A tap: the button's label. */
  label: string | null;
  /** A play: how far it got (seconds), and at what speed. */
  watched: number;
  rate: number;
  at: string;
}

/** The room video (not a note on anything). */
export const isRoomVideo = (v: Pick<RoomVideo, 'sectionId' | 'target'>) => v.sectionId == null && v.target == null;
/** A note's target: a proposal page, the whole proposal, or an agreement round. */
/** A note's target: a proposal page ('page:<id>', 'page:*' the whole proposal), an agreement round, or the whole agreement. */
export const TARGET_RE = /^(page:(\*|[\w.:-]{1,80})|round:\d{1,12}|agreement|calc:(\*|measuring|scenarios|staff|fall|tech|care|move|los))$/;
/** Notes on the ROI calculator: the whole calculator, a section of its page, or a line in its Assumption Editor. */
export const CALC_WHOLE = 'calc:*';
export const CALC_SECTIONS = { measuring: 'Annual Return', scenarios: 'ROI scenarios' } as const;
export type CalcSectionId = keyof typeof CALC_SECTIONS;
const CALC_LINE_NAMES: Record<string, string> = { staff: 'Staffing Alignment', fall: 'Fall cost avoidance', tech: 'Tech replacement', care: 'Care Revenue Capture', move: 'Move-in impact', los: 'Increased Length of Stay' };
export const calcTarget = (k: string) => `calc:${k}`;
export const isCalcTarget = (t: string | null | undefined) => !!t && t.startsWith('calc:');
/** Where a calculator note plays, in words: "The whole calculator", "Section · Annual Return", "Line · Staffing Alignment". */
export function calcWhere(target: string, lineName?: (id: string) => string | undefined): { kind: 'whole' | 'section' | 'line'; name: string; label: string } {
  const k = target.slice(5);
  if (k === '*') return { kind: 'whole', name: 'The whole calculator', label: 'The whole calculator' };
  if (k in CALC_SECTIONS) return { kind: 'section', name: CALC_SECTIONS[k as CalcSectionId], label: `Section · ${CALC_SECTIONS[k as CalcSectionId]}` };
  const name = lineName?.(k) ?? CALC_LINE_NAMES[k] ?? k;
  return { kind: 'line', name, label: `Line · ${name}` };
}
export const AGREEMENT_TARGET = 'agreement';
/** "Dana" from "Dana Lee". */
export const firstName = (name: string | null | undefined) => (name ?? '').trim().split(/\s+/)[0] ?? '';
/** A note's default button text: "Dana’s walkthrough". */
export const walkthroughOf = (name: string | null | undefined) => (firstName(name) ? `${firstName(name)}’s walkthrough` : 'A walkthrough');
/** What a page or agreement note's button says: what the rep wrote, else "Dana’s walkthrough". */
export const noteButton = (v: Pick<RoomVideo, 'title' | 'by'>) => v.title.trim() || walkthroughOf(v.by?.name);
export const pageTarget = (pageId: string) => `page:${pageId}`;
export const roundTarget = (roundId: number) => `round:${roundId}`;

/** What a recording or upload can be. */
export const MEDIA_TYPES = /^(video\/(mp4|webm|quicktime|x-m4v)|audio\/(webm|mp4|mpeg|ogg|x-m4a|aac|wav|x-wav))$/;
/** The longest recording: the room video, and a note on a section. */
export const MAX_ROOM_SECONDS = 120;
export const MAX_NOTE_SECONDS = 180;
export const MAX_BUTTONS = 3;
export const ACTION_NAMES: Record<VideoAction, string> = { book: 'Book a meeting', link: 'A link', section: 'Go to a section', comment: 'Comment on a section', proposal: 'See the proposal' };
export const DEFAULT_LABELS: Record<VideoAction, string> = { book: 'Book a meeting', link: 'Learn more', section: 'Take a look', comment: 'Ask a question', proposal: 'See your proposal' };

const line = (v: unknown, max: number) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
export function safeLink(v: unknown): string | null {
  const s = String(v ?? '').trim();
  if (!s) return null;
  try {
    const u = new URL(/^[a-z][\w+.-]*:/i.test(s) ? s : `https://${s}`);
    return u.protocol === 'https:' || u.protocol === 'http:' || u.protocol === 'mailto:' ? u.toString() : null;
  } catch {
    return null;
  }
}

export function normalizeVideoSettings(v: unknown): VideoSettings {
  const o = v && typeof v === 'object' ? (v as Record<string, unknown>) : {};
  const buttons: VideoButton[] = [];
  for (const x of (Array.isArray(o.buttons) ? o.buttons : []).slice(0, MAX_BUTTONS)) {
    const b = x && typeof x === 'object' ? (x as Record<string, unknown>) : {};
    const action = (['book', 'link', 'section', 'comment', 'proposal'] as const).find((a) => a === b.action);
    if (!action) continue;
    const id = line(b.id, 24).replace(/[^\w-]/g, '') || `b${buttons.length + 1}`;
    const sectionId = Number(b.sectionId) > 0 ? Math.floor(Number(b.sectionId)) : null;
    buttons.push({ id, label: line(b.label, 40) || DEFAULT_LABELS[action], action, url: action === 'link' ? safeLink(b.url) : null, sectionId: action === 'section' || action === 'comment' ? sectionId : null });
  }
  const pageId = line(o.pageId, 24).replace(/[^\w-]/g, '') || null;
  return { buttons, opens: o.opens === 'open' ? 'open' : 'small', pageId };
}

/** m:ss */
export const clock = (s: number) => {
  const n = Math.max(0, Math.round(Number.isFinite(s) ? s : 0));
  return `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`;
};

/** How much of it they played, in words: "all of it", "half", "0:20 of 1:10". */
export function playedWords(p: Pick<VideoPlay, 'watched'>, seconds: number): string {
  if (seconds > 0 && p.watched >= seconds * 0.9) return 'all of it';
  if (seconds > 0) return `${clock(p.watched)} of ${clock(seconds)}`;
  return clock(p.watched);
}
