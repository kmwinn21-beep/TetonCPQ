import { jsonError } from '@/lib/db/server';
import { prospectFor } from '@/lib/resources/server';
import { calcForLink } from '@/lib/data/roiCalc';
import { launchBrowser } from '@/lib/server/pdfBrowser';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
// A cold start unpacks Chromium.
export const maxDuration = 120;

/**
 * The ROI calculator as a PDF file, made by a headless Chrome from its print pages (two landscape letter pages),
 * so a phone gets the same document as a desktop instead of printing its own small-screen layout.
 * ?o= is the numbers on screen (JSON); without it, the person's saved ones.
 */
export async function GET(req: Request, { params }: { params: { token: string } }) {
  let browser: Awaited<ReturnType<typeof launchBrowser>> | null = null;
  try {
    const { db, l, who } = await prospectFor(params.token);
    const c = await calcForLink(db, l, who);
    if (!c) throw Object.assign(new Error('The calculator isn’t available on this link'), { status: 404 });
    const url = new URL(req.url);
    const o = url.searchParams.get('o');
    browser = await launchBrowser();
    const page = await browser.newPage();
    // Open the page as the person asking (their session), so access and numbers are what they'd see.
    const cookie = req.headers.get('cookie');
    if (cookie) await page.setExtraHTTPHeaders({ cookie });
    await page.emulateMediaType('print');
    const res = await page.goto(`${url.origin}/p/${encodeURIComponent(l.token)}/calc-pdf${o ? `?o=${encodeURIComponent(o)}` : ''}`, { waitUntil: 'networkidle0', timeout: 45000 });
    if (!res || !res.ok()) throw Object.assign(new Error('The calculator page could not be opened'), { status: 502 });
    await page.waitForSelector('html[data-calc-pdf-ready]', { timeout: 20000 });
    await page.evaluate(() => document.fonts.ready.then(() => true));
    const pdf = await page.pdf({ printBackground: true, preferCSSPageSize: true, margin: { top: 0, right: 0, bottom: 0, left: 0 } });
    const name = `${c.draft.customerName || 'Teton'} - ROI calculator.pdf`.replace(/[\\/:*?"<>|]+/g, '-');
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
    console.error('[calculator pdf]', e);
    return Response.json({ error: 'Couldn’t make the PDF just now. Please try again in a moment.' }, { status: 500 });
  } finally {
    await browser?.close().catch(() => {});
  }
}
