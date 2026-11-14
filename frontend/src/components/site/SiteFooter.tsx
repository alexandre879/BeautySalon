import { ArrowUpRight } from "lucide-react";
import Link from "next/link";

import type { Locale } from "@/i18n/config";
import { weekdayNames } from "@/i18n/format";
import type { SiteMessages } from "@/i18n/messages/types";
import { cn } from "@/lib/cn";
import { isExternal, localizeHref, mapsHref, telHref, whatsappHref } from "@/lib/links";
import type { Site } from "@/lib/types";

import SmartImage from "../ui/SmartImage";
import LanguageSwitcher from "./LanguageSwitcher";
import { FacebookIcon, InstagramIcon, TelegramIcon, TiktokIcon, WhatsappIcon } from "./SocialIcons";

export function groupHours(site: Site, locale: Locale) {
  const names = weekdayNames(locale, "short");
  const groups: { label: string; value: string | null }[] = [];
  let i = 0;
  const value = (d: number) => {
    const h = site.hours[d];
    return h && !h.is_closed && h.opens_at && h.closes_at ? `${h.opens_at} – ${h.closes_at}` : null;
  };
  while (i < 7) {
    let j = i;
    while (j + 1 < 7 && value(j + 1) === value(i)) j++;
    groups.push({ label: i === j ? names[i] : `${names[i]} – ${names[j]}`, value: value(i) });
    i = j + 1;
  }
  return groups;
}

export function SocialLinks({ site, className = "" }: { site: Site; className?: string }) {
  const items = [
    { href: site.contact.instagram, label: "Instagram", Icon: InstagramIcon },
    { href: site.contact.facebook, label: "Facebook", Icon: FacebookIcon },
    { href: site.contact.tiktok, label: "TikTok", Icon: TiktokIcon },
    { href: site.contact.telegram, label: "Telegram", Icon: TelegramIcon },
    { href: site.contact.whatsapp ? whatsappHref(site.contact.whatsapp) : "", label: "WhatsApp", Icon: WhatsappIcon },
  ].filter((i) => i.href);
  if (!items.length) return null;
  return (
    <ul className={cn("flex items-center gap-2.5", className)}>
      {items.map(({ href, label, Icon }) => (
        <li key={label}>
          <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={label}
            className="flex size-11 items-center justify-center rounded-full border border-accent/35 text-accent transition-all duration-500 hover:bg-accent hover:text-on-primary"
          >
            <Icon className="size-[18px]" />
          </a>
        </li>
      ))}
    </ul>
  );
}

const colTitle = "mb-6 text-[0.66rem] font-semibold uppercase tracking-[0.28em] text-accent";

