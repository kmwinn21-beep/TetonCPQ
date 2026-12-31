/* eslint-disable @next/next/no-img-element */
// Mock only: the deal room on a phone (page tabs under the header, section actions on their own row, card tiles that fit).
import { BubbleIcon } from '@/components/proposal/Comments';
import { BookmarkIcon } from '@/components/resources/site/parts';
import { PlayLogo } from '@/components/resources/site/VideoDock';

const Phone = ({ label, tone, children }: { label: string; tone: 'now' | 'new'; children: React.ReactNode }) => (
  <figure className="flex-none">
    <figcaption className={`mb-2 inline-flex rounded-full px-2.5 py-1 text-[12px] font-bold ${tone === 'now' ? 'bg-[#FDECEA] text-[#B4442C]' : 'bg-[#E4F5EA] text-[#2C7A50]'}`}>{label}</figcaption>
    <div className="w-[393px] max-w-[calc(100vw-32px)] overflow-hidden rounded-[34px] border-[6px] border-[#151517] bg-[#FBF8F3] shadow-xl" style={{ fontFamily: 'Inter, system-ui, sans-serif' }}>
      {children}
    </div>
  </figure>
);

const Header = () => (
  <div className="relative z-30 border-b border-[#ECE8DF] bg-white">
    <div className="flex h-[52px] items-center justify-between px-4">
      <img src="/TetonLogoWordmark.png" alt="Teton" className="h-[22px]" />
      <span className="grid h-9 w-9 place-items-center rounded-lg border border-[#E1DDD5] text-[12px] font-bold">All</span>
    </div>
    <div className="px-3 pb-2">
      <div className="flex gap-1 rounded-xl bg-[#F1EEE8] p-1 text-[13px] font-semibold text-[#5A6270]">
        <span className="px-3 py-2">Proposal</span>
        <span className="flex items-center gap-1.5 rounded-[9px] bg-white px-3 py-2 text-teton-ink shadow-sm">
          Resources <span className="grid h-[18px] min-w-[18px] place-items-center rounded-full bg-[#2F7BEA] px-1 text-[10px] text-white">13</span>
        </span>
        <span className="px-3 py-2">ROI calculator</span>
      </div>
    </div>
  </div>
);

const PageTabs = ({ hidden = false }: { hidden?: boolean }) => (
  <div className={`relative z-20 border-b border-[#E8E4DC] bg-[#FBF8F3]/95 px-4 py-2 ${hidden ? '-mt-[30px]' : ''}`}>
    <div className="flex items-center gap-1 overflow-hidden text-[13.5px] font-semibold text-[#4A515C]">
      <span className="grid h-10 w-10 flex-none place-items-center rounded-[10px] border border-[#D5D9DE] bg-white">
        <BookmarkIcon on={false} className="h-[15px] w-[15px]" />
      </span>
      <span className="flex h-10 items-center gap-1.5 rounded-[10px] bg-[#151517] px-3.5 text-white">
        Overview <span className="h-2 w-2 rounded-full bg-[#3FA672]" />
      </span>
      <span className="px-3">Implementation</span>
      <span className="px-3">Pricing</span>
    </div>
  </div>
);

const Save = ({ border = true }: { border?: boolean }) => (
  <span className={`grid h-9 w-9 flex-none place-items-center rounded-[10px] text-[#5A6270] ${border ? 'border border-[#E1DDD5]' : ''}`}>
    <BookmarkIcon on={false} className="h-[15px] w-[15px]" />
  </span>
);
const Comment = ({ border }: { border: boolean }) => (
  <span className={`grid h-9 w-9 flex-none place-items-center rounded-[10px] text-[#5A6270] ${border ? 'border border-[#E1DDD5]' : ''}`}>
    <BubbleIcon className="h-[17px] w-[17px]" />
  </span>
);
const Watch = ({ full }: { full: boolean }) => (
  <span className="inline-flex h-9 flex-none items-center gap-2 rounded-full border border-[#BFE3CD] bg-white pl-1 pr-3 text-[13px] font-semibold shadow-[0_0_0_3px_rgba(63,166,114,.12)]">
    <PlayLogo size={28} soft />
    {full ? (
      <span>
        Watch <span className="text-[#8A919C]">·</span> 0:27
      </span>
    ) : null}
  </span>
);

const Card = ({ children }: { children: React.ReactNode }) => <div className="rounded-[22px] border border-[#EFEBE4] bg-white p-5">{children}</div>;

