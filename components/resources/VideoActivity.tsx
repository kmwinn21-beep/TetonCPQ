'use client';

/**
 * Activity's videos and voice notes: a few numbers (plays and by how many people, how much of each play they watched
 * on average, taps on a video's buttons), a grid of each video or note by person (share watched, plays, what they
 * tapped), and lines for the Recent feed ("Maria watched your note on The investment again, all of it (0:54)").
 */
import type { VideoActivity, VideoActivityItem } from '@/lib/data/roomVideos';
import type { VideoEvent } from '@/lib/resources/roomVideo';
import { clock } from '@/lib/resources/roomVideo';
import { PersonPhoto } from './Person';

const share = (e: VideoEvent, it: VideoActivityItem) => (it.seconds ? Math.min(1, e.watched / it.seconds) : 0);
const ALL = 0.9;
const GROUP: Record<VideoActivityItem['group'], string> = { room: 'Deal room', section: 'Room section', page: 'Proposal page', round: 'Agreement round', calc: 'ROI calculator' };

/** What a video or note is called in a sentence: "the room video", "your note on The investment". */
export const itemName = (it: VideoActivityItem, pages?: Map<string, { title: string }>) => (it.group === 'room' ? 'the room video' : `your ${it.kind === 'audio' ? 'voice note' : 'note'} on ${placeOf(it, pages)}`);
const placeOf = (it: VideoActivityItem, pages?: Map<string, { title: string }>) => (it.pageId && pages?.get(it.pageId)?.title) || it.where;

/** The events for this period and person. */
export function videoEventsFor(va: VideoActivity | null, who: string): VideoEvent[] {
  return va ? va.events.filter((e) => who === 'all' || e.email === who) : [];
}

/** The three numbers. */
export function videoTiles(va: VideoActivity | null, who: string): Array<[string, string, string | null]> {
  const ev = videoEventsFor(va, who);
  const plays = ev.filter((e) => e.kind === 'play');
  if (!va || !plays.length) return [];
  const byId = new Map(va.items.map((i) => [i.id, i]));
  const people = new Set(plays.map((e) => e.email)).size;
  const shares = plays.map((e) => byId.get(e.videoId)).map((it, i) => (it ? share(plays[i], it) : 0));
  const avg = Math.round((shares.reduce((s, x) => s + x, 0) / shares.length) * 100);
  const full = shares.filter((x) => x >= ALL).length;
  const taps = ev.filter((e) => e.kind === 'tap');
  const top = Object.entries(taps.reduce<Record<string, number>>((m, e) => ((m[e.label ?? 'A button'] = (m[e.label ?? 'A button'] ?? 0) + 1), m), {})).sort((a, b) => b[1] - a[1])[0];
  return [
    [`${plays.length}`, `video & note plays · ${people} ${people === 1 ? 'person' : 'people'}`, `${new Set(plays.map((e) => e.videoId)).size} of ${va.items.length} played`],
    [`${avg}%`, 'watched on average', `${full} of ${plays.length} played to the end`],
    [`${taps.length}`, `button tap${taps.length === 1 ? '' : 's'} from videos`, top ? `Most: ${top[0]} (${top[1]})` : null],
  ];
}

/** Lines for Recent. */
export function videoTimeline(va: VideoActivity | null, who: string, pages: Map<string, { title: string }>): Array<{ at: string; email: string; text: React.ReactNode }> {
  if (!va) return [];
  const byId = new Map(va.items.map((i) => [i.id, i]));
  // Oldest first, to know which plays came again.
  const ev = [...videoEventsFor(va, who)].reverse();
  const seen = new Set<string>();
  const out: Array<{ at: string; email: string; text: React.ReactNode }> = [];
  for (const e of ev) {
    const it = byId.get(e.videoId);
    if (!it) continue;
    const name = itemName(it, pages);
    if (e.kind === 'tap') {
      out.push({ at: e.at, email: e.email, text: <>tapped <b>{e.label}</b> {it.group === 'room' ? 'under the room video' : <>on {name}</>}</> });
      continue;
    }
    const k = `${e.videoId}|${e.email}`;
    const again = seen.has(k);
    seen.add(k);
    const sh = share(e, it);
    const verb = it.kind === 'audio' ? 'listened to' : 'watched';
    const speed = e.rate !== 1 ? ` at ${e.rate}×` : '';
    out.push({
      at: e.at,
      email: e.email,
      text:
        sh >= ALL ? (
          <>
            {verb} <b>{name}</b>
            {again ? ' again' : ''}, all of it ({clock(it.seconds)}){speed}
          </>
        ) : e.watched >= 1 ? (
          <>
            {verb} {clock(e.watched)} of <b>{name}</b>
            {again ? ' again' : ''}
            {speed}
          </>
        ) : (
          <>
            started <b>{name}</b>
          </>
        ),
    });
  }
  return out;
}

