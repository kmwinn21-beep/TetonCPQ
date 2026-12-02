'use client';

/**
 * The combined scope document: every community's scoped floor plans in one PDF. It leads with an executive summary
 * (landscape: totals, one row per community, rooms by care setting as a donut, and the contents with page numbers),
 * then each community in turn: its plans exactly as the single-plan download draws them, then its summary page
 * (covering all its plans). The contents' page numbers are filled in once every page is laid out.
 */
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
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

const CARE_COLOR: Record<string, string> = { al: '#3F7FD8', mc: '#8C6BD9', snf: '#E0904A', il: '#2BA36B' };
const EXTRA = ['#0E7C86', '#D9579B', '#9AA3AE', '#B7791F'];
const careColor = (key: string, k: number) => CARE_COLOR[key] ?? EXTRA[k % EXTRA.length];

export async function scopeBookPdf(input: ScopeBookInput, onProgress?: (text: string) => void): Promise<Blob> {
  const out = await PDFDocument.create();
  const bold = await out.embedFont(StandardFonts.HelveticaBold);
  const reg = await out.embedFont(StandardFonts.Helvetica);
  // Page 1 first (drawn at the end, when the contents' page numbers are known).
  const cover = out.addPage([792, 612]);
  const toc: Array<{ community: number; label: string; page: number; first: boolean }> = [];
  for (const [ci, c] of input.communities.entries()) {
    const planNames = Object.fromEntries(c.plans.map((p) => [p.id, p.name.replace(/\.[a-z0-9]+$/i, '')]));
    let first = true;
    for (const p of c.plans) {
      onProgress?.(`${c.name}: ${planNames[p.id]}…`);
      const start = out.getPageCount() + 1;
      await appendPlanPages(out, bold, reg, { url: p.url, mime: p.mime, planId: p.id, planName: planNames[p.id], communityName: c.name, types: c.types, allowancePct: c.allowancePct, products: c.products, areas: c.areas, devices: c.devices, stamp: input.stamp });
      toc.push({ community: ci, label: planNames[p.id], page: start, first });
      first = false;
    }
    const start = out.getPageCount() + 1;
    summary(out, bold, reg, { url: '', mime: '', planId: null, planNames, planName: `${c.plans.length} floor plan${c.plans.length === 1 ? '' : 's'}`, communityName: c.name, types: c.types, allowancePct: c.allowancePct, products: c.products, areas: c.areas, devices: c.devices, stamp: input.stamp }, c.types.map((t, k) => ({ t, b: badgeOf(t, k) })));
    toc.push({ community: ci, label: `${c.name} summary`, page: start, first });
  }
  drawCover(cover, bold, reg, input, toc, out.getPageCount());
  const pdf = await out.save();
  return new Blob([pdf.slice().buffer as ArrayBuffer], { type: 'application/pdf' });
}

const fmt = (n: number | null) => (n == null ? '-' : n.toLocaleString('en-US'));

