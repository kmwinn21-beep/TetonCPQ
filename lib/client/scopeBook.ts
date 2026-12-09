'use client';

/**
 * The combined scope document: every community's scoped floor plans in one PDF. It leads with an executive summary
 * (landscape: totals and one row per community, continued on more pages for long deals), then each community in
 * turn: its summary page (covering all its plans), then its plans exactly as the single-plan download draws them.
 */
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFImage, type PDFPage } from 'pdf-lib';
import { badgeOf, type CareProducts, type CommonArea, type RoomType } from '@/lib/quote/roomTypes';
import type { ScopeApproval } from '@/lib/quote/scopeStamp';
import { appendPlanPages, drawStamp, hex, INK, LINE, MUTED, safe, summary } from './scopePdf';

export interface BookPlan {
  id: number;
  name: string;
  mime: string;
  url: string;
}
export interface BookCommunity {
  name: string;
  plans: BookPlan[];
  types: RoomType[];
  products: CareProducts;
  areas: CommonArea[];
  /** What E-Call devices are called ("pendants"); null: no E-Call here. */
  devices: string | null;
  /** The two kinds of E-Call device (for the summary's devices table). */
  deviceNames?: { wear: string; wall: string };
  allowancePct: number;
  /** The executive summary's row (from the deal's scope by community). */
  row: { rooms: number; residents: number; edge: number | null; sensors: number | null; included: number | null; additional: number | null; commonAreas: number; commonAreaSensors: number; devices: number | null; care: Record<string, number> };
}
export interface ScopeBookInput {
  dealName: string;
  communities: BookCommunity[];
  /** Care settings in order, with their short label and the name for the legend. */
  careCols: Array<{ key: string; label: string; name: string }>;
  stamp: Pick<ScopeApproval, 'approvedAt' | 'approvedBy'> | null;
}


export async function scopeBookPdf(input: ScopeBookInput, onProgress?: (text: string) => void): Promise<Blob> {
  const out = await PDFDocument.create();
  const bold = await out.embedFont(StandardFonts.HelveticaBold);
  const reg = await out.embedFont(StandardFonts.Helvetica);
  // The executive summary first (drawn at the end, once the page count is known); more pages when the table is long.
  const n = input.communities.length;
  const coverPages = n <= FIRST_ROWS ? 1 : 1 + Math.ceil((n - FIRST_ROWS) / MORE_ROWS);
  const covers = Array.from({ length: coverPages }, () => out.addPage([792, 612]));
  for (const c of input.communities) {
    const planNames = Object.fromEntries(c.plans.map((p) => [p.id, p.name.replace(/\.[a-z0-9]+$/i, '')]));
    // Each community: its summary page (all its plans), then its floor plans.
    summary(out, bold, reg, { url: '', mime: '', planId: null, planNames, planName: `${c.plans.length} floor plan${c.plans.length === 1 ? '' : 's'}`, communityName: c.name, types: c.types, allowancePct: c.allowancePct, products: c.products, areas: c.areas, devices: c.devices, deviceNames: c.deviceNames, stamp: input.stamp }, c.types.map((t, k) => ({ t, b: badgeOf(t, k) })));
    for (const p of c.plans) {
      onProgress?.(`${c.name}: ${planNames[p.id]}…`);
      await appendPlanPages(out, bold, reg, { url: p.url, mime: p.mime, planId: p.id, planName: planNames[p.id], communityName: c.name, types: c.types, allowancePct: c.allowancePct, products: c.products, areas: c.areas, devices: c.devices, stamp: input.stamp });
    }
  }
  const logo = await wordmark(out);
  covers.forEach((page, k) => drawCover(page, bold, reg, input, k, out.getPageCount(), logo));
  const pdf = await out.save();
  return new Blob([pdf.slice().buffer as ArrayBuffer], { type: 'application/pdf' });
}

/** Community rows on the first summary page, and on each page after it. */
const FIRST_ROWS = 12;
const MORE_ROWS = 17;
const fmt = (n: number | null) => (n == null ? '-' : n.toLocaleString('en-US'));

/** The Teton wordmark (public/TetonLogoWordmark.png) for the header; null if it can't be loaded (the name in text then). */
async function wordmark(out: PDFDocument): Promise<PDFImage | null> {
  try {
    const res = await fetch('/TetonLogoWordmark.png');
    if (!res.ok) return null;
    return await out.embedPng(await res.arrayBuffer());
  } catch {
    return null;
  }
}

