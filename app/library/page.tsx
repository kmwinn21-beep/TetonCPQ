import { requirePageUser } from '@/lib/auth/server';
import { LibraryPage } from '@/components/library/LibraryPage';

export const dynamic = 'force-dynamic';

/** The content library: decks, case studies, videos and links for deal rooms. */
export default async function ContentLibraryPage() {
  await requirePageUser();
  return <LibraryPage />;
}
