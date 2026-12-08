/**
 * Settings → Types: the lists the whole team picks from. Each list has built-in options (here, in code) and options
 * added in Settings or saved from a deal (type_options). A stored row for a built-in overrides its name, order, meta
 * or active state; built-ins marked `locked` can't be retired. Retired options leave the pickers but stay on the
 * deals that already use them. Client-safe (no server imports).
 */

export type ListKey = 'departments' | 'roiTypes' | 'careSettings' | 'areaKinds' | 'roles' | 'geographies' | 'stakeholderTypes' | 'archiveReasons' | 'personas';

export const COLORS = {
  coral: ['#C9502F', '#FDECE7'],
  green: ['#2E8F5A', '#E6F5EC'],
  lavender: ['#5B52C9', '#EEECFD'],
  slate: ['#4A5563', '#ECEEF1'],
  blue: ['#2F74C0', '#E8F2FD'],
  amber: ['#A9751A', '#FDF3DF'],
  pink: ['#B83E78', '#FBE9F2'],
  teal: ['#0E8A8A', '#E2F5F4'],
} as const;
export type ColorKey = keyof typeof COLORS;
export const COLOR_KEYS = Object.keys(COLORS) as ColorKey[];

/** Icons a department can use (the business case's impact chips draw them). */
export const DEPT_ICONS = ['dollar', 'trend', 'cross', 'gear', 'home', 'building', 'carer', 'people', 'chart', 'star', 'shield', 'heart', 'clock', 'key', 'leaf', 'bolt', 'phone', 'pill', 'flag'] as const;
export type DeptIcon = (typeof DEPT_ICONS)[number];

export const ARCHIVE_COUNTS = ['won', 'lost', 'no_decision', 'not_counted'] as const;
export type ArchiveCount = (typeof ARCHIVE_COUNTS)[number];
export const ARCHIVE_COUNT_LABEL: Record<ArchiveCount, string> = { won: 'Won', lost: 'Lost', no_decision: 'No decision', not_counted: 'Not counted' };

export interface OptionMeta {
  color?: ColorKey;
  icon?: DeptIcon;
  description?: string;
  /** Departments: where the option can be picked. */
  shownIn?: { assumptions: boolean; businessCase: boolean };
  /** Archive reasons: what it counts as for win/loss reporting. */
  countsAs?: ArchiveCount;
  /** Common area kinds: floor plan marker text. */
  abbr?: string;
  /** Common area kinds: pendants when an area of this kind is added. */
  pendants?: number;
  /** Customer roles: added to new deals. */
  defaultOn?: boolean;
  /** Customer roles: default hours by implementation stage id. */
  hours?: Record<string, number>;
  /** Geographies: the price book market (currency) it uses. */
  market?: string;
}

export interface TypeOption {
  key: string;
  name: string;
  builtin: boolean;
  /** Built-ins the app depends on: can be renamed but not retired. */
  locked?: boolean;
  active: boolean;
  position: number;
  meta: OptionMeta;
  addedBy?: string | null;
  addedAt?: string | null;
}

export type FieldKind = 'color' | 'icon' | 'description' | 'shownIn' | 'countsAs' | 'abbr' | 'pendants' | 'defaultOn' | 'hours' | 'market';

export interface ListDef {
  key: ListKey;
  title: string;
  /** One option's noun: "department". */
  noun: string;
  group: 'ROI' | 'Scope' | 'Implementation' | 'Deal' | 'Proposal';
  description: string;
  fields: FieldKind[];
  builtins: Array<Omit<TypeOption, 'builtin' | 'active' | 'position'> & { active?: boolean }>;
  /** Names can't be renamed (only meta and order): e.g. care settings drive pricing words everywhere. */
  fixedNames?: boolean;
}

const dept = (key: string, name: string, color: ColorKey, icon: DeptIcon, assumptions: boolean, businessCase: boolean, description = '') => ({
  key,
  name,
  meta: { color, icon, description, shownIn: { assumptions, businessCase } },
});