export default function SiteFooter({ site, m, locale }: { site: Site; m: SiteMessages; locale: Locale }) {
  const year = new Date().getFullYear();
  const platform = process.env.NEXT_PUBLIC_PLATFORM_NAME || "Salon Studio";
  const footerLinks = site.navigation.footer.length
    ? site.navigation.footer.map((n) => ({ label: n.label, href: localizeHref(n.link, locale), external: n.new_tab || isExternal(n.link) }))
    : [
        { label: m.nav.services, href: `/${locale}/services`, external: false },
        ...(site.has.specialists ? [{ label: m.nav.specialists, href: `/${locale}/specialists`, external: false }] : []),
        ...(site.has.gallery ? [{ label: m.nav.gallery, href: `/${locale}/gallery`, external: false }] : []),
        ...(site.has.offers ? [{ label: m.nav.offers, href: `/${locale}/offers`, external: false }] : []),
        { label: m.nav.contact, href: `/${locale}/contact`, external: false },
      ];
  const address = [site.contact.address, site.contact.city].filter(Boolean).join(", ");

  return (
    <footer className="relative overflow-hidden border-t border-line bg-[color-mix(in_oklab,var(--brand-bg)_88%,#000)]">
      <span aria-hidden className="pointer-events-none absolute left-1/2 top-0 h-px w-[min(1100px,90vw)] -translate-x-1/2 bg-gradient-to-r from-transparent via-accent/70 to-transparent" />
      <span aria-hidden className="pointer-events-none absolute -top-48 left-1/2 size-[640px] -translate-x-1/2 rounded-full bg-accent opacity-[0.07] blur-[120px]" />

      <div className="relative mx-auto max-w-[1400px] px-5 md:px-10">
        {/* Closing call to action */}
        {site.booking.enabled && (
          <div className="flex flex-col items-start justify-between gap-10 border-b border-line py-20 md:flex-row md:items-center md:py-28">
            <div className="max-w-3xl">
              <p className={colTitle}>{site.brand.name}</p>
              <p className="font-display text-display-lg text-balance">
                {site.brand.tagline || m.common.bookAppointment}
              </p>
            </div>
            <Link
              href={`/${locale}/book`}
              className="pill-primary group inline-flex h-[56px] shrink-0 items-center gap-3 rounded-full px-8 text-[0.74rem] font-semibold uppercase tracking-[0.18em] uppercase-latin"
            >
              {m.common.bookAppointment}
              <ArrowUpRight className="size-4 transition-transform duration-500 group-hover:rotate-45" aria-hidden />
            </Link>
          </div>
        )}

        <div className="grid gap-14 py-16 md:grid-cols-2 lg:grid-cols-[1.3fr_1fr_1fr_1fr] lg:gap-10">
          <div>
            {site.brand.logo_light || site.brand.logo ? (
              <SmartImage asset={(site.brand.logo_light || site.brand.logo)!} alt={site.brand.name} sizes="240px" placeholder={false} className="h-11 w-auto" />
            ) : (
              <p className="keep-case font-display text-[2.2rem] leading-none tracking-[0.04em]">{site.brand.name}</p>
            )}
            {site.brand.short_description && <p className="mt-6 max-w-sm text-[0.95rem] leading-relaxed text-muted">{site.brand.short_description}</p>}
            <SocialLinks site={site} className="mt-8" />
          </div>

          <nav aria-label={m.footer.explore}>
            <h2 className={colTitle}>{m.footer.explore}</h2>
            <ul className="space-y-3">
              {footerLinks.map((l) => (
                <li key={l.href + l.label}>
                  <Link href={l.href} target={l.external ? "_blank" : undefined} className="group inline-flex items-center gap-2 font-display text-[1.35rem] leading-none transition-colors hover:text-accent">
                    {l.label}
                    <ArrowUpRight className="size-4 -translate-x-1 opacity-0 transition-all duration-500 group-hover:translate-x-0 group-hover:opacity-100" aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          <div>
            <h2 className={colTitle}>{m.footer.visit}</h2>
            {address && (
              <a
                href={mapsHref(site.contact.latitude, site.contact.longitude, site.contact.google_maps_url, address)}
                target="_blank"
                rel="noopener noreferrer"
                className="block leading-relaxed transition-colors hover:text-accent"
              >
                {address}
              </a>
            )}
            <div className="mt-5 space-y-1.5 text-[0.95rem] text-muted">
              {site.contact.phone && <a href={telHref(site.contact.phone)} className="block transition-colors hover:text-accent">{site.contact.phone}</a>}
              {site.contact.email && <a href={`mailto:${site.contact.email}`} className="block break-all transition-colors hover:text-accent">{site.contact.email}</a>}
            </div>
          </div>

          <div>
            <h2 className={colTitle}>{m.footer.hours}</h2>
            <dl className="space-y-2.5 text-[0.92rem]">
              {groupHours(site, locale).map((g) => (
                <div key={g.label} className="flex items-baseline gap-3">
                  <dt className="text-muted">{g.label}</dt>
                  <span aria-hidden className="flex-1 border-b border-dotted border-line" />
                  <dd className="tabular-nums">{g.value ?? m.footer.closed}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>

        <div className="flex flex-col gap-6 border-t border-line py-8 text-[0.75rem] text-faint md:flex-row md:items-center md:justify-between">
          <div className="space-y-1">
            <p>© {year} {site.brand.name}. {m.footer.rights}</p>
            {site.tenant.is_demo && <p role="note">{m.common.demoNotice}</p>}
          </div>
          <LanguageSwitcher languages={site.languages} current={locale} label={m.nav.language} variant="inline" />
          <p>{m.footer.poweredBy} {platform}</p>
        </div>
      </div>

      {/* Giant outlined wordmark bleeding off the bottom edge */}
      <p
        aria-hidden
        className="keep-case outline-text font-display pointer-events-none select-none overflow-hidden whitespace-nowrap pb-6 text-center leading-[1.1] opacity-50"
        // Sized from the name length so the whole wordmark spans the page width without clipping.
        style={{ fontSize: `min(19rem, ${Math.min(17, 200 / Math.max(site.brand.name.length, 1)).toFixed(2)}vw)` }}
      >
        {site.brand.name}
      </p>
    </footer>
  );
}
