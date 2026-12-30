/**
 * Emails to prospects: the proposal shared with them, the team's replies and comments (batched), and the sign-in
 * code. Table layout with inline styles (what email clients render), and a plain-text version of each.
 */

import { emailDef, fill, type EmailText } from './registry';

/** The label above the heading: the template's wording (with placeholders), else the email's own. */
export const eyebrowOf = (t: EmailText | undefined, vars: Record<string, string | null | undefined>, fallback: string) => (t?.eyebrow ? fill(t.eyebrow, vars).trim() : '') || fallback;

export const DEFAULT_INTRO = 'Hey {first name} - here is your proposal from Teton!';
/** {placeholders} in admin wording, HTML-escaped for the footer. */
const fillHtml = (s: string | undefined, v: Record<string, string | null | undefined>) => esc(fill(s, v));

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const para = (s: string) => esc(s).replace(/\r?\n/g, '<br>');
const initials = (name: string) => {
  const w = name.trim().split(/\s+/).filter(Boolean);
  return (w.length > 1 ? w[0][0] + w[w.length - 1][0] : (w[0] ?? '?').slice(0, 1)).toUpperCase();
};
export const firstWord = (name: string) => name.trim().split(/\s+/)[0] ?? '';
const longDay = (iso: string) => new Date(`${iso.slice(0, 10)}T12:00:00Z`).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const when = (iso: string) => {
  const d = new Date(iso.includes('T') ? iso : `${iso.replace(' ', 'T')}Z`);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'America/Chicago' });
};

/**
 * A prospect's first name: the one the rep gave, else from their email when it reads like one ("dana.lee@…" →
 * "Dana"); null when there's no telling.
 */
export function firstNameOf(name: string | null | undefined, email: string): string | null {
  if (name && name.trim()) return firstWord(name);
  const local = email.split('@')[0] ?? '';
  const parts = local.split(/[._-]+/).filter(Boolean);
  if (parts.length < 2) return null;
  const f = parts[0];
  return /^[a-z]{2,}$/i.test(f) ? f[0].toUpperCase() + f.slice(1).toLowerCase() : null;
}
/** "Hey Dana", or "Hey there" without a name. */
const hey = (first: string | null) => `Hey ${first ?? 'there'}`;
/** The opening line with {first name} filled in (or "there"). */
export const fillIntro = (intro: string | null | undefined, first: string | null) => (intro?.trim() || DEFAULT_INTRO).replace(/\{first name\}/gi, first ?? 'there');

const FONT = "Inter, -apple-system, 'Segoe UI', Helvetica, Arial, sans-serif";
const C = { ink: '#1E2228', body: '#4A5260', muted: '#8A919C', line: '#ECEEF1', coral: '#D9553F', cream: '#F4F1EC', blue: '#1F5FB5' };

interface Layout {
  baseUrl: string;
  preheader: string;
  eyebrow: string;
  heading: string;
  lede: string;
  /** HTML blocks between the lede and the button. */
  body: string;
  cta?: { label: string; url: string };
  /** HTML under the button (access note). */
  after?: string;
  sentBy?: string | null;
  footer: string;
  /** Tag the parts a rep can edit (data-part="intro" / "name" / "note"), for the Share dialog's live preview. */
  marks?: boolean;
}

