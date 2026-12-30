'use client';

/** MOCK (remove once built): send every agreement document that's ready in one go, and the one email it sends. */

const FONT = 'Inter, -apple-system, Segoe UI, Helvetica, Arial, sans-serif';
type Doc = { short: string; name: string; round: number; file: string; status: 'ready' | 'review' | 'none' };
const DOCS: Doc[] = [
  { short: 'MSA', name: 'Master Services Agreement', round: 1, file: 'msa-draft.docx', status: 'ready' },
  { short: 'Order Form', name: 'Order Form', round: 1, file: 'order-form.docx', status: 'ready' },
  { short: 'BAA', name: 'Business Associate Agreement', round: 2, file: 'baa-teton-r2.docx', status: 'ready' },
  { short: 'Security Addendum', name: 'Security Addendum', round: 0, file: '', status: 'none' },
];
const READY = DOCS.filter((d) => d.status === 'ready');

function Note({ n, children }: { n: number; children: React.ReactNode }) {
  return (
    <div className="flex gap-2.5 text-[13px] leading-snug text-[#2E3440]">
      <span className="grid h-6 w-6 flex-none place-items-center rounded-full bg-[#C0392B] text-[12px] font-bold text-white">{n}</span>
      <div>{children}</div>
    </div>
  );
}
function Frame({ label, children, notes }: { label: string; children: React.ReactNode; notes: React.ReactNode }) {
  return (
    <div className="mt-12">
      <p className="mb-3 text-[12px] font-bold uppercase tracking-[0.12em] text-[#8A919C]">{label}</p>
      <div className="grid grid-cols-[minmax(0,1fr)_300px] gap-8">
        <div className="overflow-hidden rounded-[18px] border border-[#E1DDD5] bg-[#F6F4EF]">{children}</div>
        <div className="flex flex-col gap-4 pt-2">{notes}</div>
      </div>
    </div>
  );
}
function Pill({ s }: { s: Doc['status'] }) {
  if (s === 'ready') return <span className="rounded-full bg-[#FFF4D6] px-2 py-0.5 text-[11px] font-bold text-[#7A4B00]">Ready to send</span>;
  if (s === 'review') return <span className="rounded-full bg-[#E8F0FD] px-2 py-0.5 text-[11px] font-bold text-[#1F5FB5]">Prospect Review</span>;
  return <span className="rounded-full bg-[#EEF0F2] px-2 py-0.5 text-[11px] font-bold text-[#5A6270]">No round yet</span>;
}

