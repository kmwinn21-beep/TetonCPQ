import { describe, expect, it } from 'vitest';
import { priceBook } from '@/lib/pricing/catalog';
import { defaultDraft, newCommunity, type QuoteDraft } from './draft';
import { applyLive, liveChanges, versionChanges } from './liveFields';

const base = (): QuoteDraft => {
  const d = defaultDraft('Acme Senior Living', priceBook(), new Date(Date.UTC(2026, 10, 1)));
  return { ...d, communities: [{ ...newCommunity(0), id: 'c1', name: 'Site A', alBeds: 100 }] };
};

describe('live fields', () => {
  it('keeps names, wording, timeline and ROI assumptions out of the Save version list', () => {
    const v = base();
    const d = structuredClone(v);
    d.customerName = 'Acme Living';
    d.communities[0].name = 'Site A North';
    d.communities[0].occupancy = 0.9;
    d.client.avgRent = v.client.avgRent + 500;
    d.schedule.rampMonths = v.schedule.rampMonths + 2;
    d.implementation.desiredGoLive = '2027-05-01';
    expect(versionChanges(v, d)).toEqual([]);
    expect(liveChanges(v, d).map((c) => c.label)).toEqual(expect.arrayContaining(['Customer name', 'Avg rent', 'Time to full ROI (months)', 'Desired go-live', 'Site A North: Name', 'Site A North: Occupancy']));
  });

  it('keeps prices, quantities, the pilot and new communities in it', () => {
    const v = base();
    const d = structuredClone(v);
    d.commercial.platformRate = v.commercial.platformRate - 5;
    d.communities[0].alBeds = 120;
    d.schedule.pilotLengthMonths = v.schedule.pilotLengthMonths + 1;
    d.communities.push({ ...newCommunity(1), id: 'c2', name: 'Site B', alBeds: 40 });
    d.customerName = 'Renamed';
    const labels = versionChanges(v, d).map((c) => c.label);
    expect(labels).toEqual(expect.arrayContaining(['Platform rate / bed / mo', 'Site A: AL beds', 'Pilot length (months)', 'Added Site B']));
    expect(labels).not.toContain('Customer name');
    expect(liveChanges(v, d).map((c) => c.label)).toEqual(['Customer name']);
  });

  it('applies live fields without touching the offer', () => {
    const v = base();
    const d = structuredClone(v);
    d.commercial.platformRate = 1;
    d.customerName = 'New name';
    const out = applyLive(v, d);
    expect(out.customerName).toBe('New name');
    expect(out.commercial.platformRate).toBe(v.commercial.platformRate);
  });
});
