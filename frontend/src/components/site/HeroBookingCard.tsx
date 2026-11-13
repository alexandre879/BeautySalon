"use client";

import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

import { useSiteI18n } from "@/i18n/client";
import { longDate } from "@/i18n/format";
import { cn } from "@/lib/cn";
import { publicFetch } from "@/lib/public-api";
import type { NextAvailable, PublicService } from "@/lib/types";

import { priceText } from "./primitives";
import { useSite } from "./SiteContext";

/** Smoked-glass card on the hero: live next free slot + quick links to book. */
export default function HeroBookingCard({ services, tone = "dark", className }: { services: PublicService[]; tone?: "dark" | "light"; className?: string }) {
  const site = useSite();
  const { m, locale, fmt } = useSiteI18n();
  const [next, setNext] = useState<NextAvailable | null>(null);

  useEffect(() => {
    if (!site.booking.enabled) return;
    publicFetch<NextAvailable>("availability/next/", { lang: locale }).then(setNext).catch(() => setNext({ available: false }));
  }, [locale, site.booking.enabled]);

  if (!site.booking.enabled) return null;
  const list = services.filter((s) => s.bookable).slice(0, 3);
  const when = next?.available && next.time
    ? next.is_today ? fmt(m.home.todayAt, { time: next.time }) : next.is_tomorrow ? fmt(m.home.tomorrowAt, { time: next.time }) : fmt(m.home.onDate, { date: longDate(locale, next.date!), time: next.time })
    : null;
  const dark = tone === "dark";

  return (
    <div className={cn(dark ? "glass-dark" : "glass", "w-full max-w-[380px] p-7", className)}>
      <p className={cn("flex items-center gap-3 text-[0.66rem] font-semibold uppercase tracking-[0.24em]", dark ? "text-white/70" : "text-muted")}>
        <span className="live-dot size-1.5 rounded-full bg-[#34c759]" aria-hidden />
        {m.home.nextAvailable}
      </p>
      <div className="mt-4 min-h-[3.6rem]" aria-live="polite">
        {next === null ? (
          <span className={cn("block h-8 w-40 animate-pulse", dark ? "bg-white/15" : "bg-tint-strong")} />
        ) : when ? (
          <>
            <p className="font-display text-[2rem] leading-none">{when}</p>
            <p className={cn("mt-2 truncate text-[0.8rem]", dark ? "text-white/65" : "text-muted")}>{next.service?.name}</p>
          </>
        ) : (
          <p className="font-display text-[1.6rem] leading-tight">{m.home.quickBook}</p>
        )}
      </div>
      {list.length > 0 && (
        <ul className={cn("mt-5 border-t", dark ? "border-white/15" : "border-line")}>
          {list.map((s) => (
            <li key={s.id} className={cn("border-b", dark ? "border-white/10" : "border-line")}>
              <Link href={`/${locale}/book?service=${s.id}`} className="group flex items-center justify-between gap-4 py-3.5">
                <span className="truncate text-[0.9rem] transition-colors group-hover:text-accent">{s.name}</span>
                <span className="gold-text shrink-0 font-display text-[1.15rem] tabular-nums">{priceText(s, locale, site.booking.currency, m).current}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <Link
        href={next?.available && next.service ? `/${locale}/book?service=${next.service.id}` : `/${locale}/book`}
        className="pill-primary group mt-6 flex h-[52px] items-center justify-center gap-2 rounded-full text-[0.72rem] font-semibold uppercase tracking-[0.2em] uppercase-latin"

      >
        {m.common.bookAppointment}
        <ArrowUpRight className="size-4 transition-transform duration-500 group-hover:rotate-45" aria-hidden />
      </Link>
    </div>
  );
}
