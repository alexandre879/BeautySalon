"use client";

import { AnimatePresence, motion } from "motion/react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { useSiteI18n } from "@/i18n/client";
import { cn } from "@/lib/cn";
import type { Asset, GalleryItem } from "@/lib/types";

import SmartImage from "../ui/SmartImage";

export function BeforeAfter({ before, after, alt, className }: { before: Asset; after: Asset; alt: string; className?: string }) {
  const { m } = useSiteI18n();
  const [pos, setPos] = useState(50);
  return (
    <div className={cn("relative select-none overflow-hidden", className)}>
      <SmartImage asset={after} alt={`${alt} — ${m.gallery.after}`} sizes="(min-width: 1024px) 60vw, 100vw" className="img-cover" />
      <div className="absolute inset-0" style={{ clipPath: `inset(0 ${100 - pos}% 0 0)` }}>
        <SmartImage asset={before} alt={`${alt} — ${m.gallery.before}`} sizes="(min-width: 1024px) 60vw, 100vw" className="img-cover" />
      </div>
      <div className="pointer-events-none absolute inset-y-0 w-px bg-accent" style={{ left: `${pos}%` }}>
        <span className="absolute top-1/2 left-1/2 flex size-10 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-accent text-on-primary shadow-lg">
          <ChevronLeft className="size-4" aria-hidden />
          <ChevronRight className="-ml-1 size-4" aria-hidden />
        </span>
      </div>
      <span className="absolute left-4 top-4 bg-black/55 px-2.5 py-1 text-[0.7rem] tracking-wider text-white">{m.gallery.before}</span>
      <span className="absolute right-4 top-4 bg-black/55 px-2.5 py-1 text-[0.7rem] tracking-wider text-white">{m.gallery.after}</span>
      <input
        type="range"
        min={0}
        max={100}
        value={pos}
        onChange={(e) => setPos(Number(e.target.value))}
        aria-label={m.gallery.dragToCompare}
        className="absolute inset-0 h-full w-full cursor-ew-resize opacity-0"
      />
    </div>
  );
}

export default function GalleryGrid({
  images,
  categories = [],
  limit,
}: {
  images: GalleryItem[];
  categories?: { id: number; name: string }[];
  limit?: number;
}) {
  const { m } = useSiteI18n();
  const [filter, setFilter] = useState<number | "all">("all");
  const [index, setIndex] = useState<number | null>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const list = useMemo(() => {
    const filtered = filter === "all" ? images : images.filter((i) => i.category === filter);
    return limit ? filtered.slice(0, limit) : filtered;
  }, [images, filter, limit]);

  const close = useCallback(() => setIndex(null), []);
  const step = useCallback((d: number) => setIndex((i) => (i === null ? i : (i + d + list.length) % list.length)), [list.length]);

  useEffect(() => {
    if (index === null) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
      if (e.key === "ArrowRight") step(1);
      if (e.key === "ArrowLeft") step(-1);
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      document.removeEventListener("keydown", onKey);
    };
  }, [index, close, step]);

  const current = index !== null ? list[index] : null;

  return (
    <div>
      {categories.length > 1 && (
        <div className="no-scrollbar -mx-5 mb-12 flex gap-8 overflow-x-auto px-5 md:mx-0 md:px-0" role="tablist">
          {[{ id: "all" as const, name: m.gallery.all }, ...categories].map((c) => (
            <button
              key={c.id}
              role="tab"
              aria-selected={filter === c.id}
              onClick={() => setFilter(c.id)}
              className={cn(
                "relative shrink-0 py-2 text-[0.74rem] font-medium uppercase tracking-[0.2em] uppercase-latin transition-colors",
                filter === c.id ? "text-accent" : "text-muted hover:text-ink",
              )}
            >
              {c.name}
              <span className={cn("absolute -bottom-0.5 left-0 h-px w-full origin-left bg-accent transition-transform duration-500", filter === c.id ? "scale-x-100" : "scale-x-0")} />
            </button>
          ))}
        </div>
      )}
      <ul className="columns-1 gap-5 sm:columns-2 lg:columns-3 [&>li]:mb-5">
        {list.map((item, i) => (
          <li key={item.id} className="break-inside-avoid">
            <button
              type="button"
              onClick={() => setIndex(i)}
              className="group relative block w-full overflow-hidden bg-surface"

              aria-label={`${m.gallery.open}: ${item.caption}`}
            >
              <SmartImage
                asset={item.image}
                alt={item.caption}
                sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw"
                className="w-full grayscale-[25%] transition-[transform,filter] duration-[1.2s] ease-[cubic-bezier(.22,1,.36,1)] group-hover:scale-[1.05] group-hover:grayscale-0"
              />
              {(item.caption || item.before_image) && (
                <span className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 bg-gradient-to-t from-black/80 to-transparent px-5 pb-4 pt-14 text-left text-[0.72rem] uppercase tracking-[0.16em] text-white transition-all duration-500 md:translate-y-3 md:opacity-0 md:group-hover:translate-y-0 md:group-hover:opacity-100">
                  <span className="truncate">{item.caption}</span>
                  {item.before_image && <span className="shrink-0 border border-accent/60 px-2 py-0.5 text-[0.6rem] text-accent">{m.gallery.before} / {m.gallery.after}</span>}
                </span>
              )}
            </button>
          </li>
        ))}
      </ul>

      <AnimatePresence>
        {current && (
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={current.caption || m.gallery.title}
            className="fixed inset-0 z-50 flex flex-col bg-[#0b0a09]/95 text-white backdrop-blur-xl"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <div className="flex items-center justify-between px-5 py-4 text-sm">
              <span className="font-display text-[1.1rem] italic text-accent tabular-nums">{(index ?? 0) + 1} / {list.length}</span>
              <button ref={closeRef} onClick={close} className="flex size-11 items-center justify-center rounded-full border border-white/25 transition-colors hover:border-accent hover:text-accent" aria-label={m.common.close}>
                <X className="size-6" aria-hidden />
              </button>
            </div>
            <div className="relative flex min-h-0 flex-1 items-center justify-center px-4 pb-6 md:px-20">
              <motion.div key={current.id} initial={{ opacity: 0, scale: 0.98 }} animate={{ opacity: 1, scale: 1 }} className="flex h-full max-h-full w-full items-center justify-center">
                {current.before_image ? (
                  <BeforeAfter before={current.before_image} after={current.image} alt={current.caption} className="aspect-[4/5] h-full max-h-[80vh] w-auto max-w-full" />
                ) : (
                  <SmartImage asset={current.image} alt={current.caption} sizes="100vw" placeholder={false} className="max-h-[80vh] w-auto max-w-full object-contain" />
                )}
              </motion.div>
              {list.length > 1 && (
                <>
                  <button onClick={() => step(-1)} className="absolute left-2 top-1/2 flex size-12 -translate-y-1/2 items-center justify-center rounded-full border border-white/25 bg-black/40 transition-colors hover:border-accent hover:text-accent md:left-6" aria-label={m.gallery.previous}>
                    <ChevronLeft className="size-6" aria-hidden />
                  </button>
                  <button onClick={() => step(1)} className="absolute right-2 top-1/2 flex size-12 -translate-y-1/2 items-center justify-center rounded-full border border-white/25 bg-black/40 transition-colors hover:border-accent hover:text-accent md:right-6" aria-label={m.gallery.next}>
                    <ChevronRight className="size-6" aria-hidden />
                  </button>
                </>
              )}
            </div>
            {current.caption && <p className="px-5 pb-8 text-center text-sm opacity-80">{current.caption}</p>}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
