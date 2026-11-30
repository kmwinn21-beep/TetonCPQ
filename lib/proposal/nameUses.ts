/**
 * Where each price book item's names appear in a proposal: by its display name (tables, line items, quotes) or its
 * card name (unit price cards). Shown in the price book's Proposal tab, with a preview of each.
 */
import { SKU } from '@/lib/pricing/catalog';

export interface NameUse {
  where: string;
  kind: 'card' | 'row';
  /** What the proposal adds after the name, for the preview. */
  suffix?: string;
  /** Before it ("Plus …"). */
  prefix?: string;
}

const card = (where: string): NameUse => ({ where, kind: 'card' });
const row = (where: string, suffix?: string, prefix?: string): NameUse => ({ where, kind: 'row', ...(suffix ? { suffix } : {}), ...(prefix ? { prefix } : {}) });

const USES: Record<string, NameUse[]> = {
  [SKU.platform]: [row('One-pager (budgetary quote)', ', per bed')],
  [SKU.ecallBle]: [row('One-pager (budgetary quote)', ', per room')],
  [SKU.ecallInovonics]: [row('One-pager (budgetary quote)', ', per room')],
  [SKU.install]: [card('Post-Pilot Overview · unit price card'), row('Post-Pilot Overview · cost table'), row('Pilot page · pilot costs'), row('One-pager (budgetary quote)', ', per bed')],
  [SKU.sensor]: [card('Post-Pilot Overview · unit price card'), row('Post-Pilot Overview · cost table'), row('Pilot page · pilot costs'), row('Executive summary · unit costs'), row('One-pager (budgetary quote)')],
  [SKU.commonAreaSetup]: [row('Post-Pilot Overview · cost table'), row('Pilot page · pilot costs'), row('One-pager (budgetary quote)')],
  [SKU.ecallBleButton]: [card('Post-Pilot Overview · unit price card (E-Call only)'), row('Post-Pilot Overview · cost table'), row('Executive summary · unit costs'), row('One-pager (budgetary quote)')],
  [SKU.ecallInoPullcord]: [card('Post-Pilot Overview · unit price card (E-Call only)'), row('Post-Pilot Overview · cost table'), row('Executive summary · unit costs'), row('One-pager (budgetary quote)')],
  [SKU.capexBase]: [card('Post-Pilot Overview · unit price card'), row('Post-Pilot Overview · cost table'), row('One-pager (budgetary quote)', ', per room')],
  [SKU.capexBaseBle]: [card('Post-Pilot Overview · unit price card'), row('Post-Pilot Overview · cost table'), row('One-pager (budgetary quote)', ', per room')],
  [SKU.capexBaseInovonics]: [card('Post-Pilot Overview · unit price card'), row('Post-Pilot Overview · cost table'), row('One-pager (budgetary quote)', ', per room')],
  [SKU.capexSensor]: [card('Post-Pilot Overview · unit price card'), row('Post-Pilot Overview · cost table'), row('Executive summary · unit costs'), row('One-pager (budgetary quote)')],
  [SKU.capexSoftware]: [card('Post-Pilot Overview · unit price card'), row('Post-Pilot Overview · cost table'), row('One-pager (budgetary quote)', ', per bed', 'Plus ')],
  [SKU.capexSoftwareUpfront]: [card('Post-Pilot Overview · unit price card'), row('Post-Pilot Overview · cost table'), row('One-pager (budgetary quote)', ', upfront, per bed')],
  [SKU.capexEcallInstallBle]: [card('Post-Pilot Overview · unit price card'), row('Post-Pilot Overview · cost table'), row('One-pager (budgetary quote)', ', per bed')],
  [SKU.capexEcallInstallInovonics]: [card('Post-Pilot Overview · unit price card'), row('Post-Pilot Overview · cost table'), row('One-pager (budgetary quote)', ', per bed')],
  [SKU.capexEcallTakeover]: [card('Post-Pilot Overview · unit price card'), row('Post-Pilot Overview · cost table')],
  [SKU.capexEcallSoftware]: [card('Post-Pilot Overview · unit price card'), row('Post-Pilot Overview · cost table'), row('One-pager (budgetary quote)', ', per bed', 'Plus ')],
  [SKU.capexEcallSoftwareUpfront]: [card('Post-Pilot Overview · unit price card'), row('Post-Pilot Overview · cost table'), row('One-pager (budgetary quote)', ', upfront, per bed')],
  [SKU.capexEcallDevice]: [card('Post-Pilot Overview · unit price card'), row('Post-Pilot Overview · cost table'), row('Executive summary · unit costs'), row('One-pager (budgetary quote)')],
  [SKU.capexBleRenewal]: [row('Post-Pilot Overview · cost table')],
  [SKU.capexInovonicsRenewal]: [row('Post-Pilot Overview · cost table')],
};

/** Items added in the price book appear as rows wherever the deal prices them. */
const GENERIC: NameUse[] = [row('Post-Pilot Overview · cost table'), row('One-pager (budgetary quote)')];

export const nameUses = (sku: string, generic: boolean): NameUse[] => USES[sku] ?? (generic ? GENERIC : []);