/** The agreement workspace's top: the dark bar, the document tabs and the toolbar. */
function Workspace({ sent = false }: { sent?: boolean }) {
  const docs = sent ? DOCS.map((d) => (d.status === 'ready' ? { ...d, status: 'review' as const } : d)) : DOCS;
  return (
    <div>
      <div className="flex items-center gap-3 bg-[#151517] px-5 py-3.5 text-white">
        <div className="mr-auto">
          <p className="text-[16px] font-bold">Agreement · Master Services Agreement</p>
          <p className="text-[12.5px] text-white/60">Cedar Point · 0 of 4 final · {sent ? 'Prospect Review' : 'Teton drafting'}</p>
        </div>
        <span className="rounded-[10px] border border-white/25 px-3 py-2 text-[13px] font-semibold">⤓ Round 1 .docx</span>
        <span className="rounded-[10px] bg-white px-4 py-2 text-[13px] font-bold text-[#151517]">Done</span>
      </div>
      <div className="flex flex-wrap items-center gap-2 border-b border-[#E8E4DC] bg-[#FBF8F3] px-5 py-3">
        <div className="inline-flex rounded-[12px] bg-[#EFEBE4] p-[3px]">
          {docs.map((d, i) => (
            <span key={d.short} className={`inline-flex items-center gap-2 rounded-[10px] px-3 py-1.5 text-[13.5px] font-semibold ${i === 0 ? 'bg-white shadow-sm text-[#151517]' : 'text-[#2E3440]'}`}>
              <span className={`h-2 w-2 rounded-full ${d.status === 'ready' ? 'bg-[#E0A100]' : d.status === 'review' ? 'bg-[#2F7BEA]' : 'bg-[#B0B5BC]'}`} />
              {d.short}
              <Pill s={d.status} />
            </span>
          ))}
        </div>
        <span className="ml-auto rounded-[10px] border border-[#D5D9DE] bg-white px-3 py-2 text-[13px] font-semibold">+ Add document</span>
        <span className="rounded-[10px] border border-[#D5D9DE] bg-white px-3 py-2 text-[13px] font-semibold">⋯ Document</span>
        <span className="rounded-[10px] border border-[#D5D9DE] bg-white px-3 py-2 text-[13px] font-semibold">◷ Activity</span>
        {!sent && <span className="rounded-[10px] bg-[#151517] px-4 py-2 text-[13px] font-bold text-white shadow-[0_0_0_3px_rgba(102,201,149,0.25)]">Send all to the prospect · {READY.length} →</span>}
      </div>
      {sent ? (
        <div className="mx-5 mt-4 flex items-center gap-3 rounded-[12px] border border-[#BFE5CD] bg-[#EEF8F2] px-4 py-3 text-[13.5px] text-[#1F5B3A]">
          <span className="grid h-6 w-6 place-items-center rounded-full bg-[#3FA672] text-[12px] font-bold text-white">✓</span>
          <span><b>3 documents sent to Maria Santos and Jordan Park.</b> One email went to each of them, listing all three.</span>
          <span className="ml-auto font-semibold text-[#1F5FB5]">Undo · 0:28</span>
        </div>
      ) : (
        <div className="mx-5 mt-4 flex items-center gap-3 rounded-[12px] border border-[#F2D29B] bg-[#FFF8EC] px-4 py-3 text-[13.5px] text-[#7A4A00]">
          <span className="text-[16px]">✉</span>
          <span><b>3 documents are ready to send:</b> MSA round 1, Order Form round 1, BAA round 2.</span>
          <span className="ml-auto inline-flex h-8 items-center rounded-full bg-[#151517] px-3.5 text-[12.5px] font-bold text-white">Send all 3 →</span>
        </div>
      )}
      <div className="grid grid-cols-[230px_minmax(0,1fr)] gap-5 px-5 py-4">
        <div className="rounded-[12px] border border-[#151517] bg-white p-3">
          <p className="text-[13.5px] font-bold">Round 1 · Teton</p>
          <p className="text-[12px] text-[#5A6270]">Dana · uploaded Dec 29</p>
          <p className={`mt-1 text-[12px] font-semibold ${sent ? 'text-[#3FA672]' : 'text-[#B7791F]'}`}>{sent ? 'Sent' : 'Not sent yet'}</p>
        </div>
        <div>
          <p className="text-[11.5px] font-bold uppercase tracking-[0.12em] text-[#C0392B]">Round 1 · Teton · msa-draft.docx</p>
          <p className="mt-1 text-[19px] font-bold text-[#151517]">Master Services Agreement between Teton and ABC Senior Living</p>
          <div className="mt-3 flex items-center gap-3 rounded-[12px] border-l-[3px] border-[#2F7BEA] bg-white px-4 py-3">
            <span className="mr-auto text-[13.5px] text-[#2E3440]">{sent ? 'Prospect Review: waiting for their redlines or their acceptance.' : 'Teton drafting: ready to go to the prospect.'}</span>
            {!sent && <span className="rounded-[10px] border border-[#D5D9DE] bg-white px-3 py-1.5 text-[12.5px] font-semibold">Send this one only →</span>}
          </div>
        </div>
      </div>
    </div>
  );
}

function Check({ on, off = false }: { on: boolean; off?: boolean }) {
  return <span className={`grid h-5 w-5 flex-none place-items-center rounded-[6px] border text-[12px] font-bold ${off ? 'border-[#D5D9DE] bg-[#F1EEE8] text-transparent' : on ? 'border-[#151517] bg-[#151517] text-white' : 'border-[#B0B5BC] bg-white text-transparent'}`}>✓</span>;
}

