'use client';

/**
 * A floor plan as a PDF with its scope badges drawn on: each page of the
 * original (kept as vector, turned upright), a legend band under it, and a
 * summary page at the end. Images become one page each.
 */
import { stampText } from '@/lib/quote/scopeStamp';
import { PDFDocument, StandardFonts, degrees, rgb, type PDFFont, type PDFPage, type PDFEmbeddedPage, type PDFImage } from 'pdf-lib';
import { areaAbbr, areaKindName, areaSensors, badgeOf, CARE_LABEL, isPriced, markEdges, markOverridden, markResidents, markSensors, roomScope, typeEdges, typeResidents, typeSensors, sensorsPerRoom, pendantsPerRoom, wallPerRoom, type CareProducts, type CommonArea, type RoomType } from '@/lib/quote/roomTypes';
import type { PlanNote } from '@/lib/data/planNotes';
import type { TagNote } from '@/lib/data/tagNotes';

export interface ScopeArgs {
  url: string;
  mime: string;
  /** The plan; null on a community's summary page that covers all its plans (the combined document). */
  planId: number | null;
  /** Plan names by id (the combined document's summary lists every plan's notes and areas). */
  planNames?: Record<number, string>;
  planName: string;
  communityName: string;
  types: RoomType[];
  allowancePct: number;
  /** The plan's notes: those shown on the plan print on their page; every note is listed on the summary page. */
  notes?: PlanNote[];
  /** Notes on tagged rooms: an amber dot on those badges, and a table of them on the summary page. */
  tagNotes?: TagNote[];
  /** The community's products by care type: rooms without resident monitoring get no sensors, rooms without products aren't priced. */
  products?: CareProducts;
  /** The community's common areas: tagged ones print as square markers on their page and are listed on the summary. */
  areas?: CommonArea[];
  /** What E-Call devices are called on the deal ("pendants" / "pull-cords"); none: no E-Call. */
  devices?: string | null;
  /** The two kinds of E-Call device, for the summary's devices table (default: wearables and wall buttons). */
  deviceNames?: { wear: string; wall: string };
  /** Plan pages on letter paper (default: trimmed to the drawing and fitted) or at the plan's own size. */
  paper?: Paper;
  /** Just this page of the plan (1-based; a proposal's floor plan page). */
  onlyPage?: number;
  /** Fit the plan into a page this size (points) instead of letter, with small margins (a proposal page's frame). */
  fit?: [number, number];
  /** The stamp worded for the customer ("Scoped and approved by" the customer's team, no Teton name). */
  stampProspect?: boolean;
  /** Scope approved: "Scoped and approved by …" on every page. */
  stamp?: { approvedAt: string; approvedBy: string } | null;
}

/** The scope stamp: a white box with a green border and seal, its bottom-right corner at (right, bottom). */
function drawStamp(p: PDFPage, bold: PDFFont, reg: PDFFont, stamp: NonNullable<ScopeArgs['stamp']>, right: number, bottom: number, fs: number, prospect = false) {
  const t = stampText(stamp, prospect);
  const l1 = safe(bold, t.line1);
  const l2 = safe(reg, t.line2);
  const seal = fs * 2.3;
  const pad = fs * 0.75;
  const w = pad + seal + pad * 0.9 + Math.max(bold.widthOfTextAtSize(l1, fs), reg.widthOfTextAtSize(l2, fs * 0.95)) + pad * 1.2;
  const h = Math.max(seal, fs * 2.5) + pad * 1.4;
  const x = right - w;
  const y = bottom;
  const GREEN = rgb(0.12, 0.42, 0.23);
  p.drawRectangle({ x, y, width: w, height: h, color: rgb(1, 1, 1), opacity: 0.96, borderColor: GREEN, borderWidth: Math.max(1, fs * 0.16) });
  const cx = x + pad + seal / 2;
  const cy = y + h / 2;
  p.drawCircle({ x: cx, y: cy, size: seal / 2 + fs * 0.22, color: rgb(0.81, 0.91, 0.84) });
  p.drawCircle({ x: cx, y: cy, size: seal / 2, color: GREEN });
  const k = seal * 0.22;
  p.drawLine({ start: { x: cx - k, y: cy }, end: { x: cx - k * 0.2, y: cy - k * 0.8 }, thickness: Math.max(1, fs * 0.22), color: rgb(1, 1, 1) });
  p.drawLine({ start: { x: cx - k * 0.2, y: cy - k * 0.8 }, end: { x: cx + k * 1.1, y: cy + k * 0.8 }, thickness: Math.max(1, fs * 0.22), color: rgb(1, 1, 1) });
  const tx = x + pad + seal + pad * 0.9;
  p.drawText(l1, { x: tx, y: cy + fs * 0.15, size: fs, font: bold, color: INK });
  p.drawText(l2, { x: tx, y: cy - fs * 1.05, size: fs * 0.95, font: reg, color: GREEN });
}

const AREA = '#0F7C80';
/** A common area's marker: a rounded square with its kind's letters. */
function areaMark(page: PDFPage, font: PDFFont, cx: number, cy: number, r: number, text: string) {
  const s = r * 2.1;
  page.drawRectangle({ x: cx - s / 2, y: cy - s / 2, width: s, height: s, color: hex(AREA), borderColor: rgb(1, 1, 1), borderWidth: Math.max(0.6, r * 0.14) });
  const t = safe(font, text);
  const size = r * 0.72;
  page.drawText(t, { x: cx - font.widthOfTextAtSize(t, size) / 2, y: cy - size * 0.36, size, font, color: rgb(1, 1, 1) });
}

const DOT = '#F0B429';

const hex = (h: string) => rgb(parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255);
const INK = rgb(0.086, 0.094, 0.114);
const MUTED = rgb(0.45, 0.47, 0.5);
const LINE = rgb(0.88, 0.89, 0.88);

/** Text the standard fonts can draw (anything else becomes "?"). */
const safe = (font: PDFFont, s: string) => {
  try {
    font.encodeText(s);
    return s;
  } catch {
    return Array.from(s).map((ch) => { try { font.encodeText(ch); return ch; } catch { return '?'; } }).join('');
  }
};

/** An image file's bytes as PNG or JPEG for pdf-lib (others go through a canvas). */
async function imageFor(doc: PDFDocument, bytes: ArrayBuffer, mime: string): Promise<PDFImage> {
  if (mime === 'image/png') return doc.embedPng(bytes);
  if (mime === 'image/jpeg' || mime === 'image/jpg') return doc.embedJpg(bytes);
  const bmp = await createImageBitmap(new Blob([bytes], { type: mime }));
  const c = document.createElement('canvas');
  c.width = bmp.width;
  c.height = bmp.height;
  c.getContext('2d')!.drawImage(bmp, 0, 0);
  const png = await new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('Could not read the image'))), 'image/png'));
  return doc.embedPng(await png.arrayBuffer());
}

