/**
 * E-Call devices by type: worn by a resident (pendant / wearable) and mounted on a wall (pull-cord / wall button).
 * Each type is its own price book item per system; proposal tables that show "each device type" name and price them
 * from those items.
 */
import { SKU } from '@/lib/pricing/catalog';
import type { CapexResult } from '@/lib/pricing/capex';

export type DeviceKind = 'wear' | 'wall';
export const DEVICE_KINDS: readonly DeviceKind[] = ['wear', 'wall'];

/** Each device type's price book item, by system. */
export const DEVICE_SKUS = {
  ble: { wear: SKU.ecallBleWearable, wall: SKU.ecallBleButton },
  inovonics: { wear: SKU.ecallInoPendant, wall: SKU.ecallInoPullcord },
} as const;
export const deviceSkus = (ecall: string | null | undefined) => DEVICE_SKUS[ecall === 'inovonics' ? 'inovonics' : 'ble'];

/** The purchase's additional devices by type (wall-mounted includes common areas): count, unit price range, total. */
export function capexDeviceRows(capex: Pick<CapexResult, 'communities'>): Array<{ t: DeviceKind; qty: number; min: number; max: number; total: number }> {
  return DEVICE_KINDS.map((t) => {
    const ss = capex.communities.map((c) => c.ecallDeviceSplit).filter((x): x is NonNullable<typeof x> => !!x && x[t] > 0);
    const per = ss.map((x) => (t === 'wear' ? x.wearPrice : x.wallPrice));
    return { t, qty: ss.reduce((s, x) => s + x[t], 0), min: per.length ? Math.min(...per) : 0, max: per.length ? Math.max(...per) : 0, total: ss.reduce((s, x) => s + x[t] * (t === 'wear' ? x.wearPrice : x.wallPrice), 0) };
  }).filter((r) => r.qty > 0);
}
