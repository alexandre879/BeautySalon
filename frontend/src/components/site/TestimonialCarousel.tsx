"use client";

import { AnimatePresence, motion } from "motion/react";
import { ArrowLeft, ArrowRight, Star } from "lucide-react";
import { useState } from "react";

import { useSiteI18n } from "@/i18n/client";
import type { Testimonial } from "@/lib/types";

export default function TestimonialCarousel({ items }: { items: Testimonial[] }) {
  const { m, fmt } = useSiteI18n();
  const [i, setI] = useState(0);
  if (!items.length) return null;
  const t = items[i];
  const go = (d: number) => setI((v) => (v + d + items.length) % items.length);

  return (
    <div className="mx-auto max-w-4xl text-center" aria-roledescription="carousel">
      <div className="relative min-h-[17rem] md:min-h-[15rem]" aria-live="polite">
        <AnimatePresence mode="wait">
          <motion.figure
            key={t.id}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
          >
            <div className="mb-8 flex justify-center gap-1" role="img" aria-label={fmt(m.home.rating, { n: t.rating })}>
              {Array.from({ length: 5 }, (_, k) => (
                <Star key={k} className={k < t.rating ? "size-4 fill-current text-accent" : "size-4 text-current opacity-25"} aria-hidden />
              ))}
            </div>
            <blockquote className="font-display text-[clamp(1.7rem,3.4vw,3rem)] italic leading-[1.25] text-balance">{t.text}</blockquote>
            <figcaption className="mt-12 flex flex-col items-center gap-3 text-[0.72rem] uppercase tracking-[0.22em]">
              <span aria-hidden className="h-px w-12 bg-accent" />
              <span className="font-semibold text-accent">{t.author_name}</span>
              {(t.author_detail || t.source) && <span className="text-muted">{[t.author_detail, t.source].filter(Boolean).join(" · ")}</span>}
            </figcaption>
          </motion.figure>
        </AnimatePresence>
      </div>
      {items.length > 1 && (
        <div className="mt-12 flex items-center justify-center gap-6">
          <button onClick={() => go(-1)} className="flex size-14 items-center justify-center rounded-full border border-accent/40 text-accent transition-all duration-500 hover:bg-accent hover:text-on-primary" aria-label={m.home.prevTestimonial}>
            <ArrowLeft className="size-4" aria-hidden />
          </button>
          <span className="font-display w-20 text-[1.2rem] italic tabular-nums"><span className="text-accent">{String(i + 1).padStart(2, "0")}</span><span className="opacity-40"> / {String(items.length).padStart(2, "0")}</span></span>
          <button onClick={() => go(1)} className="flex size-14 items-center justify-center rounded-full border border-accent/40 text-accent transition-all duration-500 hover:bg-accent hover:text-on-primary" aria-label={m.home.nextTestimonial}>
            <ArrowRight className="size-4" aria-hidden />
          </button>
        </div>
      )}
    </div>
  );
}
