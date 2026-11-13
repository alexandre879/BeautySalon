import type { Metadata } from "next";

import BookingWizard from "@/components/booking/BookingWizard";
import { container } from "@/components/site/primitives";
import { getSiteMessages } from "@/i18n/server";
import { cn } from "@/lib/cn";
import { pageMetadata } from "@/lib/seo";
import { getServices, getSite, getSpecialists } from "@/lib/server-api";

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ service?: string; employee?: string }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const [site, m] = await Promise.all([getSite(locale).catch(() => null), getSiteMessages(locale)]);
  return pageMetadata(site, locale, "/book", "book", { title: m.booking.title, description: m.booking.intro });
}

export default async function BookPage({ params, searchParams }: Props) {
  const { locale } = await params;
  const query = await searchParams;
  const [site, catalog, team, m] = await Promise.all([getSite(locale), getServices(locale), getSpecialists(locale), getSiteMessages(locale)]);
  if (!site || !catalog) return null;
  const toId = (v?: string) => (v && /^\d+$/.test(v) ? Number(v) : undefined);
  return (
    <div className={cn(container, "pb-28 pt-12 md:pt-16")}>
      <header className="mb-12 max-w-3xl md:mb-16">
        <p className="eyebrow mb-4 text-accent">{site.brand.name}</p>
        <h1 className="font-display text-display-lg">{m.booking.title}</h1>
        <p className="mt-5 text-[1.05rem] text-muted">{site.booking.note || m.booking.intro}</p>
        {site.tenant.is_demo && (
          <p role="note" className="mt-6 inline-block rounded-full border border-accent/40 px-4 py-1.5 text-[0.78rem] text-accent">{m.common.demoNotice}</p>
        )}
      </header>
      <BookingWizard
        services={catalog.services}
        categories={catalog.categories}
        specialists={team?.specialists ?? []}
        initialServiceId={toId(query.service)}
        initialEmployeeId={toId(query.employee)}
      />
    </div>
  );
}
