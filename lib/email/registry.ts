/**
 * Every email the app sends to prospects, as the Templates → Emails editor lists them: what it is, when it goes and
 * to whom, the wording an admin can change (with {placeholders}), what is built from the deal (shown locked), and
 * whether it's on. Saved wording lives in email_templates; anything left blank uses the default here.
 */
import type { Client } from '@libsql/client';

export interface EmailText {
  subject?: string;
  /** The small label above the heading. */
  eyebrow?: string;
  heading?: string;
  intro?: string;
  /** The title on the email's card (the proposal or room it's about), for emails that show one. */
  card?: string;
  button?: string;
  after?: string;
  footer?: string;
}
export type EmailField = keyof EmailText;

export interface EmailDef {
  key: string;
  group: 'proposal' | 'agreement' | 'team';
  name: string;
  /** When it goes, and to whom. */
  when: string;
  who: string;
  /** The parts an admin can edit, with their default wording. */
  defaults: EmailText;
  /** Placeholders that work in this email. */
  vars: string[];
  /** What's built from the deal (shown locked in the editor). */
  auto: string[];
  /** Whether the switch can turn it off (the sign-in code can't). */
  canDisable: boolean;
  /** On unless an admin changes it. */
  defaultOn: boolean;
  /** Sender name shown in the inbox. */
  from: string;
}

const TEAM = ['first name', 'name', 'inviter', 'inviter first name', 'role', 'expires'];
const COMMON = ['first name', 'rep name', 'rep first name', 'deal'];
const FOOT_AG = 'You’re getting this because you have access to {deal}’s agreement with Teton. Questions? Reply to this email.';

