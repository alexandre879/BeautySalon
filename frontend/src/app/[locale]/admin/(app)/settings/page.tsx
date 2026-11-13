"use client";

import { KeyRound, Mail, Plus, Send, Trash2, UserCheck, UserX } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";

import { useAuth } from "@/components/admin/AuthProvider";
import { CrudList } from "@/components/admin/CrudList";
import { invalidate, useResource } from "@/components/admin/hooks";
import { FormModal, SchemaFields, useSchemaForm, type FieldDef, type Values } from "@/components/admin/SchemaForm";
import {
  Avatar, Badge, Button, Card, CardHeader, Input, LoadingRows, PageHeader, Select, Switch, Tabs, errorMessage,
  useFeedback, useTr,
} from "@/components/admin/ui";
import { useAdminI18n } from "@/i18n/client";
import { WEEKDAYS_LONG } from "@/i18n/format";
import { api, fieldErrors } from "@/lib/admin-api";
import type { AdminEmployee, Paginated, SalonSettings } from "@/lib/admin-types";
import { readableOn } from "@/lib/theme";
import { cn } from "@/lib/cn";

type M = ReturnType<typeof useAdminI18n>["m"];
type Tab = "business" | "branding" | "booking" | "hours" | "notifications" | "team" | "account";

const TIMEZONES = ["Asia/Tbilisi", "Europe/Moscow", "Europe/Istanbul", "Asia/Yerevan", "Asia/Baku", "Europe/Kyiv", "Europe/Minsk", "Asia/Almaty", "Asia/Dubai", "Europe/London", "Europe/Berlin", "Europe/Paris", "Europe/Warsaw", "America/New_York", "UTC"];
const CURRENCIES = ["GEL", "USD", "EUR", "GBP", "RUB", "TRY", "AMD", "AZN", "UAH", "KZT", "AED", "ILS", "PLN", "CHF"];
const PALETTES = [
  { name: "Noir & champagne", c: { color_primary: "#C9A46A", color_accent: "#C9A46A", color_background: "#0E0C0B", color_surface: "#1A1714", color_text: "#F2ECE3" } },
  { name: "Ivory & bronze", c: { color_primary: "#1E1A17", color_accent: "#A8845B", color_background: "#F7F3EE", color_surface: "#EEE6DB", color_text: "#1E1A17" } },
  { name: "Blush", c: { color_primary: "#2B1E22", color_accent: "#C97B84", color_background: "#FBF5F4", color_surface: "#F3E3E2", color_text: "#2B1E22" } },
  { name: "Sage", c: { color_primary: "#1F2A24", color_accent: "#7E9C83", color_background: "#F5F6F1", color_surface: "#E3E9DF", color_text: "#1F2A24" } },
  { name: "Lavender", c: { color_primary: "#231F2E", color_accent: "#7B5CD6", color_background: "#F7F5FB", color_surface: "#ECE7F6", color_text: "#231F2E" } },
  { name: "Noir & gold", c: { color_primary: "#0F0F10", color_accent: "#C9A45C", color_background: "#F4F1EA", color_surface: "#E7E1D4", color_text: "#151515" } },
  { name: "Ocean", c: { color_primary: "#132A35", color_accent: "#3D8EA6", color_background: "#F3F7F8", color_surface: "#DFEBEE", color_text: "#132A35" } },
];

function businessFields(m: M): FieldDef[] {
  return [
    { name: "display_name", type: "translated", label: m.settings.displayName },
    { name: "tagline", type: "translated", label: m.settings.tagline },
    { name: "short_description", type: "translated", label: m.settings.shortDescription, multiline: true, rows: 3 },
    { name: "h1", type: "heading", label: `${m.settings.phone} · ${m.settings.email}` },
    { name: "phone", type: "tel", label: m.settings.phone, span: 1 },
    { name: "phone_secondary", type: "tel", label: m.settings.phoneSecondary, optional: true, span: 1 },
    { name: "email", type: "email", label: m.settings.email, span: 1 },
    { name: "whatsapp", type: "tel", label: m.settings.whatsapp, optional: true, span: 1, placeholder: "+995555123456" },
    { name: "instagram_url", type: "url", label: m.settings.instagram, optional: true, span: 1 },
    { name: "facebook_url", type: "url", label: m.settings.facebook, optional: true, span: 1 },
    { name: "tiktok_url", type: "url", label: m.settings.tiktok, optional: true, span: 1 },
    { name: "telegram_url", type: "url", label: m.settings.telegram, optional: true, span: 1 },
    { name: "h2", type: "heading", label: m.settings.address },
    { name: "address", type: "translated", label: m.settings.address },
    { name: "city", type: "translated", label: m.settings.city },
    { name: "latitude", type: "number", label: m.settings.latitude, step: 0.000001, optional: true, span: 1, hint: m.settings.mapHint },
    { name: "longitude", type: "number", label: m.settings.longitude, step: 0.000001, optional: true, span: 1 },
    { name: "google_maps_url", type: "url", label: m.settings.mapsUrl, optional: true },
    { name: "h3", type: "heading", label: m.settings.languages },
    { name: "timezone", type: "select", label: m.settings.timezone, span: 1, options: TIMEZONES.map((t) => ({ value: t, label: t })) },
    { name: "currency", type: "select", label: m.settings.currency, span: 1, options: CURRENCIES.map((c) => ({ value: c, label: c })) },
    { name: "enabled_languages", type: "checkboxes", label: m.settings.languages, options: (["ka", "en", "ru"] as const).map((l) => ({ value: l, label: m.common.languages[l] })) },
    { name: "default_language", type: "select", label: m.settings.defaultLanguage, span: 1, options: (["ka", "en", "ru"] as const).map((l) => ({ value: l, label: m.common.languages[l] })) },
  ];
}

