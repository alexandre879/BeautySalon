import type { Metadata } from "next";

import GalleryGrid from "@/components/site/GalleryGrid";
import { container, PageHero } from "@/components/site/primitives";
import { getSiteMessages } from "@/i18n/server";
import { cn } from "@/lib/cn";
import { pageMetadata } from "@/lib/seo";
import { getGallery, getSite } from "@/lib/server-api";

type Params = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { locale } = await params;
  const [site, m] = await Promise.all([getSite(locale).catch(() => null), getSiteMessages(locale)]);
  return pageMetadata(site, locale, "/gallery", "gallery", { title: m.gallery.title, description: m.gallery.intro });
}

export default async function GalleryPage({ params }: Params) {
  const { locale } = await params;
  const [site, data, m] = await Promise.all([getSite(locale), getGallery(locale), getSiteMessages(locale)]);
  if (!site || !data) return null;
  return (
    <>
      <PageHero eyebrow={site.brand.name} title={site.seo.pages.gallery?.title || m.gallery.title} intro={m.gallery.intro} />
      <div className={cn(container, "pb-28")}>
        {data.images.length === 0 ? (
          <p className="py-20 text-center text-muted">{m.gallery.empty}</p>
        ) : (
          <GalleryGrid images={data.images} categories={data.categories} />
        )}
      </div>
    </>
  );
}