export const EMAILS: EmailDef[] = [
  {
    key: 'share',
    group: 'proposal',
    name: 'Proposal shared',
    when: 'The rep sends the shared link from the Share dialog',
    who: 'The people the rep picks',
    defaults: { subject: '{rep name} shared a proposal with you: {proposal}', eyebrow: 'Proposal', heading: '{rep name} shared a proposal with you', intro: 'Hey {first name} - here is your proposal from Teton!', card: '{proposal}', button: 'Open the proposal', footer: 'You’re getting this because {rep name} at Teton shared a proposal with this address. Questions? Reply to this email to reach {rep first name}.' },
    vars: [...COMMON, 'proposal'],
    auto: ['The rep’s note (from the Share dialog)', 'The card’s date (when the proposal was prepared) and what they can do (comment, PDF)', 'How to open it (sign-in email, code, expiry date)'],
    canDisable: true,
    defaultOn: true,
    from: 'The rep',
  },
  {
    key: 'room',
    group: 'proposal',
    name: 'Your deal room is ready',
    when: 'The rep sends a deal-room-only link (no proposal yet) from the Share dialog',
    who: 'The people the rep picks',
    defaults: { subject: '{rep name} shared your Teton deal room', eyebrow: 'Collaboration Room', heading: 'Your Teton deal room is ready', intro: 'Hey {first name} - here’s everything for {deal} in one place: how Teton works, the team you’ll work with, and where to send floor plans.', card: '{deal} · Collaboration Room', button: 'Open the deal room', footer: 'You’re getting this because {rep name} at Teton shared a deal room with this address. Questions? Reply to this email to reach {rep first name}.' },
    vars: COMMON,
    auto: ['The rep’s note (from the Share dialog)', 'The card’s counts (how many resources and Teton people)', 'How to open it (sign-in email, code, expiry date)'],
    canDisable: true,
    defaultOn: false,
    from: 'The rep',
  },
  {
    key: 'updated',
    group: 'proposal',
    name: 'Proposal updated',
    when: 'The rep saves a new version and moves the shared link to it, with “Email them” ticked',
    who: 'The people on the link who were emailed it',
    defaults: { subject: '{rep name} updated your proposal: {proposal}', eyebrow: 'Proposal updated', heading: 'Your proposal has been updated', intro: 'Hey {first name} - {rep first name} updated the proposal for {deal}. The link is the same; it now shows the latest version.', button: 'Open the proposal', footer: 'You’re getting this because {rep name} at Teton shared a proposal with this address. Questions? Reply to this email to reach {rep first name}.' },
    vars: [...COMMON, 'proposal'],
    auto: ['What changed in the headline figures (before and after)'],
    canDisable: true,
    defaultOn: true,
    from: 'The rep',
  },
  {
    key: 'replies',
    group: 'proposal',
    name: 'Team replies and comments',
    when: 'The team replies to a prospect’s comment or comments on the proposal (held a few minutes and grouped)',
    who: 'The prospects in the thread, or everyone on the link for new comments',
    defaults: { subject: '', eyebrow: '', heading: '', intro: '', button: 'View and/or Reply', footer: 'You’re getting this because {rep name} shared a proposal with you. Reply in the proposal so the whole thread stays together.' },
    vars: [...COMMON, 'proposal'],
    auto: ['Subject, heading and opening line fit what’s in it (a reply, new comments, or both) unless you write your own', 'The comments and replies, by thread', '“Stop these emails” link'],
    canDisable: true,
    defaultOn: true,
    from: 'The rep',
  },
  {
    key: 'code',
    group: 'proposal',
    name: 'Sign-in code',
    when: 'Someone signs in to a link that confirms emails',
    who: 'That person',
    defaults: { eyebrow: 'Your code', intro: 'Hey {first name} - here’s your code to open {proposal}.', footer: 'You’re getting this because someone entered this email to open a proposal from Teton.' },
    vars: [...COMMON, 'proposal'],
    auto: ['The subject and the code itself', 'How long it works (10 minutes)'],
    canDisable: false,
    defaultOn: true,
    from: 'The deal owner',
  },
  {
    key: 'ag_sent',
    group: 'agreement',
    name: 'Documents ready to review',
    when: 'Teton sends a document’s first round (also after starting over)',
    who: 'The people picked in the Send dialog',
    defaults: { subject: 'Your agreement with Teton is ready to review: {documents}', eyebrow: 'Agreement · {deal}', heading: 'Your agreement documents are ready', intro: 'Hi {first name}, {rep first name} sent {document list} for your review.', button: 'Review the agreement', after: 'Two ways to respond. Accept a document as it is, or download it, make your changes in Word with Track Changes on, and upload it back. Teton sees each change and responds to it.', footer: FOOT_AG },
    vars: [...COMMON, 'documents', 'document list'],
    auto: ['The documents sent, with their round', 'The rep’s note from the Send dialog'],
    canDisable: true,
    defaultOn: false,
    from: 'The rep',
  },
  {
    key: 'ag_responded',
    group: 'agreement',
    name: 'Teton responded',
    when: 'Teton sends a round answering the prospect’s redlines',
    who: 'The people picked in the Send dialog',
    defaults: { subject: 'Teton responded to your {documents} changes', eyebrow: 'Agreement · {deal}', heading: 'Teton responded to your changes', intro: 'Hi {first name}, {rep first name} reviewed the changes you sent on {document list}. Here’s where they stand.', button: 'See Teton’s response', after: 'Happy with it? Click Accept on the Agreement tab. Otherwise download Teton’s round, make your changes in Word and upload it.', footer: FOOT_AG },
    vars: [...COMMON, 'documents', 'document list'],
    auto: ['Each document answered: accepted / not accepted / Teton edits, and the changes Teton didn’t accept with its shared notes', 'The deal’s other documents and where they stand', 'The rep’s note from the Send dialog'],
    canDisable: true,
    defaultOn: false,
    from: 'The rep',
  },
  {
    key: 'ag_access',
    group: 'agreement',
    name: 'Access given',
    when: 'Someone is given agreement access (by Teton in People, or invited by their signatory)',
    who: 'The new person',
    defaults: { subject: 'You’ve been given access to the {deal} agreement', eyebrow: 'Agreement · {deal}', heading: 'You can now review the agreement', intro: 'Hi {first name}, {added by} added you to the agreement between {deal} and Teton.', button: 'Open the agreement', footer: FOOT_AG },
    vars: [...COMMON, 'added by', 'access'],
    auto: ['What they can do (their access)', 'How to sign in (their email, the code)'],
    canDisable: true,
    defaultOn: false,
    from: 'The rep (Teton Agreements when their signatory invited them)',
  },
  {
    key: 'ag_review',
    group: 'agreement',
    name: 'Review requested',
    when: 'An uploader asks a lead reviewer to check their redlines first',
    who: 'That lead reviewer',
    defaults: { subject: '{uploader} asked you to review the {document} redlines', eyebrow: 'Agreement · {deal}', heading: 'Review requested', intro: 'Hi {first name}, {uploader} uploaded redlines to the {document} and asked you to check them before they go to Teton.', button: 'Review the redlines', after: 'Send them to Teton as they are, send them back with a note, or upload your own version. Teton doesn’t see them until they’re sent.', footer: FOOT_AG },
    vars: [...COMMON, 'uploader', 'document'],
    auto: ['The uploader’s note'],
    canDisable: true,
    defaultOn: false,
    from: 'Teton Agreements (replies go to the uploader)',
  },
  {
    key: 'ag_returned',
    group: 'agreement',
    name: 'Redlines sent back',
    when: 'A lead reviewer sends an uploader’s redlines back',
    who: 'The uploader',
    defaults: { subject: '{lead} sent your {document} redlines back', eyebrow: 'Agreement · {deal}', heading: 'Your redlines were sent back', intro: 'Hi {first name}, {lead} reviewed your redlines to the {document} and sent them back.', button: 'Open the {document}', after: 'Replace the file, send it to Teton as it is, or ask them again.', footer: FOOT_AG },
    vars: [...COMMON, 'lead', 'document'],
    auto: ['The lead reviewer’s note'],
    canDisable: true,
    defaultOn: false,
    from: 'Teton Agreements (replies go to the lead reviewer)',
  },
  {
    key: 'ag_sent_to_teton',
    group: 'agreement',
    name: 'Redlines sent to Teton',
    when: 'Someone on the prospect’s side sends redlines to Teton',
    who: 'Their other lead reviewers and uploaders (not the sender)',
    defaults: { subject: '{sender} sent the {document} redlines to Teton', eyebrow: 'Agreement · {deal}', heading: 'Redlines sent to Teton', intro: 'Hi {first name}, {sender} sent {deal}’s redlines to the {document} to Teton (round {round}). You’ll hear when Teton responds.', button: 'See what was sent', footer: FOOT_AG },
    vars: [...COMMON, 'sender', 'document', 'round'],
    auto: [],
    canDisable: true,
    defaultOn: false,
    from: 'Teton Agreements (replies go to the sender)',
  },
  {
    key: 'ag_replied',
    group: 'agreement',
    name: 'Teton replied',
    when: 'Teton adds a note the prospect sees, outside a response round (held a few minutes and grouped)',
    who: 'Everyone with Comment access or above',
    defaults: { subject: '{rep first name} replied on the {deal} agreement', eyebrow: 'Agreement · {deal}', heading: 'New replies from Teton', intro: 'Hi {first name}, {rep first name} replied on the agreement.', button: 'Reply on the agreement', footer: FOOT_AG },
    vars: [...COMMON],
    auto: ['The replies, with what each is on'],
    canDisable: true,
    defaultOn: false,
    from: 'The rep',
  },
  {
    key: 'ag_final',
    group: 'agreement',
    name: 'Document final',
    when: 'Teton marks a document final',
    who: 'Everyone with agreement access',
    defaults: { subject: 'The {document} is final', eyebrow: 'Agreement · {deal}', heading: 'The {document} is final', intro: 'Hi {first name}, the {document} is final: every change is settled and the clean copy is ready.', button: 'Download the final {document}', after: 'Teton sends everything for signature once every document is final.', footer: FOOT_AG },
    vars: [...COMMON, 'document'],
    auto: ['The deal’s documents and where they stand'],
    canDisable: true,
    defaultOn: false,
    from: 'The rep',
  },
  {
    key: 'ag_signed',
    group: 'agreement',
    name: 'Agreement signed',
    when: 'Teton marks the agreement signed',
    who: 'Everyone with agreement access',
    defaults: { subject: 'Your agreement with Teton is signed', eyebrow: 'Agreement · {deal}', heading: 'Welcome to Teton', intro: 'Hi {first name}, the agreement is signed. Thank you! {rep first name} will be in touch about kick-off and your first install dates.', button: 'Download the final documents', footer: FOOT_AG },
    vars: [...COMMON],
    auto: ['The signed documents'],
    canDisable: true,
    defaultOn: false,
    from: 'The rep',
  },
  {
    key: 'ag_sign_ready',
    group: 'agreement',
    name: 'Ready to sign',
    when: 'Teton sends the final documents for signature, and each reminder until they sign',
    who: 'The prospect’s signers',
    defaults: { subject: 'Your agreement with Teton is ready to sign', eyebrow: 'Agreement · {deal}', heading: 'Your agreement is ready to sign', intro: 'Hi {first name}, {rep first name} sent {document list} for your signature. It takes about two minutes.', button: 'Review and sign', after: 'You sign in your deal room, and Teton countersigns after you. The signed copies come to you by email.', footer: FOOT_AG },
    vars: [...COMMON, 'documents', 'document list'],
    auto: ['The rep’s note from the Send for signature dialog', 'Reminders: “Reminder:” before the subject, and when it expires'],
    canDisable: true,
    defaultOn: false,
    from: 'The rep',
  },
  {
    key: 'ag_restart',
    group: 'agreement',
    name: 'Started over',
    when: 'Teton starts one document or the whole agreement over',
    who: 'Everyone with agreement access',
    defaults: { subject: 'Teton is starting the {documents} over', eyebrow: 'Agreement · {deal}', heading: 'Starting over', intro: 'Hi {first name}, {rep first name} is starting {document list} over. Teton will send the new draft soon.', button: 'Open the agreement', footer: FOOT_AG },
    vars: [...COMMON, 'documents', 'document list'],
    auto: ['The reason', 'Where the earlier negotiation is kept (left out when it’s Teton-only)'],
    canDisable: true,
    defaultOn: false,
    from: 'The rep',
  },
  {
    key: 'bookmarks',
    group: 'team',
    name: 'Prospect bookmarks',
    when: 'A prospect bookmarks sections or items in the deal room (held 10 minutes so more join it, up to an hour)',
    who: 'The deal’s owner',
    defaults: { subject: '{prospect} bookmarked {count} in the {deal} deal room', eyebrow: 'Saved in the deal room', heading: '{prospect first name} is coming back to these', intro: '{prospect} bookmarked {count} in the {deal} deal room. A bookmark usually means they plan to read it again or pass it on, so it’s a good moment to follow up.', button: 'See it in the deal room’s Activity', footer: 'You’re getting this because you own this deal in Teton Proposals.' },
    vars: ['first name', 'prospect', 'prospect first name', 'count', 'deal'],
    auto: ['What they saved (each section and item, and where it is)'],
    canDisable: true,
    defaultOn: true,
    from: 'Teton Proposals',
  },
  {
    key: 'invite',
    group: 'team',
    name: 'Invite',
    when: 'An admin adds someone on Settings → Users (and each resend)',
    who: 'The new team member',
    defaults: { subject: '{inviter first name} added you to Teton Proposal Generator', eyebrow: 'Invite', heading: 'You’re invited, {first name}', intro: '{inviter} added you to the Teton Proposal Generator as {role}. Set up your account to start building deals and proposals.', button: 'Set up your account', after: 'This link works once and expires on {expires}. If it has expired, ask {inviter first name} to send a new one.', footer: 'Didn’t expect this? You can ignore this email.' },
    vars: TEAM,
    auto: ['The one-time link'],
    canDisable: false,
    defaultOn: true,
    from: 'Teton Proposals',
  },
  {
    key: 'reset',
    group: 'team',
    name: 'Password reset',
    when: 'An admin sends a password reset, or someone uses “Forgot password?” on sign-in',
    who: 'That team member',
    defaults: { subject: 'Choose a new password for Teton Proposal Generator', eyebrow: 'Password reset', heading: 'Choose a new password', intro: 'Hi {first name}, use the button below to choose a new password for the Teton Proposal Generator.', button: 'Choose a new password', after: 'This link works once and expires on {expires}. Your current password keeps working until you choose a new one.', footer: 'Didn’t ask for this? You can ignore this email.' },
    vars: TEAM,
    auto: ['The one-time link'],
    canDisable: false,
    defaultOn: true,
    from: 'Teton Proposals',
  },
];

