import type { Client } from '@libsql/client';
import { calcNotes, isRoundNote, listVideos } from '@/lib/data/roomVideos';
import { calcForLink } from '@/lib/data/roiCalc';
import { prospectFor } from '@/lib/resources/server';
import { prospectActor } from '@/lib/agreement/server';
import { getProposalCustomization } from '@/lib/data/proposalText';
import { prospectLayout } from '@/lib/proposal/docs';
import { bcPagesOf } from '@/lib/proposal/bcPages';
import type { PublicLink } from '@/lib/data/shareLinks';
import type { RoomVideo } from '@/lib/resources/roomVideo';

/** The proposal's pages the prospect sees on this link (none on a deal-room-only link). */
async function prospectPages(db: Client, l: PublicLink): Promise<Set<string>> {
  if (l.content === 'room') return new Set();
  return new Set(bcPagesOf(prospectLayout((await getProposalCustomization(db, l.versionId)).layout)));
}

/** Notes on the proposal's pages they see, and on the whole proposal (no file ids, no plays). */
export async function pageNotesFor(db: Client, l: PublicLink): Promise<RoomVideo[]> {
  const notes = (await listVideos(db, l.dealId)).filter((v) => v.target?.startsWith('page:'));
  if (!notes.length) return [];
  const pages = await prospectPages(db, l);
  if (l.content === 'room') return [];
  return notes.filter((v) => v.target === 'page:*' || pages.has(v.target!.slice(5))).map((v) => ({ ...v, fileId: 0, settings: { ...v.settings, buttons: [] } }));
}

/** Shared notes on the ROI calculator, when this person can open the calculator on this link. */
export async function calcNotesFor(db: Client, l: PublicLink, who: { email: string; team?: boolean | null }): Promise<RoomVideo[]> {
  const notes = await calcNotes(db, l.dealId);
  if (!notes.length) return [];
  return (await calcForLink(db, l, who).catch(() => null)) ? notes : [];
}

/**
 * The link and person for a video; for a note on an agreement round, whether they can see the agreement. A note on a
 * proposal page they can't see is not found.
 */
export async function prospectVideo(token: string, videoId: number) {
  const { db, l, who } = await prospectFor(token);
  const v = (await listVideos(db, l.dealId)).find((x) => x.id === videoId);
  if (v?.target?.startsWith('page:') && !(await pageNotesFor(db, l)).some((x) => x.id === videoId)) throw Object.assign(new Error('Not found'), { status: 404 });
  if (v?.target?.startsWith('calc:') && !(await calcNotesFor(db, l, who)).some((x) => x.id === videoId)) throw Object.assign(new Error('Not found'), { status: 404 });
  if (!(await isRoundNote(db, l.dealId, videoId))) return { db, l, who, agreement: false };
  const a = await prospectActor(token);
  return { db, l, who, agreement: a.actor.level !== 'none' || !!a.who.team };
}