/** The grid: each video or note by person. */
export function VideoGrid({ va, people, pages }: { va: VideoActivity; people: Array<{ email: string; name: string | null }>; pages: Map<string, { title: string }> }) {
  const items = va.items;
  if (!items.length || !people.length) return null;
  const cell = (it: VideoActivityItem, email: string) => {
    const ev = va.events.filter((e) => e.videoId === it.id && e.email === email);
    const plays = ev.filter((e) => e.kind === 'play');
    const taps = [...new Set(ev.filter((e) => e.kind === 'tap').map((e) => e.label ?? 'a button'))];
    const best = plays.reduce((m, e) => Math.max(m, share(e, it)), 0);
    return { plays: plays.length, best, taps };
  };
  return (
    <>
      <p className="mb-2.5 flex text-[10.5px] font-extrabold uppercase tracking-[1.6px] text-[#8A919C]">
        Videos &amp; voice notes<span className="ml-auto normal-case tracking-normal font-medium text-[11.5px] text-[#6B7380]">how much of it they got through</span>
      </p>
      <table className="w-full min-w-[520px] border-collapse text-[12.5px]">
        <thead>
          <tr>
            <th />
            {people.map((p) => (
              <th key={p.email} className="px-1 pb-2 align-bottom text-[10.5px] font-bold text-[#6B7380]">
                <span className="flex flex-col items-center gap-1">
                  <PersonPhoto name={p.name || p.email} photoUrl={null} size={26} />
                  <span className="max-w-[110px] truncate">{p.name || p.email}</span>
                </span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {items.map((it) => (
            <tr key={it.id} className="border-t border-[#F1EEE7]">
              <td className="py-1.5 pr-2">
                <b className="flex items-center gap-1.5 text-[12.5px]">
                  <span aria-hidden="true">{it.kind === 'audio' ? '🎙' : '🎥'}</span>
                  <span className="min-w-0 truncate">{it.group === 'room' ? it.title || 'Room video' : placeOf(it, pages)}</span>
                </b>
                <small className="block pl-[22px] text-[11px] text-[#8A919C]">
                  {GROUP[it.group]} · {clock(it.seconds)}
                </small>
              </td>
              {people.map((p) => {
                const c = cell(it, p.email);
                if (!c.plays)
                  return (
                    <td key={p.email} className="px-1 py-1.5 text-center">
                      <span className="inline-grid h-[30px] min-w-[64px] place-items-center rounded-lg bg-[#F6F4F0] px-2.5 text-[11.5px] font-semibold text-[#B9BFC7]">not played</span>
                    </td>
                  );
                const pct = Math.round(c.best * 100);
                return (
                  <td key={p.email} className="px-1 py-1.5 align-middle">
                    <span className="mx-auto block w-[120px] rounded-lg bg-[#F4F8FE] px-2 py-1.5 text-left">
                      <span className="block h-1.5 overflow-hidden rounded-full bg-[#DCE7F8]" role="img" aria-label={`${pct}% watched`}>
                        <span className={`block h-full rounded-full ${c.best >= ALL ? 'bg-[#2E9E5B]' : 'bg-[#3F8CEA]'}`} style={{ width: `${Math.max(4, pct)}%` }} />
                      </span>
                      <span className="mt-1 block text-[11px] font-semibold text-[#2F4A6E]">
                        {c.best >= ALL ? 'all of it' : `${pct}%`} · {c.plays} play{c.plays === 1 ? '' : 's'}
                      </span>
                      {c.taps.map((t) => (
                        <span key={t} className="mt-1 inline-block max-w-full truncate rounded-full bg-[#E6F2EA] px-1.5 py-[1px] text-[10.5px] font-semibold text-[#256B41]">
                          tapped {t}
                        </span>
                      ))}
                    </span>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