export const emailDef = (key: string) => EMAILS.find((e) => e.key === key);
const FIELDS: EmailField[] = ['subject', 'eyebrow', 'heading', 'intro', 'card', 'button', 'after', 'footer'];

export interface EmailSetting {
  key: string;
  enabled: boolean;
  /** Saved wording (only what was changed). */
  text: EmailText;
  updatedBy: string | null;
  updatedAt: string | null;
}

/** Every email's switch and saved wording. */
export async function emailSettings(db: Client): Promise<Record<string, EmailSetting>> {
  const r = await db.execute('SELECT t.*, u.name AS uname FROM email_templates t LEFT JOIN users u ON u.id = t.updated_by');
  const saved = new Map(r.rows.map((x) => [String(x.key), x]));
  return Object.fromEntries(
    EMAILS.map((d) => {
      const x = saved.get(d.key);
      let text: EmailText = {};
      try {
        text = x ? (JSON.parse(String(x.text)) as EmailText) : {};
      } catch {
        text = {};
      }
      return [d.key, { key: d.key, enabled: !d.canDisable ? true : x ? Number(x.enabled) === 1 : d.defaultOn, text, updatedBy: x?.uname == null ? null : String(x.uname), updatedAt: x?.updated_at == null ? null : String(x.updated_at) }];
    }),
  );
}