const Recs = ({ fixed }: { fixed: boolean }) => (
  <Card>
    {fixed && (
      <div className="mb-3 flex items-center gap-2">
        <Watch full />
        <span className="flex-1" />
        <Save />
        <Comment border />
      </div>
    )}
    <div className="flex items-center gap-3">
      <span className="grid h-10 w-10 flex-none place-items-center rounded-full bg-[#E8E2D8] text-[13px] font-bold text-[#5A6270]">DL</span>
      <h2 className="min-w-0 flex-1 break-words text-[20px] font-bold leading-tight tracking-[-.02em]">Dana Recommends</h2>
      {!fixed && (
        <span className="flex flex-none items-center gap-1">
          <Watch full={false} />
          <Save />
          <Comment border={false} />
        </span>
      )}
    </div>
    <p className="mt-2 text-[14px] leading-snug text-[#5A6270]">Links to the sections worth a look first.</p>
  </Card>
);

const Notes = ({ fixed }: { fixed: boolean }) => (
  <Card>
    {fixed && (
      <div className="mb-3 flex items-center gap-2">
        <Watch full />
        <span className="flex-1" />
        <Save />
        <Comment border />
      </div>
    )}
    <div className="flex items-start gap-2">
      <h2 className="min-w-0 flex-1 text-[20px] font-bold tracking-[-.02em]">Implementation timeline</h2>
      {!fixed && (
        <span className="flex flex-none items-center gap-1">
          <Watch full={false} />
          <Save />
          <Comment border={false} />
        </span>
      )}
    </div>
    <p className="mt-2 text-[14px] leading-snug text-[#4A515C]">Site survey in week one, installs over two weeks, then go-live.</p>
  </Card>
);

const NoNote = () => (
  <Card>
    <div className="mb-3 flex items-center justify-end gap-2">
      <Save />
      <Comment border />
    </div>
    <h2 className="text-[20px] font-bold tracking-[-.02em]">Your Teton team</h2>
    <p className="mt-2 text-[14px] leading-snug text-[#4A515C]">The people working on your rollout.</p>
  </Card>
);

const icon = (
  <span className="grid h-11 w-11 flex-none place-items-center rounded-[12px] bg-[#EEEBFB] text-[#5B4BC4]">
    <svg viewBox="0 0 20 20" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.6">
      <rect x="3" y="4" width="14" height="12" rx="2" />
      <circle cx="8" cy="9" r="1.5" />
      <path d="M4 15l4-4 3 3 2-2 3 3" />
    </svg>
  </span>
);
const Expand = () => (
  <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round">
    <path d="M12 4h4v4M8 16H4v-4M16 4l-5 5M4 16l5-5" />
  </svg>
);
const NAMES = ['Accurate Care Assessments', 'ResidentOverviewScreenshot', 'Care App Screenshot'];

const TileNow = ({ t }: { t: string }) => (
  <div className="relative">
    <div className="flex items-start gap-3.5 rounded-[16px] border border-[#EFEBE4] bg-[#FDFCFA] p-4">
      {icon}
      <span className="flex-1 pr-6">
        <b className="block break-words text-[14.5px] leading-snug">{t}</b>
        <span className="mt-1.5 block text-[12px] font-semibold text-[#8A919C]">Document · Image</span>
      </span>
      <span className="self-center text-[#8A919C]">
        <Expand />
      </span>
    </div>
    <span className="absolute right-2 top-2 grid h-9 w-9 place-items-center rounded-lg bg-white/90 text-[#A9ADB4] shadow-sm">
      <BookmarkIcon on={false} className="h-[15px] w-[15px]" />
    </span>
  </div>
);
const TileNew = ({ t }: { t: string }) => (
  <div className="flex min-w-0 items-center gap-3 rounded-[16px] border border-[#EFEBE4] bg-[#FDFCFA] py-3 pl-4 pr-2">
    {icon}
    <span className="min-w-0 flex-1">
      <b className="block text-[14.5px] leading-snug [overflow-wrap:anywhere]">{t}</b>
      <span className="mt-1 flex items-center gap-1.5 text-[12px] font-semibold text-[#8A919C]">
        Document · Image
        <span className="text-[#A9ADB4]">
          <Expand />
        </span>
      </span>
    </span>
    <span className="grid h-10 w-10 flex-none place-items-center rounded-lg text-[#A9ADB4]">
      <BookmarkIcon on={false} className="h-[15px] w-[15px]" />
    </span>
  </div>
);

