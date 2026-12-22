import type { Lang } from './lang';

/** Some browsers ship without Galician data; Spanish writes numbers in the same way, English does not. */
const LOCALES: Record<Lang, string[]> = { gl: ['gl-ES', 'es-ES'], es: ['es-ES'], en: ['en-GB'] };

/** For the same reason Galician dates are written here and not by Intl. */
const GALICIAN_MONTHS = [
  ...['xaneiro', 'febreiro', 'marzo', 'abril', 'maio', 'xuño'],
  ...['xullo', 'agosto', 'setembro', 'outubro', 'novembro', 'decembro'],
];

const NBSP = '\u00a0';

/** Locale-aware numbers, units and partial ISO dates. Units are never separated from their number. */
export function formatters(lang: Lang) {
  const locale = LOCALES[lang];
  const cache = new Map<number, Intl.NumberFormat>();
  const num = (value: number, digits = 0) => {
    let format = cache.get(digits);
    if (!format) {
      format = new Intl.NumberFormat(locale, {
        maximumFractionDigits: digits,
        minimumFractionDigits: digits,
        useGrouping: 'always',
      });
      cache.set(digits, format);
    }
    const text = format.format(value);
    // Differences that round to nothing must not read "-0,00".
    return /[1-9]/.test(text) ? text : text.replace(/^-/, '');
  };
  const unit = (value: number, digits: number, symbol: string) => `${num(value, digits)}${NBSP}${symbol}`;

  const m2 = (value: number) => unit(value, 0, 'm²');
  const ha = (value: number) => {
    const hectares = value / 10_000;
    return unit(hectares, hectares < 1 ? 4 : 2, 'ha');
  };
  const distance = (metres: number) => {
    if (metres >= 10_000) return unit(metres / 1000, 1, 'km');
    if (metres >= 1000) return unit(metres / 1000, 2, 'km');
    return unit(metres, metres < 10 ? 1 : 0, 'm');
  };
  /** No space before the sign, unlike the other units. */
  /** Without the word. Small urban plots are a few hundredths. */
  const ferrados = (value: number) => num(value, value < 1 ? 2 : value < 100 ? 1 : 0);
  const degrees = (value: number) => `${num(value)}°`;
  const percent = (fraction: number, digits = 0) => unit(fraction * 100, digits, '%');
  /** Share of a plot: tiny but real values are not rounded down to zero. */
  const share = (fraction: number) =>
    fraction > 0 && fraction < 0.01 ? `<${NBSP}${unit(1, 0, '%')}` : percent(fraction);

  /** Accepts YYYY, YYYY-MM, YYYY-MM-DD, full timestamps and periods such as "2009/2010". */
  const date = (iso: string): string => {
    const period = /^(\d{4})\/(\d{4})$/.exec(iso);
    if (period) return `${period[1]}–${period[2]}`;
    const parts = /^(\d{4})(?:-(\d{2}))?(?:-(\d{2}))?/.exec(iso);
    if (!parts) return iso;
    const [, year, month, day] = parts;
    if (!month) return year;
    if (lang === 'gl') {
      const name = GALICIAN_MONTHS[Number(month) - 1];
      return `${day ? `${Number(day)} de ` : ''}${name} de ${year}`;
    }
    const at = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day ?? 1)));
    return new Intl.DateTimeFormat(locale, {
      year: 'numeric',
      month: 'long',
      day: day ? 'numeric' : undefined,
      timeZone: 'UTC',
    }).format(at);
  };

  /** Day of a query, in the shortest unambiguous form. */
  const day = (iso: string) => {
    const [y, m, d] = iso.slice(0, 10).split('-');
    return `${d}/${m}/${y}`;
  };

  return { num, unit, m2, ha, ferrados, distance, degrees, percent, share, date, day };
}

export type Formatters = ReturnType<typeof formatters>;
