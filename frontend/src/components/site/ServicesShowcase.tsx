"use client";

import { AnimatePresence, motion, useMotionValue, useSpring } from "motion/react";
import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { useMemo, useRef, useState } from "react";

import { useSiteI18n } from "@/i18n/client";
import { cn } from "@/lib/cn";
import type { Category, PublicService } from "@/lib/types";

import SmartImage from "../ui/SmartImage";
import { priceText } from "./primitives";
import { useSite } from "./SiteContext";

/** Luxury price list. On pointer devices the hovered service's photo floats beside the cursor. */
export default function ServicesShowcase({
  services, categories, showFilter = true,
}: {
  services: PublicService[];
  categories: Category[];
  showFilter?: boolean;
  compact?: boolean;
}) {
  const { m, locale, duration } = useSiteI18n();
  const site = useSite();
  const [active, setActive] = useState<number | "all">("all");
  const [hovered, setHovered] = useState<PublicService | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const mx = useMotionValue(0);
  const my = useMotionValue(0);
  const x = useSpring(mx, { stiffness: 180, damping: 22, mass: 0.6 });
  const y = useSpring(my, { stiffness: 180, damping: 22, mass: 0.6 });
  const usedCategories = useMemo(() => categories.filter((c) => services.some((s) => s.category === c.id)), [categories, services]);
  const visible = active === "all" ? services : services.filter((s) => s.category === active);

  return (
    <div
      ref={box}
      className="relative"
      onPointerMove={(e) => {
        const r = box.current?.getBoundingClientRect();
        if (!r) return;
        mx.set(e.clientX - r.left);
        my.set(e.clientY - r.top);
      }}
      onPointerLeave={() => setHovered(null)}
    >
      {showFilter && usedCategories.length > 1 && (
        <div role="tablist" aria-label={m.nav.services} className="no-scrollbar -mx-5 mb-10 flex gap-8 overflow-x-auto px-5 md:mx-0 md:px-0">
          {[{ id: "all" as const, name: m.services.all }, ...usedCategories].map((c) => (
            <button
              key={c.id}
              role="tab"
              aria-selected={active === c.id}
              onClick={() => setActive(c.id)}
              className={cn("relative shrink-0 py-2 text-[0.74rem] font-medium uppercase tracking-[0.2em] uppercase-latin transition-colors", active === c.id ? "text-accent" : "text-muted hover:text-ink")}
            >
              {c.name}
              <span className={cn("absolute -bottom-0.5 left-0 h-px w-full origin-left bg-accent transition-transform duration-500", active === c.id ? "scale-x-100" : "scale-x-0")} />
            </button>
          ))}
        </div>
      )}

      <ul className="border-t border-line">
        {visible.map((s, i) => {
          const price = priceText(s, locale, site.booking.currency, m);
          return (
            <li key={s.id} className="border-b border-line" onPointerEnter={() => setHovered(s)} onFocus={() => setHovered(s)}>
              <Link
                href={`/${locale}/services/${s.slug}`}

                className="group grid grid-cols-[auto_1fr_auto] items-baseline gap-x-5 py-7 transition-[padding] duration-500 md:grid-cols-[64px_1fr_auto_auto] md:gap-x-8 md:py-9 md:hover:pl-4"
              >
                <span className="font-display text-[1rem] italic text-accent tabular-nums">{String(i + 1).padStart(2, "0")}</span>
                <span className="min-w-0">
                  <span className="font-display block text-[1.7rem] leading-tight transition-colors duration-500 group-hover:text-accent md:text-[2.4rem]">
                    {s.name}
                    {s.offer_badge && <span className="ml-3 inline-block translate-y-[-0.5em] rounded-full border border-accent/60 px-2.5 py-0.5 align-middle font-sans text-[0.62rem] font-semibold tracking-[0.14em] text-accent">{s.offer_badge}</span>}
                  </span>
                  <span className="mt-2 block max-w-xl text-[0.92rem] leading-relaxed text-muted">{s.short_description}</span>
                </span>
                <span className="hidden text-[0.8rem] uppercase tracking-[0.16em] text-muted md:block">{duration(s.duration_minutes)}</span>
                <span className="text-right">
                  {price.original && <s className="mr-2 text-[0.85rem] text-faint">{price.original}</s>}
                  <span className="gold-text font-display text-[1.6rem] tabular-nums md:text-[1.9rem]">{price.current || m.common.priceOnRequest}</span>
                  <ArrowUpRight className="ml-3 hidden size-5 text-accent opacity-0 transition-all duration-500 group-hover:rotate-45 group-hover:opacity-100 md:inline" aria-hidden />
                </span>
              </Link>
            </li>
          );
        })}
      </ul>

      <AnimatePresence>
        {hovered?.image && (
          <motion.div
            key="preview"
            aria-hidden
            className="pointer-events-none absolute left-0 top-0 z-20 hidden w-[260px] lg:block"
            style={{ x, y, translateX: "-50%", translateY: "-110%" }}
            initial={{ opacity: 0, scale: 0.85, rotate: -4 }}
            animate={{ opacity: 1, scale: 1, rotate: -2 }}
            exit={{ opacity: 0, scale: 0.9 }}
            transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
          >
            <div className="aspect-[3/4] overflow-hidden border border-accent/40 p-1.5 shadow-[0_40px_80px_-30px_rgb(0_0_0/0.8)]" style={{ background: "var(--brand-bg)" }}>
              <AnimatePresence mode="popLayout">
                <motion.div key={hovered.id} className="h-full w-full" initial={{ opacity: 0, scale: 1.1 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.5 }}>
                  <SmartImage asset={hovered.image} alt="" sizes="260px" className="img-cover" />
                </motion.div>
              </AnimatePresence>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