/** Words wrapped into lines no wider than `max`. */
function wrap(font: PDFFont, text: string, size: number, max: number): string[] {
  const out: string[] = [];
  for (const para of safe(font, text).split('\n')) {
    let line = '';
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word;
      if (font.widthOfTextAtSize(next, size) <= max || !line) line = next;
      else {
        out.push(line);
        line = word;
      }
      // A single word wider than the line: cut it.
      while (font.widthOfTextAtSize(line, size) > max && line.length > 1) {
        let k = line.length - 1;
        while (k > 1 && font.widthOfTextAtSize(line.slice(0, k), size) > max) k--;
        out.push(line.slice(0, k));
        line = line.slice(k);
      }
    }
    out.push(line);
  }
  return out;
}

/** A note's numbered triangle, centred on (cx, cy). */
function triangle(page: PDFPage, font: PDFFont, cx: number, cy: number, size: number, color: string, n: number) {
  const h = size * 0.88;
  page.drawSvgPath(`M ${size / 2} 0 L ${size} ${h} L 0 ${h} Z`, { x: cx - size / 2, y: cy + h * 0.6, color: hex(color), borderColor: rgb(1, 1, 1), borderWidth: Math.max(0.5, size * 0.07) });
  const t = String(n);
  const fs = size * (t.length > 1 ? 0.36 : 0.44);
  page.drawText(t, { x: cx - font.widthOfTextAtSize(t, fs) / 2, y: cy - h * 0.28, size: fs, font, color: rgb(1, 1, 1) });
}

/** A note on the plan: its box, triangle left of the text, author initials, and the text (shortened to fit). */
function drawNote(page: PDFPage, bold: PDFFont, reg: PDFFont, n: PlanNote, F: Frame, typeName: string | null) {
  const bx = F.x(n.box.x);
  const bw = Math.max(40, n.box.w * F.w);
  const top = F.y(n.box.y);
  const bh = Math.max(22, n.box.h * F.h);
  const fs = Math.max(5.5, Math.min(9, F.w / 95));
  const pad = fs * 0.6;
  const tri = fs * 1.5;
  page.drawRectangle({ x: bx, y: top - bh, width: bw, height: bh, color: rgb(1, 1, 1), borderColor: hex(n.color), borderWidth: Math.max(0.8, fs * 0.13), opacity: 0.97 });
  triangle(page, bold, bx + pad + tri / 2, top - pad - tri * 0.45, tri, n.color, n.number);
  const tx = bx + pad + tri + pad * 0.8;
  const tw = bx + bw - pad - tx;
  // Author initials, top right.
  const ini = safe(bold, n.author.initials);
  const iw = bold.widthOfTextAtSize(ini, fs * 0.8) + fs * 0.8;
  page.drawRectangle({ x: bx + bw - pad - iw, y: top - pad - fs * 1.05, width: iw, height: fs * 1.15, color: rgb(0.9, 0.93, 0.99) });
  page.drawText(ini, { x: bx + bw - pad - iw + fs * 0.4, y: top - pad - fs * 0.78, size: fs * 0.8, font: bold, color: rgb(0.17, 0.36, 0.71) });
  page.drawText(safe(bold, typeName ?? 'General note'), { x: tx, y: top - pad - fs * 0.8, size: fs * 0.78, font: bold, color: MUTED });
  const lh = fs * 1.25;
  const room = Math.max(1, Math.floor((bh - pad * 2 - fs * 1.2) / lh));
  let lines = wrap(reg, n.body, fs, tw);
  if (lines.length > room) {
    // Shortened: the full note is on the summary page.
    const tail = ` (note ${n.number})`;
    lines = lines.slice(0, room);
    let last = lines[room - 1];
    while (last.length && reg.widthOfTextAtSize(`${last}…${tail}`, fs) > tw) last = last.slice(0, -1);
    lines[room - 1] = `${last.trimEnd()}…${tail}`;
  }
  lines.forEach((l, k) => page.drawText(l, { x: tx, y: top - pad - fs * 1.2 - lh * (k + 0.85), size: fs, font: reg, color: INK }));
}

function badge(page: PDFPage, font: PDFFont, cx: number, cy: number, r: number, color: string, text: string) {
  page.drawCircle({ x: cx, y: cy, size: r, color: hex(color), borderColor: rgb(1, 1, 1), borderWidth: Math.max(0.6, r * 0.14) });
  const t = safe(font, text);
  const size = r * (t.length > 2 ? 0.78 : 0.95);
  const w = font.widthOfTextAtSize(t, size);
  page.drawText(t, { x: cx - w / 2, y: cy - size * 0.36, size, font, color: rgb(1, 1, 1) });
}

export async function scopePdf(a: ScopeArgs): Promise<Blob> {
  const out = await PDFDocument.create();
  const bold = await out.embedFont(StandardFonts.HelveticaBold);
  const reg = await out.embedFont(StandardFonts.Helvetica);
  await appendPlanPages(out, bold, reg, a);
  // Summary page.
  summary(out, bold, reg, a, a.types.map((t, k) => ({ t, b: badgeOf(t, k) })));
  const pdf = await out.save();
  return new Blob([pdf.slice().buffer as ArrayBuffer], { type: 'application/pdf' });
}

/** Paper for the plan pages: letter (trimmed to the drawing and fitted) or the plan's own size. */
export type Paper = 'letter' | 'original';

/** A page already letter-sized (or smaller) prints as it is. */
export const fitsLetter = (w: number, h: number) => Math.max(w, h) <= 792 * 1.02 && Math.min(w, h) <= 612 * 1.02;

/** Part of a page, as fractions of its width and height from the top left. */
export type Box = { x0: number; y0: number; x1: number; y1: number };

/** Where the ink is in a drawn page (stray specks ignored); null for a blank page. */
export function inkOf(d: Uint8ClampedArray, w: number, h: number): Box | null {
  const rows = new Uint32Array(h);
  const cols = new Uint32Array(w);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (d[i + 3] > 32 && d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11 < 225) {
        rows[y]++;
        cols[x]++;
      }
    }
  const first = (a: Uint32Array) => a.findIndex((v) => v >= 2);
  const last = (a: Uint32Array) => {
    for (let k = a.length - 1; k >= 0; k--) if (a[k] >= 2) return k;
    return -1;
  };
  const [x0, x1, y0, y1] = [first(cols), last(cols), first(rows), last(rows)];
  if (x0 < 0 || y0 < 0) return null;
  return { x0: x0 / w, y0: y0 / h, x1: (x1 + 1) / w, y1: (y1 + 1) / h };
}

