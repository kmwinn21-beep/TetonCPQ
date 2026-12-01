'use client';

import { usePathname } from 'next/navigation';
import { PageSkeleton } from '@/components/PageSkeleton';

/**
 * The loading screen for any page (shown the moment a link is clicked, while the server builds the page), shaped
 * like the page it's opening.
 */
export default function Loading() {
  const path = usePathname() ?? '';
  // Bare pages (the PDF report, prospect links, sign-in) show nothing in between.
  if (/\/margin-report$/.test(path) || path.startsWith('/p/') || path.startsWith('/login') || path.startsWith('/setup')) return null;
  if (/^\/quotes\/[^/]+\/results/.test(path)) return <PageSkeleton kind="results" label="Loading the results…" />;
  if (/^\/quotes\/[^/]+$/.test(path)) return <PageSkeleton kind="deal" label="Opening the deal…" />;
  if (path.startsWith('/deals')) return <PageSkeleton kind="list" label="Loading deals…" />;
  return <PageSkeleton />;
}