export const LISTS: ListDef[] = [
  {
    key: 'departments',
    title: 'Departments',
    noun: 'department',
    group: 'ROI',
    description: 'Who a benefit touches. Used by Departments impacted on each ROI component (ROI Setup) and by the impact chips in the business case (“What the program returns”).',
    fields: ['color', 'icon', 'description', 'shownIn'],
    builtins: [
      dept('revenue', 'Revenue', 'green', 'dollar', true, true),
      dept('sales', 'Sales', 'coral', 'trend', true, true),
      dept('clinical', 'Clinical', 'blue', 'cross', true, true),
      dept('operations', 'Operations', 'amber', 'gear', true, true),
      dept('staffing', 'Staffing', 'teal', 'people', true, true),
      dept('corporate', 'Corporate', 'slate', 'building', true, true),
      dept('finance', 'Finance', 'green', 'chart', true, true),
      dept('residents', 'Residents', 'lavender', 'home', false, true),
      dept('care', 'Care Staff', 'pink', 'carer', false, true),
    ],
  },
  {
    key: 'roiTypes',
    title: 'ROI types',
    noun: 'ROI type',
    group: 'ROI',
    description: 'What kind of return a benefit is. One per ROI component in ROI Setup; the Measuring success page groups the return by it.',
    fields: ['color', 'description'],
    builtins: [
      { key: 'cost-savings', name: 'Cost Savings', meta: { color: 'green', description: 'Costs that go down in the budget' } },
      { key: 'cost-avoidance', name: 'Cost Avoidance', meta: { color: 'teal', description: 'Costs that would have happened and don’t' } },
      { key: 'revenue-growth', name: 'Revenue Growth', meta: { color: 'lavender', description: 'New or recovered revenue' } },
      { key: 'risk-mitigation', name: 'Risk Mitigation', meta: { color: 'amber', description: 'Lower chance of a costly event' } },
    ],
  },
  {
    key: 'careSettings',
    title: 'Care settings',
    noun: 'care setting',
    group: 'Scope',
    description: 'The care setting of each room type (room type names stay free text). The four standard ones set pricing; custom ones count as assisted living beds.',
    fields: ['description'],
    fixedNames: true,
    builtins: [
      { key: 'il', name: 'Independent living', locked: true, meta: {} },
      { key: 'al', name: 'Assisted living', locked: true, meta: {} },
      { key: 'mc', name: 'Memory care', locked: true, meta: {} },
      { key: 'snf', name: 'Skilled nursing', locked: true, meta: {} },
    ],
  },
  {
    key: 'areaKinds',
    title: 'Common area kinds',
    noun: 'kind',
    group: 'Scope',
    description: 'The kind a rep picks for a common area, and its marker on the floor plans.',
    fields: ['abbr', 'pendants'],
    builtins: [
      { key: 'bathroom', name: 'Bathroom', meta: { abbr: 'BTH', pendants: 1 } },
      { key: 'activity', name: 'Activity', meta: { abbr: 'ACT', pendants: 1 } },
      { key: 'dining', name: 'Dining', meta: { abbr: 'DIN', pendants: 1 } },
      { key: 'hallway', name: 'Hallway', meta: { abbr: 'HAL', pendants: 1 } },
      { key: 'lobby', name: 'Lobby', meta: { abbr: 'LOB', pendants: 1 } },
      { key: 'other', name: 'Other', locked: true, meta: { abbr: 'OTH', pendants: 1 } },
    ],
  },
  {
    key: 'roles',
    title: 'Customer roles',
    noun: 'role',
    group: 'Implementation',
    description: 'The customer’s roles on Implementation → resource allocation, with the description and hours per stage each starts with. Roles marked “Default” are added to new deals and by a deal’s Default roles button.',
    fields: ['description', 'defaultOn', 'hours'],
    builtins: ['Executive Director', 'Clinical Leadership', 'Operations Leadership', 'Director of Nursing', 'IT', 'Facilities Director', 'Corporate Leadership'].map((name) => ({
      key: slug(name),
      name,
      meta: { defaultOn: false, hours: {} },
    })),
  },
  {
    key: 'geographies',
    title: 'Geographies',
    noun: 'geography',
    group: 'Deal',
    description: 'Where the operator is, on Deal details. Each can point at a price book market.',
    fields: ['market'],
    builtins: [
      { key: 'UK', name: 'UK', meta: { market: 'UK' } },
      { key: 'US', name: 'US', meta: { market: 'US' } },
      { key: 'CH', name: 'CH', meta: { market: 'CH' } },
      { key: 'DK', name: 'DK', meta: { market: 'DK' } },
      { key: 'Other', name: 'Other', locked: true, meta: {} },
    ],
  },
  {
    key: 'stakeholderTypes',
    title: 'Stakeholder types',
    noun: 'stakeholder type',
    group: 'Deal',
    description: 'What each of the customer’s people is to the deal, on Deal details (a person can be more than one). The order here is the order of importance: people are listed by their most important type. Signor is who signs the agreement.',
    fields: ['color'],
    builtins: [
      { key: 'signor', name: 'Signor', locked: true, meta: { color: 'slate' } },
      { key: 'decision-maker', name: 'Decision Maker', meta: { color: 'lavender' } },
      { key: 'influencer', name: 'Influencer', meta: { color: 'blue' } },
      { key: 'champion', name: 'Champion', meta: { color: 'green' } },
      { key: 'user', name: 'User', meta: { color: 'amber' } },
    ],
  },
  {
    key: 'archiveReasons',
    title: 'Archive reasons',
    noun: 'reason',
    group: 'Deal',
    description: 'Picked when a deal is archived. “Counts as” groups them for win/loss reporting.',
    fields: ['countsAs'],
    builtins: [
      { key: 'won', name: 'Won', meta: { countsAs: 'won' } },
      { key: 'lost', name: 'Lost', meta: { countsAs: 'lost' } },
      { key: 'no_decision', name: 'No decision', meta: { countsAs: 'no_decision' } },
      { key: 'duplicate', name: 'Duplicate / test', meta: { countsAs: 'not_counted' } },
      { key: 'other', name: 'Other', locked: true, meta: { countsAs: 'not_counted' } },
    ],
  },
  {
    key: 'personas',
    title: 'Template personas',
    noun: 'persona',
    group: 'Proposal',
    description: 'Who a proposal template is written for.',
    fields: [],
    builtins: ['CFO', 'Clinical leader', 'Capital partner', 'Operations / ED'].map((name) => ({ key: slug(name), name, meta: {} })),
  },
];

