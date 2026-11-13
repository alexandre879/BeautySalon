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
  return (
    <li className="group grid grid-cols-[auto_1fr] gap-5 border-b border-line py-6 transition-[padding] duration-500 md:grid-cols-[104px_1fr_auto] md:items-center md:gap-8 md:py-7 md:hover:pl-3">
      <Link href={`/${locale}/services/${service.slug}`} className="block aspect-[4/5] w-20 overflow-hidden bg-surface md:w-[104px]" tabIndex={-1} aria-hidden>
        {service.image && (
          <SmartImage asset={service.image} alt="" sizes="96px" className="img-cover grayscale-[40%] transition-[transform,filter] duration-700 group-hover:scale-105 group-hover:grayscale-0" />
        )}
      </Link>
      <div className="min-w-0">
        <Link href={`/${locale}/services/${service.slug}`} className="font-display text-[1.6rem] leading-tight transition-colors group-hover:text-accent md:text-[2rem]">
          {service.name}
        </Link>
        {service.offer_badge && (
          <span className="ml-3 inline-block translate-y-[-0.3em] rounded-full border border-accent/60 px-2.5 py-0.5 text-[0.62rem] font-semibold tracking-[0.14em] text-accent">
            {service.offer_badge}
          </span>
        )}
        {service.short_description && <p className="mt-2 max-w-2xl text-[0.95rem] leading-relaxed text-muted">{service.short_description}</p>}
        <p className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm md:hidden">
          <span className="text-muted">{formatDuration(locale, service.duration_minutes)}</span>
          <span className="tabular-nums">
            {price.original && <s className="mr-2 text-faint">{price.original}</s>}
            <span className="gold-text font-display text-[1.25rem]">{price.current || m.common.priceOnRequest}</span>
          </span>
        </p>
      </div>
      <div className="col-span-2 flex items-center justify-between gap-8 md:col-span-1 md:justify-end">
        <div className="hidden text-right md:block">
          <p className="gold-text font-display text-[1.7rem] leading-none tabular-nums">
            {price.original && <s className="mr-2 text-faint">{price.original}</s>}
            {price.current || <span className="text-muted">{m.common.priceOnRequest}</span>}
          </p>
          <p className="mt-2 text-[0.72rem] uppercase tracking-[0.16em] text-muted">{formatDuration(locale, service.duration_minutes)}</p>
        </div>
        {bookingEnabled && service.bookable && (
          <Link
            href={`/${locale}/book?service=${service.id}`}
            className="pill-outline inline-flex h-11 items-center gap-2 rounded-full px-5 text-[0.68rem] font-semibold uppercase tracking-[0.18em] uppercase-latin"

          >
            {m.services.book}
            <ArrowUpRight className="size-4" aria-hidden />
          </Link>
        )}
      </div>
    </li>
  );
}
