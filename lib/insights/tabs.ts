/** The Insights page's tabs. */
export const TABS = [
  { key: 'pricing', label: 'Pricing' },
  { key: 'pilots', label: 'Pilots' },
  { key: 'cycle', label: 'Sales cycle' },
  { key: 'team', label: 'Team activity' },
] as const;
export type TabKey = (typeof TABS)[number]['key'];
