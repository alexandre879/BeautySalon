export type Translated = Partial<Record<"ka" | "en" | "ru", string>>;

export interface Asset {
  id: string;
  url: string;
  sm: string;
  md: string;
  lg: string;
  jpg: string | null;
  width: number;
  height: number;
  color: string;
  alt: string | Translated;
}

export interface Brand {
  name: string;
  tagline: string;
  short_description: string;
  logo: Asset | null;
  logo_light: Asset | null;
  favicon: Asset | null;
  colors: { primary: string; accent: string; background: string; surface: string; text: string };
  font_preset: "classic" | "modern" | "editorial" | "soft";
  hero_style: "full" | "split" | "minimal";
  rounded: boolean;
}

export interface Hours {
  weekday: number;
  opens_at: string | null;
  closes_at: string | null;
  is_closed: boolean;
}

export interface NavLink {
  id: number;
  label: string;
  link: string;
  new_tab: boolean;
}

export interface SeoEntry {
  title: string;
  description: string;
  og_image: Asset | null;
  noindex?: boolean;
}

export interface Site {
  tenant: { slug: string; name: string; is_demo: boolean };
  language: string;
  languages: string[];
  default_language: string;
  content_version: number;
  brand: Brand;
  contact: {
    phone: string;
    phone_secondary: string;
    email: string;
    whatsapp: string;
    instagram: string;
    facebook: string;
    tiktok: string;
    telegram: string;
    address: string;
    city: string;
    latitude: string | null;
    longitude: string | null;
    google_maps_url: string;
  };
  hours: Hours[];
  booking: {
    enabled: boolean;
    allow_any_specialist: boolean;
    require_email: boolean;
    show_prices: boolean;
    min_notice_minutes: number;
    max_days_ahead: number;
    cancellation_notice_hours: number;
    cancellation_policy: string;
    note: string;
    currency: string;
    timezone: string;
  };
  navigation: { header: NavLink[]; footer: NavLink[] };
  banner: { text: string; link_label: string; link: string; style: "accent" | "dark" | "light" } | null;
  seo: SeoEntry & { pages: Record<string, SeoEntry> };
  has: { gallery: boolean; offers: boolean; specialists: boolean };
  stats: { rating_avg: number | null; rating_count: number; specialists: number; services: number };
}

export interface NextAvailable {
  available: boolean;
  service?: { id: number; name: string; slug: string };
  date?: string;
  time?: string;
  start?: string;
  is_today?: boolean;
  is_tomorrow?: boolean;
}

export interface PublicService {
  id: number;
  slug: string;
  name: string;
  short_description: string;
  description: string;
  duration_minutes: number;
  price: string | null;
  final_price: string | null;
  discounted: boolean;
  price_is_from: boolean;
  offer_badge: string;
  image: Asset | null;
  category: number | null;
  is_featured: boolean;
  employees: number[];
  bookable: boolean;
}

export interface Category {
  id: number;
  slug: string;
  name: string;
  description: string;
  image: Asset | null;
  services_count: number | null;
}

export interface Specialist {
  id: number;
  slug: string;
  name: string;
  title: string;
  bio: string;
  specializations: string[];
  years_experience: number | null;
  photo: Asset | null;
  instagram_url: string;
  services: number[];
  bookable: boolean;
  schedule?: Record<string, { start: string; end: string }[]>;
}

export interface GalleryItem {
  id: number;
  image: Asset;
  before_image: Asset | null;
  category: number | null;
  caption: string;
  service: number | null;
  employee: number | null;
  is_featured: boolean;
}

export interface Offer {
  id: number;
  title: string;
  description: string;
  badge: string;
  image: Asset | null;
  discount_type: "percent" | "fixed" | "none";
  discount_value: string;
  ends_on: string | null;
  services: { id: number; slug: string; name: string }[];
}

export interface Testimonial {
  id: number;
  author_name: string;
  author_detail: string;
  text: string;
  rating: number;
  photo: Asset | null;
  source: string;
}

export interface FAQ {
  id: number;
  question: string;
  answer: string;
}

export interface SectionItem {
  id: number;
  value: string;
  title: string;
  text: string;
  icon: string;
}

export interface HomeSection {
  id: number;
  kind:
    | "hero" | "about" | "featured_services" | "categories" | "specialists" | "gallery" | "offers"
    | "testimonials" | "booking_cta" | "faq" | "contact" | "features" | "text";
  anchor: string;
  background: "default" | "muted" | "dark" | "accent";
  eyebrow: string;
  title: string;
  subtitle: string;
  body: string;
  primary_button: { label: string; link: string } | null;
  secondary_button: { label: string; link: string } | null;
  image: Asset | null;
  image_secondary: Asset | null;
  items: SectionItem[];
  data: {
    services?: PublicService[];
    categories?: Category[];
    specialists?: Specialist[];
    images?: GalleryItem[];
    offers?: Offer[];
    testimonials?: Testimonial[];
    faq?: FAQ[];
  };
}

export interface Slot {
  start: string;
  time: string;
  end_time: string;
  employees: number[];
}

export interface PublicAppointment {
  reference: string;
  status: "pending" | "confirmed" | "completed" | "cancelled" | "no_show";
  start: string;
  end: string;
  date: string;
  time: string;
  end_time: string;
  timezone: string;
  service: { id: number; name: string; duration_minutes: number };
  specialist: { id: number; name: string; slug: string };
  price: string | null;
  original_price: string | null;
  currency: string;
  customer_name: string;
  customer_phone_masked: string;
  can_cancel: boolean;
  cancel_blocked_reason: string;
  cancel_deadline: string;
  cancellation_policy: string;
  token?: string;
}

export interface ApiErrorBody {
  detail?: string;
  code?: string;
  errors?: Record<string, unknown>;
}
