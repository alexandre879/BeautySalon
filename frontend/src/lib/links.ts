/** Turn an owner-entered link into a localized href.
 *  "/services" -> "/ka/services", "/#about" -> "/ka#about", external links unchanged. */
export function localizeHref(link: string, locale: string): string {
  if (!link) return `/${locale}`;
  if (/^(https?:|mailto:|tel:)/i.test(link)) return link;
  if (link.startsWith("#")) return `/${locale}${link}`;
  if (link.startsWith("/")) {
    const [path, hash] = link.split("#");
    const clean = path === "/" ? "" : path.replace(/\/+$/, "");
    return `/${locale}${clean}${hash ? `#${hash}` : ""}`;
  }
  return `/${locale}/${link}`;
}

export function isExternal(link: string): boolean {
  return /^(https?:|mailto:|tel:)/i.test(link);
}

export function telHref(phone: string): string {
  return `tel:${phone.replace(/[^\d+]/g, "")}`;
}

export function whatsappHref(phone: string, text?: string): string {
  const digits = phone.replace(/\D/g, "");
  return `https://wa.me/${digits}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
}

export function mapsHref(lat: string | null, lng: string | null, fallback: string, address: string): string {
  if (fallback) return fallback;
  if (lat && lng) return `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;
}
