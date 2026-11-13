export const locales = ["ka", "en", "ru"] as const;
export type Locale = (typeof locales)[number];
export const defaultLocale: Locale = (process.env.NEXT_PUBLIC_DEFAULT_LOCALE as Locale) || "ka";
export const LOCALE_COOKIE = "NEXT_LOCALE";

export const localeNames: Record<Locale, string> = { ka: "ქართული", en: "English", ru: "Русский" };
export const localeShort: Record<Locale, string> = { ka: "ქარ", en: "EN", ru: "РУ" };

/** BCP-47 tags used with Intl for dates, numbers and currencies. */
export const intlLocale: Record<Locale, string> = { ka: "ka-GE", en: "en-GB", ru: "ru-RU" };
export const ogLocale: Record<Locale, string> = { ka: "ka_GE", en: "en_US", ru: "ru_RU" };

export function isLocale(value: unknown): value is Locale {
  return typeof value === "string" && (locales as readonly string[]).includes(value);
}