function layout(l: Layout): string {
  const sent = l.sentBy
    ? `<tr><td style="padding:24px 0 0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid #F1EEE7"><tr><td style="padding-top:16px;font:600 11px ${FONT};letter-spacing:.6px;text-transform:uppercase;color:${C.muted};white-space:nowrap;width:1%">Sent by:</td>
       <td style="padding:16px 0 0 10px;width:28px"><div style="width:28px;height:28px;border-radius:14px;background:${C.ink};color:#fff;text-align:center;font:700 10.5px/28px ${FONT}">${esc(initials(l.sentBy))}</div></td>
       <td style="padding:16px 0 0 10px;font:400 12.5px ${FONT};color:#5A6270">${esc(l.sentBy)} · Teton</td></tr></table></td></tr>`
    : '';
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${esc(l.heading)}</title></head>
<body style="margin:0;padding:0;background:${C.cream}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(l.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.cream}"><tr><td align="center" style="padding:28px 12px 32px">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background:#ffffff;border:1px solid #ECE7DF;border-radius:14px">
<tr><td style="padding:30px 34px 28px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0">
<tr><td><img src="${l.baseUrl}/TetonLogoWordmark.png" width="106" height="24" alt="Teton" style="display:block;border:0;height:24px;width:106px"></td></tr>
<tr><td style="padding:26px 0 6px;font:800 10.5px ${FONT};letter-spacing:2.5px;text-transform:uppercase;color:${C.coral}">${esc(l.eyebrow)}</td></tr>
<tr><td style="font:600 23px/1.25 ${FONT};color:${C.ink}">${esc(l.heading)}</td></tr>
<tr><td${l.marks ? ' data-part="intro"' : ''} style="padding-top:10px;font:400 15px/1.55 ${FONT};color:${C.body}">${para(l.lede)}</td></tr>
${l.body}
${l.cta ? `<tr><td align="center" style="padding-top:24px"><a href="${esc(l.cta.url)}" style="display:inline-block;background:${C.ink};color:#ffffff;text-decoration:none;font:600 14.5px ${FONT};padding:13px 28px;border-radius:11px">${esc(l.cta.label)}</a></td></tr>` : ''}
${l.after ?? ''}
${sent}
</table></td></tr></table>
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px"><tr><td align="center" style="padding:16px 12px 0;font:400 11.5px/1.6 ${FONT};color:${C.muted}">${l.footer}</td></tr></table>
</td></tr></table></body></html>`;
}

const box = (inner: string, top = 20) => `<tr><td style="padding-top:${top}px">${inner}</td></tr>`;
const accessNote = (lines: string[]) =>
  `<tr><td style="padding-top:18px"><div style="background:#F6F7F9;border-radius:10px;padding:12px 14px;font:400 12.5px/1.55 ${FONT};color:${C.body}">${lines.join('<br>')}</div></td></tr>`;

// ---------------------------------------------------------------- the proposal shared with them

export interface ShareEmailInput {
  baseUrl: string;
  url: string;
  email: string;
  first: string | null;
  repName: string;
  proposalName: string;
  intro?: string | null;
  note?: string | null;
  preparedOn?: string | null;
  allowComments: boolean;
  allowPdf: boolean;
  verify: boolean;
  expiresOn: string;
  /** For the live preview: tag the editable parts. */
  marks?: boolean;
  /** The admin's wording (Templates → Emails). */
  t?: EmailText;
}
export function shareEmail(i: ShareEmailInput) {
  const v = { 'first name': i.first, 'rep name': i.repName, 'rep first name': firstWord(i.repName), proposal: i.proposalName };
  const lede = fillIntro(i.intro?.trim() || i.t?.intro, i.first);
  const note = i.note?.trim();
  const card = (i.t?.card ? fill(i.t.card, v) : '') || i.proposalName;
  const can = [
    ['✓', 'Read it online, on any device'],
    ...(i.allowComments ? [['💬', `Comment on any page or section; ${firstWord(i.repName)} is notified`]] : []),
    ...(i.allowPdf ? [['⤓', 'Download a PDF']] : []),
  ];
  const body =
    (note ? box(`<div${i.marks ? ' data-part="note"' : ''} style="background:#FBF8F3;border-left:3px solid ${C.coral};border-radius:12px;padding:14px 16px"><div style="font:700 11px ${FONT};letter-spacing:.8px;text-transform:uppercase;color:${C.muted};padding-bottom:4px">A note from ${esc(firstWord(i.repName))}</div><div style="font:400 14px/1.55 ${FONT};color:#2A2F36">${para(note)}</div></div>`) : '') +
    box(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid ${C.line};border-radius:12px"><tr>
      <td style="padding:14px 0 14px 16px;width:62px"><img src="${i.baseUrl}/email-proposal.png" width="62" height="80" alt="" style="display:block;border:0;border-radius:6px"></td>
      <td${i.marks ? ' data-part="name"' : ''} style="padding:14px 16px;font:600 15px/1.35 ${FONT};color:${C.ink}">${esc(card)}${i.preparedOn ? `<div style="font:400 12.5px ${FONT};color:#6B7380;padding-top:3px">Prepared ${esc(longDay(i.preparedOn))}</div>` : ''}</td></tr></table>`) +
    box(can.map(([ic, t]) => `<div style="font:400 13.5px/1.5 ${FONT};color:#3A3F47;padding-top:6px"><span style="display:inline-block;width:20px;color:${C.blue}">${ic}</span>${esc(t)}</div>`).join(''), 14);
  const after = accessNote([
    `To open it, enter this email: <b style="color:${C.ink}">${esc(i.email)}</b>.${i.verify ? ' We’ll email you a 6-digit code to confirm it’s you.' : ''}`,
    `The link is open until <b style="color:${C.ink}">${esc(longDay(i.expiresOn))}</b>.`,
  ]);
  const subject = i.t?.subject ? fill(i.t.subject, v) : `${i.repName} shared a proposal with you: ${i.proposalName}`;
  const ctaLabel = i.t?.button ? fill(i.t.button, v) : 'Open the proposal';
  const html = layout({
    baseUrl: i.baseUrl,
    preheader: `${lede} Open it to read and comment.`,
    eyebrow: eyebrowOf(i.t, v, 'Proposal'),
    heading: i.t?.heading ? fill(i.t.heading, v) : `${i.repName} shared a proposal with you`,
    lede,
    body,
    cta: { label: ctaLabel, url: i.url },
    after,
    sentBy: i.repName,
    marks: i.marks,
    footer: i.t?.footer ? fillHtml(i.t.footer, v) : `You’re getting this because ${esc(i.repName)} at Teton shared a proposal with this address.<br>Questions? Reply to this email to reach ${esc(firstWord(i.repName))}.`,
  });
  const text = [
    lede,
    '',
    ...(note ? [`A note from ${firstWord(i.repName)}:`, note, ''] : []),
    card,
    `${ctaLabel}: ${i.url}`,
    '',
    `To open it, enter this email: ${i.email}.${i.verify ? ' We’ll email you a 6-digit code to confirm it’s you.' : ''}`,
    `The link is open until ${longDay(i.expiresOn)}.`,
    '',
    `Sent by ${i.repName} · Teton`,
  ].join('\n');
  return { subject, html, text };
}

// ---------------------------------------------------------------- the deal room shared on its own (no proposal yet)

