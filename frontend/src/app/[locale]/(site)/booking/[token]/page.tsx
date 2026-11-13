import type { Metadata } from "next";

import ManageBooking from "@/components/booking/ManageBooking";
import { container } from "@/components/site/primitives";
import { getSiteMessages } from "@/i18n/server";
import { cn } from "@/lib/cn";

type Props = { params: Promise<{ locale: string; token: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const m = await getSiteMessages(locale);
  // Private capability URL: never index, never leak via referrer.
  return { title: m.manage.title, robots: { index: false, follow: false }, referrer: "no-referrer" };
}

export default async function ManageBookingPage({ params }: Props) {
  const { token } = await params;
  return (
    <div className={cn(container, "max-w-3xl pb-28 pt-12 md:pt-20")}>
      <ManageBooking token={token} />
    </div>
  );
}
