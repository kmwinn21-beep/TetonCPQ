/**
 * The agreement emails beyond "documents sent" and "Teton responded": access given, review requested, sent back,
 * sent to Teton, Teton replied, document final, agreement signed, started over. Same layout as the other emails;
 * the wording comes from Templates → Emails (with {placeholders}), the rest is built from the deal.
 */
import { emailKit, eyebrowOf, firstWord } from './templates';
import { fill, type EmailText } from './registry';

const { layout, box, accessNote, esc, para, FONT, C } = emailKit;

export type NoticeKind = 'ag_access' | 'ag_review' | 'ag_returned' | 'ag_sent_to_teton' | 'ag_replied' | 'ag_final' | 'ag_signed' | 'ag_restart' | 'ag_sign_ready';

export interface NoticeDoc {
  name: string;
  /** "Final", "Round 3 · your turn"… */
  detail: string;
  tone: 'turn' | 'teton' | 'final' | 'idle';
}

export interface NoticeInput {
  kind: NoticeKind;
  baseUrl: string;
  url: string;
  /** The recipient. */
  first: string | null;
  email: string;
  repName: string;
  dealName: string;
  t: EmailText;
  /** Placeholders particular to this email: document, uploader, lead, sender, round, added by, access. */
  vars?: Record<string, string | null | undefined>;
  /** A note to quote (the uploader's, the lead reviewer's, the reason). */
  quote?: { label: string; body: string } | null;
  /** Documents and where they stand (final, signed). */
  docs?: NoticeDoc[];
  /** Teton's replies (grouped). */
  replies?: Array<{ label: string; body: string; author: string }>;
  /** Access given: what they can do; the sign-in line. */
  access?: { label: string; body: string; verify: boolean };
  /** Started over: the earlier negotiation is kept for them to read. */
  previousShared?: boolean;
}

const pill = (tone: NoticeDoc['tone'], text: string) => {
  const [bg, fg] = tone === 'turn' ? ['#FDE3DD', '#B23A26'] : tone === 'final' ? ['#DDF3E5', '#256B41'] : tone === 'teton' ? ['#EEF5FE', C.blue] : ['#F1F2F4', C.muted];
  return `<span style="display:inline-block;background:${bg};color:${fg};border-radius:999px;padding:3px 9px;font:600 11.5px ${FONT};white-space:nowrap">${esc(text)}</span>`;
};
const table = (rows: string[]) => box(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid ${C.line};border-radius:12px">${rows.join('')}</table>`);
const row = (k: number, left: string, right = '') =>
  `<tr><td style="padding:12px 16px;${k ? `border-top:1px solid ${C.line};` : ''}font:400 13px/1.5 ${FONT};color:#3A3F47">${left}</td><td align="right" style="padding:12px 16px;${k ? `border-top:1px solid ${C.line};` : ''}vertical-align:top">${right}</td></tr>`;
const quoteBox = (q: { label: string; body: string }) =>
  box(`<div style="background:#FBF8F3;border-left:3px solid ${C.coral};border-radius:12px;padding:14px 16px"><div style="font:700 11px ${FONT};letter-spacing:.8px;text-transform:uppercase;color:${C.muted};padding-bottom:4px">${esc(q.label)}</div><div style="font:400 14px/1.55 ${FONT};color:#2A2F36">${para(q.body)}</div></div>`, 14);

export function noticeEmail(i: NoticeInput) {
  const v = { 'first name': i.first, 'rep name': i.repName, 'rep first name': firstWord(i.repName), deal: i.dealName, ...(i.vars ?? {}) };
  const subject = fill(i.t.subject, v);
  const heading = fill(i.t.heading, v);
  const lede = fill(i.t.intro, v);
  const button = fill(i.t.button, v);
  let body = '';
  const textLines: string[] = [];
  if (i.access) {
    body += table([row(0, `<div style="font:600 14px ${FONT};color:${C.ink}">${esc(i.access.label)}</div>${esc(i.access.body)}`)]);
    textLines.push(`${i.access.label}: ${i.access.body}`);
  }
  if (i.replies?.length) {
    body += table(i.replies.map((r, k) => row(k, `<div style="font:600 13px ${FONT};color:${C.ink}">${esc(r.label)}</div><div style="padding-top:3px;color:#2A2F36">“${para(r.body)}”</div><div style="padding-top:3px;font-size:12px;color:${C.muted}">${esc(r.author)} · Teton</div>`)));
    for (const r of i.replies) textLines.push(`${r.label}: “${r.body}” (${r.author})`);
  }
  if (i.docs?.length) {
    body += table(i.docs.map((d, k) => row(k, `<div style="font:600 14px ${FONT};color:${C.ink}">${esc(d.name)}</div>${esc(d.detail)}`, pill(d.tone, d.tone === 'final' ? (/signed/i.test(d.detail) ? 'Signed' : '✓ Final') : d.tone === 'turn' ? 'Prospect Review' : d.tone === 'teton' ? 'Teton Review' : 'Coming'))));
    for (const d of i.docs) textLines.push(`${d.name}: ${d.detail}`);
  }
  if (i.quote?.body) {
    body += quoteBox(i.quote);
    textLines.push(`${i.quote.label}: ${i.quote.body}`);
  }
  const afterLines = [
    ...(i.t.after ? [esc(fill(i.t.after, v))] : []),
    ...(i.access ? [`Sign in with this email: <b style="color:${C.ink}">${esc(i.email)}</b>.${i.access.verify ? ' We’ll email you a 6-digit code to confirm it’s you.' : ''}`] : []),
    ...(i.kind === 'ag_restart' && i.previousShared ? ['The earlier negotiation is kept under Previous versions on the Agreement tab.'] : []),
  ];
  const html = layout({
    baseUrl: i.baseUrl,
    preheader: lede,
    eyebrow: eyebrowOf(i.t, v, `Agreement · ${i.dealName}`),
    heading,
    lede,
    body,
    cta: { label: button, url: i.url },
    after: afterLines.length ? accessNote(afterLines) : '',
    sentBy: i.kind === 'ag_review' || i.kind === 'ag_returned' || i.kind === 'ag_sent_to_teton' ? null : i.repName,
    footer: esc(fill(i.t.footer, v)),
  });
  const text = [lede, '', ...textLines, ...(textLines.length ? [''] : []), `${button}: ${i.url}`, ...afterLines.map((x) => `\n${x.replace(/<[^>]+>/g, '')}`)].join('\n');
  return { subject, html, text };
}
