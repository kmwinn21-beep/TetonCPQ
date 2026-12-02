import { idParam, jsonError } from '@/lib/db/server';
import { requireAllowed, requireApiUser } from '@/lib/auth/server';
import { getDb } from '@/lib/db/client';
import { getQuoteEditor } from '@/lib/data/quotes';
import { launchBrowser } from '@/lib/server/pdfBrowser';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/** The deal margin report (internal, 2 letter pages) as a PDF, printed by headless Chrome from the report page. */
export async function GET(req: Request, { params }: { params: { id: string } }) {
  let browser: Awaited<ReturnType<typeof launchBrowser>> | null = null;
  try {
    const user = await requireApiUser();
    requireAllowed(user, 'margin.view');
    const id = idParam(params.id);
    const editor = await getQuoteEditor(await getDb(), id);
    if (!editor) throw Object.assign(new Error('Deal not found'), { status: 404 });
    const url = new URL(req.url);
    const q = new URLSearchParams();
    for (const k of ['v', 'basis']) {
      const v = url.searchParams.get(k);
      if (v) q.set(k, v);
    }
    // A what-if from Sensitivity (c.<cost>=…, d.<deal input>=…): printed as an extra page.
    for (const [k, v] of url.searchParams) if (/^[cd]\.[A-Za-z]{1,40}$/.test(k) && /^-?\d+(\.\d+)?$/.test(v)) q.set(k, v);
    browser = await launchBrowser();
    const page = await browser.newPage();
    const cookie = req.headers.get('cookie');
    if (cookie) await page.setExtraHTTPHeaders({ cookie });
    const res = await page.goto(`${url.origin}/quotes/${id}/margin-report${q.size ? `?${q}` : ''}`, { waitUntil: 'networkidle0', timeout: 45000 });
    if (!res || !res.ok()) throw Object.assign(new Error('The report page could not be opened'), { status: 502 });
    await page.evaluate(() => document.fonts.ready.then(() => true));
    const pdf = await page.pdf({ printBackground: true, preferCSSPageSize: true, format: 'letter', margin: { top: 0, right: 0, bottom: 0, left: 0 } });
    const name = `Teton deal margin - ${editor.draft.customerName || 'Deal'} (internal).pdf`;
    const ascii = name.replace(/[^\x20-\x7e]/g, '_').replace(/"/g, "'");
    return new Response(Buffer.from(pdf), {
      headers: {
        'content-type': 'application/pdf',
        'content-disposition': `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`,
        'cache-control': 'private, no-store',
      },
    });
  } catch (e) {
    const status = (e as { status?: number })?.status;
    if (status && status < 500) return jsonError(e);
    console.error('[margin pdf]', e);
    return Response.json({ error: 'Couldn’t make the PDF just now. Please try again in a moment.' }, { status: 500 });
  } finally {
    await browser?.close().catch(() => {});
  }
}