/** Where the ink is on each page, found by drawing it small in the browser; null where it can't be read (the whole page is used). */
async function inkBoxes(bytes: ArrayBuffer, mime: string, n: number): Promise<Array<Box | null>> {
  const none: Array<Box | null> = Array.from({ length: n }, () => null);
  if (typeof document === 'undefined') return none;
  const read = (c: HTMLCanvasElement, ctx: CanvasRenderingContext2D) => inkOf(ctx.getImageData(0, 0, c.width, c.height).data, c.width, c.height);
  const canvas = (w: number, h: number) => {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.ceil(w));
    c.height = Math.max(1, Math.ceil(h));
    const ctx = c.getContext('2d', { willReadFrequently: true })!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, c.width, c.height);
    return { c, ctx };
  };
  try {
    if (mime === 'application/pdf') {
      const { pdfjs } = await import('./pdf');
      const doc = await (await pdfjs()).getDocument({ data: new Uint8Array(bytes.slice(0)), isEvalSupported: false, enableXfa: false }).promise;
      const out: Array<Box | null> = [];
      for (let k = 1; k <= Math.min(n, doc.numPages); k++) {
        const page = await doc.getPage(k);
        const v1 = page.getViewport({ scale: 1 });
        const vp = page.getViewport({ scale: Math.min(4, 1200 / Math.max(v1.width, v1.height)) });
        const { c, ctx } = canvas(vp.width, vp.height);
        await page.render({ canvasContext: ctx, viewport: vp }).promise;
        out.push(read(c, ctx));
        page.cleanup();
      }
      await doc.destroy();
      return [...out, ...none].slice(0, n);
    }
    const bmp = await createImageBitmap(new Blob([bytes], { type: mime }));
    const s = Math.min(1, 1200 / Math.max(bmp.width, bmp.height));
    const { c, ctx } = canvas(bmp.width * s, bmp.height * s);
    ctx.drawImage(bmp, 0, 0, c.width, c.height);
    return [read(c, ctx)];
  } catch {
    return none;
  }
}

/** Where things go on the page: the plan's own fractions mapped to page points. */
type Frame = { x: (nx: number) => number; y: (ny: number) => number; w: number; h: number };

