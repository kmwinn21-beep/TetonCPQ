/** Archive reasons (Settings → Types): names and pill colours by what each counts as (deal page and Deals list). */
import { typesNow } from '@/lib/types/store';
import type { ArchiveCount } from '@/lib/types/lists';

const TONE: Record<ArchiveCount, string> = {
  won: 'bg-[#E4F4EC] text-[#2F8F5B]',
  lost: 'bg-[#FDECE8] text-[#B4442C]',
  no_decision: 'bg-[#F0EEE9] text-[#6B6458]',
  not_counted: 'bg-[#EEF1F5] text-[#56606E]',
};
const reasonOf = (r: string) => typesNow().archiveReasons.find((o) => o.key === r);
export const reasonLabel = (r: string) => reasonOf(r)?.name ?? 'Other';
export const reasonTone = (r: string) => TONE[reasonOf(r)?.meta.countsAs ?? 'not_counted'];
/** Every reason, in order (retired ones too, so old deals still filter). */
export const allReasons = () => typesNow().archiveReasons;