export interface RoomEmailInput {
  baseUrl: string;
  url: string;
  email: string;
  first: string | null;
  repName: string;
  dealName: string;
  /** The rep's own opening line for this link (else the template's). */
  intro?: string | null;
  note?: string | null;
  resources: number;
  people: number;
  allowComments: boolean;
  verify: boolean;
  expiresOn: string;
  marks?: boolean;
  t?: EmailText;
}
export function roomEmail(i: RoomEmailInput) {
  const v = { 'first name': i.first, 'rep name': i.repName, 'rep first name': firstWord(i.repName), deal: i.dealName };
  const lede = i.intro?.trim() ? fillIntro(i.intro, i.first) : i.t?.intro ? fill(i.t.intro, v) : `${hey(i.first)} - here’s everything for ${i.dealName} in one place.`;
  const note = i.note?.trim();
  const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
  const card = (i.t?.card ? fill(i.t.card, v) : '') || `${i.dealName} · Collaboration Room`;
  const facts = [i.resources ? plural(i.resources, 'resource') : null, i.people ? `${plural(i.people, 'person')} from Teton`.replace('persons', 'people') : null].filter(Boolean).join(' · ');
  const body =
    (note ? box(`<div${i.marks ? ' data-part="note"' : ''} style="background:#FBF8F3;border-left:3px solid ${C.coral};border-radius:12px;padding:14px 16px"><div style="font:700 11px ${FONT};letter-spacing:.8px;text-transform:uppercase;color:${C.muted};padding-bottom:4px">A note from ${esc(firstWord(i.repName))}</div><div style="font:400 14px/1.55 ${FONT};color:#2A2F36">${para(note)}</div></div>`) : '') +
    box(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid ${C.line};border-radius:12px"><tr>
      <td style="padding:14px 0 14px 16px;width:62px"><img src="${i.baseUrl}/email-proposal.png" width="62" height="80" alt="" style="display:block;border:0;border-radius:6px"></td>
      <td${i.marks ? ' data-part="name"' : ''} style="padding:14px 16px;font:600 15px/1.35 ${FONT};color:${C.ink}">${esc(card)}${facts ? `<div style="font:400 12.5px ${FONT};color:#6B7380;padding-top:3px">${esc(facts)}</div>` : ''}</td></tr></table>`) +
    box(
      [['✓', 'Resources, your Teton team and floor plans in one place'], ...(i.allowComments ? [['💬', `Ask questions; ${firstWord(i.repName)} is notified`]] : []), ['📄', 'Ask for a proposal when you’re ready']]
        .map(([ic, t]) => `<div style="font:400 13.5px/1.5 ${FONT};color:#3A3F47;padding-top:6px"><span style="display:inline-block;width:20px;color:${C.blue}">${ic}</span>${esc(t)}</div>`)
        .join(''),
      14,
    );
  const after = accessNote([
    `To open it, enter this email: <b style="color:${C.ink}">${esc(i.email)}</b>.${i.verify ? ' We’ll email you a 6-digit code to confirm it’s you.' : ''}`,
    `The link is open until <b style="color:${C.ink}">${esc(longDay(i.expiresOn))}</b>.`,
  ]);
  const subject = i.t?.subject ? fill(i.t.subject, v) : `${i.repName} shared your Teton deal room`;
  const ctaLabel = i.t?.button ? fill(i.t.button, v) : 'Open the deal room';
  const heading = i.t?.heading ? fill(i.t.heading, v) : 'Your Teton deal room is ready';
  const html = layout({
    baseUrl: i.baseUrl,
    preheader: lede,
    eyebrow: eyebrowOf(i.t, v, 'Collaboration Room'),
    heading,
    lede,
    body,
    cta: { label: ctaLabel, url: i.url },
    after,
    sentBy: i.repName,
    marks: i.marks,
    footer: i.t?.footer ? fillHtml(i.t.footer, v) : `You’re getting this because ${esc(i.repName)} at Teton shared a deal room with this address.<br>Questions? Reply to this email to reach ${esc(firstWord(i.repName))}.`,
  });
  const text = [
    lede,
    '',
    ...(note ? [`A note from ${firstWord(i.repName)}:`, note, ''] : []),
    `${card}${facts ? ` (${facts})` : ''}`,
    `${ctaLabel}: ${i.url}`,
    '',
    `To open it, enter this email: ${i.email}.${i.verify ? ' We’ll email you a 6-digit code to confirm it’s you.' : ''}`,
    `The link is open until ${longDay(i.expiresOn)}.`,
    '',
    `Sent by ${i.repName} · Teton`,
  ].join('\n');
  return { subject, html, text };
}

// ---------------------------------------------------------------- the team's replies and comments

export interface CommentEmailItem {
  kind: 'reply' | 'comment';
  /** What it's on ("The pilot · Pilot costs", "Whole proposal"). */
  label: string;
  /** Replies: the prospect's comment the thread started with ("You" when it's theirs). */
  original?: { who: string; initials: string; body: string; at: string } | null;
  messages: Array<{ author: string; body: string; at: string }>;
}
export interface CommentEmailInput {
  baseUrl: string;
  url: string;
  first: string | null;
  /** (Their initials, for their own comment.) */
  firstInitials?: string;
  repName: string;
  proposalName: string;
  items: CommentEmailItem[];
  unsubscribeUrl: string;
  t?: EmailText;
}
export function commentEmail(i: CommentEmailInput) {
  const v = { 'first name': i.first, 'rep name': i.repName, 'rep first name': firstWord(i.repName), proposal: i.proposalName };
  const replies = i.items.some((x) => x.kind === 'reply');
  const comments = i.items.filter((x) => x.kind === 'comment').length;
  const rep = firstWord(i.repName);
  const autoLede = replies && comments
    ? `${hey(i.first)} - ${rep} replied to the comment you made on your proposal, and added ${comments === 1 ? 'a comment' : 'comments'}.`
    : replies
      ? `${hey(i.first)} - ${rep} replied to the comment you made on your proposal.`
      : `${hey(i.first)} - ${rep} added ${comments === 1 ? 'a comment' : 'comments'} to your proposal.`;
  const lede = i.t?.intro ? fill(i.t.intro, v) : autoLede;
  const autoHeading = replies && comments ? `${i.repName} replied and added ${comments === 1 ? 'a comment' : 'comments'}` : replies ? `${i.repName} replied to your comment` : `${i.repName} added ${comments === 1 ? 'a comment' : 'comments'}`;
  const heading = i.t?.heading ? fill(i.t.heading, v) : autoHeading;
  const subject = i.t?.subject ? fill(i.t.subject, v) : replies ? `${i.repName} replied to your comment on ${i.proposalName}` : `${i.repName} added ${comments === 1 ? 'a comment' : 'comments'} to ${i.proposalName}`;
  const ctaLabel = i.t?.button ? fill(i.t.button, v) : 'View and/or Reply';
  const msg = (who: string, ini: string, body: string, at: string, team: boolean) =>
    `<tr><td style="padding:14px 16px;${team ? 'background:#F6FAF7;' : ''}border-top:1px solid #F1F2F4"><table role="presentation" cellpadding="0" cellspacing="0" width="100%"><tr>
      <td style="width:32px;vertical-align:top"><div style="width:32px;height:32px;border-radius:16px;text-align:center;font:700 11px/32px ${FONT};${team ? `background:${C.ink};color:#fff` : 'background:#E7E2FB;color:#6A5BC7'}">${esc(ini)}</div></td>
      <td style="padding-left:12px;vertical-align:top"><div style="font:600 13px ${FONT};color:${C.ink}">${esc(who)}${team ? ` <span style="font:800 9.5px ${FONT};letter-spacing:.5px;text-transform:uppercase;background:#EEF8F1;color:#1F6B3A;border-radius:99px;padding:2px 7px">Teton</span>` : ''} <span style="font:400 12px ${FONT};color:#9AA1AB">${esc(when(at))}</span></div>
      <div style="font:400 14px/1.5 ${FONT};color:${team ? '#2A2F36' : '#5A6270'};padding-top:4px">${para(body)}</div></td></tr></table></td></tr>`;
  const body = i.items
    .map(
      (it) =>
        `<tr><td style="padding:22px 0 8px;font:700 11px ${FONT};letter-spacing:.8px;text-transform:uppercase;color:${C.muted}">On <span style="text-transform:none;letter-spacing:0;font:600 12.5px ${FONT};color:${C.blue}">${esc(it.label)}</span></td></tr>` +
        `<tr><td><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid ${C.line};border-radius:12px;border-collapse:separate;overflow:hidden">` +
        (it.original ? msg(it.original.who, it.original.initials, it.original.body, it.original.at, false).replace('border-top:1px solid #F1F2F4', '') : '') +
        it.messages.map((m, k) => {
          const h = msg(m.author, initials(m.author), m.body, m.at, true);
          return !it.original && k === 0 ? h.replace('border-top:1px solid #F1F2F4', '') : h;
        }).join('') +
        `</table></td></tr>`,
    )
    .join('');
  const html = layout({
    baseUrl: i.baseUrl,
    preheader: i.items[0]?.messages[0]?.body.slice(0, 120) ?? lede,
    eyebrow: eyebrowOf(i.t, v, replies ? 'New reply' : 'New comment'),
    heading,
    lede,
    body,
    cta: { label: ctaLabel, url: i.url },
    sentBy: i.repName,
    footer: `${i.t?.footer ? fillHtml(i.t.footer, v) : `You’re getting this because ${esc(i.repName)} shared a proposal with you.<br>Reply in the proposal so the whole thread stays together.`} <a href="${esc(i.unsubscribeUrl)}" style="color:#6B7380">Stop these emails</a>`,
  });
  const text = [
    lede,
    '',
    ...i.items.flatMap((it) => [`On ${it.label}:`, ...(it.original ? [`${it.original.who}: ${it.original.body}`] : []), ...it.messages.map((m) => `${m.author} (Teton): ${m.body}`), '']),
    `${ctaLabel}: ${i.url}`,
    '',
    `Sent by ${i.repName} · Teton`,
    `Stop these emails: ${i.unsubscribeUrl}`,
  ].join('\n');
  return { subject, html, text };
}

