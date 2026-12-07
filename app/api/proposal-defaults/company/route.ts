import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db/client';
import { jsonError } from '@/lib/db/server';
import { requireApiUser } from '@/lib/auth/server';
import { publishedDefaults } from '@/lib/data/proposalDefaults';
import { categoryOf, companyPages } from '@/lib/proposal/defaults';

/** The published company pages, for Add → Company pages on any deal (with their content and category name), and the element starters + Add uses. */
export async function GET() {
  try {
    await requireApiUser();
    const { defaults: d } = await publishedDefaults(await getDb());
    const pages = companyPages(d).map((p) => ({
      ...p,
      category: d.categories.find((c) => c.id === categoryOf(d, p.id))?.name ?? null,
      page: d.layout?.bcCustom?.[p.id] ?? null,
    }));
    return NextResponse.json({ pages, elements: d.elements }, { headers: { 'cache-control': 'no-store' } });
  } catch (e) {
    return jsonError(e);
  }
}
