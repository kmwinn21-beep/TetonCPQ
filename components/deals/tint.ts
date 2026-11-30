/** A person's or deal's colour (stable from the name) and initials, shared by the Deals page's badges. */
const TINTS = ['bg-[#EEEBFB] text-[#6E5BD0]', 'bg-[#E4F4EC] text-[#2F8F5B]', 'bg-[#E6F1FC] text-[#2F78C8]', 'bg-[#F7EEDC] text-[#A7741E]', 'bg-[#FDECE8] text-[#D0563D]', 'bg-[#E0F3F2] text-[#23847E]', 'bg-[#FCE7F0] text-[#B8457A]'];
export const tint = (s: string) => TINTS[[...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % TINTS.length];
export const initials = (s: string | null | undefined) =>
  (s ?? '?')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('') || '?';
