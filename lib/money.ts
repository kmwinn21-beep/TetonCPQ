/**
 * One money formatter for every market. A deal's figures are written in its market's currency and format:
 * "$1,450", "£1,450", "1 450 kr", "1.450 €", "CHF 1’450". The format is data (Settings → Markets); this module only
 * applies it, so it's pure and works on the server, in the browser and in PDFs alike.
 */

export interface MoneyFormat {
  /** Market code: US, UK, NO… */
  code: string;
  /** ISO currency: USD, GBP, NOK… */
  currency: string;
  /** The symbol with any space it needs: "$", "£", "CHF ", " kr" (no-break spaces). */
  symbol: string;
  /** Symbol after the number ("1 450 kr") rather than before ("$1,450"). */
  after: boolean;
  /** Thousands separator: ",", ".", a no-break space, "’". */
  group: string;
  /** Decimal mark: "." or ",". */
  decimal: string;
  /** Decimal places the currency has (0 for ISK): amounts asked for in cents round to these. */
  minor: 0 | 2;
  /** Prices with decimals round to this step when shown (0.05 for Swiss rappen); unset: no rounding. */
  round?: number;
}

const NB = ' ';

export const US_MONEY: MoneyFormat = { code: 'US', currency: 'USD', symbol: '$', after: false, group: ',', decimal: '.', minor: 2 };

/** The thousands / decimal choices the format drawer offers, by key. */
export const SEPARATORS = {
  'comma-dot': { group: ',', decimal: '.', example: '1,450.50' },
  'dot-comma': { group: '.', decimal: ',', example: '1.450,50' },
  'space-comma': { group: NB, decimal: ',', example: '1 450,50' },
  'apos-dot': { group: '’', decimal: '.', example: '1’450.50' },
} as const;
export type SeparatorKey = keyof typeof SEPARATORS;

/** The rounding steps the format drawer offers (or none). */
export const ROUND_STEPS = [0.05, 0.1, 0.5];

/** How a symbol is stored: "kr" after → " kr"; "CHF" before → "CHF "; "$" before → "$" (no-break spaces). */
export function symbolWithSpacing(text: string, after: boolean): string {
  const t = text.replace(/[\s\u00a0]/g, '');
  if (after) return `\u00a0${t}`;
  return /[A-Za-z]$/.test(t) ? `${t}\u00a0` : t;
}

export function separatorKey(f: Pick<MoneyFormat, 'group' | 'decimal'>): SeparatorKey {
  const hit = (Object.keys(SEPARATORS) as SeparatorKey[]).find((k) => SEPARATORS[k].group === f.group && SEPARATORS[k].decimal === f.decimal);
  return hit ?? 'comma-dot';
}

const cache = new Map<string, Intl.NumberFormat>();
function nf(min: number, max: number): Intl.NumberFormat {
  const k = `${min}:${max}`;
  let f = cache.get(k);
  if (!f) cache.set(k, (f = new Intl.NumberFormat('en-US', { minimumFractionDigits: min, maximumFractionDigits: max })));
  return f;
}

/** A plain number in the market's separators (no symbol, no sign): 1450.5 → "1 450,5". */
export function moneyNumber(f: MoneyFormat, n: number, minDigits = 0, maxDigits = minDigits): string {
  const s = nf(Math.min(minDigits, f.minor === 0 ? 0 : 20), f.minor === 0 ? 0 : Math.max(minDigits, maxDigits)).format(Math.abs(n));
  if (f.group === ',' && f.decimal === '.') return s;
  return s.replace(/[,.]/g, (c) => (c === ',' ? f.group : f.decimal));
}

/** Put the market's symbol (and a minus sign) around a number already written in its format. */
export function withSymbol(f: MoneyFormat, body: string, negative = false): string {
  return `${negative ? '−' : ''}${f.after ? `${body}${f.symbol}` : `${f.symbol}${body}`}`;
}

export interface MoneyOpts {
  /**
   * Decimal places: false/undefined → whole units; true → always 2; 'auto' → 2 only when there are cents;
   * 'upto' → up to 2, no trailing zero (12.5).
   */
  cents?: boolean | 'auto' | 'upto';
  /** $1.23M for a million and up, $45K from ten thousand. */
  compact?: boolean;
}

