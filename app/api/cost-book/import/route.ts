import { NextResponse } from 'next/server';
import { jsonError } from '@/lib/db/server';
import { requireAllowed, requireApiUser } from '@/lib/auth/server';
import { importCostWorkbook } from '@/lib/margin/costBook';

export const runtime = 'nodejs';

/** Read the cost inputs from a pricing workbook's "Cost analysis" sheet (nothing is saved: the editor reviews them). */
export async function POST(req: Request) {
  try {
    const user = await requireApiUser();
    requireAllowed(user, 'costbook.edit');
    const form = await req.formData();
    const file = form.get('file');
    if (!(file instanceof Blob)) throw Object.assign(new Error('Choose an .xlsx file'), { status: 400 });
    if (file.size > 15 * 1024 * 1024) throw Object.assign(new Error('That file is too large (15 MB at most)'), { status: 400 });
    return NextResponse.json(importCostWorkbook(new Uint8Array(await file.arrayBuffer())));
  } catch (e) {
    return jsonError(e);
  }
}
