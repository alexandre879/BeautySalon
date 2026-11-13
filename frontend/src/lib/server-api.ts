import "server-only";

import { headers } from "next/headers";
import { cache } from "react";

import type { Category, FAQ, GalleryItem, HomeSection, Offer, PublicService, Site, Specialist, Testimonial } from "./types";

const BACKEND = (process.env.BACKEND_INTERNAL_URL ?? "http://127.0.0.1:8000").replace(/\/$/, "");

export class BackendUnavailable extends Error {}

/** Hostname the visitor used (tenant selector for the public API). */
export const requestHost = cache(async (): Promise<string> => {
  const h = await headers();
  return (h.get("x-forwarded-host") ?? h.get("host") ?? "").split(",")[0].trim();
});

export async function requestOrigin(): Promise<string> {
  const h = await headers();
  const host = await requestHost();
  const proto = (h.get("x-forwarded-proto") ?? (host.startsWith("localhost") || host.includes(".localhost") ? "http" : "https"))
    .split(",")[0]
    .trim();
  return `${proto}://${host}`;
}

async function publicGet<T>(path: string, lang: string): Promise<T | null> {
  const host = await requestHost();
  // Forward the visitor's IP chain so per-client rate limits work behind SSR.
  const forwardedFor = (await headers()).get("x-forwarded-for");
  const sep = path.includes("?") ? "&" : "?";
  let res: Response;
  try {
    res = await fetch(`${BACKEND}/api/public/${path}${sep}lang=${encodeURIComponent(lang)}`, {
      headers: {
        "X-Tenant-Host": host,
        Accept: "application/json",
        ...(forwardedFor ? { "X-Forwarded-For": forwardedFor } : {}),
      },
      cache: "no-store",
    });
  } catch (err) {
    throw new BackendUnavailable(String(err));
  }
  if (res.status === 404) return null;
  if (!res.ok) throw new BackendUnavailable(`API ${path} responded ${res.status}`);
  return (await res.json()) as T;
}

// React `cache` dedupes calls between layout, page and generateMetadata in one request.
export const getSite = cache((lang: string) => publicGet<Site>("site/", lang));
export const getHome = cache((lang: string) => publicGet<{ sections: HomeSection[] }>("home/", lang));
export const getServices = cache((lang: string) =>
  publicGet<{ categories: Category[]; services: PublicService[] }>("services/", lang),
);
export const getServiceDetail = cache((lang: string, slug: string) =>
  publicGet<{
    service: PublicService;
    category: { id: number; slug: string; name: string } | null;
    specialists: Specialist[];
    related: PublicService[];
    gallery: GalleryItem[];
  }>(`services/${encodeURIComponent(slug)}/`, lang),
);
export const getSpecialists = cache((lang: string) => publicGet<{ specialists: Specialist[] }>("specialists/", lang));
export const getSpecialistDetail = cache((lang: string, slug: string) =>
  publicGet<{ specialist: Specialist; services: PublicService[]; gallery: GalleryItem[] }>(
    `specialists/${encodeURIComponent(slug)}/`,
    lang,
  ),
);
export const getGallery = cache((lang: string) =>
  publicGet<{ categories: { id: number; slug: string; name: string }[]; images: GalleryItem[] }>("gallery/", lang),
);
export const getOffers = cache((lang: string) => publicGet<{ offers: Offer[] }>("offers/", lang));
export const getFaq = cache((lang: string) => publicGet<{ faq: FAQ[]; testimonials: Testimonial[] }>("faq/", lang));
export const getSitemapData = cache((lang: string) =>
  publicGet<{
    languages: string[];
    default_language: string;
    updated_at: string;
    noindex_pages: string[];
    services: { slug: string; updated_at: string }[];
    specialists: { slug: string; updated_at: string }[];
    has_gallery: boolean;
  }>("sitemap/", lang),
);