export const LIST_KEYS = LISTS.map((l) => l.key);
export const listDef = (k: string): ListDef | undefined => LISTS.find((l) => l.key === k);
export const GROUP_ORDER: ListDef['group'][] = ['ROI', 'Scope', 'Implementation', 'Deal', 'Proposal'];

export function slug(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'x';
}

export const MAX_NAME = 40;
export const cleanName = (s: unknown): string => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_NAME);

/** How long an option's description can be: customer roles get a paragraph (what the role does), the rest a line. */
export const descMax = (list: ListKey) => (list === 'roles' ? 600 : 120);

/** Keeps stored meta to what the list uses, well-formed. */
export function cleanMeta(list: ListDef, raw: unknown): OptionMeta {
  const m = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const out: OptionMeta = {};
  for (const f of list.fields) {
    switch (f) {
      case 'color':
        if (typeof m.color === 'string' && m.color in COLORS) out.color = m.color as ColorKey;
        break;
      case 'icon':
        if (typeof m.icon === 'string' && (DEPT_ICONS as readonly string[]).includes(m.icon)) out.icon = m.icon as DeptIcon;
        break;
      case 'description': {
        const d = String(m.description ?? '').replace(/\s+/g, ' ').trim().slice(0, descMax(list.key));
        if (d) out.description = d;
        break;
      }
      case 'shownIn': {
        const s = (m.shownIn && typeof m.shownIn === 'object' ? m.shownIn : null) as { assumptions?: unknown; businessCase?: unknown } | null;
        if (s) out.shownIn = { assumptions: !!s.assumptions, businessCase: !!s.businessCase };
        break;
      }
      case 'countsAs':
        if ((ARCHIVE_COUNTS as readonly unknown[]).includes(m.countsAs)) out.countsAs = m.countsAs as ArchiveCount;
        break;
      case 'abbr': {
        const a = String(m.abbr ?? '').replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 3);
        if (a) out.abbr = a;
        break;
      }
      case 'pendants':
        if (m.pendants != null && Number.isFinite(Number(m.pendants))) out.pendants = Math.min(20, Math.max(0, Math.round(Number(m.pendants))));
        break;
      case 'defaultOn':
        if (m.defaultOn != null) out.defaultOn = !!m.defaultOn;
        break;
      case 'hours': {
        if (m.hours && typeof m.hours === 'object' && !Array.isArray(m.hours)) {
          const h: Record<string, number> = {};
          for (const [k, v] of Object.entries(m.hours as Record<string, unknown>).slice(0, 20)) {
            const n = Math.round(Number(v) * 2) / 2;
            if (/^[a-z][a-z0-9-]{0,40}$/.test(k) && Number.isFinite(n) && n > 0) h[k] = Math.min(n, 999);
          }
          out.hours = h;
        }
        break;
      }
      case 'market':
        if (typeof m.market === 'string' && /^[A-Z]{2,3}$/.test(m.market)) out.market = m.market;
        break;
    }
  }
  return out;
}

