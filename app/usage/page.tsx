import { redirect } from 'next/navigation';

/** The Usage dashboard is now Insights (its Sales cycle and Team activity tabs). */
export default function UsagePage({ searchParams }: { searchParams: Record<string, string | undefined> }) {
  const q = new URLSearchParams({ tab: 'cycle' });
  for (const k of ['range', 'market', 'role']) if (searchParams[k]) q.set(k, searchParams[k]!);
  redirect(`/insights?${q.toString()}`);
}