// ---------------------------------------------------------------- the sign-in code

export function codeEmail(i: { baseUrl: string; first: string | null; code: string; proposalName: string; repName: string; t?: EmailText }) {
  const v = { 'first name': i.first, 'rep name': i.repName, 'rep first name': firstWord(i.repName), proposal: i.proposalName };
  const lede = i.t?.intro ? fill(i.t.intro, v) : `${hey(i.first)} - here’s your code to open ${i.proposalName}.`;
  const html = layout({
    baseUrl: i.baseUrl,
    preheader: `Your code is ${i.code}. It works for 10 minutes.`,
    eyebrow: eyebrowOf(i.t, v, 'Your code'),
    heading: i.code.split('').join(' '),
    lede,
    body: box(`<div style="font:400 13.5px/1.55 ${FONT};color:${C.body}">Enter it on the page you just came from. It works for 10 minutes.<br>If you didn’t ask for it, you can ignore this email.</div>`, 14),
    sentBy: i.repName,
    footer: i.t?.footer ? fillHtml(i.t.footer, v) : 'You’re getting this because someone entered this email to open a proposal from Teton.',
  });
  return { subject: `Your code to open ${i.proposalName}: ${i.code}`, html, text: `${lede}\n\nYour code: ${i.code}\nIt works for 10 minutes. If you didn’t ask for it, you can ignore this email.` };
}

// ---------------------------------------------------------------- to the deal's owner: a proposal was requested