/** A plan's pages, upright, with its badges and the legend band, added to `out`. Returns how many pages. */
export async function appendPlanPages(out: PDFDocument, bold: PDFFont, reg: PDFFont, a: ScopeArgs): Promise<number> {
  const res = await fetch(a.url, { credentials: 'same-origin' });
  if (!res.ok) throw new Error(`the floor plan ${a.planName} could not be downloaded`);
  const bytes = await res.arrayBuffer();
  const types = a.types.map((t, k) => ({ t, b: badgeOf(t, k) }));
  const letter = (a.paper ?? 'letter') === 'letter';

  // The source pages, drawn upright on pages of their own size in a scratch document, then placed (still vector) on the output pages.
  const tmp = await PDFDocument.create();
  const srcs: Array<{ w: number; h: number; page: PDFPage }> = [];
  const upright = (w: number, h: number) => {
    const page = tmp.addPage([w, h]);
    srcs.push({ w, h, page });
    return page;
  };
  if (a.mime === 'application/pdf') {
    const src = await PDFDocument.load(bytes, { ignoreEncryption: true });
    for (const sp of src.getPages()) {
      const box = sp.getCropBox();
      const rot = (((sp.getRotation().angle % 360) + 360) % 360) as 0 | 90 | 180 | 270;
      const emb: PDFEmbeddedPage = await tmp.embedPage(sp, { left: box.x, bottom: box.y, right: box.x + box.width, top: box.y + box.height });
      const w = rot % 180 ? box.height : box.width;
      const h = rot % 180 ? box.width : box.height;
      const p = upright(w, h);
      // Rotated pages are drawn turned the way a viewer shows them.
      if (rot === 0) p.drawPage(emb, { x: 0, y: 0 });
      else if (rot === 90) p.drawPage(emb, { x: 0, y: h, rotate: degrees(-90) });
      else if (rot === 180) p.drawPage(emb, { x: w, y: h, rotate: degrees(-180) });
      else p.drawPage(emb, { x: w, y: 0, rotate: degrees(90) });
    }
  } else {
    const img = await imageFor(tmp, bytes, a.mime);
    const s = Math.min(1, 1600 / Math.max(img.width, img.height));
    const w = img.width * s;
    const h = img.height * s;
    upright(w, h).drawImage(img, { x: 0, y: 0, width: w, height: h });
  }
  // pdf-lib only embeds pages it has read from saved bytes.
  const saved = await PDFDocument.load(await tmp.save());
  srcs.forEach((s, k) => (s.page = saved.getPage(k)));
  const inks = letter &&srcs.some((s) => !fitsLetter(s.w, s.h)) ? await inkBoxes(bytes, a.mime, srcs.length) : [];

  for (let k = 0; k < srcs.length; k++) {
    const s = srcs[k];
    const n = k + 1;
    if (a.onlyPage && a.onlyPage !== n) continue;
    const here = types.map(({ t, b }) => ({ t, b, marks: (t.marks ?? []).filter((m) => m.plan === a.planId && m.page === n) }));
    const used = here.filter((x) => x.marks.length);
    const items: Array<{ b: { color: string; initials: string } | null; text: string }> = used.map(({ t, b, marks }) => {
      const sensors = sensorsPerRoom(t, a.products) ? marks.reduce((n, m) => n + markSensors(t, m), 0) : 0;
      const edges = sensorsPerRoom(t, a.products) ? marks.reduce((n, m) => n + markEdges(t, m), 0) : 0;
      return { b, text: safe(reg, `${t.name || 'Room type'} · ${marks.length} room${marks.length === 1 ? '' : 's'}${((r) => (r !== marks.length ? ` (${r} residents)` : ''))(marks.reduce((n, m) => n + markResidents(t, m), 0))} · ${sensors} sensor${sensors === 1 ? '' : 's'}${edges !== marks.length && edges ? ` · ${edges} Edge units` : ''}`) };
    });
    const areasHere = (a.areas ?? []).filter((x) => x.mark && x.mark.plan === a.planId && x.mark.page === n);
    if (areasHere.length) {
      const sen = areaSensors(areasHere);
      const dev = areasHere.reduce((t, x) => t + x.pendants, 0);
      items.push({ b: null, text: safe(reg, `Common areas · ${areasHere.length} · ${sen} sensor${sen === 1 ? '' : 's'}${dev && a.devices ? ` · ${dev} ${a.devices}` : ''}`) });
    }
    const notesHere = (a.notes ?? []).filter((x) => x.page === n);
    const head = safe(bold, `Scope · ${a.communityName} · ${a.planName}${srcs.length > 1 ? ` · page ${n}` : ''}`);
    const total = used.reduce((t, u) => t + u.marks.length, 0);
    const totS = used.reduce((t, u) => t + (sensorsPerRoom(u.t, a.products) ? u.marks.reduce((n, m) => n + markSensors(u.t, m), 0) : 0), 0);
    const totE = used.reduce((t, u) => t + (sensorsPerRoom(u.t, a.products) ? u.marks.reduce((n, m) => n + markEdges(u.t, m), 0) : 0), 0);
    const nn = notesHere.length;
    const tot = safe(reg, `${total} room${total === 1 ? '' : 's'} · ${totS} sensor${totS === 1 ? '' : 's'} · ${totE} Edge unit${totE === 1 ? '' : 's'} tagged on this page${nn ? ` · ${nn} note${nn === 1 ? '' : 's'}` : ''}`);

    /** The legend band across the top of a page `width` wide: its height, and how to draw it with its top at `top`. */
    const legend = (width: number, fs: number) => {
      const pad = fs * 1.4;
      const itemW = (it: (typeof items)[number]) => fs * 1.5 + reg.widthOfTextAtSize(it.text, fs) + fs * 1.4;
      const rowsOf: (typeof items)[] = [[]];
      let x = pad;
      for (const it of items) {
        if (x + itemW(it) > width - pad && rowsOf[rowsOf.length - 1].length) {
          rowsOf.push([]);
          x = pad;
        }
        rowsOf[rowsOf.length - 1].push(it);
        x += itemW(it);
      }
      const line = fs * 1.9;
      const band = pad + fs * 1.3 + (items.length ? rowsOf.length * line : line) + pad * 0.6;
      const draw = (p: PDFPage, top: number) => {
        p.drawRectangle({ x: 0, y: top - band, width, height: band, color: rgb(1, 1, 1) });
        p.drawLine({ start: { x: 0, y: top - band }, end: { x: width, y: top - band }, thickness: 0.6, color: LINE });
        let y = top - pad - fs * 0.4;
        p.drawText(head, { x: pad, y, size: fs, font: bold, color: INK });
        p.drawText(tot, { x: Math.max(pad, width - pad - reg.widthOfTextAtSize(tot, fs)), y, size: fs, font: reg, color: MUTED });
        y -= line;
        if (!items.length) p.drawText(safe(reg, 'Nothing tagged on this page.'), { x: pad, y, size: fs, font: reg, color: MUTED });
        for (const row of rowsOf) {
          let lx = pad;
          for (const it of row) {
            if (it.b) badge(p, bold, lx + fs * 0.6, y + fs * 0.32, fs * 0.62, it.b.color, it.b.initials);
            else areaMark(p, bold, lx + fs * 0.6, y + fs * 0.32, fs * 0.5, '');
            p.drawText(it.text, { x: lx + fs * 1.5, y, size: fs, font: reg, color: INK });
            lx += itemW(it);
          }
          y -= line;
        }
      };
      return { band, pad, draw };
    };

    /** Badges, area markers and notes, placed through the frame. */
    const marks = (p: PDFPage, F: Frame, r: number) => {
      const noted = new Set((a.tagNotes ?? []).flatMap((t) => t.markIds));
      for (const x of areasHere) areaMark(p, bold, F.x(x.mark!.x), F.y(x.mark!.y), r, areaAbbr(x.kind));
      for (const { b, marks } of here)
        for (const m of marks) {
          badge(p, bold, F.x(m.x), F.y(m.y), r, b.color, b.initials);
          if (noted.has(m.id)) p.drawCircle({ x: F.x(m.x) + r * 0.72, y: F.y(m.y) + r * 0.72, size: r * 0.4, color: hex(DOT), borderColor: rgb(1, 1, 1), borderWidth: Math.max(0.5, r * 0.1) });
        }
      // Every note's triangle on its spot; the box (where it was placed) only for notes shown on the plan.
      for (const note of notesHere) {
        triangle(p, bold, F.x(note.x), F.y(note.y), r * 2.2, note.color, note.number);
        if (note.onPlan) drawNote(p, bold, reg, note, F, note.roomTypeId ? a.types.find((t) => t.id === note.roomTypeId)?.name || 'Room type' : null);
      }
    };

    const r0 = Math.max(4.5, Math.min(s.w, s.h) * 0.011);
    if (!letter || (fitsLetter(s.w, s.h) && !a.fit)) {
      // The plan's own size, a legend band on top (as uploaded).
      const fs = Math.max(7, Math.min(11, s.w / 70));
      const L = legend(s.w, fs);
      const p = out.addPage([s.w, s.h + L.band]);
      p.drawPage(await out.embedPage(s.page), { x: 0, y: 0 });
      L.draw(p, s.h + L.band);
      marks(p, { x: (nx) => nx * s.w, y: (ny) => (1 - ny) * s.h, w: s.w, h: s.h }, r0);
      if (a.stamp) drawStamp(p, bold, reg, a.stamp, s.w - L.pad, L.pad, Math.max(7.5, Math.min(12, s.w / 60)), a.stampProspect);
      continue;
    }

    // Letter: trimmed to the drawing (and anything tagged or noted on it), then fitted, landscape or portrait, whichever shows it larger.
    const b = { ...(inks[k] ?? { x0: 0, y0: 0, x1: 1, y1: 1 }) };
    const take = (x: number, y: number, dx = 0, dy = 0) => {
      b.x0 = Math.min(b.x0, x - dx);
      b.x1 = Math.max(b.x1, x + dx);
      b.y0 = Math.min(b.y0, y - dy);
      b.y1 = Math.max(b.y1, y + dy);
    };
    const [rx, ry] = [(r0 * 1.6) / s.w, (r0 * 1.6) / s.h];
    for (const { marks } of here) for (const m of marks) take(m.x, m.y, rx, ry);
    for (const x of areasHere) take(x.mark!.x, x.mark!.y, rx, ry);
    for (const note of notesHere) {
      take(note.x, note.y, rx * 1.5, ry * 1.5);
      if (note.onPlan) {
        take(note.box.x, note.box.y);
        take(note.box.x + note.box.w, note.box.y + note.box.h);
      }
    }
    const mx = 0.012 * (b.x1 - b.x0);
    const my = 0.012 * (b.y1 - b.y0);
    const box = { x0: Math.max(0, b.x0 - mx), y0: Math.max(0, b.y0 - my), x1: Math.min(1, b.x1 + mx), y1: Math.min(1, b.y1 + my) };
    const rw = (box.x1 - box.x0) * s.w;
    const rh = (box.y1 - box.y0) * s.h;
    const M = a.fit ? 6 : 24;
    const fs = 9;
    const layout = ([PW, PH]: [number, number]) => {
      const L = legend(PW, fs);
      const aw = PW - M * 2;
      const ah = PH - L.band - 10 - M;
      return { PW, PH, L, aw, ah, k: Math.min(4, aw / rw, ah / rh) };
    };
    const land = layout(a.fit ?? [792, 612]);
    const port = a.fit ? land : layout([612, 792]);
    const { PW, PH, L, aw, ah, k: scale } = port.k > land.k * 1.05 ? port : land;
    const ox = M + (aw - rw * scale) / 2;
    const oy = M + (ah - rh * scale) / 2;
    const p = out.addPage([PW, PH]);
    const emb = await out.embedPage(s.page, { left: box.x0 * s.w, right: box.x1 * s.w, bottom: (1 - box.y1) * s.h, top: (1 - box.y0) * s.h });
    p.drawPage(emb, { x: ox, y: oy, xScale: scale, yScale: scale });
    L.draw(p, PH);
    marks(p, { x: (nx) => ox + (nx - box.x0) * s.w * scale, y: (ny) => oy + (box.y1 - ny) * s.h * scale, w: s.w * scale, h: s.h * scale }, Math.max(4.5, Math.min(7, r0 * scale)));
    const inches = (v: number) => `${Math.round((v / 72) * 10) / 10}`;
    if (!a.fit) p.drawText(safe(reg, `${a.communityName} · ${a.planName} · ${inks[k] ? 'trimmed to the drawing and ' : ''}scaled to fit letter (original ${inches(s.w)} × ${inches(s.h)} in)`), { x: M, y: 12, size: 7, font: reg, color: MUTED });
    if (a.stamp) drawStamp(p, bold, reg, a.stamp, PW - M, M, 8, a.stampProspect);
  }
  return srcs.length;
}