/** A stored row (an override of a built-in, or an added option). */
export interface StoredOption {
  key: string;
  name: string;
  position: number;
  active: boolean;
  meta: unknown;
  addedBy?: string | null;
  addedAt?: string | null;
}

/** A list as the app sees it: built-ins (with any overrides), then added options, in order. */
export function resolveList(list: ListDef, rows: StoredOption[]): TypeOption[] {
  const byKey = new Map(rows.map((r) => [r.key, r]));
  const out: TypeOption[] = list.builtins.map((b, i) => {
    const r = byKey.get(b.key);
    const meta = { ...b.meta, ...(r ? cleanMeta(list, r.meta) : {}) };
    return {
      key: b.key,
      name: r && !list.fixedNames ? cleanName(r.name) || b.name : b.name,
      builtin: true,
      ...(b.locked ? { locked: true } : {}),
      active: b.locked ? true : r ? r.active : b.active ?? true,
      position: r ? r.position : i,
      meta,
    };
  });
  for (const r of rows) {
    if (list.builtins.some((b) => b.key === r.key)) continue;
    out.push({ key: r.key, name: cleanName(r.name), builtin: false, active: r.active, position: r.position, meta: cleanMeta(list, r.meta), addedBy: r.addedBy ?? null, addedAt: r.addedAt ?? null });
  }
  return out.sort((a, b) => a.position - b.position || Number(b.builtin) - Number(a.builtin) || a.name.localeCompare(b.name));
}

export type TypesSnapshot = Record<ListKey, TypeOption[]>;

/** Every list with only its built-ins (before the stored lists load, and in tests). */
export function defaultTypes(): TypesSnapshot {
  return Object.fromEntries(LISTS.map((l) => [l.key, resolveList(l, [])])) as TypesSnapshot;
}

/** Active options of a list, in order. */
export const activeOf = (t: TypesSnapshot, k: ListKey) => t[k].filter((o) => o.active);
/** The option with this name (ignoring case), active or not. */
export const byName = (opts: TypeOption[], name: string) => {
  const n = cleanName(name).toLowerCase();
  return n ? opts.find((o) => o.name.toLowerCase() === n) ?? null : null;
};
export const byKey = (opts: TypeOption[], key: string) => opts.find((o) => o.key === key) ?? null;

/** A key for a new added option: a slug of its name, made unique in the list. */
export function newKey(opts: Array<{ key: string }>, name: string): string {
  const base = `c-${slug(name)}`.slice(0, 40);
  let k = base;
  for (let i = 2; opts.some((o) => o.key === k); i++) k = `${base}-${i}`;
  return k;
}