export interface ProposalRequestEmailInput {
  baseUrl: string;
  url: string;
  who: string;
  first: string | null;
  dealName: string;
  payload: import('@/lib/data/proposalRequests').ProposalPayload;
  summary: string;
}
export function proposalRequestEmail(i: ProposalRequestEmailInput) {
  const p = i.payload;
  const P = { rm: 'Teton Resident Monitoring', ecall: 'Teton Nurse / E-Call' } as const;
  const PR = { monthly: 'Monthly Subscription', purchase: 'Purchase / Upfront', both: 'Compare both' } as const;
  const lab = (t: string) => `<div style="font:700 10.5px ${FONT};letter-spacing:1.2px;text-transform:uppercase;color:${C.muted};padding-bottom:2px">${t}</div>`;
  const beds = (b: Record<string, number>) => (['al', 'mc', 'snf', 'il'] as const).filter((k) => b[k]).map((k) => `${k.toUpperCase()} ${b[k]}`).join(', ');
  const rows: Array<[string, string]> = [
    ['Products', `${esc(p.products.map((k) => P[k]).join(', '))}${p.nurseCall ? ` <span style="color:${C.muted}">(current: ${esc(p.nurseCall)})</span>` : ''}`],
    ...(p.communities.length
      ? ([['Communities', p.communities.map((c) => `<b style="color:${C.ink}">${esc(c.name)}</b>${c.place ? `, ${esc(c.place)}` : ''}${beds(c.beds) ? ` · ${esc(beds(c.beds))}` : ''}${c.id == null ? ` <span style="color:${C.blue}">new</span>` : c.changed ? ` <span style="color:${C.blue}">changed</span>` : ''} · ${c.files.length ? `${c.files.length} floor plan${c.files.length === 1 ? '' : 's'}` : 'no floor plan'}`).join('<br>')]] as Array<[string, string]>)
      : []),
    ...(p.pricing ? ([['Pricing structure', esc(PR[p.pricing])]] as Array<[string, string]>) : []),
    ...(p.copies.length ? ([['Copy sent to', p.copies.map((c) => esc([c.name, c.title].filter(Boolean).join(', ') + (c.name || c.title ? ' · ' : '') + c.email)).join('<br>')]] as Array<[string, string]>) : []),
  ];
  const table = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid ${C.line};border-radius:12px">${rows
    .map(([k, v], n) => `<tr><td style="padding:13px 16px;${n ? `border-top:1px solid ${C.line};` : ''}font:400 13.5px/1.6 ${FONT};color:#3A3F47">${lab(k)}${v}</td></tr>`)
    .join('')}</table>`;
  const note = p.note ? box(`<div style="background:#F1F7FE;border-left:3px solid ${C.blue};border-radius:12px;padding:14px 16px"><div style="font:700 11px ${FONT};letter-spacing:.8px;text-transform:uppercase;color:${C.muted};padding-bottom:4px">Additional notes</div><div style="font:400 14px/1.55 ${FONT};color:#2A2F36">${para(p.note)}</div></div>`, 14) : '';
  const lede = `${i.who} asked for a proposal for ${i.dealName} from the deal room: ${i.summary}.`;
  const html = layout({
    baseUrl: i.baseUrl,
    preheader: `${i.who} is ready for a proposal.`,
    eyebrow: 'Proposal requested',
    heading: `${i.first ?? i.who} is ready for a proposal`,
    lede,
    body: box(table) + note,
    cta: { label: 'Open the deal', url: i.url },
    after: accessNote(['Nothing was changed on the deal: enter what you need from the request as usual. Floor plans are on the deal page under the request, to download.']),
    footer: `You’re getting this because you own this deal in Teton Proposals.<br>Reply to this email to reach ${esc(i.first ?? i.who)} directly.`,
  });
  const text = [
    lede,
    '',
    `Products: ${p.products.map((k) => P[k]).join(', ')}${p.nurseCall ? ` (current: ${p.nurseCall})` : ''}`,
    ...p.communities.map((c) => `Community: ${c.name}${c.place ? `, ${c.place}` : ''}${beds(c.beds) ? ` · ${beds(c.beds)}` : ''} · ${c.files.length} floor plan(s)`),
    ...(p.pricing ? [`Pricing structure: ${PR[p.pricing]}`] : []),
    ...p.copies.map((c) => `Copy sent to: ${[c.name, c.title, c.email].filter(Boolean).join(', ')}`),
    ...(p.note ? ['', `Notes: ${p.note}`] : []),
    '',
    `Open the deal: ${i.url}`,
  ].join('\n');
  return { subject: `${i.who} requested a proposal: ${i.dealName}`, html, text };
}

// ---------------------------------------------------------------- to Teton's countersigner: your turn

export function countersignEmail(i: { baseUrl: string; url: string; first: string | null; dealName: string; signers: string[]; documents: string[] }) {
  const who = i.signers.join(' and ');
  const lede = `${who} signed the ${i.dealName} agreement (${i.documents.join(', ')}). It’s your turn to countersign for Teton.`;
  const html = layout({
    baseUrl: i.baseUrl,
    preheader: lede,
    eyebrow: 'Countersign',
    heading: `Your turn to countersign · ${i.dealName}`,
    lede,
    body: '',
    cta: { label: 'Countersign now', url: i.url },
    after: accessNote(['You sign inside Teton, on the deal’s agreement. Once you have, everyone gets the signed copies and the deal is marked won.']),
    footer: 'You’re getting this because you were picked as Teton’s signer on this deal in Teton Proposals.',
  });
  return { subject: `Countersign: ${i.dealName} agreement`, html, text: `${lede}\n\nCountersign now: ${i.url}` };
}

// ---------------------------------------------------------------- to the deal's owner: the agreement was requested

export interface AgreementEmailInput {
  baseUrl: string;
  /** Opens the deal (its details). */
  url: string;
  who: string;
  first: string | null;
  dealName: string;
  ownerName: string;
  payload: import('@/lib/data/agreements').AgreementPayload;
}
export function agreementEmail(i: AgreementEmailInput) {
  const p = i.payload;
  const them = i.first ?? 'They';
  const pill = (bg: string, fg: string, t: string) => `<span style="display:inline-block;background:${bg};color:${fg};border-radius:999px;padding:3px 9px;font:600 12px ${FONT};white-space:nowrap">${t}</span>`;
  const status = (s: string) => (s === 'confirmed' ? pill('#DDF3E5', '#256B41', '✓ Confirmed') : s === 'updated' ? pill('#EEF5FE', '#1F5FB5', '✎ Updated') : pill('#F1F2F4', C.muted, 'Not confirmed'));
  const lab = (t: string) => `<div style="font:700 10.5px ${FONT};letter-spacing:1.2px;text-transform:uppercase;color:${C.muted};padding-bottom:2px">${t}</div>`;
  const was = (t: string) => (t ? ` <span style="color:${C.muted};text-decoration:line-through">${esc(t)}</span>` : '');
  const sig = p.signatory.value;
  const sigWas = p.signatory.was;
  const sigHtml = sig
    ? `${esc(`${sig.first} ${sig.last}`.trim())}${sig.title ? ` · <b style="color:${C.ink}">${esc(sig.title)}</b>` : ''}${p.signatory.status === 'updated' && sigWas && sigWas.title !== sig.title ? was(sigWas.title) : ''}${sig.email ? `<br>${esc(sig.email)}` : ''}${p.signatory.status === 'updated' && sigWas && sigWas.email !== sig.email ? `<br>${was(sigWas.email)}` : ''}${p.signatory.status === 'updated' && sigWas && `${sigWas.first} ${sigWas.last}` !== `${sig.first} ${sig.last}` ? `<br><span style="color:${C.muted}">Was ${esc(`${sigWas.first} ${sigWas.last}`.trim())}</span>` : ''}`
    : `<span style="color:${C.muted}">Not given</span>`;
  const coms = p.communities.list.length
    ? p.communities.list
        .map((c) => `${esc(c.name)}${c.beds ? ` · ${c.beds} beds` : ''} ${c.hasPlan ? pill('#DDF3E5', '#256B41', '✓ Floor plan') : pill('#F8D3CC', '#9A2E1C', 'Floor plans needed')}`)
        .join('<br>')
    : `<span style="color:${C.muted}">None on the proposal</span>`;
  const row = (first: boolean, label: string, inner: string, st: string) =>
    `<tr><td style="padding:13px 16px;${first ? '' : `border-top:1px solid ${C.line};`}font:400 13.5px/1.6 ${FONT};color:#3A3F47">${lab(label)}${inner}</td><td align="right" style="padding:13px 16px;${first ? '' : `border-top:1px solid ${C.line};`}vertical-align:top">${status(st)}</td></tr>`;
  const table = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid ${C.line};border-radius:12px">
    ${row(true, 'Legal entity name', p.entity.value ? `${esc(p.entity.value)}${p.entity.status === 'updated' ? was(p.entity.was) : ''}` : `<span style="color:${C.muted}">Not given</span>`, p.entity.status)}
    ${row(false, 'Signatory', sigHtml, p.signatory.status)}
    ${row(false, p.communities.pilot ? 'Pilot communities' : 'Communities', `${coms}${p.communities.change ? `<div style="margin-top:8px;background:#FBF8F3;border-radius:8px;padding:8px 10px;color:#2A2F36"><b>What should change:</b> ${para(p.communities.change)}</div>` : ''}`, p.communities.status)}
  </table>`;
  const note = p.note ? box(`<div style="background:#FBF8F3;border-left:3px solid ${C.coral};border-radius:12px;padding:14px 16px"><div style="font:700 11px ${FONT};letter-spacing:.8px;text-transform:uppercase;color:${C.muted};padding-bottom:4px">A note from ${esc(i.first ?? i.who)}</div><div style="font:400 14px/1.55 ${FONT};color:#2A2F36">${para(p.note)}</div></div>`, 14) : '';
  const left = [
    p.entity.status === 'skipped' ? 'legal entity name' : null,
    p.signatory.status === 'skipped' ? 'signatory' : null,
    p.communities.status === 'skipped' ? (p.communities.pilot ? 'pilot communities' : 'communities') : null,
  ].filter((x): x is string => !!x);
  const noPlan = p.communities.list.filter((c) => !c.hasPlan).map((c) => c.name);
  const changed = p.entity.status === 'updated' || p.signatory.status === 'updated';
  const lede = `${them === 'They' ? i.who : them} asked for the ${p.communities.pilot ? 'pilot ' : ''}agreement for ${i.dealName}.${changed ? ' Their changes are already saved to the deal’s details.' : ''}`;
  const after = left.length || noPlan.length
    ? accessNote([
        ...(left.length ? [`Still to confirm with ${esc(i.first ?? i.who)}: <b style="color:${C.ink}">${left.join(', ')}</b>.`] : []),
        ...(noPlan.length ? [`No floor plan yet: <b style="color:${C.ink}">${esc(noPlan.join(', '))}</b>.`] : []),
      ])
    : '';
  const html = layout({
    baseUrl: i.baseUrl,
    preheader: `${i.who} is ready for the agreement.`,
    eyebrow: 'Agreement requested',
    heading: `${i.who} is ready for the agreement`,
    lede,
    body: box(table) + note,
    cta: { label: 'Open the deal details', url: i.url },
    after,
    footer: `You’re getting this because you own this deal in Teton Proposals.<br>Reply to this email to reach ${esc(i.first ?? i.who)} directly.`,
  });
  const word = (s: string) => (s === 'confirmed' ? 'Confirmed' : s === 'updated' ? 'Updated' : 'Not confirmed');
  const text = [
    lede,
    '',
    `Legal entity name (${word(p.entity.status)}): ${p.entity.value || 'Not given'}`,
    `Signatory (${word(p.signatory.status)}): ${sig ? [`${sig.first} ${sig.last}`.trim(), sig.title, sig.email].filter(Boolean).join(', ') : 'Not given'}`,
    `${p.communities.pilot ? 'Pilot communities' : 'Communities'} (${word(p.communities.status)}): ${p.communities.list.map((c) => `${c.name}${c.hasPlan ? '' : ' (floor plans needed)'}`).join('; ') || 'None'}`,
    ...(p.communities.change ? [`What should change: ${p.communities.change}`] : []),
    ...(p.note ? ['', `Note: ${p.note}`] : []),
    '',
    `Open the deal: ${i.url}`,
  ].join('\n');
  return { subject: `${i.who} requested the agreement: ${i.dealName}`, html, text };
}

