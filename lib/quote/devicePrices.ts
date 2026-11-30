/** E-Call device prices on a deal (copied from the price book): one each, new or replacement. */
export interface DevicePrices {
  /** Bluetooth: wearable and wall button. */
  bleWearable: number;
  bleButton: number;
  /** Inovonics: pendant and pull-cord station. */
  inoPendant: number;
  inoPullcord: number;
}
export const DEFAULT_DEVICE_PRICES: DevicePrices = { bleWearable: 75, bleButton: 75, inoPendant: 150, inoPullcord: 150 };

/** The deal's price for each kind of device on its system: worn, and wall-mounted. */
export function devicePricesOf(k: { ecall: string; ecallDevices?: Partial<DevicePrices> | null }): { wear: number; wall: number } {
  const d = { ...DEFAULT_DEVICE_PRICES, ...(k.ecallDevices ?? {}) };
  return k.ecall === 'inovonics' ? { wear: d.inoPendant, wall: d.inoPullcord } : { wear: d.bleWearable, wall: d.bleButton };
}
