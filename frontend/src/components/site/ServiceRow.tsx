import { ArrowUpRight } from "lucide-react";
import Link from "next/link";

import type { Locale } from "@/i18n/config";
import { formatDuration } from "@/i18n/format";
import type { SiteMessages } from "@/i18n/messages/types";
import type { PublicService } from "@/lib/types";

import SmartImage from "../ui/SmartImage";
import { priceText } from "./primitives";

export default function ServiceRow({
  service,
  locale,
  m,
  currency,
  bookingEnabled,
}: {
  service: PublicService;
  locale: Locale;
  m: SiteMessages;
  currency: string;
  bookingEnabled: boolean;
}) {
  const price = priceText(service, locale, currency, m);
  const bookLink = bookingEnabled && service.bookable ? `/${locale}/book?service=${service.id}` : null;
  return (
    <li className="group grid grid-cols-[64px_1fr] gap-4 border-b border-line py-5 transition-[padding] duration-500 md:grid-cols-[104px_1fr_auto] md:items-center md:gap-8 md:py-7 md:hover:pl-3">
      <Link href={`/${locale}/services/${service.slug}`} className="block aspect-[4/5] w-16 self-start overflow-hidden bg-surface md:w-[104px] md:self-auto" tabIndex={-1} aria-hidden>
        {service.image && (
          <SmartImage asset={service.image} alt="" sizes="(min-width: 768px) 104px, 64px" className="img-cover grayscale-[40%] transition-[transform,filter] duration-700 group-hover:scale-105 group-hover:grayscale-0" />
        )}
      </Link>
      <div className="min-w-0">
        <Link href={`/${locale}/services/${service.slug}`} className="font-display text-[1.3rem] leading-snug transition-colors group-hover:text-accent md:text-[2rem] md:leading-tight">
          {service.name}
        </Link>
        {service.offer_badge && (
          <span className="ml-2.5 inline-block translate-y-[-0.2em] rounded-full border border-accent/60 px-2 py-0.5 align-middle text-[0.6rem] font-semibold tracking-[0.14em] text-accent md:ml-3">
            {service.offer_badge}
          </span>
        )}
        {service.short_description && (
          <p className="mt-1.5 line-clamp-2 max-w-2xl text-[0.88rem] leading-relaxed text-muted md:mt-2 md:line-clamp-none md:text-[0.95rem]">{service.short_description}</p>
        )}
        {/* Phones: duration, price and Book on one line. */}
        <div className="mt-3 flex items-center justify-between gap-3 md:hidden">
          <span className="flex min-w-0 items-baseline gap-2.5 text-[0.8rem]">
            <span className="shrink-0 text-muted">{formatDuration(locale, service.duration_minutes)}</span>
            <span className="truncate tabular-nums">
              {price.original && <s className="mr-1.5 text-faint">{price.original}</s>}
              <span className="gold-text font-display text-[1.2rem]">{price.current || m.common.priceOnRequest}</span>
            </span>
          </span>
          {bookLink && (
            <Link href={bookLink} className="pill-outline inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-4 text-[0.62rem] font-semibold uppercase tracking-[0.16em] uppercase-latin">
              {m.services.book}
              <ArrowUpRight className="size-3.5" aria-hidden />
            </Link>
          )}
        </div>
      </div>
      <div className="hidden items-center justify-end gap-8 md:flex">
        <div className="text-right">
          <p className="gold-text font-display text-[1.7rem] leading-none tabular-nums">
            {price.original && <s className="mr-2 text-faint">{price.original}</s>}
            {price.current || <span className="text-muted">{m.common.priceOnRequest}</span>}
          </p>
          <p className="mt-2 text-[0.72rem] uppercase tracking-[0.16em] text-muted">{formatDuration(locale, service.duration_minutes)}</p>
        </div>
        {bookLink && (
          <Link href={bookLink} className="pill-outline inline-flex h-11 items-center gap-2 rounded-full px-5 text-[0.68rem] font-semibold uppercase tracking-[0.18em] uppercase-latin">
            {m.services.book}
            <ArrowUpRight className="size-4" aria-hidden />
          </Link>
        )}
      </div>
    </li>
  );
}
