import { describe, expect, it } from 'vitest';
import { defaultDraft, allProducts, newCommunity, type QuoteDraft } from '@/lib/quote/draft';
import { priceBook } from './catalog';
import { computeCapex, grossBaseRows } from './capex';
import { buildPriceLines, lineTotal } from './lines';
import { communityRates, toModelInputs } from '@/lib/quote/toModelInputs';
import { annualForCase } from '@/lib/model/annual';

const deal = (): QuoteDraft => {
  const d = defaultDraft('Acme Senior Living', priceBook(), new Date('2026-11-19'));
  d.commercial.ecall = 'ble';
  d.commercial.ecallRate = 10;
  d.commercial.ecallPilotRate = 0;
  d.schedule.withPilot = false;
  d.communities = [
    { ...newCommunity(0), id: 'm', name: 'Monitored', alBeds: 100, additionalSensors: 20, ecall: true },
    { ...newCommunity(1), id: 'e', name: 'E-Call only', alBeds: 50, additionalSensors: 10, ecall: true, products: allProducts({ monitoring: false, ecall: true }) },
  ];
  return d;
};

describe('E-Call-only communities (no resident monitoring)', () => {
  it('pay the E-Call rate and the E-Call installation price only', () => {
    const d = deal();
    d.commercial.ecallInstallRate = 25;
    const r = communityRates(d, d.communities[1]);
    // No per-bed fee: E-Call is billed per device (here one per bed, 50 devices × $10).
    expect(r.postPilotFeePerBedMonth).toBe(0);
    expect(r.postPilotInstallPerBed).toBe(25);
    expect(toModelInputs(d).communities[1].extras).toEqual([{ units: 50, rates: expect.objectContaining({ postPilotFeePerBedMonth: 10 }) }]);
    expect(communityRates(d, d.communities[0]).postPilotFeePerBedMonth).toBe(d.commercial.platformRate);
  });

  it('have no subscription or sensor lines, and E-Call installation defaults to $0', () => {
    const d = deal();
    const lines = buildPriceLines(d, toModelInputs(d), priceBook()).filter((l) => l.communityPosition === 1);
    expect(lines.some((l) => l.sku === 'TETON-PLATFORM')).toBe(false);
    expect(lines.some((l) => l.description === 'Additional sensors')).toBe(false);
    expect(lines.filter((l) => l.description === 'E-Call installation').map(lineTotal)).toEqual([0]);
    expect(lines.filter((l) => l.description.startsWith('E-Call (')).map((l) => l.qty * l.unitNet)).toEqual([500]);
  });

  it('add no ROI benefits', () => {
    const d = deal();
    const a = annualForCase(toModelInputs(d), 'target');
    expect(a.communities[1].annualRoi).toBe(0);
    expect(a.communities[0].annualRoi).toBeGreaterThan(0);
  });

  it('buy E-Call on an equipment purchase at the Commercial Overview prices: installation per bed, every device, then E-Call software', () => {
    const c = computeCapex(deal());
    // Bluetooth: $115 a bed for the infrastructure and installation, then $5 a bed a month; no sensors or Teton software.
    expect(c.communities[1]).toMatchObject({ basePackages: 50 * 115, sensors: 0, softwareMonthly: 50 * 5, monitoring: false });
    // Every device is bought: a wearable and a wall button per bed, $75 each.
    expect(c.communities[1]).toMatchObject({ ecallDevices: 100, ecallDeviceCost: 100 * 75 });
    expect(c.communities[1].equipment).toBe(50 * 115 + 100 * 75);
    expect(c.softwareMonthly).toBe(100 * c.pricing.softwareRate + 50 * 5);
    expect(grossBaseRows(c).find((r) => r.key === 'ecallonly')?.total).toBe(50 * 115);
    const d = deal();
    d.commercial.ecall = 'inovonics';
    expect(computeCapex(d).communities[1]).toMatchObject({ basePackages: 50 * 170, softwareMonthly: 50 * 5, ecallDeviceCost: 100 * 150 });
    // An existing Inovonics system: the takeover, $100 a room, instead of the installation.
    d.commercial.capex = { ...d.commercial.capex!, ecallExisting: true };
    const t = computeCapex(d).communities[1];
    expect(t.basePackages).toBe(50 * 100);
    expect(t.parts?.find((x) => !x.monitoring)?.takeover).toEqual({ rooms: 50, perRoom: 100 });
  });
});
