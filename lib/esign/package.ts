/**
 * The PDF that's sent for signature: each final document, followed by a standard Teton signature page (the legal
 * entity, each signer's name and title, and boxes where their signature and date go). Because the page is always the
 * last page of its document and laid out by us, the signature fields land in the same place however the redlines
 * moved page breaks. All documents go in one package, signed in one session.
 */
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { WORDMARK_PNG_BASE64 } from '@/lib/brand/wordmarkPng';

export interface PackageSigner {
  /** SignuDoc's reference for the signer ("p1", "p2", "t1"). */
  ref: string;
  name: string;
  title: string | null;
}
export interface PackageInput {
  docs: Array<{ name: string; pdf: Uint8Array }>;
  prospectEntity: string;
  tetonEntity: string;
  prospect: PackageSigner[];
  teton: PackageSigner;
}
/** A field on a page: 1-based page number, position and size as fractions of the page (from the top-left). */
export interface PackageField {
  signer: string;
  type: 'signature' | 'date';
  page: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

const W = 612;
const H = 792;
const ink = rgb(0.08, 0.1, 0.12);
const muted = rgb(0.43, 0.45, 0.48);
const line = rgb(0.75, 0.77, 0.8);

export async function buildPackage(input: PackageInput): Promise<{ pdf: Uint8Array; pages: number; fields: PackageField[] }> {
  const out = await PDFDocument.create();
  const font = await out.embedFont(StandardFonts.Helvetica);
  const bold = await out.embedFont(StandardFonts.HelveticaBold);
  const fields: PackageField[] = [];
  const logo = await out.embedPng(Buffer.from(WORDMARK_PNG_BASE64, 'base64'));
  for (const d of input.docs) {
    let src: PDFDocument;
    try {
      src = await PDFDocument.load(d.pdf);
    } catch {
      throw Object.assign(new Error(`The ${d.name} PDF couldn’t be read (password-protected or damaged?). Upload it again.`), { status: 400 });
    }
    for (const p of await out.copyPages(src, src.getPageIndices())) out.addPage(p);
    const page = out.addPage([W, H]);
    const pageNo = out.getPageCount();
    const text = (s: string, x: number, y: number, size: number, f = font, color = ink) => page.drawText(s, { x, y, size, font: f, color, maxWidth: W - x - 48 });
    page.drawImage(logo, { x: 54, y: H - 50, width: (logo.width / logo.height) * 16, height: 16 });
    text(`Signatures · ${d.name}`, 54, H - 76, 16, bold);
    text(`Between ${input.prospectEntity} and ${input.tetonEntity}. Signed electronically.`, 54, H - 94, 10, font, muted);
    // Two columns: the prospect's signers on the left (stacked), Teton's on the right.
    const block = (s: PackageSigner, x: number, top: number, entity: string, first: boolean) => {
      if (first) text(entity, x, top, 11, bold);
      const sigTop = top - 22;
      page.drawLine({ start: { x, y: sigTop - 34 }, end: { x: x + 230, y: sigTop - 34 }, thickness: 1, color: line });
      text('Signature', x, sigTop - 46, 8.5, font, muted);
      text(`Name: ${s.name}`, x, sigTop - 62, 10);
      text(`Title: ${s.title ?? ''}`, x, sigTop - 76, 10);
      page.drawLine({ start: { x: x + 30, y: sigTop - 92 }, end: { x: x + 150, y: sigTop - 92 }, thickness: 1, color: line });
      text('Date', x, sigTop - 90, 10);
      fields.push({ signer: s.ref, type: 'signature', page: pageNo, x: x / W, y: (H - sigTop) / H, width: 230 / W, height: 32 / H });
      fields.push({ signer: s.ref, type: 'date', page: pageNo, x: (x + 32) / W, y: (H - (sigTop - 78)) / H, width: 116 / W, height: 14 / H });
    };
    let top = H - 136;
    input.prospect.forEach((s, i) => {
      block(s, 54, top, input.prospectEntity, i === 0);
      top -= i === 0 ? 128 : 110;
    });
    block(input.teton, 324, H - 136, input.tetonEntity, true);
  }
  const pdf = await out.save();
  return { pdf, pages: out.getPageCount(), fields };
}

/** A minimal PDF certificate (used by the test signing driver, which has no real certificate to give). */
export async function testCertificate(lines: string[]): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const page = doc.addPage([W, H]);
  page.drawText('Signing certificate (TEST: not a real signature)', { x: 54, y: H - 72, size: 15, font: bold, color: ink });
  lines.forEach((l, i) => page.drawText(l, { x: 54, y: H - 104 - i * 18, size: 10.5, font, color: ink, maxWidth: W - 108 }));
  return doc.save();
}

/** The package with "Signed (test)" marks, for the test signing driver. */
export async function testSigned(pdf: Uint8Array, signed: Array<{ name: string; at: string }>): Promise<Uint8Array> {
  const doc = await PDFDocument.load(pdf);
  const font = await doc.embedFont(StandardFonts.HelveticaOblique);
  const last = doc.getPage(doc.getPageCount() - 1);
  signed.forEach((s, i) => last.drawText(`Signed (test) by ${s.name} · ${s.at}`, { x: 54, y: 60 + i * 14, size: 9, font, color: rgb(0.12, 0.37, 0.71) }));
  return doc.save();
}