function brandingFields(m: M): FieldDef[] {
  return [
    { name: "logo", type: "image", label: m.settings.logo, span: 1, aspect: "aspect-[3/1]" },
    { name: "logo_light", type: "image", label: m.settings.logoLight, span: 1, aspect: "aspect-[3/1]" },
    { name: "favicon", type: "image", label: m.settings.favicon, span: 1, aspect: "aspect-square" },
    { name: "h_colors", type: "heading", label: m.settings.colors },
    { name: "color_primary", type: "color", label: m.settings.colorPrimary, span: 1 },
    { name: "color_accent", type: "color", label: m.settings.colorAccent, span: 1 },
    { name: "color_background", type: "color", label: m.settings.colorBackground, span: 1 },
    { name: "color_surface", type: "color", label: m.settings.colorSurface, span: 1 },
    { name: "color_text", type: "color", label: m.settings.colorText, span: 1 },
    { name: "h_type", type: "heading", label: m.settings.fontPreset },
    { name: "font_preset", type: "select", label: m.settings.fontPreset, span: 1, options: (["classic", "modern", "editorial", "soft"] as const).map((f) => ({ value: f, label: m.settings.fonts[f] })) },
    { name: "hero_style", type: "select", label: m.settings.heroStyle, span: 1, options: (["full", "split", "minimal"] as const).map((f) => ({ value: f, label: m.settings.heroStyles[f] })) },
  ];
}

function bookingFields(m: M): FieldDef[] {
  return [
    { name: "booking_enabled", type: "switch", label: m.settings.bookingEnabled },
    { name: "slot_interval_minutes", type: "select", label: m.settings.slotInterval, numeric: true, span: 1, options: [5, 10, 15, 20, 30, 45, 60].map((n) => ({ value: n, label: String(n) })) },
    { name: "min_booking_notice_minutes", type: "number", label: m.settings.minNotice, hint: m.settings.minNoticeHint, min: 0, step: 15, span: 1 },
    { name: "max_booking_days_ahead", type: "number", label: m.settings.maxDays, min: 1, max: 365, span: 1 },
    { name: "cancellation_notice_hours", type: "number", label: m.settings.cancelHours, min: 0, max: 720, span: 1 },
    { name: "auto_confirm_bookings", type: "switch", label: m.settings.autoConfirm, hint: m.settings.autoConfirmHint },
    { name: "allow_any_specialist", type: "switch", label: m.settings.anySpecialist, span: 1 },
    { name: "require_customer_email", type: "switch", label: m.settings.requireEmail, span: 1 },
    { name: "show_prices", type: "switch", label: m.settings.showPrices, span: 1 },
    { name: "cancellation_policy", type: "translated", label: m.settings.cancellationPolicy, multiline: true, rows: 3 },
    { name: "booking_note", type: "translated", label: m.settings.bookingNote, multiline: true, rows: 2 },
    { name: "h_seo", type: "heading", label: "SEO" },
    { name: "meta_title", type: "translated", label: m.settings.metaTitle, maxLength: 70 },
    { name: "meta_description", type: "translated", label: m.settings.metaDescription, multiline: true, rows: 2, maxLength: 200 },
    { name: "og_image", type: "image", label: m.settings.ogImage },
  ];
}

