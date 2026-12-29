/**
 * Any email to prospects rendered with sample data (ABC Senior Living; the viewer as the rep), for the Templates →
 * Emails preview and test sends. Uses the wording being edited.
 */
import { agreementDocsEmail, bookmarksEmail, updatedEmail, codeEmail, commentEmail, roomEmail, shareEmail, teamEmail } from './templates';
import { noticeEmail, type NoticeKind } from './agreementNotices';
import type { EmailText } from './registry';

export function renderSample(key: string, t: EmailText, baseUrl: string, repName = 'Kevin Winn') {
  const url = `${baseUrl}/p/sample`;
  const deal = 'ABC Senior Living';
  const first = 'Dana';
  const email = 'dana@abcsenior.com';
  switch (key) {
    case 'share':
      return shareEmail({ baseUrl, url, email, first, repName, proposalName: `${deal} proposal`, note: null, preparedOn: '2026-12-01', allowComments: true, allowPdf: true, verify: true, expiresOn: '2027-01-31', t });
    case 'updated':
      return updatedEmail({ baseUrl, url, email, first, repName, dealName: deal, proposalName: `${deal} proposal`, figures: [{ label: 'Total pilot costs', was: '$25,000', now: '$22,500' }, { label: 'Monthly recurring (post-pilot)', was: '$9,400', now: '$9,900' }], t });
    case 'room':
      return roomEmail({ baseUrl, url, email, first, repName, dealName: deal, note: null, resources: 6, people: 3, allowComments: true, verify: true, expiresOn: '2027-01-31', t });
    case 'replies':
      return commentEmail({ baseUrl, url, first, repName, proposalName: `${deal} proposal`, unsubscribeUrl: `${baseUrl}/stop`, items: [{ kind: 'reply', label: 'The pilot · Pilot costs', original: { who: 'You', initials: 'DL', body: 'Can the pilot start in March?', at: '2026-12-01 15:00:00' }, messages: [{ author: repName, body: 'Yes, March works. We’ll lock the dates at kick-off.', at: '2026-12-01 16:10:00' }] }], t });
    case 'bookmarks':
      return bookmarksEmail({ baseUrl, url: `${baseUrl}/deals`, who: 'Dana Lee', email, dealName: deal, ownerName: repName, items: [{ kind: 's', title: 'A closer look', where: null }, { kind: 'c', title: 'Care app: alerts', where: 'A closer look' }, { kind: 'c', title: 'ROI analysis', where: 'Decks & documents' }], t });
    case 'invite':
    case 'reset':
      return teamEmail({ kind: key, baseUrl, url: `${baseUrl}/invite/sample`, name: 'Jordan Ellis', inviter: repName, role: 'Rep', expiresAt: new Date(Date.now() + (key === 'invite' ? 7 * 86400_000 : 86400_000)).toISOString(), t });
    case 'code':
      return codeEmail({ baseUrl, first, code: '482913', proposalName: `${deal} proposal`, repName, t });
    case 'ag_sent':
    case 'ag_responded': {
      const responded = key === 'ag_responded';
      return agreementDocsEmail({
        kind: responded ? 'responded' : 'sent',
        baseUrl,
        url,
        first,
        repName,
        dealName: deal,
        t,
        docs: responded
          ? [
              { name: 'Master Services Agreement', round: 3, detail: 'Round 3 · Teton’s response to your round 2', pill: { text: 'Prospect Review', tone: 'turn' }, tally: { accepted: 3, rejected: 1, edits: 1 }, notAccepted: [{ text: 'sixty (60) days', note: 'We can do net 45.' }], answered: true },
              { name: 'Order Form', round: null, detail: 'Final · the clean Word file is on the Agreement tab', pill: { text: '✓ Final', tone: 'final' }, answered: false },
            ]
          : [
              { name: 'Master Services Agreement', round: 1, detail: 'Round 1 · ready for your review', pill: { text: 'Prospect Review', tone: 'turn' }, answered: true },
              { name: 'Order Form', round: 1, detail: 'Round 1 · ready for your review', pill: { text: 'Prospect Review', tone: 'turn' }, answered: true },
            ],
      });
    }
    default: {
      const kind = key as NoticeKind;
      const docs = [
        { name: 'Order Form', detail: kind === 'ag_signed' ? 'Signed' : 'Final · clean Word file', tone: 'final' as const },
        { name: 'Master Services Agreement', detail: kind === 'ag_signed' ? 'Signed' : 'Prospect Review', tone: kind === 'ag_signed' ? ('final' as const) : ('turn' as const) },
      ];
      const sys = kind === 'ag_review' || kind === 'ag_returned' || kind === 'ag_sent_to_teton';
      return noticeEmail({
        kind,
        baseUrl,
        url,
        first,
        email,
        repName: sys ? 'Teton Agreements' : repName,
        dealName: deal,
        t,
        vars: { document: kind === 'ag_final' ? 'Order Form' : 'Master Services Agreement', documents: 'MSA', 'document list': 'the Master Services Agreement', uploader: 'Alex Smith', lead: 'Priya Rao', sender: 'Priya Rao', round: '2', 'added by': repName, access: 'Upload' },
        quote: kind === 'ag_sign_ready' ? { label: 'A note from Kevin', body: 'Here’s the final agreement, matching what we agreed on Friday.' } : kind === 'ag_review' ? { label: 'A note from Alex', body: 'Two changes on term and payment. Please check before it goes over.' } : kind === 'ag_returned' ? { label: 'A note from Priya', body: 'Drop the payment change, keep the term.' } : kind === 'ag_restart' ? { label: 'Why', body: 'ABC wants to use their own MSA template' } : null,
        docs: kind === 'ag_final' || kind === 'ag_signed' ? docs : undefined,
        replies: kind === 'ag_replied' ? [{ label: 'MSA · round 2 · a change', body: 'We can do 24 months on a pilot, but the main term stays 36.', author: repName }] : undefined,
        access: kind === 'ag_access' ? { label: 'What you can do: Upload', body: 'Read the documents, comment, and upload redlined Word files (send them to Teton, or to a lead reviewer first).', verify: true } : undefined,
        previousShared: true,
      });
    }
  }
}