/** The Send dialog, for several documents. */
function Dialog() {
  return (
    <div className="relative grid min-h-[820px] place-items-center bg-[#151517]/45 p-8">
      <div className="w-[640px] rounded-[18px] bg-white shadow-2xl">
        <div className="flex items-start gap-3 border-b border-[#EFEBE4] px-6 py-5">
          <div className="mr-auto">
            <p className="text-[11.5px] font-bold uppercase tracking-[0.12em] text-[#C0392B]">Send to the prospect</p>
            <p className="mt-1 text-[19px] font-bold text-[#151517]">Send 3 documents to Cedar Point</p>
            <p className="mt-0.5 text-[13px] text-[#5A6270]">Each goes as its own round, as if you’d sent them one by one. Everyone you pick gets one email listing them all.</p>
          </div>
          <span className="text-[18px] text-[#8A919C]">×</span>
        </div>
        <div className="px-6 py-4">
          <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.1em] text-[#8A919C]">Documents</p>
          <div className="flex flex-col divide-y divide-[#EFEBE4] rounded-[12px] border border-[#E8E4DC]">
            {DOCS.map((d) => (
              <div key={d.short} className={`flex items-center gap-3 px-3.5 py-2.5 ${d.status === 'none' ? 'opacity-60' : ''}`}>
                <Check on={d.status === 'ready'} off={d.status === 'none'} />
                <div className="min-w-0 flex-1">
                  <p className="text-[13.5px] font-semibold text-[#151517]">{d.name}</p>
                  <p className="text-[12px] text-[#8A919C]">{d.status === 'none' ? 'Upload a round first' : `Round ${d.round} · ${d.file}${d.round > 1 ? ' · answers their redlines' : ''}`}</p>
                </div>
                {d.status !== 'none' && <span className="text-[12px] font-semibold text-[#1F5FB5]">🎥 Note</span>}
              </div>
            ))}
          </div>
          <p className="mb-2 mt-4 text-[11px] font-bold uppercase tracking-[0.1em] text-[#8A919C]">Who gets them</p>
          <div className="flex flex-col gap-1.5">
            {[['MS', 'Maria Santos', 'Director of Operations · Lead reviewer', true], ['JP', 'Jordan Park', 'Executive Director · Comment', true], ['RC', 'Riley Chen', 'Finance Manager · View', false]].map(([i, n, t, on]) => (
              <div key={String(n)} className="flex items-center gap-3 rounded-[10px] px-1 py-1">
                <Check on={!!on} />
                <span className="grid h-8 w-8 place-items-center rounded-full bg-[#E8F0FD] text-[11.5px] font-bold text-[#1F5FB5]">{i}</span>
                <span className="min-w-0 flex-1"><span className="block text-[13.5px] font-semibold">{n}</span><span className="block text-[12px] text-[#8A919C]">{t}</span></span>
              </div>
            ))}
            <span className="pl-1 text-[12.5px] font-semibold text-[#1F5FB5]">+ Add someone</span>
          </div>
          <p className="mb-2 mt-4 text-[11px] font-bold uppercase tracking-[0.1em] text-[#8A919C]">A note for them (optional)</p>
          <div className="min-h-[70px] rounded-[10px] border border-[#D5D9DE] px-3 py-2.5 text-[13.5px] text-[#2E3440]">Here are all three for your legal team. The BAA answers your comments from last week; the MSA and Order Form are first drafts.</div>
          <p className="mt-1.5 text-[12px] text-[#8A919C]">Shown in the email and on each document’s round. <span className="font-semibold text-[#1F5FB5]">Write one per document instead</span></p>
        </div>
        <div className="flex items-center gap-3 border-t border-[#EFEBE4] px-6 py-4">
          <span className="text-[13px] font-semibold text-[#1F5FB5]">Preview the email</span>
          <span className="ml-auto rounded-[10px] border border-[#D5D9DE] px-4 py-2 text-[13px] font-semibold">Cancel</span>
          <span className="rounded-[10px] bg-[#151517] px-4 py-2 text-[13px] font-bold text-white">Send 3 documents to 2 people →</span>
        </div>
      </div>
    </div>
  );
}