function SettingsForm({ fields, settings, onSaved, extra }: { fields: FieldDef[]; settings: SalonSettings; onSaved: (s: SalonSettings) => void; extra?: (v: Values, set: (n: string, v: unknown) => void) => React.ReactNode }) {
  const { m } = useAdminI18n();
  const { toast } = useFeedback();
  const form = useSchemaForm(fields, settings as unknown as Values);
  const [saving, setSaving] = useState(false);
  const save = async () => {
    setSaving(true);
    try {
      const updated = await api<SalonSettings>("admin/settings/", { method: "PATCH", body: form.payload() });
      onSaved(updated);
      form.setDirty(false);
      toast(m.common.saved);
    } catch (err) {
      form.setErrors(fieldErrors(err));
      toast(errorMessage(err, m), "error");
    } finally {
      setSaving(false);
    }
  };
  return (
    <>
      {extra?.(form.values, form.setValue)}
      <SchemaFields fields={fields} values={form.values} setValue={form.setValue} errors={form.errors} />
      <div className="sticky bottom-0 -mx-5 -mb-5 mt-6 flex items-center justify-end gap-3 rounded-b-xl border-t border-a-line bg-a-panel/95 px-5 py-3 backdrop-blur">
        {form.dirty && <span className="text-[0.78rem] text-a-warning">●</span>}
        <Button variant="primary" loading={saving} disabled={!form.dirty} onClick={save}>{m.common.saveChanges}</Button>
      </div>
    </>
  );
}

function BrandPreview({ v, m }: { v: Values; m: M }) {
  const c = (k: string) => String(v[k] || "#000000");
  return (
    <div className="mb-6 overflow-hidden rounded-2xl border border-a-line" style={{ background: c("color_background"), color: c("color_text") }}>
      <div className="relative px-6 py-7">
        <span aria-hidden className="absolute -right-10 -top-10 size-40 rounded-full opacity-60 blur-2xl" style={{ background: c("color_accent") }} />
        <p className="relative text-[0.7rem] font-semibold uppercase tracking-[0.2em]" style={{ color: c("color_accent") }}>{m.settings.preview}</p>
        <p className="relative mt-2 text-[1.6rem] leading-tight" style={{ fontFamily: v.font_preset === "modern" ? "var(--f-jost)" : v.font_preset === "editorial" ? "var(--f-playfair)" : v.font_preset === "soft" ? "var(--f-prata)" : "var(--f-cormorant)" }}>
          Lumière · ლუმიერი · Люмьер
        </p>
        <div className="relative mt-4 flex gap-2">
          <span className="rounded-full px-4 py-2 text-[0.8rem]" style={{ background: c("color_primary"), color: readableOn(c("color_primary")) }}>{m.common.confirm}</span>
          <span className="rounded-full px-4 py-2 text-[0.8rem]" style={{ background: c("color_surface") }}>{m.common.view}</span>
        </div>
      </div>
    </div>
  );
}

function HoursEditor({ m }: { m: M }) {
  const { locale } = useAdminI18n();
  const { toast } = useFeedback();
  type H = { weekday: number; opens_at: string | null; closes_at: string | null; is_closed: boolean };
  const { data, mutate } = useResource<H[]>("admin/business-hours/");
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  if (!data) return <LoadingRows rows={7} />;
  const set = (d: number, patch: Partial<H>) => { mutate(data.map((h) => (h.weekday === d ? { ...h, ...patch } : h))); setDirty(true); };
  const save = async () => {
    setSaving(true);
    try {
      const res = await api<H[]>("admin/business-hours/", { method: "PUT", body: data.map((h) => ({ ...h, opens_at: h.is_closed ? null : h.opens_at, closes_at: h.is_closed ? null : h.closes_at })) });
      mutate(res);
      setDirty(false);
      toast(m.common.saved);
    } catch (err) {
      toast(errorMessage(err, m), "error");
    } finally {
      setSaving(false);
    }
  };
  return (
    <>
      <ul className="divide-y divide-a-line rounded-xl border border-a-line">
        {data.map((h) => (
          <li key={h.weekday} className="flex flex-wrap items-center gap-4 px-4 py-3">
            <span className="w-32 text-[0.85rem] font-medium capitalize">{WEEKDAYS_LONG[locale][h.weekday]}</span>
            <Switch checked={!h.is_closed} onChange={(v) => set(h.weekday, { is_closed: !v, opens_at: h.opens_at ?? "10:00", closes_at: h.closes_at ?? "20:00" })} label={<span className="text-[0.8rem] text-a-muted">{h.is_closed ? m.settings.closed : m.settings.open}</span>} />
            {!h.is_closed && (
              <span className="flex items-center gap-1.5">
                <Input type="time" value={(h.opens_at ?? "").slice(0, 5)} onChange={(e) => set(h.weekday, { opens_at: e.target.value })} className="h-8 w-[110px]" />
                <span className="text-a-faint">–</span>
                <Input type="time" value={(h.closes_at ?? "").slice(0, 5)} onChange={(e) => set(h.weekday, { closes_at: e.target.value })} className="h-8 w-[110px]" />
              </span>
            )}
          </li>
        ))}
      </ul>
      <div className="mt-4 flex justify-end"><Button variant="primary" disabled={!dirty} loading={saving} onClick={save}>{m.common.saveChanges}</Button></div>
    </>
  );
}