const Cards = ({ fixed }: { fixed: boolean }) => (
  <Card>
    <div className="mb-3 flex items-center justify-end gap-2">
      <Save />
      <Comment border />
    </div>
    <h2 className="text-[20px] font-bold tracking-[-.02em]">System screenshots</h2>
    <div className={`mt-4 grid gap-3 ${fixed ? 'grid-cols-1 [&>*]:min-w-0' : 'w-[118%]'}`}>{NAMES.map((t) => (fixed ? <TileNew key={t} t={t} /> : <TileNow key={t} t={t} />))}</div>
  </Card>
);

const Note = ({ n, title, children }: { n: number; title: string; children: React.ReactNode }) => (
  <div className="mb-5 max-w-[760px]">
    <h2 className="text-[19px] font-bold tracking-[-.01em]">
      <span className="mr-2 inline-grid h-7 w-7 place-items-center rounded-full bg-[#151517] text-[13px] text-white">{n}</span>
      {title}
    </h2>
    <div className="mt-1.5 text-[14px] leading-relaxed text-[#4A515C]">{children}</div>
  </div>
);

export default function Page() {
  return (
    <main className="min-h-screen bg-[#ECE9E3] px-4 py-8 sm:px-10" style={{ fontFamily: 'Inter, system-ui, sans-serif' }}>
      <p className="text-[12px] font-bold uppercase tracking-[.08em] text-[#8A919C]">Mock · not built</p>
      <h1 className="mt-1 text-[28px] font-bold tracking-[-.02em]">Deal room on a phone</h1>

      <section className="mt-8">
        <Note n={1} title="Page tabs sit fully below the header">
          On a phone the top header has two rows (the logo, then Proposal · Resources · ROI), about 116 px tall, but the room&rsquo;s page tabs stick at 61 px, the desktop header&rsquo;s height. So they slide under it. They&rsquo;ll stick right below the header at whatever height it really is.
        </Note>
        <div className="flex flex-wrap gap-8">
          <Phone label="Now" tone="now">
            <Header />
            <PageTabs hidden />
            <div className="h-[120px]" />
          </Phone>
          <Phone label="Proposed" tone="new">
            <Header />
            <PageTabs />
            <div className="h-[90px]" />
          </Phone>
        </div>
      </section>

      <section className="mt-12">
        <Note n={2} title="Section actions get their own row, above the title">
          On a phone, Watch/Listen, Save and Comment move to a row above the section title. Watch/Listen shows its full words with the length (as on desktop), and the title gets the whole width. Comment gets the same border as Save, on phones and desktop. Sections with no note just show Save and Comment on the right.
        </Note>
        <div className="flex flex-wrap gap-8">
          <Phone label="Now" tone="now">
            <div className="space-y-4 p-4">
              <Recs fixed={false} />
              <Notes fixed={false} />
            </div>
          </Phone>
          <Phone label="Proposed" tone="new">
            <div className="space-y-4 p-4">
              <Recs fixed />
              <Notes fixed />
              <NoNote />
            </div>
          </Phone>
        </div>
      </section>

      <section className="mt-12">
        <Note n={3} title="Card tiles stay inside their section">
          A long name with no spaces (like a file name) pushed the tile wider than the section, and the bookmark sat on top of the tile&rsquo;s arrow. Long names now wrap anywhere, the tile can&rsquo;t grow past the section, and the bookmark gets its own spot at the end of the tile, with the expand/new-tab sign next to the kind.
        </Note>
        <div className="flex flex-wrap gap-8">
          <Phone label="Now" tone="now">
            <div className="p-4">
              <Cards fixed={false} />
            </div>
          </Phone>
          <Phone label="Proposed" tone="new">
            <div className="p-4">
              <Cards fixed />
            </div>
          </Phone>
        </div>
      </section>

      <section className="mt-12">
        <Note n={4} title="Desktop: Comment gets a border too">
          Desktop keeps its layout (actions on the right of the title). The only change is the border on Comment, to match Save.
        </Note>
        <div className="max-w-[900px] rounded-[22px] border border-[#EFEBE4] bg-white p-7">
          <div className="flex items-center gap-3">
            <h2 className="flex-1 text-[22px] font-bold tracking-[-.02em]">Implementation timeline</h2>
            <Watch full />
            <span className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-[#E1DDD5] px-3 text-[13px] font-semibold text-[#5A6270]">
              <BookmarkIcon on={false} className="h-[15px] w-[15px]" /> Save
            </span>
            <Comment border />
          </div>
          <p className="mt-3 text-[15px] text-[#4A515C]">Site survey in week one, installs over two weeks, then go-live.</p>
        </div>
      </section>
    </main>
  );
}