function drawCover(p: PDFPage, bold: PDFFont, reg: PDFFont, input: ScopeBookInput, k: number, pages: number, logo: PDFImage | null = null) {
  const W = 792;
  const H = 612;
  const M = 40;
  const text = (s: string, x: number, y: number, size: number, font = reg, color = INK, align: 'l' | 'r' | 'c' = 'l') => {
    const t = safe(font, s);
    const w = font.widthOfTextAtSize(t, size);
    p.drawText(t, { x: align === 'r' ? x - w : align === 'c' ? x - w / 2 : x, y, size, font, color });
  };
  const fit = (s: string, font: PDFFont, size: number, max: number) => {
    let t = safe(font, s);
    while (t.length > 4 && font.widthOfTextAtSize(t, size) > max) t = `${t.slice(0, -2)}…`;
    return t.replace(/…+$/, '…');
  };
  const box = (x: number, y: number, w: number, h: number, fill: string, border: string) => {
    const r = 8;
    p.drawSvgPath(`M ${r} 0 H ${w - r} Q ${w} 0 ${w} ${r} V ${h - r} Q ${w} ${h} ${w - r} ${h} H ${r} Q 0 ${h} 0 ${h - r} V ${r} Q 0 0 ${r} 0 Z`, { x, y: y + h, color: hex(fill), borderColor: hex(border), borderWidth: 0.8 });
  };
  const cs = input.communities;
  const sum = (f: (c: BookCommunity) => number | null) => cs.reduce((t, c) => t + (f(c) ?? 0), 0);
  const any = (f: (c: BookCommunity) => number | null) => cs.some((c) => f(c) != null);
  const date = new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  const approvedOn = input.stamp ? new Date(input.stamp.approvedAt.includes('T') ? input.stamp.approvedAt : `${input.stamp.approvedAt.replace(' ', 'T')}Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }) : '';

  // Header line.
  let y = H - M;
  let after = M + 40;
  if (logo) {
    const h = 13;
    const w = (logo.width / logo.height) * h;
    p.drawImage(logo, { x: M, y: y - 2.5, width: w, height: h });
    after = M + w + 10;
  } else text('Teton', M, y, 12, bold);
  text('Scope of work', after, y, 9.5, reg, MUTED);
  text(`${input.dealName} · prepared ${date}`, W - M, y, 9, reg, MUTED, 'r');
  y -= 10;
  p.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.6, color: LINE });
  y -= 22;
  const plansN = sum((c) => c.plans.length);
  const rooms = sum((c) => c.row.rooms);
  const res = sum((c) => c.row.residents);
  if (k === 0) {
    text('EXECUTIVE SUMMARY', M, y, 8, bold, rgb(0.83, 0.33, 0.2));
    if (input.stamp) drawStamp(p, bold, reg, input.stamp, W - M, y - 22, 8);
    else {
      const t = 'Scope not approved yet';
      const w = bold.widthOfTextAtSize(t, 8.5) + 20;
      box(W - M - w, y - 18, w, 24, '#FFF8EB', '#E5B96A');
      text(t, W - M - w / 2, y - 9, 8.5, bold, hex('#8A5A00'), 'c');
    }
    y -= 22;
    text(fit(`${input.dealName} · scope across ${cs.length} ${cs.length === 1 ? 'community' : 'communities'}`, bold, 19, W - 2 * M - 170), M, y, 19, bold);
    y -= 16;
    text('What we\'ll install, community by community, counted from the tagged floor plans on the pages that follow.', M, y, 9.5, reg, MUTED);
    y -= 14;

    // Five cards.
    const cards: Array<[string, string, string, string, string, string]> = [
      ['Communities', String(cs.length), `${plansN} floor plan${plansN === 1 ? '' : 's'}`, '#F7F5F0', '#E5E1D8', '#6B6458'],
      ['Residents', fmt(res), `in ${fmt(rooms)} resident room${rooms === 1 ? '' : 's'}`, '#F7F5F0', '#E5E1D8', '#6B6458'],
      ['Edge units', any((c) => c.row.edge) ? fmt(sum((c) => c.row.edge)) : '-', 'one in each resident room', '#F4F0FC', '#DDD3F3', '#5B3FA8'],
      ['Sensors', any((c) => c.row.sensors) ? fmt(sum((c) => c.row.sensors)) : '-', any((c) => c.row.sensors) ? `${fmt(sum((c) => c.row.included))} included · ${fmt(sum((c) => c.row.additional))} additional` : 'no resident monitoring', '#EEF4FD', '#CFE0F7', '#1F5FB5'],
      ['Common areas', fmt(sum((c) => c.row.commonAreas)), `${fmt(sum((c) => c.row.commonAreaSensors))} sensors`, '#E9F6F6', '#BFE3E5', '#0E7C86'],
    ];
    const gap = 9;
    const cw = (W - 2 * M - gap * 4) / 5;
    const ch = 62;
    y -= ch;
    cards.forEach(([label, value, sub, fill, border, accent], j) => {
      const x = M + j * (cw + gap);
      box(x, y, cw, ch, fill, border);
      text(label.toUpperCase(), x + 10, y + ch - 15, 6.8, bold, hex(accent));
      text(value, x + 10, y + ch - 38, 19, bold);
      text(fit(sub, reg, 7.4, cw - 18), x + 10, y + 10, 7.4, reg, MUTED);
    });
    y -= 24;
  } else {
    text('EXECUTIVE SUMMARY (CONTINUED)', M, y, 8, bold, rgb(0.83, 0.33, 0.2));
    y -= 24;
  }

  // One row per community: its name and care settings, then the counts and the scope.
  const cols = [M, 226, 278, 336, 396, 452, 522, 590, W - M];
  const head = ['Community', 'Plans', 'Rooms', 'Residents', 'Edge units', 'Sensors', 'Common areas', 'E-Call devices', 'Scope'];
  head.forEach((h, j) => text(h.toUpperCase(), cols[j], y, 6.6, bold, MUTED, j === 0 ? 'l' : j === 8 ? 'r' : 'r'));
  y -= 6;
  p.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.7, color: INK });
  const from = k === 0 ? 0 : FIRST_ROWS + (k - 1) * MORE_ROWS;
  const to = Math.min(cs.length, k === 0 ? FIRST_ROWS : from + MORE_ROWS);
  const careName = new Map(input.careCols.map((c) => [c.key, c.name]));
  for (let i = from; i < to; i++) {
    const c = cs[i];
    const r = c.row;
    y -= 16;
    text(fit(`${i + 1} · ${c.name}`, bold, 9, cols[1] - M - 40), M, y, 9, bold);
    const care = input.careCols.filter((col) => (r.care[col.key] ?? 0) > 0).map((col, j) => (j ? (careName.get(col.key) ?? col.label).toLowerCase() : careName.get(col.key) ?? col.label));
    if (care.length) text(fit(care.join(' + '), reg, 7.4, cols[1] - M - 40), M, y - 10, 7.4, reg, MUTED);
    const my = y - 4;
    text(String(c.plans.length), cols[1], my, 9, reg, INK, 'r');
    text(fmt(r.rooms), cols[2], my, 9, reg, INK, 'r');
    text(fmt(r.residents), cols[3], my, 9, reg, INK, 'r');
    text(fmt(r.edge), cols[4], my, 9, reg, INK, 'r');
    text(fmt(r.sensors), cols[5], my, 9, reg, INK, 'r');
    text(fmt(r.commonAreas), cols[6], my, 9, reg, INK, 'r');
    text(fmt(r.devices), cols[7], my, 9, reg, INK, 'r');
    // The scope: a pill, green when approved.
    const label = input.stamp ? fit(`Approved ${approvedOn} · ${input.stamp.approvedBy}`, bold, 7.2, W - M - cols[7] - 24) : 'Awaiting approval';
    const lw = bold.widthOfTextAtSize(label, 7.2) + 12;
    const px = W - M - lw;
    p.drawSvgPath(`M 6 0 H ${lw - 6} Q ${lw} 0 ${lw} 6 V 7 Q ${lw} 13 ${lw - 6} 13 H 6 Q 0 13 0 7 V 6 Q 0 0 6 0 Z`, { x: px, y: my + 10, color: input.stamp ? hex('#E8F4EC') : hex('#FBF0D9') });
    text(label, px + 6, my, 7.2, bold, input.stamp ? hex('#1E6B45') : hex('#8A5A00'));
    y -= 14;
    p.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.35, color: LINE });
  }
  if (to === cs.length) {
    y -= 18;
    text('Total', M, y, 9.5, bold);
    text(String(plansN), cols[1], y, 9.5, bold, INK, 'r');
    text(fmt(rooms), cols[2], y, 9.5, bold, INK, 'r');
    text(fmt(res), cols[3], y, 9.5, bold, INK, 'r');
    text(any((c) => c.row.edge) ? fmt(sum((c) => c.row.edge)) : '-', cols[4], y, 9.5, bold, INK, 'r');
    text(any((c) => c.row.sensors) ? fmt(sum((c) => c.row.sensors)) : '-', cols[5], y, 9.5, bold, INK, 'r');
    text(fmt(sum((c) => c.row.commonAreas)), cols[6], y, 9.5, bold, INK, 'r');
    text(any((c) => c.row.devices) ? fmt(sum((c) => c.row.devices)) : '-', cols[7], y, 9.5, bold, INK, 'r');
  } else text(`Continued on the next page (${cs.length - to} more)`, M, y - 16, 8, reg, MUTED);

  // Footer.
  text(`${input.dealName} · Scope of work`, M, 18, 7.5, reg, MUTED);
  text(`Page ${k + 1} of ${pages}`, W - M, 18, 7.5, reg, MUTED, 'r');
}