/** How many pages a floor plan file has (images: one). */
export async function planPageCount(url: string, mime: string): Promise<number> {
  if (mime !== 'application/pdf') return 1;
  const res = await fetch(url, { credentials: 'same-origin' });
  if (!res.ok) throw new Error('the floor plan could not be downloaded');
  return (await PDFDocument.load(await res.arrayBuffer(), { ignoreEncryption: true })).getPageCount();
}

/** One page of a plan, scoped and fitted into a frame `fit` points in size, as a one-page PDF (a proposal's floor plan page). */
export async function planPagePdf(a: ScopeArgs & { onlyPage: number; fit: [number, number] }): Promise<Uint8Array> {
  const out = await PDFDocument.create();
  const bold = await out.embedFont(StandardFonts.HelveticaBold);
  const reg = await out.embedFont(StandardFonts.Helvetica);
  await appendPlanPages(out, bold, reg, { ...a, paper: 'letter' });
  return out.save();
}

/** Just the summary page(s), exactly as the download prints them (for the viewer's Summary tab). */
export async function scopeSummaryPdf(a: Omit<ScopeArgs, 'url' | 'mime'>): Promise<Blob> {
  const out = await PDFDocument.create();
  const bold = await out.embedFont(StandardFonts.HelveticaBold);
  const reg = await out.embedFont(StandardFonts.Helvetica);
  summary(out, bold, reg, { ...a, url: '', mime: '' }, a.types.map((t, k) => ({ t, b: badgeOf(t, k) })));
  const pdf = await out.save();
  return new Blob([pdf.slice().buffer as ArrayBuffer], { type: 'application/pdf' });
}

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;

