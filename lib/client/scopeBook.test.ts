import { afterEach, describe, expect, it, vi } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { scopeBookPdf, type BookCommunity } from './scopeBook';

const products = { il: { monitoring: true, ecall: false }, al: { monitoring: true, ecall: false }, mc: { monitoring: true, ecall: false }, snf: { monitoring: true, ecall: false } };

/** A made-up floor plan: a blank PDF with `pages` pages. */
async function planPdf(pages: number) {
  const d = await PDFDocument.create();
  for (let k = 0; k < pages; k++) d.addPage([800, 500]).drawRectangle({ x: 20, y: 20, width: 760, height: 460, borderWidth: 2 });
  return d.save();
}

function community(name: string, planIds: number[], care: Record<string, number>): BookCommunity {
  return {
    name,
    plans: planIds.map((id) => ({ id, name: `Floor ${id}.pdf`, mime: 'application/pdf', url: `/plans/${id}` })),
    types: [{ id: `t${name}`, name: 'Studio', care: 'al', rooms: 10, marks: planIds.map((plan, k) => ({ id: `m${plan}`, plan, page: 1, x: 0.1 + k * 0.1, y: 0.5 })) } as never],
    products: products as never,
    areas: [],
    devices: null,
    allowancePct: 0.03,
    row: { rooms: 10, residents: 12, edge: 10, sensors: 13, included: 12, additional: 1, commonAreas: 2, commonAreaSensors: 3, devices: null, care },
  };
}

afterEach(() => vi.unstubAllGlobals());

describe('combined scope document', () => {
  it('leads with a landscape executive summary, then each community’s plans and its summary page', async () => {
    const files: Record<string, Uint8Array> = { '/plans/1': await planPdf(2), '/plans/2': await planPdf(1), '/plans/3': await planPdf(1) };
    vi.stubGlobal('fetch', async (url: string) => ({ ok: true, arrayBuffer: async () => files[url].slice().buffer }));
    const blob = await scopeBookPdf({
      dealName: 'Sample SL',
      communities: [community('Oak Park', [1, 2], { al: 10 }), community('Riverside', [3], { mc: 10 })],
      careCols: [{ key: 'al', label: 'AL', name: 'Assisted living' }, { key: 'mc', label: 'MC', name: 'Memory care' }],
      stamp: { approvedAt: '2026-11-28 15:00:00', approvedBy: 'Sam Rivera' },
    });
    const doc = await PDFDocument.load(await blob.arrayBuffer());
    // 1 executive summary + Oak Park (summary, then 2 + 1 plan pages) + Riverside (summary, then 1 plan page).
    expect(doc.getPageCount()).toBe(7);
    const [w, h] = [doc.getPage(0).getWidth(), doc.getPage(0).getHeight()];
    expect(w).toBeGreaterThan(h);
    // Each community's summary page (letter, portrait) comes before its plans.
    expect([doc.getPage(1).getWidth(), doc.getPage(1).getHeight()]).toEqual([612, 792]);
    expect([doc.getPage(5).getWidth(), doc.getPage(5).getHeight()]).toEqual([612, 792]);
    // A plan about letter size prints as uploaded.
    expect(doc.getPage(2).getWidth()).toBe(800);
  });

  it('continues the executive summary on more pages for long deals', async () => {
    vi.stubGlobal('fetch', async () => ({ ok: true, arrayBuffer: async () => (await planPdf(1)).slice().buffer }));
    const many = Array.from({ length: 20 }, (_, k) => community(`C${k}`, [k + 1], { al: 10 }));
    const doc = await PDFDocument.load(await (await scopeBookPdf({ dealName: 'Big SL', communities: many, careCols: [{ key: 'al', label: 'AL', name: 'Assisted living' }], stamp: null })).arrayBuffer());
    // 2 summary pages (12 + 8 rows), then 20 × (summary + 1 plan page).
    expect(doc.getPageCount()).toBe(42);
    expect(doc.getPage(1).getWidth()).toBe(792);
  });

  it('works before approval and with no rooms tagged', async () => {
    vi.stubGlobal('fetch', async () => ({ ok: true, arrayBuffer: async () => (await planPdf(1)).slice().buffer }));
    const c = community('Maple Grove', [9], {});
    const blob = await scopeBookPdf({ dealName: 'Sample SL', communities: [{ ...c, types: [] }], careCols: [], stamp: null });
    expect((await PDFDocument.load(await blob.arrayBuffer())).getPageCount()).toBe(3);
  });
});