/** The email, laid out as the app's emails are (cream page, white card, coral eyebrow, one dark button). */
function Email() {
  const docRow = (d: Doc) => (
    <tr key={d.short}>
      <td style={{ padding: '12px 14px', borderTop: '1px solid #ECEEF1' }}>
        <div style={{ font: `600 14.5px ${FONT}`, color: '#1E2228' }}>{d.name}</div>
        <div style={{ font: `400 12.5px ${FONT}`, color: '#6B7380', paddingTop: 2 }}>Round {d.round} · {d.round > 1 ? 'Teton’s answer to your redlines' : 'First draft'}</div>
      </td>
      <td style={{ padding: '12px 14px', borderTop: '1px solid #ECEEF1', textAlign: 'right', whiteSpace: 'nowrap' }}>
        <span style={{ font: `600 13px ${FONT}`, color: '#1F5FB5' }}>Review →</span>
      </td>
    </tr>
  );
  return (
    <div style={{ background: '#F4F1EC', padding: '28px 12px 32px' }}>
      <div style={{ maxWidth: 600, margin: '0 auto', background: '#fff', border: '1px solid #ECE7DF', borderRadius: 14, padding: '30px 34px 28px' }}>
        <div style={{ font: `700 20px ${FONT}`, color: '#1E2228', display: 'flex', alignItems: 'center', gap: 6 }}><span style={{ display: 'inline-grid', placeItems: 'center', width: 22, height: 22, borderRadius: 11, background: '#1E2228', color: '#fff', fontSize: 12 }}>●</span>Teton</div>
        <div style={{ padding: '26px 0 6px', font: `800 10.5px ${FONT}`, letterSpacing: 2.5, textTransform: 'uppercase', color: '#D9553F' }}>Agreement · Cedar Point</div>
        <div style={{ font: `600 23px/1.25 ${FONT}`, color: '#1E2228' }}>Your agreement documents are ready</div>
        <div style={{ paddingTop: 10, font: `400 15px/1.55 ${FONT}`, color: '#4A5260' }}>Hi Maria, Dana sent 3 documents for your review: the Master Services Agreement, the Order Form and the Business Associate Agreement.</div>
        <div style={{ marginTop: 20, background: '#FBF8F3', borderLeft: '3px solid #D9553F', borderRadius: 12, padding: '14px 16px' }}>
          <div style={{ font: `700 11px ${FONT}`, letterSpacing: 0.8, textTransform: 'uppercase', color: '#8A919C', paddingBottom: 4 }}>A note from Dana</div>
          <div style={{ font: `400 14px/1.55 ${FONT}`, color: '#2A2F36' }}>Here are all three for your legal team. The BAA answers your comments from last week; the MSA and Order Form are first drafts.</div>
        </div>
        <table role="presentation" style={{ width: '100%', marginTop: 20, border: '1px solid #ECEEF1', borderRadius: 12, borderCollapse: 'separate', borderSpacing: 0 }}>
          <tbody>
            <tr><td colSpan={2} style={{ padding: '10px 14px', font: `700 11px ${FONT}`, letterSpacing: 0.8, textTransform: 'uppercase', color: '#8A919C' }}>3 documents</td></tr>
            {READY.map(docRow)}
          </tbody>
        </table>
        <div style={{ textAlign: 'center', paddingTop: 24 }}>
          <span style={{ display: 'inline-block', background: '#1E2228', color: '#fff', font: `600 14.5px ${FONT}`, padding: '13px 28px', borderRadius: 11 }}>Review the agreements</span>
        </div>
        <div style={{ marginTop: 18, background: '#F6F7F9', borderRadius: 10, padding: '12px 14px', font: `400 12.5px/1.55 ${FONT}`, color: '#4A5260' }}>
          Two ways to respond, for each document. Accept it as it is, or download it, make your changes in Word with Track Changes on, and upload it back. Teton sees each change and responds to it.
          <br />
          To open them, enter this email: <b style={{ color: '#1E2228' }}>maria@abc.example</b>. We’ll email you a 6-digit code to confirm it’s you.
        </div>
        <div style={{ marginTop: 24, borderTop: '1px solid #F1EEE7', paddingTop: 16, display: 'flex', alignItems: 'center', gap: 10 }}>
          <span style={{ font: `600 11px ${FONT}`, letterSpacing: 0.6, textTransform: 'uppercase', color: '#8A919C' }}>Sent by:</span>
          <span style={{ display: 'inline-grid', placeItems: 'center', width: 28, height: 28, borderRadius: 14, background: '#1E2228', color: '#fff', font: `700 10.5px ${FONT}` }}>DL</span>
          <span style={{ font: `400 12.5px ${FONT}`, color: '#5A6270' }}>Dana Lee · Teton</span>
        </div>
      </div>
      <div style={{ maxWidth: 600, margin: '0 auto', textAlign: 'center', padding: '16px 12px 0', font: `400 11.5px/1.6 ${FONT}`, color: '#8A919C' }}>
        You’re getting this because Dana Lee at Teton shared agreement documents with this address.
        <br />
        Questions? Reply to this email to reach Dana.
      </div>
    </div>
  );
}

