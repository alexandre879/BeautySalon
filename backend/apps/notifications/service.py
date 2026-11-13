"""Create notification outbox rows for booking events.

Rows are created in the same database transaction as the event (outbox
pattern), so a booking and its notifications are committed atomically. The
worker (`manage.py run_worker`) delivers them asynchronously.
"""

from __future__ import annotations

from zoneinfo import ZoneInfo

from django.utils import timezone

from apps.core.i18n import translate

from .messages import format_when, labels_for, text_for
from .models import Notification, NotificationSettings

CUSTOMER_EVENTS = {"booking_received", "booking_confirmed", "booking_cancelled", "booking_rescheduled", "reminder"}
STAFF_EVENTS = {"staff_new_booking", "staff_cancellation"}


def get_settings(tenant) -> NotificationSettings:
    settings_obj, _ = NotificationSettings.objects.get_or_create(tenant=tenant)
    return settings_obj


def _context(appointment, lang: str, manage_url: str | None):
    tenant = appointment.tenant
    salon_settings = tenant.settings
    fallbacks = [salon_settings.default_language, "en", "ka", "ru"]
    tz = ZoneInfo(salon_settings.timezone)
    local_start = appointment.start_at.astimezone(tz)
    return {
        "salon": translate(salon_settings.display_name, lang, fallbacks) or tenant.name,
        "name": appointment.contact_name or appointment.customer.full_name,
        "phone": appointment.contact_phone or appointment.customer.phone,
        "service": translate(appointment.service.name, lang, fallbacks),
        "specialist": translate(appointment.employee.name, lang, fallbacks),
        "date": f"{local_start:%d.%m.%Y %H:%M}",
        "when": format_when(local_start, lang),
        "price": f"{appointment.price} {appointment.currency}",
        "reference": appointment.reference,
        "address": translate(salon_settings.address, lang, fallbacks),
        "salon_phone": salon_settings.phone,
        "policy": translate(salon_settings.cancellation_policy, lang, fallbacks),
        "manage_url": manage_url or "",
        "accent": salon_settings.color_accent,
    }


def render(event: str, appointment, lang: str, manage_url: str | None = None) -> tuple[str, str, list[str]]:
    ctx = _context(appointment, lang, manage_url)
    texts = text_for(event, lang)
    labels = labels_for(lang)
    subject = texts["subject"].format(**ctx)
    lines = [texts["intro"].format(**ctx), ""]
    lines.append(f"{labels['service']}: {ctx['service']}")
    lines.append(f"{labels['specialist']}: {ctx['specialist']}")
    lines.append(f"{labels['when']}: {ctx['when']}")
    if appointment.tenant.settings.show_prices:
        lines.append(f"{labels['price']}: {ctx['price']}")
    lines.append(f"{labels['reference']}: {ctx['reference']}")
    if event in CUSTOMER_EVENTS:
        if ctx["address"]:
            lines.append(f"{labels['address']}: {ctx['address']}")
        if ctx["salon_phone"]:
            lines.append(f"{labels['phone']}: {ctx['salon_phone']}")
        if ctx["manage_url"] and event != "booking_cancelled":
            lines += ["", f"{labels['manage']}: {ctx['manage_url']}"]
        if ctx["policy"] and event in ("booking_received", "booking_confirmed"):
            lines += ["", f"{labels['policy']}: {ctx['policy']}"]
        lines += ["", ctx["salon"]]
    # Parameters for WhatsApp templates, in a documented fixed order.
    params = [ctx["name"], ctx["service"], ctx["when"], ctx["specialist"], ctx["reference"]]
    return subject, "\n".join(lines), params


def manage_url_for(appointment, token: str | None, lang: str) -> str | None:
    if not token:
        return None
    return f"{appointment.tenant.public_base_url()}/{lang}/booking/{token}"


def enqueue_for_appointment(appointment, event: str, *, manage_token: str | None = None, scheduled_for=None) -> list[Notification]:
    tenant = appointment.tenant
    ns = get_settings(tenant)
    created: list[Notification] = []
    when = scheduled_for or timezone.now()
    token = manage_token or appointment.manage_token or None

    def add(channel, recipient, lang, *, staff=False):
        url = None if staff else manage_url_for(appointment, token, lang)
        subject, body, params = render(event, appointment, lang, url)
        created.append(
            Notification(
                tenant=tenant, appointment=appointment, event=event, channel=channel, recipient=recipient,
                language=lang, subject=subject, body=body, template_params=params, scheduled_for=when,
            )
        )

    if event in CUSTOMER_EVENTS:
        lang = appointment.language or tenant.settings.default_language
        email = appointment.contact_email or appointment.customer.email
        wants_email = {
            "booking_received": ns.customer_confirmation_email,
            "booking_confirmed": ns.customer_confirmation_email,
            "booking_cancelled": ns.notify_customer_cancellation,
            "booking_rescheduled": ns.notify_customer_changes,
            "reminder": ns.customer_reminder_email,
        }.get(event, True)
        if ns.email_enabled and email and wants_email:
            add(Notification.Channel.EMAIL, email, lang)
        template = {
            "booking_received": ns.whatsapp_template_confirmation,
            "booking_confirmed": ns.whatsapp_template_confirmation,
            "reminder": ns.whatsapp_template_reminder,
            "booking_cancelled": ns.whatsapp_template_cancellation,
        }.get(event)
        phone = appointment.contact_phone or appointment.customer.phone
        if ns.whatsapp_enabled and template and phone:
            add(Notification.Channel.WHATSAPP, phone, lang)
    elif event in STAFF_EVENTS:
        wanted = ns.notify_owner_new_booking if event == "staff_new_booking" else ns.notify_owner_cancellation
        if wanted:
            lang = tenant.settings.default_language
            if ns.email_enabled:
                for email in ns.owner_emails():
                    add(Notification.Channel.EMAIL, email, lang, staff=True)
            if ns.telegram_enabled and ns.telegram_chat_id:
                add(Notification.Channel.TELEGRAM, ns.telegram_chat_id, lang, staff=True)

    if created:
        Notification.objects.bulk_create(created)
    return created


def enqueue_test(tenant, channel: str, recipient: str, lang: str) -> Notification:
    texts = text_for("test", lang)
    salon = translate(tenant.settings.display_name, lang, [tenant.settings.default_language]) or tenant.name
    return Notification.objects.create(
        tenant=tenant, event=Notification.Event.TEST, channel=channel, recipient=recipient, language=lang,
        subject=texts["subject"].format(salon=salon), body=texts["intro"].format(salon=salon),
        template_params=[], scheduled_for=timezone.now(),
    )
