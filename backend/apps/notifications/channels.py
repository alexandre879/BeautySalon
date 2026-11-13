"""Delivery adapters. Each raises NotConfigured when credentials are missing,
which the worker records as `skipped` — integrations never pretend to work."""

from __future__ import annotations

import html
import json
import urllib.error
import urllib.request

from django.conf import settings
from django.core.mail import EmailMultiAlternatives, get_connection


class NotConfigured(Exception):
    pass


class DeliveryError(Exception):
    pass


def _post_json(url: str, payload: dict, headers: dict | None = None, timeout: int = 15) -> dict:
    data = json.dumps(payload).encode()
    req = urllib.request.Request(url, data=data, method="POST",
                                 headers={"Content-Type": "application/json", **(headers or {})})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:  # noqa: S310 - fixed https endpoints
            return json.loads(resp.read().decode() or "{}")
    except urllib.error.HTTPError as exc:
        body = exc.read().decode(errors="replace")[:500]
        raise DeliveryError(f"HTTP {exc.code}: {body}") from exc
    except urllib.error.URLError as exc:
        raise DeliveryError(f"Network error: {exc.reason}") from exc


def _html_email(subject: str, body: str, accent: str) -> str:
    paragraphs = "".join(
        f'<p style="margin:0 0 10px;line-height:1.55">{html.escape(line)}</p>' if line else '<div style="height:8px"></div>'
        for line in body.split("\n")
    )
    return (
        '<div style="background:#f6f3ee;padding:32px 12px;font-family:Helvetica,Arial,sans-serif;color:#221d1a">'
        '<div style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:6px;overflow:hidden">'
        f'<div style="height:4px;background:{accent}"></div>'
        f'<div style="padding:28px 28px 20px"><h1 style="font-size:19px;font-weight:600;margin:0 0 18px">{html.escape(subject)}</h1>'
        f"{paragraphs}</div></div></div>"
    )


def send_email(notification, ns) -> str:
    use_tenant_smtp = bool(ns.smtp_host)
    if not use_tenant_smtp and settings.EMAIL_DELIVERY == "smtp" and not settings.EMAIL_HOST:
        raise NotConfigured("No mail server configured (set EMAIL_HOST or the salon SMTP settings).")
    connection = None
    from_email = settings.DEFAULT_FROM_EMAIL
    if use_tenant_smtp:
        connection = get_connection(
            "django.core.mail.backends.smtp.EmailBackend",
            host=ns.smtp_host, port=ns.smtp_port, username=ns.smtp_username or None,
            password=ns.smtp_password or None, use_tls=ns.smtp_use_tls, timeout=15,
        )
        from_email = ns.smtp_from_email or ns.smtp_username or from_email
    accent = getattr(notification.tenant.settings, "color_accent", "#B08D57")
    message = EmailMultiAlternatives(
        subject=notification.subject, body=notification.body, from_email=from_email, to=[notification.recipient],
        reply_to=[ns.reply_to_email] if ns.reply_to_email else None, connection=connection,
    )
    message.attach_alternative(_html_email(notification.subject, notification.body, accent), "text/html")
    sent = message.send(fail_silently=False)
    if not sent:
        raise DeliveryError("Mail server did not accept the message.")
    return ""


def send_telegram(notification, ns) -> str:
    if not ns.telegram_configured:
        raise NotConfigured("Telegram bot token or chat id missing.")
    url = f"{settings.TELEGRAM_API_BASE}/bot{ns.telegram_bot_token}/sendMessage"
    text = f"{notification.subject}\n\n{notification.body}" if notification.subject else notification.body
    result = _post_json(url, {"chat_id": notification.recipient, "text": text[:4000], "disable_web_page_preview": True})
    if not result.get("ok"):
        raise DeliveryError(str(result)[:500])
    return str(result.get("result", {}).get("message_id", ""))


def send_whatsapp(notification, ns) -> str:
    if not ns.whatsapp_configured:
        raise NotConfigured("WhatsApp phone number id or access token missing.")
    template = {
        "booking_received": ns.whatsapp_template_confirmation,
        "booking_confirmed": ns.whatsapp_template_confirmation,
        "reminder": ns.whatsapp_template_reminder,
        "booking_cancelled": ns.whatsapp_template_cancellation,
    }.get(notification.event)
    if not template:
        raise NotConfigured(f"No approved WhatsApp template configured for '{notification.event}'.")
    to = "".join(ch for ch in notification.recipient if ch.isdigit())
    payload = {
        "messaging_product": "whatsapp",
        "to": to,
        "type": "template",
        "template": {
            "name": template,
            "language": {"code": notification.language},
            "components": [{"type": "body", "parameters": [{"type": "text", "text": str(p)} for p in notification.template_params]}],
        },
    }
    url = f"{settings.WHATSAPP_API_BASE}/{ns.whatsapp_phone_number_id}/messages"
    result = _post_json(url, payload, headers={"Authorization": f"Bearer {ns.whatsapp_access_token}"})
    messages = result.get("messages") or []
    return messages[0].get("id", "") if messages else ""


SENDERS = {"email": send_email, "telegram": send_telegram, "whatsapp": send_whatsapp}