function drawCover(p: PDFPage, bold: PDFFont, reg: PDFFont, input: ScopeBookInput, toc: Array<{ community: number; label: string; page: number; first: boolean }>, pages: number) {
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

  // Header line.
  let y = H - M;
  text('Teton', M, y, 12, bold);
  text('Scope of work', M + 40, y, 9.5, reg, MUTED);
  text(`${input.dealName} · prepared ${date}`, W - M, y, 9, reg, MUTED, 'r');
  y -= 10;
  p.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.6, color: LINE });
  y -= 22;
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
  const plansN = sum((c) => c.plans.length);
  const rooms = sum((c) => c.row.rooms);
  const res = sum((c) => c.row.residents);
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
  cards.forEach(([label, value, sub, fill, border, accent], k) => {
    const x = M + k * (cw + gap);
    box(x, y, cw, ch, fill, border);
    text(label.toUpperCase(), x + 10, y + ch - 15, 6.8, bold, hex(accent));
    text(value, x + 10, y + ch - 38, 19, bold);
    text(fit(sub, reg, 7.4, cw - 18), x + 10, y + 10, 7.4, reg, MUTED);
  });
  y -= 22;

  // One row per community.
  const cols = [M, 250, 318, 380, 444, 510, 588, 668, W - M];
  const head = ['Community', 'Plans', 'Rooms', 'Residents', 'Edge units', 'Sensors', 'Common areas', 'E-Call devices', 'Scope'];
  head.forEach((h, k) => text(h.toUpperCase(), cols[k], y, 6.6, bold, MUTED, k === 0 ? 'l' : k === 8 ? 'r' : 'r'));
  y -= 6;
  p.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.7, color: INK });
  const rowH = cs.length > 8 ? 14 : 18;
  const scopeLabel = input.stamp ? `Approved ${new Date(input.stamp.approvedAt.includes('T') ? input.stamp.approvedAt : `${input.stamp.approvedAt.replace(' ', 'T')}Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })}` : 'Awaiting approval';
  const shown = cs.slice(0, cs.length > 10 ? 9 : 10);
  for (const [k, c] of shown.entries()) {
    y -= rowH - 4;
    const r = c.row;
    text(fit(`${k + 1} · ${c.name}`, bold, 8.6, cols[1] - M - 50), M, y, 8.6, bold);
    text(String(c.plans.length), cols[1], y, 8.6, reg, INK, 'r');
    text(fmt(r.rooms), cols[2], y, 8.6, reg, INK, 'r');
    text(fmt(r.residents), cols[3], y, 8.6, reg, INK, 'r');
    text(fmt(r.edge), cols[4], y, 8.6, reg, INK, 'r');
    text(fmt(r.sensors), cols[5], y, 8.6, reg, INK, 'r');
    text(fmt(r.commonAreas), cols[6], y, 8.6, reg, INK, 'r');
    text(fmt(r.devices), cols[7], y, 8.6, reg, INK, 'r');
    text(scopeLabel, cols[8], y, 7.6, bold, input.stamp ? hex('#1E6B45') : hex('#8A5A00'), 'r');
    y -= 5;
    p.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.35, color: LINE });
  }
  if (shown.length < cs.length) {
    y -= rowH - 4;
    text(`+ ${cs.length - shown.length} more communities (in the contents)`, M, y, 8, reg, MUTED);
    y -= 5;
  }
  y -= rowH - 2;
  text('Total', M, y, 9, bold);
  text(String(plansN), cols[1], y, 9, bold, INK, 'r');
  text(fmt(rooms), cols[2], y, 9, bold, INK, 'r');
  text(fmt(res), cols[3], y, 9, bold, INK, 'r');
  text(any((c) => c.row.edge) ? fmt(sum((c) => c.row.edge)) : '-', cols[4], y, 9, bold, INK, 'r');
  text(any((c) => c.row.sensors) ? fmt(sum((c) => c.row.sensors)) : '-', cols[5], y, 9, bold, INK, 'r');
  text(fmt(sum((c) => c.row.commonAreas)), cols[6], y, 9, bold, INK, 'r');
  text(any((c) => c.row.devices) ? fmt(sum((c) => c.row.devices)) : '-', cols[7], y, 9, bold, INK, 'r');
  y -= 16;

  // Bottom row: rooms by care setting (donut) on the left, the contents on the right.
  const bottom = M + 14;
  const bh = Math.max(110, y - bottom);
  const lw = (W - 2 * M - 14) * 0.52;
  const rx = M + lw + 14;
  const rw = W - M - rx;
  box(M, bottom, lw, bh, '#FFFFFF', '#E5E1D8');
  box(rx, bottom, rw, bh, '#FFFFFF', '#E5E1D8');
  const top = bottom + bh;

  // Donut: rooms by care setting.
  text('ROOMS BY CARE SETTING', M + 12, top - 16, 6.8, bold, MUTED);
  const parts = input.careCols.map((col, k) => ({ ...col, n: cs.reduce((t, c) => t + (c.row.care[col.key] ?? 0), 0), color: careColor(col.key, k) })).filter((x) => x.n > 0);
  const total = parts.reduce((t, x) => t + x.n, 0);
  const R = Math.min(56, (bh - 34) / 2);
  const ir = R * 0.62;
  const cx = M + 16 + R;
  const cy = bottom + (bh - 18) / 2;
  if (total > 0) {
    let a0 = -Math.PI / 2;
    for (const x of parts) {
      const a1 = a0 + (x.n / total) * Math.PI * 2;
      // An annulus slice in SVG coordinates (y down), placed with its origin at the circle's centre.
      const pt = (r: number, a: number) => `${(r * Math.cos(a)).toFixed(2)} ${(r * Math.sin(a)).toFixed(2)}`;
      const large = a1 - a0 > Math.PI ? 1 : 0;
      const full = x.n === total;
      const path = full
        ? `M ${pt(R, 0)} A ${R} ${R} 0 1 1 ${pt(R, Math.PI)} A ${R} ${R} 0 1 1 ${pt(R, 0)} Z M ${pt(ir, 0)} A ${ir} ${ir} 0 1 0 ${pt(ir, Math.PI)} A ${ir} ${ir} 0 1 0 ${pt(ir, 0)} Z`
        : `M ${pt(R, a0)} A ${R} ${R} 0 ${large} 1 ${pt(R, a1)} L ${pt(ir, a1)} A ${ir} ${ir} 0 ${large} 0 ${pt(ir, a0)} Z`;
      p.drawSvgPath(path, { x: cx, y: cy, color: hex(x.color) });
      a0 = a1;
    }
  } else p.drawCircle({ x: cx, y: cy, size: R, borderColor: LINE, borderWidth: R - ir });
  text(fmt(total), cx, cy - 2, 17, bold, INK, 'c');
  text('resident rooms', cx, cy - 13, 6.8, reg, MUTED, 'c');
  // Legend with counts and shares.
  let ly = Math.min(top - 40, cy + (parts.length * 17) / 2 - 4);
  const lx = cx + R + 22;
  const lr = M + lw - 12;
  for (const x of parts) {
    p.drawRectangle({ x: lx, y: ly - 1, width: 7, height: 7, color: hex(x.color) });
    text(fit(x.name, reg, 8.6, lr - lx - 80), lx + 12, ly, 8.6);
    text(`${fmt(x.n)} · ${Math.round((x.n / total) * 100)}%`, lr, ly, 8.6, bold, INK, 'r');
    ly -= 5;
    p.drawLine({ start: { x: lx, y: ly }, end: { x: lr, y: ly }, thickness: 0.35, color: LINE });
    ly -= 12;
  }
  if (!parts.length) text('No rooms tagged yet.', lx, ly, 8.6, reg, MUTED);

  // Contents, with page numbers (two columns when long).
  text('CONTENTS', rx + 12, top - 16, 6.8, bold, MUTED);
  const lines: Array<{ label: string; page: number; bold?: string }> = [{ label: 'Executive summary', page: 1 }];
  for (const t of toc) lines.push(t.first ? { label: ` · ${t.label}`, bold: `${t.community + 1} · ${cs[t.community].name}`, page: t.page } : { label: `    ${t.label}`, page: t.page });
  const avail = bh - 30;
  let step = 13;
  let colsN = 1;
  if (lines.length * step > avail) colsN = 2;
  if (Math.ceil(lines.length / colsN) * step > avail) step = Math.max(8.5, avail / Math.ceil(lines.length / colsN));
  const perCol = Math.max(1, Math.floor(avail / step));
  const colW = (rw - 24 - (colsN - 1) * 12) / colsN;
  const fs = step < 11 ? 7 : 8.2;
  lines.slice(0, perCol * colsN).forEach((l, k) => {
    const col = Math.floor(k / perCol);
    const x0 = rx + 12 + col * (colW + 12);
    const yy = top - 32 - (k % perCol) * step;
    let x = x0;
    if (l.bold) {
      const b = fit(l.bold, bold, fs, colW * 0.6);
      text(b, x, yy, fs, bold);
      x += bold.widthOfTextAtSize(b, fs);
    }
    text(fit(l.label, reg, fs, x0 + colW - x - 18), x, yy, fs);
    text(String(l.page), x0 + colW, yy, fs, reg, MUTED, 'r');
  });
  if (lines.length > perCol * colsN) text(`+ ${lines.length - perCol * colsN} more`, rx + rw - 12, bottom + 6, 7, reg, MUTED, 'r');

  // Footer.
  text(`${input.dealName} · Scope of work`, M, 18, 7.5, reg, MUTED);
  text(`Page 1 of ${pages}`, W - M, 18, 7.5, reg, MUTED, 'r');
}
