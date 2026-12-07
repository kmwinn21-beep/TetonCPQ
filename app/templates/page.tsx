import Link from 'next/link';
import { getDb } from '@/lib/db/client';
import { listTemplates } from '@/lib/data/bcTemplates';
import { requirePageUser } from '@/lib/auth/server';
import { TemplatesList } from '@/components/templates/TemplatesList';
import { EmailTemplates } from '@/components/templates/EmailTemplates';
import { RoomTemplates } from '@/components/templates/RoomTemplates';

export const dynamic = 'force-dynamic';

/** Templates: business case layouts, deal rooms, and (Emails) the wording of every email to prospects. */
export default async function TemplatesPage({ searchParams }: { searchParams?: { tab?: string } }) {
  const user = await requirePageUser();
  const emails = searchParams?.tab === 'emails';
  const rooms = searchParams?.tab === 'rooms';
  const tab = (on: boolean, href: string, label: string) => (
    <Link href={href} role="tab" aria-selected={on} className={`px-3.5 min-h-[36px] inline-flex flex-none items-center whitespace-nowrap rounded-lg text-[13px] font-semibold transition-colors duration-200 ${on ? 'bg-teton-ink text-white' : 'text-teton-ui-gray hover:text-teton-ink'}`}>
      {label}
    </Link>
  );
  return (
    <div className={emails ? 'max-w-[90rem] mx-auto' : 'max-w-5xl mx-auto'}>
      <div role="tablist" aria-label="Templates" className="inline-flex max-w-full overflow-x-auto gap-1 rounded-xl bg-[#F1EEE8] p-1 mb-5">
        {tab(!emails && !rooms, '/templates', 'Business case')}
        {tab(emails, '/templates?tab=emails', 'Emails')}
        {tab(false, '/templates/defaults', 'Default text')}
        {tab(rooms, '/templates?tab=rooms', 'Deal rooms')}
      </div>
      {rooms ? (
        <RoomTemplates />
      ) : emails ? (
        <>
          <div className="mb-4">
            <h1 className="text-2xl font-semibold">Emails</h1>
            <p className="text-sm text-teton-ui-gray">The emails prospects get from the proposal and the agreement: when each one goes, its wording, and whether it’s on.{user.role === 'admin' ? '' : ' Only admins can change them.'}</p>
          </div>
          <EmailTemplates />
        </>
      ) : (
        <TemplatesList initial={await listTemplates(await getDb(), user)} />
      )}
    </div>
  );
}