/** One email's switch and the wording to use (saved, else default). */
export async function emailConfig(db: Client, key: string): Promise<{ enabled: boolean; text: EmailText }> {
  const d = emailDef(key);
  if (!d) throw new Error(`Unknown email ${key}`);
  const s = (await emailSettings(db))[key];
  return { enabled: s.enabled, text: wording(d, s.text) };
}

/** The defaults with the saved changes on top (blank saved text means the default). */
export function wording(d: EmailDef, saved: EmailText): EmailText {
  const out: EmailText = {};
  for (const f of FIELDS) {
    if (!(f in d.defaults)) continue;
    const v = saved[f];
    out[f] = typeof v === 'string' && v.trim() ? v : d.defaults[f];
  }
  return out;
}

/** Save an email's switch and wording (admins). Only fields the email has; empty means "use the default". */
export async function saveEmailSetting(db: Client, key: string, userId: number, input: { enabled?: unknown; text?: unknown }): Promise<EmailSetting> {
  const d = emailDef(key);
  if (!d) throw Object.assign(new Error('Unknown email'), { status: 404 });
  const cur = (await emailSettings(db))[key];
  const raw = (input.text && typeof input.text === 'object' ? input.text : cur.text) as Record<string, unknown>;
  const text: EmailText = {};
  for (const f of FIELDS) {
    if (!(f in d.defaults)) continue;
    const v = typeof raw[f] === 'string' ? (raw[f] as string).slice(0, f === 'subject' || f === 'button' ? 200 : 1200) : '';
    if (v.trim() && v !== d.defaults[f]) text[f] = v;
  }
  const enabled = !d.canDisable ? true : input.enabled === undefined ? cur.enabled : input.enabled === true;
  await db.execute({
    sql: "INSERT INTO email_templates (key, enabled, text, updated_by) VALUES (?, ?, ?, ?) ON CONFLICT (key) DO UPDATE SET enabled = excluded.enabled, text = excluded.text, updated_by = excluded.updated_by, updated_at = datetime('now')",
    args: [key, enabled ? 1 : 0, JSON.stringify(text), userId],
  });
  return (await emailSettings(db))[key];
}

/** {placeholders} filled in ("there" for a missing first name); unknown ones are left out. */
export function fill(s: string | undefined, vars: Record<string, string | null | undefined>): string {
  if (!s) return '';
  const map = new Map(Object.entries(vars).map(([k, v]) => [k.toLowerCase(), v]));
  return s.replace(/\{([a-z ]+)\}/gi, (_, k: string) => {
    const v = map.get(k.toLowerCase().trim());
    return v == null || v === '' ? (k.toLowerCase().trim() === 'first name' ? 'there' : '') : v;
  });
}