export function summary(out: PDFDocument, bold: PDFFont, reg: PDFFont, a: ScopeArgs, types: Array<{ t: RoomType; b: { color: string; initials: string } }>) {
  const W = 612;
  const H = 792;
  const M = 48;
  let p = out.addPage([W, H]);
  let y = H - M;
  // A community's summary covering all its plans (the combined document): no "This plan" column.
  const allPlans = a.planId == null;
  const onPlanOf = (m: { plan: number }) => allPlans || m.plan === a.planId;
  const text = (s: string, x: number, size = 10, font = reg, color = INK, align: 'l' | 'r' = 'l') => {
    const t = safe(font, s);
    p.drawText(t, { x: align === 'r' ? x - font.widthOfTextAtSize(t, size) : x, y, size, font, color });
  };
  text('SCOPE SUMMARY', M, 9, bold, rgb(0.83, 0.33, 0.2));
  y -= 24;
  text(a.communityName, M, 20, bold);
  y -= 18;
  text(`${a.planName} · ${new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}`, M, 10, reg, MUTED);
  if (a.stamp) drawStamp(p, bold, reg, a.stamp, W - M, y - 6, 8.5);
  y -= 22;

  // Two cards: sensors (with how many are additional) and Edge units, for the whole community (what gets priced).
  {
    const mon = types.filter(({ t }) => sensorsPerRoom(t, a.products) > 0 && isPriced(t, a.products) && (Number(t.rooms) || 0) > 0).map(({ t }) => t);
    const rooms = mon.reduce((n, t) => n + (Number(t.rooms) || 0), 0);
    const edges = mon.reduce((n, t) => n + typeEdges(t), 0);
    const sc = roomScope(mon, a.allowancePct);
    // One sensor per resident is included; the rest (contingency too) are additional.
    const additional = sc.additionalSensors;
    const plans = new Set(types.flatMap(({ t }) => (t.marks ?? []).map((m) => m.plan)));
    const here = mon.reduce((n, t) => n + (t.marks ?? []).filter(onPlanOf).length, 0);
    const multi = edges - rooms;
    const gap = 12;
    const cw = (W - 2 * M - gap) / 2;
    const twoLines = (Number(a.allowancePct) > 0) || (plans.size > 1 && !allPlans) || multi > 0;
    const ch = twoLines ? 82 : 70;
    const top = y;
    const card = (x: number, fill: string, border: string, accent: string, label: string, value: number, sub: string, sub2?: string) => {
      const r = 9;
      p.drawSvgPath(`M ${r} 0 H ${cw - r} Q ${cw} 0 ${cw} ${r} V ${ch - r} Q ${cw} ${ch} ${cw - r} ${ch} H ${r} Q 0 ${ch} 0 ${ch - r} V ${r} Q 0 0 ${r} 0 Z`, { x, y: top, color: hex(fill), borderColor: hex(border), borderWidth: 0.8 });
      const at = (s2: string, dy: number, size: number, font: PDFFont, color = INK) => p.drawText(safe(font, s2), { x: x + 14, y: top - dy, size, font, color });
      at(label.toUpperCase(), 18, 7.5, bold, hex(accent));
      at(String(value), 45, 24, bold);
      at(sub, 60, 8.5, reg, MUTED);
      if (sub2) at(sub2, 72, 7.5, reg, MUTED);
    };
    card(M, '#EEF4FD', '#CFE0F7', '#1F5FB5', 'Sensors', sc.totalSensors, `${additional} additional · ${sc.totalSensors - additional} included (one per resident)`, sc.allowance > 0 ? `Additional includes ${sc.allowance} contingency (${Math.round(a.allowancePct * 1000) / 10}% of ${sc.planSensors})` : undefined);
    card(M + cw + gap, '#F4F0FC', '#DDD3F3', '#5B3FA8', 'Edge units', edges, multi > 0 ? `${rooms} resident rooms · ${multi} more where a room has several` : `One in each of ${rooms} resident room${rooms === 1 ? '' : 's'}`, plans.size > 1 && !allPlans ? `This plan: ${here} room${here === 1 ? '' : 's'} (the community has ${plans.size} plans)` : undefined);
    y = top - ch - 26;
  }

  // Room type and care setting on the left; the numbers right-aligned at these x positions.
  // Residents are billed beds; one sensor per resident is included, the rest are additional.
  // Sensors read left to right: included (the first in each room, with its Edge unit) + additional = total.
  const cols = [M, 152, 250, 294, 332, 380, 428, 472, 520, W - M];
  const head = ['Room type', 'Care', allPlans ? '' : 'This plan', allPlans ? 'Tagged' : 'All plans', 'Priced', 'Residents', 'Edge units', 'Included', 'Additional', 'Total'];
  const header = () => {
    // "Sensors" over its three columns.
    const sx0 = cols[6] + 10;
    p.drawText('SENSORS', { x: (sx0 + cols[9]) / 2 - bold.widthOfTextAtSize('SENSORS', 7) / 2, y: y + 12, size: 7, font: bold, color: hex('#1F5FB5') });
    p.drawLine({ start: { x: sx0, y: y + 9 }, end: { x: cols[9], y: y + 9 }, thickness: 0.6, color: hex('#9CB9E6') });
    head.forEach((h, k) => h && text(h.toUpperCase(), cols[k], 7, bold, k === 9 ? INK : MUTED, k < 2 ? 'l' : 'r'));
    y -= 8;
    p.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.8, color: INK });
    y -= 18;
  };
  header();
  let here = 0;
  let all = 0;
  let priced = 0;
  let edgeTotal = 0;
  let resTotal = 0;
  let addTotal = 0;
  let monRooms = 0;
  const ownCounts: string[] = [];
  let mismatch = false;
  let noSensors = false;
  for (const { t, b } of types) {
    if (y < M + 80) {
      p = out.addPage([W, H]);
      y = H - M;
      header();
    }
    const onPlan = (t.marks ?? []).filter(onPlanOf).length;
    const total = (t.marks ?? []).length;
    const entered = Number(t.rooms) || 0;
    // Rooms in a care setting with no products aren't priced; without resident monitoring they get no sensors.
    const rooms = isPriced(t, a.products) ? entered : 0;
    const per = sensorsPerRoom(t, a.products);
    const differs = entered !== total && total > 0;
    mismatch ||= differs;
    here += onPlan;
    all += total;
    // Priced: the beds billed (residents in rooms with a product), with each tagged room's own count.
    priced += rooms ? typeResidents(t) : 0;
    badge(p, bold, M + 9, y + 3.5, 8.5, b.color, b.initials);
    // Long names are cut to fit before the care setting column.
    // Shared rooms: residents per room after the name (each room still gets one Edge unit).
    let nm = safe(bold, t.name || 'Room type');
    while (nm.length > 4 && bold.widthOfTextAtSize(nm, 10) > cols[1] - M - 34) nm = nm.slice(0, -2) + '…';
    text(nm.replace(/…+$/, '…'), M + 26, 10, bold);
    text(t.care === 'custom' ? t.customCare || 'Custom' : CARE_LABEL[t.care], cols[1], 9);
    if (!allPlans) text(String(onPlan), cols[2], 10, reg, INK, 'r');
    text(String(total), cols[3], 10, reg, INK, 'r');
    text(`${rooms ? typeResidents(t) : 0}${differs ? '*' : ''}`, cols[4], 10, differs ? bold : reg, rooms ? INK : MUTED, 'r');
    // Edge units: one per room (more where a room type or a room says so); none without Resident Monitoring.
    const edges = per && rooms ? typeEdges(t) : 0;
    edgeTotal += edges;
    // Residents and sensors with each tagged room's own counts; one sensor per resident is included.
    const residents = rooms ? typeResidents(t) : 0;
    const sensors = per && rooms ? typeSensors(t) : 0;
    const included = per && rooms ? Math.min(sensors, residents) : 0;
    const additional = sensors - included;
    resTotal += residents;
    addTotal += additional;
    monRooms += included;
    for (const m of t.marks ?? [])
      if (markOverridden(m) && ownCounts.length < 12)
        ownCounts.push(`${m.label ? `Room ${m.label}` : 'A room'} (${t.name || 'room type'}): ${[m.residents != null ? plural(markResidents(t, m), 'resident') : '', m.sensors != null ? plural(markSensors(t, m), 'sensor') : '', m.edges != null ? plural(markEdges(t, m), 'Edge unit') : '', m.sqft != null ? `${m.sqft.toLocaleString('en-US')} SF` : ''].filter(Boolean).join(', ')}`);
    text(String(residents), cols[5], 10, reg, residents ? INK : MUTED, 'r');
    text(String(edges), cols[6], 10, reg, edges ? INK : MUTED, 'r');
    text(String(included), cols[7], 10, reg, included ? INK : MUTED, 'r');
    text(String(additional), cols[8], 10, reg, additional ? INK : MUTED, 'r');
    text(String(sensors), cols[9], 10, bold, sensors ? INK : MUTED, 'r');
    noSensors ||= per === 0;
    y -= 10;
    p.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.4, color: LINE });
    y -= 16;
  }
  const s = roomScope(
    types.map(({ t }) => t).filter((t) => sensorsPerRoom(t, a.products) > 0),
    a.allowancePct,
  );
  y -= 2;
  text('Total', M, 10.5, bold);
  if (!allPlans) text(String(here), cols[2], 10.5, bold, INK, 'r');
  text(String(all), cols[3], 10.5, bold, INK, 'r');
  text(String(priced), cols[4], 10.5, bold, INK, 'r');
  text(String(resTotal), cols[5], 10.5, bold, INK, 'r');
  text(String(edgeTotal), cols[6], 10.5, bold, INK, 'r');
  text(String(monRooms), cols[7], 10.5, bold, INK, 'r');
  text(String(addTotal), cols[8], 10.5, bold, INK, 'r');
  text(String(s.planSensors), cols[9], 10.5, bold, INK, 'r');
  y -= 22;
  if (s.allowance > 0) {
    // The contingency is a percentage of every sensor (included + additional); its sensors are all additional.
    text(`Site-conditions contingency (${Math.round(a.allowancePct * 1000) / 10}% of ${s.planSensors}, rounded to the nearest sensor)`, M, 9.5, reg, MUTED);
    text('-', cols[7], 10, reg, MUTED, 'r');
    text(`+${s.allowance}`, cols[8], 10, reg, INK, 'r');
    text(`+${s.allowance}`, cols[9], 10, reg, INK, 'r');
    y -= 8;
    p.drawLine({ start: { x: cols[6] + 10, y }, end: { x: W - M, y }, thickness: 0.6, color: INK });
    y -= 14;
    text('Total sensors', M, 10.5, bold);
    text(String(monRooms), cols[7], 10.5, bold, INK, 'r');
    text(String(Math.max(0, s.totalSensors - monRooms)), cols[8], 10.5, bold, INK, 'r');
    text(String(s.totalSensors), cols[9], 11.5, bold, INK, 'r');
    y -= 22;
  }
  y -= 8;
  text(allPlans ? '"Tagged" counts the rooms tagged on the floor plans; "Priced" is the beds billed (one per resident).' : '"This plan" and "All plans" count the rooms tagged on the floor plans; "Priced" is the beds billed (one per resident).', M, 8.5, reg, MUTED);
  y -= 13;
  text('One sensor per resident is included; the rest are additional sensors on the room\'s Edge unit.', M, 8.5, reg, MUTED);
  if (ownCounts.length) {
    y -= 13;
    text('Rooms set individually:', M, 8.5, bold, MUTED);
    for (const line of ownCounts) {
      y -= 12;
      text(`· ${line}`, M + 6, 8.5, reg, MUTED);
    }
  }
  if (mismatch) {
    y -= 13;
    text('* The room count was entered by hand and differs from the number of rooms tagged.', M, 8.5, reg, MUTED);
  }
  if (noSensors) {
    y -= 13;
    text('Care settings without Resident Monitoring get no sensors; those with no products are not priced.', M, 8.5, reg, MUTED);
  }

  // E-Call devices by room type (rooms with E-Call): worn devices and wall devices, next to the sensors above.
  if (a.devices) {
    const ec = types.filter(({ t }) => isPriced(t, a.products) && (Number(t.rooms) || 0) > 0 && (pendantsPerRoom(t, a.products) > 0 || wallPerRoom(t, a.products) > 0));
    if (ec.length) {
      const names = a.deviceNames ?? { wear: 'Wearables', wall: 'Wall buttons' };
      const EC = { name: M, care: 230, rooms: 360, res: 420, wear: 490, wall: W - M };
      const ecHead = () => {
        text('E-CALL DEVICES BY ROOM TYPE', M, 9, bold, hex('#A63A22'));
        y -= 18;
        text('ROOM TYPE', EC.name, 7, bold, MUTED);
        text('CARE', EC.care, 7, bold, MUTED);
        text('ROOMS', EC.rooms, 7, bold, MUTED, 'r');
        text('RESIDENTS', EC.res, 7, bold, MUTED, 'r');
        text(names.wear.toUpperCase(), EC.wear, 7, bold, MUTED, 'r');
        text(names.wall.toUpperCase(), EC.wall, 7, bold, MUTED, 'r');
        y -= 8;
        p.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.8, color: INK });
        y -= 16;
      };
      y -= 30;
      if (y < M + 110) {
        p = out.addPage([W, H]);
        y = H - M;
      }
      ecHead();
      let rT = 0;
      let resT = 0;
      let wearT = 0;
      let wallT = 0;
      for (const { t, b } of ec) {
        if (y < M + 40) {
          p = out.addPage([W, H]);
          y = H - M;
          ecHead();
        }
        const rooms = Number(t.rooms) || 0;
        const res = typeResidents(t);
        // Worn devices: one per resident unless the type sets how many per room.
        const wear = t.pendants != null ? rooms * pendantsPerRoom(t, a.products) : pendantsPerRoom(t, a.products) > 0 ? res : 0;
        const wall = rooms * wallPerRoom(t, a.products);
        rT += rooms;
        resT += res;
        wearT += wear;
        wallT += wall;
        badge(p, bold, M + 9, y + 3.5, 8.5, b.color, b.initials);
        let nm = safe(bold, t.name || 'Room type');
        while (nm.length > 4 && bold.widthOfTextAtSize(nm, 10) > EC.care - M - 34) nm = nm.slice(0, -2) + '…';
        text(nm, M + 26, 10, bold);
        text(t.care === 'custom' ? t.customCare || 'Custom' : CARE_LABEL[t.care], EC.care, 9);
        text(String(rooms), EC.rooms, 10, reg, INK, 'r');
        text(String(res), EC.res, 10, reg, INK, 'r');
        text(String(wear), EC.wear, 10, reg, wear ? INK : MUTED, 'r');
        text(String(wall), EC.wall, 10, reg, wall ? INK : MUTED, 'r');
        y -= 10;
        p.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.4, color: LINE });
        y -= 16;
      }
      y -= 2;
      text('Total in rooms', M, 10.5, bold);
      text(String(rT), EC.rooms, 10.5, bold, INK, 'r');
      text(String(resT), EC.res, 10.5, bold, INK, 'r');
      text(String(wearT), EC.wear, 10.5, bold, INK, 'r');
      text(String(wallT), EC.wall, 10.5, bold, INK, 'r');
      y -= 16;
      text('Common areas\' E-Call devices are listed with the common areas.', M, 8.5, reg, MUTED);
    }
  }

  // Common areas tagged on this plan: one row per space, with its page, sensors and E-Call devices.
  const tagged = (a.areas ?? []).filter((x) => x.mark);
  const onThis = tagged.filter((x) => onPlanOf(x.mark!));
  if (onThis.length) {
    y -= 34;
    const AC = { mark: M, name: M + 24, type: 300, page: 400, sen: 470, dev: W - M };
    const areaHead = () => {
      text('COMMON AREAS', M, 9, bold, MUTED);
      y -= 18;
      text('COMMON AREA', AC.name, 7.5, bold, MUTED);
      text('TYPE', AC.type, 7.5, bold, MUTED);
      text('PAGE', AC.page, 7.5, bold, MUTED, 'r');
      text('SENSORS', AC.sen, 7.5, bold, MUTED, 'r');
      text(a.devices ? safe(bold, `E-CALL ${a.devices.toUpperCase()}`) : 'E-CALL', AC.dev, 7.5, bold, MUTED, 'r');
      y -= 8;
      p.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.8, color: INK });
      y -= 16;
    };
    if (y < M + 120) {
      p = out.addPage([W, H]);
      y = H - M;
    }
    areaHead();
    for (const x of onThis) {
      if (y < M + 40) {
        p = out.addPage([W, H]);
        y = H - M;
        areaHead();
      }
      areaMark(p, bold, AC.mark + 8, y + 3.5, 6.5, areaAbbr(x.kind));
      let nm = safe(bold, x.name || areaKindName(x.kind));
      while (nm.length > 4 && bold.widthOfTextAtSize(nm, 10) > AC.type - AC.name - 12) nm = nm.slice(0, -2) + '…';
      text(nm, AC.name, 10, bold);
      text(areaKindName(x.kind), AC.type, 9);
      text(allPlans && a.planNames?.[x.mark!.plan] ? `${a.planNames[x.mark!.plan]} p.${x.mark!.page}` : String(x.mark!.page), AC.page, allPlans ? 8.5 : 10, reg, INK, 'r');
      text(String(x.sensors ?? 0), AC.sen, 10, reg, x.sensors ? INK : MUTED, 'r');
      text(a.devices ? String(x.pendants) : '-', AC.dev, 10, reg, x.pendants && a.devices ? INK : MUTED, 'r');
      y -= 10;
      p.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.4, color: LINE });
      y -= 16;
    }
    y -= 2;
    text(`${onThis.length} area${onThis.length === 1 ? '' : 's'}`, M, 10.5, bold);
    text(String(areaSensors(onThis)), AC.sen, 10.5, bold, INK, 'r');
    if (a.devices) text(String(onThis.reduce((t, x) => t + x.pendants, 0)), AC.dev, 10.5, bold, INK, 'r');
    const elsewhere = tagged.length - onThis.length;
    if (elsewhere > 0) {
      y -= 16;
      text(`${elsewhere} more common area${elsewhere === 1 ? '' : 's'} tagged on the community's other floor plans.`, M, 8.5, reg, MUTED);
    }
  }

  // Notes: every note (on the plan or not) with its room type, author and page.
  const notes = a.notes ?? [];
  if (notes.length) {
  y -= 34;
  const NC = { tri: M, note: M + 24, type: 392, author: 476, page: W - M };
  const noteW = NC.type - NC.note - 14;
  const notesHead = () => {
    text('NOTES', M, 9, bold, MUTED);
    y -= 18;
    text('#', NC.tri, 7.5, bold, MUTED);
    text('NOTE', NC.note, 7.5, bold, MUTED);
    text('ROOM TYPE', NC.type, 7.5, bold, MUTED);
    text('AUTHOR', NC.author, 7.5, bold, MUTED);
    text('PAGE', NC.page, 7.5, bold, MUTED, 'r');
    y -= 8;
    p.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.8, color: INK });
    y -= 16;
  };
  if (y < M + 120) {
    p = out.addPage([W, H]);
    y = H - M;
  }
  notesHead();
  for (const n of notes) {
    const lines = wrap(reg, n.body, 9.5, noteW);
    const rowH = Math.max(1, lines.length) * 12.5;
    if (y - rowH < M + 20) {
      p = out.addPage([W, H]);
      y = H - M;
      notesHead();
    }
    triangle(p, bold, NC.tri + 7, y + 3, 12, n.color, n.number);
    lines.forEach((l, k) => p.drawText(l, { x: NC.note, y: y - k * 12.5, size: 9.5, font: reg, color: INK }));
    const tn = n.roomTypeId ? types.find(({ t }) => t.id === n.roomTypeId)?.t.name || 'Room type' : 'General';
    text(tn, NC.type, 9, reg, n.roomTypeId ? INK : MUTED);
    const ini = safe(bold, n.author.initials);
    p.drawRectangle({ x: NC.author, y: y - 3, width: bold.widthOfTextAtSize(ini, 8) + 9, height: 12.5, color: rgb(0.9, 0.93, 0.99) });
    text(n.author.initials, NC.author + 4.5, 8, bold, rgb(0.17, 0.36, 0.71));
    // Notes hidden on the plan still have their triangle there.
    const pg = allPlans && a.planNames?.[n.planId] ? `${a.planNames[n.planId]} p.${n.page}` : String(n.page);
    text(n.onPlan ? pg : `${pg} (tag only)`, NC.page, allPlans ? 8 : 9, reg, n.onPlan ? INK : MUTED, 'r');
    y -= rowH - 12.5 + 8;
    p.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.4, color: LINE });
    y -= 16;
  }
  }

  // Room notes: each note on tagged rooms of this plan, with the rooms it's on.
  const markOf = new Map<string, { t: RoomType; b: { color: string; initials: string }; label?: string }>();
  for (const x of types) for (const m of x.t.marks ?? []) if (onPlanOf(m)) markOf.set(m.id, { ...x, label: m.label });
  const tagNotes = (a.tagNotes ?? []).map((n) => ({ n, rooms: n.markIds.map((id) => markOf.get(id)).filter((v): v is NonNullable<typeof v> => !!v) })).filter((x) => x.rooms.length);
  if (!tagNotes.length) return;
  y -= notes.length ? 18 : 34;
  const TC = { note: M + 16, rooms: 330, author: W - M - 30 };
  const tagHead = () => {
    text('ROOM NOTES', M, 9, bold, MUTED);
    y -= 18;
    text('NOTE', TC.note, 7.5, bold, MUTED);
    text('ROOMS', TC.rooms, 7.5, bold, MUTED);
    text('BY', TC.author, 7.5, bold, MUTED);
    y -= 8;
    p.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.8, color: INK });
    y -= 16;
  };
  if (y < M + 120) {
    p = out.addPage([W, H]);
    y = H - M;
  }
  tagHead();
  for (const { n, rooms } of tagNotes) {
    const lines = wrap(reg, n.body, 9.5, TC.rooms - TC.note - 14);
    // Room chips ("ST 137"), wrapped to the column.
    const chips = rooms.map((x) => safe(reg, `${x.b.initials}${x.label ? ` ${x.label}` : ''}`));
    const chipRows: string[][] = [[]];
    let cx = 0;
    const maxW = TC.author - TC.rooms - 12;
    for (const c of chips) {
      const w = reg.widthOfTextAtSize(c, 8.5) + 16;
      if (cx + w > maxW && chipRows[chipRows.length - 1].length) {
        chipRows.push([]);
        cx = 0;
      }
      chipRows[chipRows.length - 1].push(c);
      cx += w;
    }
    const rowH = Math.max(lines.length, chipRows.length) * 12.5;
    if (y - rowH < M + 20) {
      p = out.addPage([W, H]);
      y = H - M;
      tagHead();
    }
    p.drawCircle({ x: M + 4, y: y + 3, size: 3.5, color: hex(DOT) });
    lines.forEach((l, k) => p.drawText(l, { x: TC.note, y: y - k * 12.5, size: 9.5, font: reg, color: INK }));
    chipRows.forEach((row, k) => {
      let x = TC.rooms;
      for (const c of row) {
        const w = reg.widthOfTextAtSize(c, 8.5);
        p.drawRectangle({ x, y: y - k * 12.5 - 3, width: w + 8, height: 11.5, color: rgb(0.945, 0.95, 0.955) });
        p.drawText(c, { x: x + 4, y: y - k * 12.5, size: 8.5, font: reg, color: INK });
        x += w + 16;
      }
    });
    const ini = safe(bold, n.author.initials);
    p.drawRectangle({ x: TC.author, y: y - 3, width: bold.widthOfTextAtSize(ini, 8) + 9, height: 12.5, color: rgb(0.9, 0.93, 0.99) });
    text(n.author.initials, TC.author + 4.5, 8, bold, rgb(0.17, 0.36, 0.71));
    y -= rowH - 12.5 + 8;
    p.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.4, color: LINE });
    y -= 16;
  }
}

/** Shared with the combined scope document (lib/client/scopeBook). */
export { drawStamp, hex, INK, MUTED, LINE, safe, badge };
