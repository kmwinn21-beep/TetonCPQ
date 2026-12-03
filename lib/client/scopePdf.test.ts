import { afterEach, describe, expect, it, vi } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { fitsLetter, inkOf, scopePdf } from './scopePdf';

async function plan(w: number, h: number) {
  const d = await PDFDocument.create();
  d.addPage([w, h]).drawRectangle({ x: 20, y: 20, width: w - 40, height: h - 40, borderWidth: 2 });
  return d.save();
}

const args = { url: '/plan', mime: 'application/pdf', planId: 1, planName: 'Floor 1', communityName: 'Oak Park', types: [], allowancePct: 0.03 };

async function sizes(bytes: Uint8Array, paper?: 'letter' | 'original') {
  vi.stubGlobal('fetch', async () => ({ ok: true, arrayBuffer: async () => bytes.slice().buffer }));
  const doc = await PDFDocument.load(await (await scopePdf({ ...args, paper })).arrayBuffer());
  return doc.getPages().map((p) => [Math.round(p.getWidth()), Math.round(p.getHeight())]);
}

afterEach(() => vi.unstubAllGlobals());

describe('scope PDF paper', () => {
  it('fits a large sheet on letter: landscape for wide plans, portrait for tall ones; the summary stays portrait letter', async () => {
    expect(await sizes(await plan(2592, 1788))).toEqual([[792, 612], [612, 792]]);
    expect(await sizes(await plan(1788, 2592))).toEqual([[612, 792], [612, 792]]);
  });

  it('leaves a letter-sized plan as uploaded (legend band on top), and keeps a large sheet at its own size when asked', async () => {
    const [[w, h]] = await sizes(await plan(612, 792));
    expect(w).toBe(612);
    expect(h).toBeGreaterThan(792);
    const [[bw, bh]] = await sizes(await plan(2592, 1788), 'original');
    expect(bw).toBe(2592);
    expect(bh).toBeGreaterThan(1788);
  });

  it('knows letter-sized pages either way round', () => {
    expect(fitsLetter(612, 792)).toBe(true);
    expect(fitsLetter(792, 612)).toBe(true);
    expect(fitsLetter(842, 595)).toBe(false);
    expect(fitsLetter(2592, 1788)).toBe(false);
  });

  it('finds the ink on a drawn page, ignoring stray specks', () => {
    const w = 100;
    const h = 50;
    const d = new Uint8ClampedArray(w * h * 4).fill(255);
    const dot = (x: number, y: number) => d.set([0, 0, 0, 255], (y * w + x) * 4);
    for (let x = 20; x < 60; x++) for (let y = 10; y < 30; y++) if (x === 20 || x === 59 || y === 10 || y === 29) dot(x, y);
    dot(95, 45); // a speck
    expect(inkOf(d, w, h)).toEqual({ x0: 0.2, y0: 0.2, x1: 0.6, y1: 0.6 });
    expect(inkOf(new Uint8ClampedArray(w * h * 4).fill(255), w, h)).toBeNull();
  });
});