// ---------------------------------------------------------------- to the prospect: agreement documents

/** One document as an agreement email lists it. */
export interface AgreementEmailDoc {
  name: string;
  /** The round the email is about (null: none yet). */
  round: number | null;
  /** The line under the name ("Round 1 · ready for your review", "Still with Teton · we’ll email you when it’s ready"). */
  detail: string;
  /** The pill: whose turn it is, or final. */
  pill?: { text: string; tone: 'turn' | 'teton' | 'final' } | null;
  /** "Teton responded": what happened to their changes. */
  tally?: { accepted: number; rejected: number; edits: number } | null;
  /** Their changes Teton didn't accept, with the note Teton shared on each (Teton-only notes never). */
  notAccepted?: Array<{ text: string; note: string | null }>;
  /** It's answered in this email (others are listed for the full picture, quieter). */
  answered?: boolean;
}

/** "the Master Services Agreement and the Order Form" */
export const docList = (names: string[]) => (names.length <= 1 ? `the ${names[0] ?? 'agreement'}` : `the ${names.slice(0, -1).join(', the ')} and the ${names[names.length - 1]}`);
const shortDoc = (n: string) => (/^master services agreement$/i.test(n) ? 'MSA' : n);
/** "A", "A and B", "A, B and C". */
const andList = (xs: string[]) => (xs.length <= 2 ? xs.join(' and ') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);

export interface AgreementDocsEmailInput {
  kind: 'sent' | 'responded';
  baseUrl: string;
  /** Opens their shared link on the Agreement tab. */
  url: string;
  first: string | null;
  repName: string;
  dealName: string;
  docs: AgreementEmailDoc[];
  /** The opening line, with {first name} (null: the default). */
  intro?: string | null;
  /** A note from the rep, shown as a quote above the button. */
  note?: string | null;
  /** The subject (null: the default). */
  subject?: string | null;
  /** View-only people get "Review" without the two-ways note. */
  viewer?: boolean;
  marks?: boolean;
  /** The admin's wording (Templates → Emails); the rep's subject / intro above win over it. */
  t?: EmailText;
}

/** The default subject and opening line (the rep can change both before sending). */
export function agreementDocsDefaults(i: Pick<AgreementDocsEmailInput, 'kind' | 'repName' | 'docs' | 't' | 'dealName'>): { subject: string; intro: string } {
  const answered = i.docs.filter((d) => d.answered !== false);
  const names = answered.map((d) => d.name);
  const rep = firstWord(i.repName) || 'Teton';
  if (i.t?.subject && i.t.intro) {
    const v = { 'rep name': i.repName, 'rep first name': rep, deal: i.dealName, documents: andList(answered.map((d) => shortDoc(d.name))), 'document list': docList(names) };
    // {first name} stays a placeholder here: it's filled per person.
    return { subject: fill(i.t.subject, v), intro: fill(i.t.intro.replace(/\{first name\}/gi, '\u0000'), v).replace(/\u0000/g, '{first name}') };
  }
  if (i.kind === 'sent') {
    return {
      subject: `Your agreement with Teton is ready to review: ${andList(answered.map((d) => shortDoc(d.name)))}`,
      intro: `Hi {first name}, ${rep} sent ${docList(names)} for your review.${names.length > 1 ? ' Each one moves on its own: you can accept one and redline the other.' : ''}`,
    };
  }
  const one = answered.length === 1 ? answered[0] : null;
  return {
    subject: `Teton responded to your ${andList(answered.map((d) => shortDoc(d.name)))} changes`,
    intro: one && one.round ? `Hi {first name}, ${rep} reviewed the ${one.name} you sent (round ${one.round - 1}). Here’s where it stands.` : `Hi {first name}, ${rep} reviewed the changes you sent on ${docList(names)}. Here’s where they stand.`,
  };
}

