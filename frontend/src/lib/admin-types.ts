import type { Asset, Translated } from "./types";

export type Role = "owner" | "manager" | "specialist" | "superadmin";
export type AppointmentStatus = "pending" | "confirmed" | "completed" | "cancelled" | "no_show";

export interface TenantBrief {
  id: string;
  slug: string;
  name: string;
  status: string;
  is_demo: boolean;
}

export interface MePayload {
  user: {
    id: string;
    email: string;
    full_name: string;
    phone: string;
    preferred_language: string;
    is_superadmin: boolean;
    last_login: string | null;
  };
  memberships: { tenant: TenantBrief; role: Role; employee_id: number | null; permissions: string[] }[];
  active: { tenant: TenantBrief; role: Role; employee_id: number | null; permissions: string[] } | null;
}

export interface Paginated<T> {
  count: number;
  page: number;
  pages: number;
  page_size: number;
  results: T[];
}

export interface AdminAppointment {
  id: string;
  reference: string;
  status: AppointmentStatus;
  source: "online" | "admin" | "phone" | "walk_in";
  start_at: string;
  end_at: string;
  blocked_until: string;
  customer: { id: number; full_name: string; phone: string; email: string };
  employee: { id: number; name: Translated; color: string };
  service: { id: number; name: Translated; duration_minutes: number };
  original_price: string;
  price: string;
  currency: string;
  contact_name: string;
  contact_phone: string;
  contact_email: string;
  language: string;
  customer_note: string;
  internal_note: string;
  confirmed_at: string | null;
  cancelled_at: string | null;
  cancelled_by: string;
  cancellation_reason: string;
  completed_at: string | null;
  paid_total: string;
  created_by_name: string;
  created_at: string;
}

export interface AdminService {
  id: number;
  category: number | null;
  name: Translated;
  slug: string;
  short_description: Translated;
  description: Translated;
  duration_minutes: number;
  buffer_after_minutes: number;
  price: string;
  promo_price: string | null;
  price_is_from: boolean;
  image: Asset | null;
  is_active: boolean;
  is_bookable_online: boolean;
  is_featured: boolean;
  order: number;
  employee_links: { employee: number; price_override: string | null; duration_override: number | null }[];
  appointments_count?: number;
}

export interface AdminCategory {
  id: number;
  name: Translated;
  slug: string;
  description: Translated;
  image: Asset | null;
  order: number;
  is_active: boolean;
  services_count?: number;
}

export interface AdminEmployee {
  id: number;
  name: Translated;
  slug: string;
  title: Translated;
  bio: Translated;
  specializations: Translated;
  years_experience: number | null;
  photo: Asset | null;
  color: string;
  email: string;
  phone: string;
  instagram_url: string;
  services: number[];
  is_active: boolean;
  is_bookable_online: boolean;
  show_on_website: boolean;
  order: number;
  has_account: boolean;
  upcoming_appointments?: number;
}

export interface AdminCustomer {
  id: number;
  full_name: string;
  phone: string;
  email: string;
  preferred_language: string;
  notes: string;
  marketing_consent: boolean;
  total_appointments?: number;
  completed_appointments?: number;
  last_visit?: string | null;
  next_visit?: string | null;
  total_spent?: string;
  created_at: string;
}

export interface MediaItem {
  id: string;
  image: Asset;
  original_name: string;
  width: number;
  height: number;
  size_bytes: number;
  alt: Translated;
  folder: string;
  created_at: string;
}

export interface SalonSettings {
  slug: string;
  public_url: string;
  display_name: Translated;
  tagline: Translated;
  short_description: Translated;
  logo: Asset | null;
  logo_light: Asset | null;
  favicon: Asset | null;
  color_primary: string;
  color_accent: string;
  color_background: string;
  color_surface: string;
  color_text: string;
  font_preset: string;
  hero_style: string;
  rounded_corners: boolean;
  phone: string;
  phone_secondary: string;
  email: string;
  whatsapp: string;
  instagram_url: string;
  facebook_url: string;
  tiktok_url: string;
  telegram_url: string;
  address: Translated;
  city: Translated;
  latitude: string | null;
  longitude: string | null;
  google_maps_url: string;
  timezone: string;
  currency: string;
  default_language: string;
  enabled_languages: string[];
  booking_enabled: boolean;
  slot_interval_minutes: number;
  min_booking_notice_minutes: number;
  max_booking_days_ahead: number;
  cancellation_notice_hours: number;
  auto_confirm_bookings: boolean;
  allow_any_specialist: boolean;
  require_customer_email: boolean;
  show_prices: boolean;
  cancellation_policy: Translated;
  booking_note: Translated;
  meta_title: Translated;
  meta_description: Translated;
  og_image: Asset | null;
}