type NS = Record<string, unknown> & { has_smtp_password: boolean; has_telegram_bot_token: boolean; has_whatsapp_access_token: boolean; email_delivery_mode: string; platform_email_configured: boolean };
type LogRow = { id: string; event: string; channel: string; recipient: string; subject: string; status: string; last_error: string; created_at: string; appointment_reference: string | null };

function SecretField({ has, value, onChange, onClear, m }: { has: boolean; value: unknown; onChange: (v: unknown) => void; onClear: () => void; m: M }) {
  return (
    <div className="flex gap-2">
      <Input type="password" autoComplete="new-password" value={String(value ?? "")} onChange={(e) => onChange(e.target.value)} placeholder={has ? `•••••••• (${m.settings.secretSet})` : ""} />
      {has && <Button size="md" variant="ghost" className="text-a-danger" onClick={onClear}>{m.settings.secretRemove}</Button>}
    </div>
  );
}

function NotificationsTab({ m }: { m: M }) {
  const { toast } = useFeedback();
  const { me } = useAuth();
  const { data, mutate } = useResource<NS>("admin/notification-settings/");
  const { data: log, reload: reloadLog } = useResource<Paginated<LogRow>>("admin/notification-log/", { page_size: 15 });
  const clear = async (field: string) => {
    const res = await api<NS>("admin/notification-settings/clear-secret/", { method: "POST", body: { field } });
    mutate(res);
    toast(m.common.saved);
  };
  if (!data) return <LoadingRows rows={8} />;
  const fields: FieldDef[] = [
    { name: "h_email", type: "heading", label: m.settings.emailSection },
    { name: "email_enabled", type: "switch", label: m.settings.emailEnabled },
    { name: "customer_confirmation_email", type: "switch", label: m.settings.customerConfirmation, span: 1 },
    { name: "customer_reminder_email", type: "switch", label: m.settings.customerReminder, span: 1 },
    { name: "owner_alert_emails", type: "text", label: m.settings.ownerAlerts, hint: m.settings.ownerAlertsHint },
    { name: "reply_to_email", type: "email", label: m.settings.replyTo, optional: true },
    { name: "h_reminders", type: "heading", label: m.settings.reminders },
    { name: "reminders_enabled", type: "switch", label: m.settings.remindersEnabled, span: 1 },
    { name: "reminder_hours_before", type: "number", label: m.settings.reminderHours, min: 1, max: 168, span: 1 },
    { name: "h_events", type: "heading", label: m.settings.events },
    { name: "notify_owner_new_booking", type: "switch", label: m.settings.notifyNewBooking, span: 1 },
    { name: "notify_owner_cancellation", type: "switch", label: m.settings.notifyCancellation, span: 1 },
    { name: "notify_customer_cancellation", type: "switch", label: m.settings.notifyCustomerCancellation, span: 1 },
    { name: "notify_customer_changes", type: "switch", label: m.settings.notifyCustomerChanges, span: 1 },
    { name: "h_smtp", type: "heading", label: m.settings.smtpSection },
    { name: "smtp_host", type: "text", label: m.settings.smtpHost, hint: m.settings.smtpHint, optional: true, span: 1 },
    { name: "smtp_port", type: "number", label: m.settings.smtpPort, span: 1 },
    { name: "smtp_username", type: "text", label: m.settings.smtpUser, optional: true, span: 1 },
    { name: "smtp_password", type: "custom", label: m.settings.smtpPassword, span: 1, render: (v, set) => <SecretField has={data.has_smtp_password} value={v} onChange={set} onClear={() => clear("smtp_password")} m={m} /> },
    { name: "smtp_from_email", type: "email", label: m.settings.smtpFrom, optional: true, span: 1 },
    { name: "smtp_use_tls", type: "switch", label: m.settings.smtpTls, span: 1 },
    { name: "h_tg", type: "heading", label: m.settings.telegramSection },
    { name: "telegram_enabled", type: "switch", label: m.settings.telegramEnabled, hint: m.settings.telegramHint },
    { name: "telegram_bot_token", type: "custom", label: m.settings.telegramToken, span: 1, render: (v, set) => <SecretField has={data.has_telegram_bot_token} value={v} onChange={set} onClear={() => clear("telegram_bot_token")} m={m} /> },
    { name: "telegram_chat_id", type: "text", label: m.settings.telegramChat, span: 1 },
    { name: "h_wa", type: "heading", label: m.settings.whatsappSection },
    { name: "whatsapp_enabled", type: "switch", label: m.settings.whatsappEnabled, hint: m.settings.whatsappHint },
    { name: "whatsapp_phone_number_id", type: "text", label: m.settings.whatsappPhoneId, span: 1 },
    { name: "whatsapp_access_token", type: "custom", label: m.settings.whatsappToken, span: 1, render: (v, set) => <SecretField has={data.has_whatsapp_access_token} value={v} onChange={set} onClear={() => clear("whatsapp_access_token")} m={m} /> },
    { name: "whatsapp_template_confirmation", type: "text", label: m.settings.templateConfirmation, optional: true, span: 1 },
    { name: "whatsapp_template_reminder", type: "text", label: m.settings.templateReminder, optional: true, span: 1 },
    { name: "whatsapp_template_cancellation", type: "text", label: m.settings.templateCancellation, optional: true, span: 1 },
  ];
  const test = async (channel: "email" | "telegram") => {
    try {
      await api("admin/notification-settings/test/", { method: "POST", body: { channel, recipient: me.user.email } });
      toast(m.settings.testQueued);
      setTimeout(() => void reloadLog(), 4000);
    } catch (err) {
      toast(errorMessage(err, m), "error");
    }
  };
  const statusTone: Record<string, "success" | "warning" | "danger" | "neutral"> = { sent: "success", pending: "warning", failed: "danger", skipped: "neutral" };
  const statusLabel: Record<string, string> = { sent: m.settings.statusSent, pending: m.settings.statusPending, failed: m.settings.statusFailed, skipped: m.settings.statusSkipped };

  return (
    <div className="space-y-5">
      <Card>
        <div className="mb-5 flex flex-wrap items-center gap-2 rounded-lg bg-a-hover px-4 py-3 text-[0.82rem]">
          <Mail className="size-4 text-a-muted" />
          <span className="text-a-muted">{m.settings.platformMail}:</span>
          {data.email_delivery_mode === "console" ? <Badge tone="warning">{m.settings.consoleMode}</Badge> : data.platform_email_configured || data.email_delivery_mode === "tenant_smtp" ? <Badge tone="success">{m.settings.configured}</Badge> : <Badge tone="danger">{m.settings.notConfigured}</Badge>}
          <span className="ml-auto flex gap-2">
            <Button size="sm" icon={<Send className="size-3.5" />} onClick={() => test("email")}>{m.settings.sendTest} · Email</Button>
            <Button size="sm" icon={<Send className="size-3.5" />} onClick={() => test("telegram")}>{m.settings.sendTest} · Telegram</Button>
          </span>
        </div>
        <NotificationForm fields={fields} data={data} onSaved={mutate} />
      </Card>
      <Card padded={false}>
        <div className="p-5 pb-3"><CardHeader title={m.settings.deliveryLog} /></div>
        {!log ? <LoadingRows rows={3} /> : !log.results.length ? <p className="px-5 pb-6 text-[0.85rem] text-a-faint">{m.settings.logEmpty}</p> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-[0.8rem]">
              <thead className="border-y border-a-line text-[0.7rem] uppercase tracking-wide text-a-faint">
                <tr><th className="px-5 py-2 font-medium">{m.common.date}</th><th className="px-3 py-2 font-medium">{m.settings.channel}</th><th className="px-3 py-2 font-medium">{m.settings.recipient}</th><th className="px-3 py-2 font-medium">{m.settings.event}</th><th className="px-5 py-2 font-medium">{m.common.status}</th></tr>
              </thead>
              <tbody className="divide-y divide-a-line">
                {log.results.map((r) => (
                  <tr key={r.id}>
                    <td className="whitespace-nowrap px-5 py-2.5 tabular text-a-muted">{new Date(r.created_at).toLocaleString()}</td>
                    <td className="px-3 py-2.5 capitalize">{r.channel}</td>
                    <td className="max-w-[220px] truncate px-3 py-2.5">{r.recipient}</td>
                    <td className="max-w-[280px] truncate px-3 py-2.5 text-a-muted" title={r.subject}>{r.subject || r.event}</td>
                    <td className="px-5 py-2.5"><Badge tone={statusTone[r.status]}>{statusLabel[r.status] ?? r.status}</Badge>{r.last_error && <span className="ml-2 text-[0.72rem] text-a-faint" title={r.last_error}>{r.last_error.slice(0, 40)}</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}

function NotificationForm({ fields, data, onSaved }: { fields: FieldDef[]; data: NS; onSaved: (d: NS) => void }) {
  const { m } = useAdminI18n();
  const { toast } = useFeedback();
  const form = useSchemaForm(fields, { ...data, smtp_password: "", telegram_bot_token: "", whatsapp_access_token: "" });
  const [saving, setSaving] = useState(false);
  const save = async () => {
    setSaving(true);
    try {
      const res = await api<NS>("admin/notification-settings/", { method: "PATCH", body: form.payload() });
      onSaved(res);
      form.reset({ ...res, smtp_password: "", telegram_bot_token: "", whatsapp_access_token: "" });
      toast(m.common.saved);
    } catch (err) {
      form.setErrors(fieldErrors(err));
      toast(errorMessage(err, m), "error");
    } finally {
      setSaving(false);
    }
  };
  return (
    <>
      <SchemaFields fields={fields} values={form.values} setValue={form.setValue} errors={form.errors} />
      <div className="mt-6 flex justify-end border-t border-a-line pt-4"><Button variant="primary" loading={saving} disabled={!form.dirty} onClick={save}>{m.common.saveChanges}</Button></div>
    </>
  );
}

type Member = { id: number; email: string; full_name: string; role: "owner" | "manager" | "specialist"; employee: number | null; is_active: boolean; last_login: string | null };

function TeamTab({ m }: { m: M }) {
  const tr = useTr();
  const { me } = useAuth();
  const { toast, confirm } = useFeedback();
  const { data, reload } = useResource<Member[]>("admin/team/");
  const { data: employees } = useResource<AdminEmployee[]>("admin/employees/");
  const [inviting, setInviting] = useState(false);
  const [pw, setPw] = useState<Member | null>(null);
  const empOptions = (employees ?? []).map((e) => ({ value: e.id, label: tr(e.name) }));
  const patch = async (mb: Member, body: Partial<Member>) => {
    try { await api(`admin/team/${mb.id}/`, { method: "PATCH", body }); toast(m.common.saved); void reload(); } catch (err) { toast(errorMessage(err, m), "error"); }
  };
  return (
    <Card padded={false}>
      <div className="p-5 pb-3">
        <CardHeader title={m.settings.tabTeam} description={m.settings.rolesHelp} action={<Button size="sm" variant="primary" icon={<Plus className="size-3.5" />} onClick={() => setInviting(true)}>{m.settings.invite}</Button>} />
      </div>
      {!data ? <LoadingRows rows={3} /> : (
        <ul className="divide-y divide-a-line border-t border-a-line">
          {data.map((mb) => (
            <li key={mb.id} className={cn("flex flex-wrap items-center gap-3 px-5 py-3", !mb.is_active && "opacity-55")}>
              <Avatar name={mb.full_name || mb.email} size={34} />
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{mb.full_name || mb.email}</p>
                <p className="truncate text-[0.78rem] text-a-muted">{mb.email} · {m.settings.lastLogin}: {mb.last_login ? new Date(mb.last_login).toLocaleDateString() : m.settings.neverSignedIn}</p>
              </div>
              <Select value={mb.role} onChange={(e) => patch(mb, { role: e.target.value as Member["role"] })} className="w-36" disabled={mb.email === me.user.email} aria-label={m.settings.role}>
                {(["owner", "manager", "specialist"] as const).map((r) => <option key={r} value={r}>{m.roles[r]}</option>)}
              </Select>
              {mb.role === "specialist" && (
                <Select value={mb.employee ?? ""} onChange={(e) => patch(mb, { employee: e.target.value ? Number(e.target.value) : null })} className="w-44" aria-label={m.settings.linkedProfile}>
                  <option value="">—</option>
                  {empOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                </Select>
              )}
              {mb.email !== me.user.email && (
                <div className="flex">
                  <Button size="icon" variant="ghost" className="size-8" title={m.settings.setPassword} onClick={() => setPw(mb)}><KeyRound className="size-4" /></Button>
                  <Button size="icon" variant="ghost" className="size-8" title={mb.is_active ? m.settings.deactivate : m.settings.activate} onClick={() => patch(mb, { is_active: !mb.is_active })}>{mb.is_active ? <UserX className="size-4" /> : <UserCheck className="size-4" />}</Button>
                  <Button size="icon" variant="ghost" className="size-8 text-a-danger" aria-label={m.common.delete} onClick={async () => {
                    if (!(await confirm({ title: m.common.deleteTitle, danger: true, confirmLabel: m.common.delete }))) return;
                    try { await api(`admin/team/${mb.id}/`, { method: "DELETE" }); void reload(); } catch (err) { toast(errorMessage(err, m), "error"); }
                  }}><Trash2 className="size-4" /></Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      <FormModal
        open={inviting}
        onClose={() => setInviting(false)}
        title={m.settings.invite}
        fields={[
          { name: "full_name", type: "text", label: m.settings.fullName, span: 1 },
          { name: "email", type: "email", label: m.common.email, span: 1, autoComplete: "off" },
          { name: "role", type: "select", label: m.settings.role, span: 1, options: (["manager", "specialist", "owner"] as const).map((r) => ({ value: r, label: m.roles[r] })) },
          { name: "employee", type: "select", label: m.settings.linkedProfile, allowEmpty: "—", numeric: true, span: 1, options: empOptions, hidden: (v) => v.role !== "specialist" },
          { name: "password", type: "password", label: m.settings.initialPassword, hint: m.settings.initialPasswordHint, autoComplete: "new-password" },
        ]}
        defaults={{ role: "manager" }}
        onSubmit={(payload) => api("admin/team/", { method: "POST", body: payload })}
        onSaved={() => void reload()}
      />
      <FormModal
        open={!!pw}
        onClose={() => setPw(null)}
        title={`${m.settings.setPassword} · ${pw?.email ?? ""}`}
        size="md"
        fields={[{ name: "new_password", type: "password", label: m.auth.newPassword, hint: m.auth.passwordHint, autoComplete: "new-password" }]}
        onSubmit={(payload) => api(`admin/team/${pw!.id}/set-password/`, { method: "POST", body: payload })}
      />
    </Card>
  );
}

function AccountTab({ m }: { m: M }) {
  const { me, reloadMe } = useAuth();
  const { toast } = useFeedback();
  const [pw, setPw] = useState({ current_password: "", new_password: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const profileFields: FieldDef[] = [
    { name: "full_name", type: "text", label: m.settings.fullName, span: 1 },
    { name: "phone", type: "tel", label: m.common.phone, optional: true, span: 1 },
    { name: "preferred_language", type: "select", label: m.settings.preferredLanguage, span: 1, options: (["ka", "en", "ru"] as const).map((l) => ({ value: l, label: m.common.languages[l] })) },
  ];
  const changePassword = async () => {
    setSaving(true);
    setErrors({});
    try {
      await api("auth/change-password/", { method: "POST", body: pw });
      setPw({ current_password: "", new_password: "" });
      toast(m.settings.passwordChanged);
    } catch (err) {
      setErrors(fieldErrors(err));
    } finally {
      setSaving(false);
    }
  };
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Card>
        <CardHeader title={m.settings.profile} description={me.user.email} />
        <AccountProfile fields={profileFields} onSaved={() => void reloadMe()} />
      </Card>
      <Card>
        <CardHeader title={m.settings.changePassword} />
        <div className="space-y-4">
          <div>
            <label className="mb-1.5 block text-[0.8rem] font-medium">{m.settings.currentPassword}</label>
            <Input type="password" autoComplete="current-password" value={pw.current_password} onChange={(e) => setPw({ ...pw, current_password: e.target.value })} invalid={!!errors.current_password} />
            {errors.current_password && <p className="mt-1 text-[0.78rem] text-a-danger">{errors.current_password}</p>}
          </div>
          <div>
            <label className="mb-1.5 block text-[0.8rem] font-medium">{m.auth.newPassword}</label>
            <Input type="password" autoComplete="new-password" value={pw.new_password} onChange={(e) => setPw({ ...pw, new_password: e.target.value })} invalid={!!errors.new_password} />
            <p className={cn("mt-1 text-[0.78rem]", errors.new_password ? "text-a-danger" : "text-a-faint")}>{errors.new_password || m.auth.passwordHint}</p>
          </div>
          <Button variant="primary" loading={saving} disabled={!pw.current_password || !pw.new_password} onClick={changePassword}>{m.settings.changePassword}</Button>
        </div>
      </Card>
    </div>
  );
}

function AccountProfile({ fields, onSaved }: { fields: FieldDef[]; onSaved: () => void }) {
  const { m } = useAdminI18n();
  const { me } = useAuth();
  const { toast } = useFeedback();
  const form = useSchemaForm(fields, me.user as unknown as Values);
  const [saving, setSaving] = useState(false);
  return (
    <>
      <SchemaFields fields={fields} values={form.values} setValue={form.setValue} errors={form.errors} />
      <div className="mt-5 flex justify-end">
        <Button variant="primary" loading={saving} disabled={!form.dirty} onClick={async () => {
          setSaving(true);
          try { await api("auth/me/", { method: "PATCH", body: form.payload() }); form.setDirty(false); toast(m.common.saved); onSaved(); } catch (err) { form.setErrors(fieldErrors(err)); } finally { setSaving(false); }
        }}>{m.common.saveChanges}</Button>
      </div>
    </>
  );
}

function SettingsInner() {
  const { m } = useAdminI18n();
  const { can } = useAuth();
  const params = useSearchParams();
  const { data: settings, mutate } = useResource<SalonSettings>("admin/settings/");
  const tabs: { value: Tab; label: string; show: boolean }[] = [
    { value: "business", label: m.settings.tabBusiness, show: can("settings.manage") },
    { value: "branding", label: m.settings.tabBranding, show: can("settings.manage") },
    { value: "booking", label: m.settings.tabBooking, show: can("settings.manage") },
    { value: "hours", label: m.settings.tabHours, show: can("settings.manage") || can("schedule.manage") },
    { value: "notifications", label: m.settings.tabNotifications, show: can("notifications.manage") },
    { value: "team", label: m.settings.tabTeam, show: can("team.manage") },
    { value: "account", label: m.settings.tabAccount, show: true },
  ];
  const visible = tabs.filter((t) => t.show);
  const requested = params.get("tab") as Tab | null;
  const [tab, setTab] = useState<Tab>(requested && visible.some((t) => t.value === requested) ? requested : visible[0].value);
  useEffect(() => { if (requested && visible.some((t) => t.value === requested)) setTab(requested); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [requested]);
  const saved = (s: SalonSettings) => { mutate(s); invalidate("admin/settings"); };

  return (
    <>
      <PageHeader title={m.settings.title} description={settings?.public_url ? <a href={settings.public_url} target="_blank" rel="noopener noreferrer" className="text-a-accent hover:underline">{settings.public_url}</a> : undefined} />
      <Tabs value={tab} onChange={setTab} items={visible.map((t) => ({ value: t.value, label: t.label }))} />
      {["business", "branding", "booking"].includes(tab) && (
        !settings ? <Card padded={false}><LoadingRows rows={8} /></Card> : (
          <Card>
            {tab === "business" && <SettingsForm key="b" fields={businessFields(m)} settings={settings} onSaved={saved} />}
            {tab === "branding" && (
              <SettingsForm
                key="br"
                fields={brandingFields(m)}
                settings={settings}
                onSaved={saved}
                extra={(v, set) => (
                  <>
                    <BrandPreview v={v} m={m} />
                    <p className="mb-2 text-[0.8rem] font-medium">{m.settings.presets}</p>
                    <div className="mb-6 flex flex-wrap gap-2">
                      {PALETTES.map((p) => (
                        <button key={p.name} type="button" onClick={() => Object.entries(p.c).forEach(([k, val]) => set(k, val))} className="flex items-center gap-2 rounded-full border border-a-line py-1 pl-1 pr-3 text-[0.78rem] hover:border-a-line-strong">
                          <span className="flex -space-x-1">{[p.c.color_primary, p.c.color_accent, p.c.color_surface].map((c) => <span key={c} className="size-5 rounded-full ring-2 ring-a-panel" style={{ background: c }} />)}</span>
                          {p.name}
                        </button>
                      ))}
                    </div>
                  </>
                )}
              />
            )}
            {tab === "booking" && <SettingsForm key="bk" fields={bookingFields(m)} settings={settings} onSaved={saved} />}
          </Card>
        )
      )}
      {tab === "hours" && (
        <div className="grid gap-5 xl:grid-cols-2">
          <Card><CardHeader title={m.settings.businessHours} /><HoursEditor m={m} /></Card>
          <CrudList
            path="holidays"
            title={m.settings.holidays}
            newLabel={m.settings.newHoliday}
            editLabel={m.common.edit}
            empty={m.settings.holidaysEmpty}
            fields={[
              { name: "date", type: "date", label: m.common.date, span: 1 },
              { name: "name", type: "text", label: m.settings.holidayName, optional: true, span: 1 },
              { name: "is_recurring", type: "switch", label: m.settings.recurring },
            ]}
            renderRow={(h) => <span className="flex items-center gap-2"><span className="font-medium tabular">{String(h.date)}</span><span className="text-a-muted">{String(h.name || "")}</span>{Boolean(h.is_recurring) && <Badge tone="info">{m.settings.recurring}</Badge>}</span>}
          />
        </div>
      )}
      {tab === "notifications" && <NotificationsTab m={m} />}
      {tab === "team" && <TeamTab m={m} />}
      {tab === "account" && <AccountTab m={m} />}
    </>
  );
}

export default function SettingsPage() {
  return <Suspense><SettingsInner /></Suspense>;
}
