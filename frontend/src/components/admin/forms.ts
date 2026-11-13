"use client";

import type { useAdminI18n } from "@/i18n/client";

import type { FieldDef } from "./SchemaForm";

type M = ReturnType<typeof useAdminI18n>["m"];

export function customerFields(m: M): FieldDef[] {
  return [
    { name: "full_name", type: "text", label: m.appointments.fullName, span: 1 },
    { name: "phone", type: "tel", label: m.common.phone, span: 1 },
    { name: "email", type: "email", label: m.common.email, optional: true, span: 1 },
    { name: "preferred_language", type: "select", label: m.common.language, allowEmpty: "—", span: 1, options: (["ka", "en", "ru"] as const).map((l) => ({ value: l, label: m.common.languages[l] })) },
    { name: "notes", type: "textarea", label: m.customers.notes, hint: m.customers.notesHint, rows: 3 },
    { name: "marketing_consent", type: "switch", label: m.customers.marketing },
  ];
}


type Option = { value: string | number; label: string };

export function categoryFields(m: M): FieldDef[] {
  return [
    { name: "name", type: "translated", label: m.services.name },
    { name: "description", type: "translated", label: m.services.shortDescription, multiline: true, rows: 2 },
    { name: "image", type: "image", label: m.services.image },
    { name: "is_active", type: "switch", label: m.services.active },
  ];
}

export function serviceFields(
  m: M,
  categories: Option[],
  employees: Option[],
  renderEmployees: Extract<FieldDef, { type: "custom" }>["render"],
): FieldDef[] {
  void employees;
  return [
    { name: "name", type: "translated", label: m.services.name },
    { name: "category", type: "select", label: m.services.category, allowEmpty: m.services.noCategory, numeric: true, options: categories, span: 1 },
    { name: "slug", type: "text", label: m.services.slug, hint: m.services.slugHint, span: 1, optional: true },
    { name: "short_description", type: "translated", label: m.services.shortDescription, maxLength: 300 },
    { name: "description", type: "translated", label: m.services.description, multiline: true, rows: 4 },
    { name: "duration_minutes", type: "number", label: m.services.duration, min: 5, max: 720, step: 5, span: 1 },
    { name: "buffer_after_minutes", type: "number", label: m.services.buffer, hint: m.services.bufferHint, min: 0, max: 240, step: 5, span: 1 },
    { name: "price", type: "money", label: m.services.price, min: 0, span: 1 },
    { name: "promo_price", type: "money", label: m.services.promoPrice, hint: m.services.promoHint, optional: true, min: 0, span: 1 },
    { name: "image", type: "image", label: m.services.image },
    { name: "employees", type: "custom", label: m.services.specialists, hint: m.services.specialistsHint, render: renderEmployees },
    { name: "price_is_from", type: "switch", label: m.services.priceFrom, span: 1 },
    { name: "is_featured", type: "switch", label: m.services.featured, span: 1 },
    { name: "is_bookable_online", type: "switch", label: m.services.bookable, span: 1 },
    { name: "is_active", type: "switch", label: m.services.active, hint: m.services.activeHint, span: 1 },
  ];
}

export function offerFields(m: M, services: Option[]): FieldDef[] {
  return [
    { name: "title", type: "translated", label: m.services.offerTitle },
    { name: "description", type: "translated", label: m.services.description, multiline: true, rows: 3 },
    { name: "badge", type: "translated", label: m.services.offerBadge, hint: m.services.offerBadgeHint, maxLength: 40 },
    { name: "discount_type", type: "select", label: m.services.discountType, span: 1, options: (["percent", "fixed", "none"] as const).map((k) => ({ value: k, label: m.services.discountTypes[k] })) },
    { name: "discount_value", type: "number", label: m.services.discountValue, min: 0, step: 0.01, span: 1, hidden: (v) => v.discount_type === "none" },
    { name: "starts_on", type: "date", label: m.services.startsOn, optional: true, span: 1 },
    { name: "ends_on", type: "date", label: m.services.endsOn, optional: true, span: 1 },
    { name: "services", type: "checkboxes", label: m.services.offerServices, options: services },
    { name: "image", type: "image", label: m.services.image },
    { name: "is_active", type: "switch", label: m.common.active },
  ];
}

export function employeeFields(m: M, services: Option[]): FieldDef[] {
  return [
    { name: "name", type: "translated", label: m.team.name },
    { name: "title", type: "translated", label: m.team.jobTitle },
    { name: "photo", type: "image", label: m.team.photo, aspect: "aspect-[4/5]" },
    { name: "bio", type: "translated", label: m.team.bio, multiline: true, rows: 4 },
    { name: "specializations", type: "translated", label: m.team.specializations, hint: m.team.specializationsHint },
    { name: "years_experience", type: "number", label: m.team.experience, min: 0, max: 80, optional: true, span: 1 },
    { name: "color", type: "color", label: m.team.color, span: 1 },
    { name: "email", type: "email", label: m.common.email, optional: true, span: 1 },
    { name: "phone", type: "tel", label: m.common.phone, optional: true, span: 1 },
    { name: "instagram_url", type: "url", label: m.team.instagram, optional: true },
    { name: "services", type: "checkboxes", label: m.team.services, options: services },
    { name: "is_active", type: "switch", label: m.team.active, hint: m.team.activeHint, span: 1 },
    { name: "is_bookable_online", type: "switch", label: m.team.bookable, span: 1 },
    { name: "show_on_website", type: "switch", label: m.team.showOnWebsite, span: 1 },
  ];
}