export function agreementDocsEmail(i: AgreementDocsEmailInput) {
  const d0 = agreementDocsDefaults(i);
  const lede = (i.intro?.trim() || d0.intro).replace(/\{first name\}/gi, i.first ?? 'there');
  const subject = i.subject?.trim() || d0.subject;
  const note = i.note?.trim();
  const rep = firstWord(i.repName) || 'Teton';
  const pillHtml = (p: NonNullable<AgreementEmailDoc['pill']>) => {
    const [bg, fg] = p.tone === 'turn' ? ['#FDE3DD', '#B23A26'] : p.tone === 'final' ? ['#DDF3E5', '#256B41'] : ['#EEF5FE', C.blue];
    return `<span style="display:inline-block;background:${bg};color:${fg};border-radius:999px;padding:3px 9px;font:600 11.5px ${FONT};white-space:nowrap">${esc(p.text)}</span>`;
  };
  const chip = (n: number, t: string, bg: string, fg: string) => `<span style="display:inline-block;background:${bg};color:${fg};border-radius:8px;padding:4px 9px;margin:6px 6px 0 0;font:600 12px ${FONT}">${n} ${esc(t)}</span>`;
  const rows = i.docs
    .map((d, k) => {
      const quiet = d.answered === false;
      const tally = d.tally ? `<div>${chip(d.tally.accepted, 'accepted', '#DDF3E5', '#256B41')}${chip(d.tally.rejected, 'not accepted', '#F8E1DC', '#9A2E1C')}${chip(d.tally.edits, d.tally.edits === 1 ? 'Teton edit' : 'Teton edits', '#EDE7FA', '#5B3FA8')}</div>` : '';
      const list = d.notAccepted?.length
        ? `<div style="margin-top:9px;font:400 13px/1.55 ${FONT};color:#3A3F47">${d.notAccepted
            .slice(0, 3)
            .map((x) => `<div style="padding-top:4px">Not accepted: <span style="text-decoration:line-through;color:#9A2E1C">${esc(x.text)}</span>${x.note ? `. <span style="color:${C.body}">${esc(rep)}’s note: “${esc(x.note)}”</span>` : ''}</div>`)
            .join('')}${d.notAccepted.length > 3 ? `<div style="padding-top:4px;color:${C.muted}">and ${d.notAccepted.length - 3} more</div>` : ''}</div>`
        : '';
      return `<tr><td style="padding:13px 16px;${k ? `border-top:1px solid ${C.line};` : ''}font:400 13px/1.5 ${FONT};color:${quiet ? C.muted : '#3A3F47'}">
        <div style="font:600 14.5px ${FONT};color:${quiet ? '#5A6270' : C.ink}">${esc(d.name)}</div><div>${esc(d.detail)}</div>${tally}${list}</td>
        <td align="right" style="padding:13px 16px;${k ? `border-top:1px solid ${C.line};` : ''}vertical-align:top">${d.pill ? pillHtml(d.pill) : ''}</td></tr>`;
    })
    .join('');
  const table = box(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid ${C.line};border-radius:12px">${rows}</table>`);
  const noteHtml = note ? box(`<div${i.marks ? ' data-part="note"' : ''} style="background:#FBF8F3;border-left:3px solid ${C.coral};border-radius:12px;padding:14px 16px"><div style="font:700 11px ${FONT};letter-spacing:.8px;text-transform:uppercase;color:${C.muted};padding-bottom:4px">A note from ${esc(rep)}</div><div style="font:400 14px/1.55 ${FONT};color:#2A2F36">${para(note)}</div></div>`, 14) : '';
  const turn = i.docs.find((d) => d.answered !== false && d.pill?.tone === 'turn');
  let how = i.viewer
    ? null
    : i.kind === 'sent'
      ? `<b style="color:${C.ink}">Two ways to respond.</b> Accept a document as it is, or download it, make your changes in Word with Track Changes on, and upload it back. Teton sees each change and responds to it.`
      : turn
        ? `<b style="color:${C.ink}">Happy with it?</b> Click <b style="color:${C.ink}">Accept Teton’s ${esc(turn.name)}</b> on the Agreement tab. Otherwise download round ${turn.round ?? ''}, make your changes in Word and upload it.`
        : null;
  const tv = { 'first name': i.first, 'rep name': i.repName, 'rep first name': rep, deal: i.dealName, documents: andList(i.docs.filter((d) => d.answered !== false).map((d) => shortDoc(d.name))), 'document list': docList(i.docs.filter((d) => d.answered !== false).map((d) => d.name)) };
  const heading = i.t?.heading ? fill(i.t.heading, tv) : i.kind === 'sent' ? (i.docs.filter((d) => d.answered !== false).length > 1 ? 'Your agreement documents are ready' : `Your ${shortDoc(i.docs[0]?.name ?? 'agreement')} is ready`) : 'Teton responded to your changes';
  const many = i.docs.filter((d) => d.answered !== false).length > 1;
  // The default button, for several documents.
  const plural = (l: string) => (many && l === 'Review the agreement' ? 'Review the agreements' : l);
  if (i.t?.after && how && !i.viewer) how = esc(fill(i.t.after, tv)).replace(/^([^.?!]+[.?!])/, `<b style="color:${C.ink}">$1</b>`);
  const html = layout({
    baseUrl: i.baseUrl,
    preheader: lede,
    eyebrow: eyebrowOf(i.t, tv, `Agreement · ${i.dealName}`),
    heading,
    lede,
    body: table + noteHtml,
    cta: { label: i.t?.button ? plural(fill(i.t.button, tv)) : i.viewer ? 'Review the agreement' : i.kind === 'sent' ? (many ? 'Review the agreements' : 'Review the agreement') : 'See Teton’s response', url: i.url },
    after: how ? accessNote([how]) : '',
    sentBy: i.repName,
    marks: i.marks,
    footer: i.t?.footer ? fillHtml(i.t.footer, tv) : `You’re getting this because you have access to ${esc(i.dealName)}’s agreement with Teton.<br>Questions? Reply to this email to reach ${esc(rep)}.`,
  });
  const text = [
    lede,
    '',
    ...i.docs.flatMap((d) => [
      `${d.name}: ${d.detail}${d.pill ? ` (${d.pill.text})` : ''}`,
      ...(d.tally ? [`  ${d.tally.accepted} accepted, ${d.tally.rejected} not accepted, ${d.tally.edits} Teton edit${d.tally.edits === 1 ? '' : 's'}`] : []),
      ...(d.notAccepted ?? []).slice(0, 3).map((x) => `  Not accepted: ${x.text}${x.note ? ` (${rep}’s note: “${x.note}”)` : ''}`),
    ]),
    ...(note ? ['', `A note from ${rep}:`, note] : []),
    '',
    `${i.kind === 'sent' ? (many ? 'Review the agreements' : 'Review the agreement') : 'See Teton’s response'}: ${i.url}`,
    ...(how ? ['', how.replace(/<[^>]+>/g, '')] : []),
    '',
    `Sent by ${i.repName} · Teton`,
  ].join('\n');
  return { subject, html, text };
}

// ---------------------------------------------------------------- to the team: invite and password reset

export interface TeamEmailInput {
  kind: 'invite' | 'reset';
  baseUrl: string;
  url: string;
  name: string;
  /** Who sent it (null for a reset they asked for themselves). */
  inviter: string | null;
  role: string;
  /** When the link stops working (shown as a date). */
  expiresAt: string;
  t?: EmailText;
}

const expiryLabel = (iso: string, kind: 'invite' | 'reset') => {
  const d = new Date(iso.includes('T') ? iso : `${iso.replace(' ', 'T')}Z`);
  if (Number.isNaN(d.getTime())) return '';
  const opts: Intl.DateTimeFormatOptions = kind === 'invite' ? { month: 'long', day: 'numeric' } : { month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' };
  return d.toLocaleString('en-US', { ...opts, timeZone: 'America/Chicago' });
};
const anA = (role: string) => (/^[aeiou]/i.test(role) ? `an ${role}` : `a ${role}`);

export function teamEmail(i: TeamEmailInput) {
  const inviter = i.inviter ?? 'An admin';
  const v = { 'first name': firstWord(i.name) || null, name: i.name, inviter, 'inviter first name': i.inviter ? firstWord(i.inviter) : 'an admin', role: anA(i.role), expires: expiryLabel(i.expiresAt, i.kind) };
  const d = emailDef(i.kind)!.defaults;
  const w = (f: keyof EmailText) => fill(i.t?.[f] || d[f], v);
  const lede = w('intro');
  const after = w('after');
  const html = layout({
    baseUrl: i.baseUrl,
    preheader: lede,
    eyebrow: w('eyebrow'),
    heading: w('heading'),
    lede,
    body: '',
    cta: { label: w('button'), url: i.url },
    after: box(`<div style="font:400 12.5px/1.55 ${FONT};color:${C.muted}">${para(after)}</div>`, 18),
    footer: esc(w('footer')),
  });
  return { subject: w('subject'), html, text: `${lede}\n\n${w('button')}: ${i.url}\n\n${after}\n\n${w('footer')}` };
}

/** The building blocks, for the other email modules (agreement notices). */
export const emailKit = { layout: (l: Parameters<typeof layout>[0]) => layout(l), box, accessNote, esc, para, FONT, C };

// ---------------------------------------------------------------- to the deal's owner: a prospect bookmarked things

export interface BookmarksEmailInput {
  baseUrl: string;
  /** The deal room's Activity (the deal page, opening it). */
  url: string;
  /** The prospect (name, else email). */
  who: string;
  email: string;
  dealName: string;
  ownerName: string;
  /** What they saved: a section, or a card (and the section it's in). */
  items: Array<{ kind: 's' | 'c'; title: string; where: string | null }>;
  t?: EmailText;
}
export function bookmarksEmail(i: BookmarksEmailInput) {
  const d = emailDef('bookmarks')!.defaults;
  const t = { ...d, ...Object.fromEntries(Object.entries(i.t ?? {}).filter(([, v]) => typeof v === 'string' && v.trim())) } as EmailText;
  const n = i.items.length;
  const count = n === 1 ? '1 thing' : `${n} things`;
  const first = firstNameOf(i.who === i.email ? null : i.who, i.email) ?? i.who;
  const v = { prospect: i.who, 'prospect first name': first, count, deal: i.dealName, 'first name': firstWord(i.ownerName) };
  const lab = (k: string) => `<td style="width:84px;padding:11px 14px;background:#FBF8F3;font:600 12.5px ${FONT};color:${C.muted};vertical-align:top">${k}</td>`;
  const table = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid ${C.line};border-radius:12px;border-collapse:separate;overflow:hidden">${i.items
    .map((x) => `<tr>${lab(x.kind === 's' ? 'Section' : 'Item')}<td style="padding:11px 14px;font:400 14px/1.5 ${FONT};color:#2A2F36"><b style="font-weight:600;color:${C.ink}">${esc(x.title)}</b>${x.where ? `<span style="color:${C.muted}"> · in ${esc(x.where)}</span>` : ''}</td></tr>`)
    .join('')}</table>`;
  const lede = fill(t.intro, v);
  const html = layout({
    baseUrl: i.baseUrl,
    preheader: `${i.who} bookmarked ${count} in the ${i.dealName} deal room.`,
    eyebrow: fill(t.eyebrow, v),
    heading: fill(t.heading, v),
    lede,
    body: box(table, 18),
    cta: { label: fill(t.button, v) || 'Open the deal room', url: i.url },
    footer: `${esc(fill(t.footer, v))}<br>Reply to this email to reach ${esc(first)} directly.`,
  });
  const text = [lede, '', ...i.items.map((x) => `${x.kind === 's' ? 'Section' : 'Item'}: ${x.title}${x.where ? ` (in ${x.where})` : ''}`), '', `${fill(t.button, v)}: ${i.url}`].join('\n');
  return { subject: fill(t.subject, v), html, text };
}

export interface UpdatedEmailInput {
  baseUrl: string;
  url: string;
  email: string;
  first: string | null;
  repName: string;
  dealName: string;
  proposalName: string;
  /** The headline figures that changed. */
  figures: { label: string; was: string; now: string }[];
  t?: EmailText;
}

/** "Proposal updated": the shared link now shows a newer version (Save version → Email them). */
export function updatedEmail(i: UpdatedEmailInput) {
  const d = emailDef('updated')!.defaults;
  const t = { ...d, ...Object.fromEntries(Object.entries(i.t ?? {}).filter(([, v]) => typeof v === 'string' && v.trim())) } as EmailText;
  const v = { 'first name': i.first, 'rep name': i.repName, 'rep first name': firstWord(i.repName), deal: i.dealName, proposal: i.proposalName };
  const lede = fill(t.intro, v);
  const row = (f: UpdatedEmailInput['figures'][number]) =>
    `<tr><td style="padding:11px 14px;font:600 13px ${FONT};color:${C.ink}">${esc(f.label)}</td><td style="padding:11px 14px;font:400 13px ${FONT};color:${C.muted};text-align:right;white-space:nowrap"><s>${esc(f.was)}</s></td><td style="padding:11px 14px 11px 0;font:700 14px ${FONT};color:${C.ink};text-align:right;white-space:nowrap">${esc(f.now)}</td></tr>`;
  const table = i.figures.length ? box(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid ${C.line};border-radius:12px;border-collapse:separate">${i.figures.map(row).join('')}</table>`, 18) : '';
  const html = layout({
    baseUrl: i.baseUrl,
    preheader: lede,
    eyebrow: fill(t.eyebrow, v),
    heading: fill(t.heading, v),
    lede,
    body: table,
    cta: { label: fill(t.button, v) || 'Open the proposal', url: i.url },
    sentBy: i.repName,
    footer: fillHtml(t.footer, v),
  });
  const text = [lede, '', ...i.figures.map((f) => `${f.label}: ${f.now} (was ${f.was})`), '', `${fill(t.button, v)}: ${i.url}`].join('\n');
  return { subject: fill(t.subject, v), html, text };
}
