import { intlLocale, type Locale } from "./config";

export type PluralForms = { one: string; few?: string; many?: string; other: string };

/** Replace {placeholders} in a message. */
export function fmt(template: string, vars: Record<string, string | number> = {}): string {
  return template.replace(/\{(\w+)\}/g, (_, key) => (key in vars ? String(vars[key]) : `{${key}}`));
}

/** Pick the plural form for `n` using the language's CLDR rules and substitute {n}. */
export function plural(locale: Locale, n: number, forms: PluralForms): string {
  const rule = new Intl.PluralRules(intlLocale[locale]).select(n) as keyof PluralForms;
  const template = forms[rule] ?? forms.other;
  return fmt(template, { n });
}

const CURRENCY_SYMBOLS: Record<string, string> = {
  GEL: "₾", USD: "$", EUR: "€", GBP: "£", RUB: "₽", TRY: "₺", AMD: "֏", AZN: "₼", UAH: "₴", KZT: "₸",
  AED: "AED", ILS: "₪", PLN: "zł", CHF: "CHF",
};
const PREFIX_IN_EN = new Set(["USD", "EUR", "GBP", "ILS"]);
const GROUP: Record<Locale, string> = { ka: "\u00a0", en: ",", ru: "\u00a0" };
const DECIMAL: Record<Locale, string> = { ka: ",", en: ".", ru: "," };

/** Deterministic number formatting (identical on server and in every browser,
 *  unlike Intl whose ICU data differs between Node and browsers). */
export function formatAmount(locale: Locale, value: number, decimals = 0): string {
  const negative = value < 0;
  const fixed = Math.abs(value).toFixed(decimals);
  const [int, frac] = fixed.split(".");
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, GROUP[locale]);
  return `${negative ? "-" : ""}${grouped}${frac ? DECIMAL[locale] + frac : ""}`;
}

export function formatMoney(locale: Locale, amount: string | number | null | undefined, currency: string): string {
  if (amount === null || amount === undefined || amount === "") return "";
  const value = typeof amount === "string" ? Number(amount) : amount;
  if (Number.isNaN(value)) return "";
  const number = formatAmount(locale, value, Number.isInteger(value) ? 0 : 2);
  const symbol = CURRENCY_SYMBOLS[currency] ?? currency;
  if (locale === "en" && PREFIX_IN_EN.has(currency)) return `${symbol}${number}`;
  return `${number}\u00a0${symbol}`;
}

export function formatNumber(locale: Locale, value: number, options?: Intl.NumberFormatOptions): string {
  return new Intl.NumberFormat(intlLocale[locale], options).format(value);
}

export function formatDate(
  locale: Locale,
  value: string | Date,
  options: Intl.DateTimeFormatOptions = { day: "numeric", month: "long", year: "numeric" },
  timeZone?: string,
): string {
  const date = typeof value === "string" ? parseDateish(value) : value;
  return new Intl.DateTimeFormat(intlLocale[locale], { ...options, ...(timeZone ? { timeZone } : {}) }).format(date);
}

/** "2026-11-14" is parsed as a local calendar date (not UTC midnight). */
export function parseDateish(value: string): Date {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [y, m, d] = value.split("-").map(Number);
    return new Date(y, m - 1, d, 12);
  }
  return new Date(value);
}

export function formatTime(locale: Locale, value: string | Date, timeZone?: string): string {
  const date = typeof value === "string" ? new Date(value) : value;
  return new Intl.DateTimeFormat(intlLocale[locale], {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    ...(timeZone ? { timeZone } : {}),
  }).format(date);
}

const DURATION = {
  ka: { h: "სთ", m: "წთ" },
  en: { h: "h", m: "min" },
  ru: { h: "ч", m: "мин" },
} as const;

export function formatDuration(locale: Locale, minutes: number): string {
  const units = DURATION[locale];
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} ${units.m}`;
  if (m === 0) return `${h} ${units.h}`;
  return `${h} ${units.h} ${m} ${units.m}`;
}

export function weekdayNames(locale: Locale, style: "long" | "short" | "narrow" = "long"): string[] {
  // 2024-01-01 was a Monday; return Monday-first names.
  const fmtr = new Intl.DateTimeFormat(intlLocale[locale], { weekday: style });
  return Array.from({ length: 7 }, (_, i) => fmtr.format(new Date(2024, 0, 1 + i, 12)));
}

export function monthName(locale: Locale, year: number, month: number): string {
  return new Intl.DateTimeFormat(intlLocale[locale], { month: "long", year: "numeric" }).format(new Date(year, month, 1, 12));
}

/* Deterministic calendar names (identical on server and client). */
export const MONTHS: Record<Locale, string[]> = {
  ka: ["იანვარი", "თებერვალი", "მარტი", "აპრილი", "მაისი", "ივნისი", "ივლისი", "აგვისტო", "სექტემბერი", "ოქტომბერი", "ნოემბერი", "დეკემბერი"],
  en: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
  ru: ["Январь", "Февраль", "Март", "Апрель", "Май", "Июнь", "Июль", "Август", "Сентябрь", "Октябрь", "Ноябрь", "Декабрь"],
};
const MONTHS_GENITIVE_RU = ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"];
export const WEEKDAYS_SHORT: Record<Locale, string[]> = {
  ka: ["ორშ", "სამ", "ოთხ", "ხუთ", "პარ", "შაბ", "კვი"],
  en: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"],
  ru: ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"],
};
export const WEEKDAYS_LONG: Record<Locale, string[]> = {
  ka: ["ორშაბათი", "სამშაბათი", "ოთხშაბათი", "ხუთშაბათი", "პარასკევი", "შაბათი", "კვირა"],
  en: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"],
  ru: ["понедельник", "вторник", "среда", "четверг", "пятница", "суббота", "воскресенье"],
};

/** "Friday, 14 November" style label for an ISO calendar date (YYYY-MM-DD). */
export function longDate(locale: Locale, iso: string, withYear = false): string {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  const weekday = (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7;
  const wd = WEEKDAYS_LONG[locale][weekday];
  const year = withYear ? ` ${y}` : "";
  if (locale === "en") return `${wd}, ${d} ${MONTHS.en[m - 1]}${year}`;
  if (locale === "ru") return `${wd}, ${d} ${MONTHS_GENITIVE_RU[m - 1]}${year}`;
  return `${wd}, ${d} ${MONTHS.ka[m - 1]}${year}`;
}

/** Price label with a "from" qualifier placed the way each language expects. */
export function fromPrice(locale: Locale, price: string, from: string): string {
  return locale === "ka" ? `${price}-${from}` : `${from} ${price}`;
}