/** A money amount in the market's format. Null / NaN → "—". */
export function formatMoney(f: MoneyFormat, n: number | null | undefined, opts: MoneyOpts = {}): string {
  if (n == null || !Number.isFinite(n)) return '—';
  const neg = n < 0;
  let a = Math.abs(n);
  if (f.round && f.round > 0 && f.round < 1) a = Math.round(a / f.round) * f.round;
  if (opts.compact && a >= 1_000_000) return withSymbol(f, `${moneyNumber({ ...f, minor: 2 }, a / 1_000_000, 2)}M`, neg);
  if (opts.compact && a >= 10_000) return withSymbol(f, `${moneyNumber(f, a / 1_000, 0)}K`, neg);
  const c = opts.cents;
  const hasCents = Math.round(a * 100) % 100 !== 0;
  const [min, max] = c === true ? [2, 2] : c === 'auto' ? (hasCents ? [2, 2] : [0, 0]) : c === 'upto' ? [0, 2] : [0, 0];
  const body = moneyNumber(f, a, min, max);
  // "−$0" reads oddly: a value that rounds to zero has no sign.
  return withSymbol(f, body, neg && /[1-9]/.test(body));
}

/**
 * Short axis / chip labels: $1.2M, $450K, $950 (digits after the point for millions; K from a thousand).
 * `kDigits` gives thousands a decimal ($521.7K).
 */
export function formatMoneyShort(f: MoneyFormat, n: number, mDigits = 1, kDigits = 0, kFrom = 1_000): string {
  const neg = n < 0;
  const a = Math.abs(n);
  if (a >= 1e6) return withSymbol(f, `${moneyNumber({ ...f, minor: 2 }, a / 1e6, mDigits)}M`, neg);
  if (a >= kFrom) return withSymbol(f, `${moneyNumber({ ...f, minor: 2 }, a / 1e3, kDigits)}K`, neg);
  return withSymbol(f, moneyNumber(f, Math.round(a)), neg && Math.round(a) > 0);
}

/** "$" / "£" / "kr" / "€" / "CHF": the symbol on its own, for input prefixes and "per $1" wording. */
export const symbolOnly = (f: MoneyFormat) => f.symbol.replace(/[\s ]/g, '');

/** "$1" / "£1" / "1 kr": for "return per $1 invested". */
export const oneUnit = (f: MoneyFormat) => withSymbol(f, '1');

/** A format from a markets table row (or the seed list), with the US as the fallback for anything missing. */
export function moneyFormatOf(r: { code: string; currency: string; symbol: string; after?: boolean; group?: string | null; decimal?: string | null; minor?: number | null; round?: number | null }): MoneyFormat {
  return {
    ...(r.round != null && r.round > 0 ? { round: r.round } : {}),
    code: r.code,
    currency: r.currency,
    symbol: r.symbol,
    after: !!r.after,
    group: r.group ?? ',',
    decimal: r.decimal ?? '.',
    minor: r.minor === 0 ? 0 : 2,
  };
}

/** Formats an amount in the deal's money format; also carries the format and a few helpers. */
export interface Money {
  (n: number | null | undefined, opts?: MoneyOpts): string;
  fmt: MoneyFormat;
  /** $1.2M / $450K / $950. */
  short: (n: number, mDigits?: number, kDigits?: number, kFrom?: number) => string;
  /** A number in the format's separators, no symbol. */
  num: (n: number, minDigits?: number, maxDigits?: number) => string;
  /** The symbol around an already-written number. */
  wrap: (body: string, negative?: boolean) => string;
  /** "$", "£", "kr": for input prefixes. */
  symbol: string;
  /** "$1", "1 kr": for "per $1 invested". */
  one: string;
  /**
   * An amount input's prefix / suffix: "$" before the number, or "kr" after it (joined to any unit suffix:
   * "kr/bed").
   */
  affix: (suffix?: string) => { prefix?: string; suffix?: string };
}

/** A Money for a format (components get one from useMoney()). */
export function moneyOf(f: MoneyFormat): Money {
  const m = ((n: number | null | undefined, opts?: MoneyOpts) => formatMoney(f, n, opts)) as Money;
  m.fmt = f;
  m.short = (n, mDigits, kDigits, kFrom) => formatMoneyShort(f, n, mDigits, kDigits, kFrom);
  m.num = (n, min, max) => moneyNumber(f, n, min, max);
  m.wrap = (body, negative) => withSymbol(f, body, negative);
  m.symbol = symbolOnly(f);
  m.one = oneUnit(f);
  m.affix = (suffix) => (f.after ? { suffix: `${m.symbol}${suffix ?? ''}` } : { prefix: m.symbol, suffix });
  return m;
}


/** US dollars: for places with no deal (templates, the price book). */
export const USD: Money = moneyOf(US_MONEY);