export default function Mock() {
  return (
    <main className="min-h-screen min-w-[1560px] bg-[#F6F4EF] p-10 font-sans">
      <div className="mx-auto max-w-[1480px]">
        <p className="text-[12px] font-bold uppercase tracking-[0.12em] text-[#C0392B]">Mock · agreements</p>
        <h1 className="mt-1 text-[30px] font-bold text-[#151517]">Send all agreements at once</h1>
        <p className="mt-1 max-w-[940px] text-[14.5px] text-[#5A6270]">
          When two or more documents have a Teton round that hasn’t gone to the prospect, the agreement workspace offers to send them together: one dialog, one pick of people, one note, and one email per person listing every document. Sending a single document works as it does today.
        </p>

        <Frame
          label="1 · The agreement workspace: documents waiting to go"
          notes={
            <>
              <Note n={1}>Each document tab shows where it stands. “Ready to send” (amber) means Teton has a round the prospect hasn’t got.</Note>
              <Note n={2}>With two or more ready, “Send all to the prospect · 3” sits at the end of the toolbar, and a banner says which rounds would go.</Note>
              <Note n={3}>A document with no round yet (Security Addendum) isn’t counted.</Note>
              <Note n={4}>Each document still has “Send this one only” for sending one at a time.</Note>
            </>
          }
        >
          <Workspace />
        </Frame>

        <Frame
          label="2 · The Send dialog, for several documents"
          notes={
            <>
              <Note n={1}>The same dialog as today, with a Documents list on top: every ready document is ticked; untick any to hold it back.</Note>
              <Note n={2}>People: everyone with agreement access, ticked as on the last send. Their access is the same for every document.</Note>
              <Note n={3}>One note goes in the email and on each round. “Write one per document instead” opens a note field under each document (animated).</Note>
              <Note n={4}>Round notes (🎥) already recorded on a round go with it, as they do now.</Note>
              <Note n={5}>“Preview the email” shows the email below, with this note and these documents.</Note>
            </>
          }
        >
          <Dialog />
        </Frame>

        <Frame
          label="3 · After sending"
          notes={
            <>
              <Note n={1}>Every document sent turns to Prospect Review, and the activity log has a line per document, as today.</Note>
              <Note n={2}>A banner confirms who got what, with a short Undo while the email is still held (it goes out after 30 seconds).</Note>
            </>
          }
        >
          <Workspace sent />
        </Frame>

        <Frame
          label="4 · The email the prospect gets"
          notes={
            <>
              <Note n={1}>Subject: “Your agreement with Teton is ready to review: Master Services Agreement, Order Form and Business Associate Agreement”.</Note>
              <Note n={2}>It’s the existing “Documents ready to review” email (Templates → Emails), so its wording, switch and footer stay where they are. The intro’s {'{document list}'} now lists every document.</Note>
              <Note n={3}>A table lists each document with its round and what it is (first draft, or Teton’s answer to their redlines). Each “Review →” opens that document; the button opens the Agreement tab.</Note>
              <Note n={4}>When a send mixes first drafts and answers to redlines, it’s one email (this one), not a “ready to review” and a “Teton responded”.</Note>
              <Note n={5}>Sent from the rep, replies go to the rep. One email per person, not one per document.</Note>
            </>
          }
        >
          <div className="bg-white">
            <div className="flex items-center gap-3 border-b border-[#ECEEF1] px-5 py-3 text-[13px]">
              <span className="grid h-8 w-8 place-items-center rounded-full bg-[#1E2228] text-[11px] font-bold text-white">DL</span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold text-[#1E2228]">Dana Lee (Teton) <span className="font-normal text-[#8A919C]">to maria@abc.example</span></span>
                <span className="block truncate text-[#2E3440]">Your agreement with Teton is ready to review: Master Services Agreement, Order Form and Business Associate Agreement</span>
              </span>
              <span className="text-[#8A919C]">10:42 AM</span>
            </div>
            <Email />
          </div>
        </Frame>
      </div>
    </main>
  );
}
