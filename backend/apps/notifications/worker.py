"""Background delivery of the notification outbox and scheduling of reminders."""

from __future__ import annotations

import logging
from datetime import timedelta

from django.conf import settings
from django.db import transaction
from django.utils import timezone

from .channels import SENDERS, NotConfigured
from .models import Notification, NotificationSettings
from .service import enqueue_for_appointment

logger = logging.getLogger("apps.notifications")


def schedule_reminders(now=None) -> int:
    """Queue reminders for upcoming appointments according to each salon's settings."""
    from apps.booking.models import Appointment

    now = now or timezone.now()
    count = 0
    for ns in NotificationSettings.objects.filter(reminders_enabled=True).select_related("tenant"):
        if not ns.tenant.is_operational:
            continue
        window_end = now + timedelta(hours=ns.reminder_hours_before)
        due = Appointment.objects.select_related("tenant__settings", "customer", "service", "employee").filter(
            tenant=ns.tenant,
            status__in=[Appointment.Status.PENDING, Appointment.Status.CONFIRMED],
            reminder_sent_at__isnull=True,
            start_at__gt=now,
            start_at__lte=window_end,
        )
        for appt in due:
            with transaction.atomic():
                locked = Appointment.objects.select_for_update(skip_locked=True).filter(
                    pk=appt.pk, reminder_sent_at__isnull=True
                ).first()
                if locked is None:
                    continue
                # Bookings made inside the reminder window already got a confirmation.
                if appt.created_at > appt.start_at - timedelta(hours=ns.reminder_hours_before):
                    Appointment.objects.filter(pk=appt.pk).update(reminder_sent_at=now)
                    continue
                enqueue_for_appointment(appt, Notification.Event.REMINDER)
                Appointment.objects.filter(pk=appt.pk).update(reminder_sent_at=now)
                count += 1
    return count


def deliver_pending(batch_size: int = 50, now=None) -> dict[str, int]:
    now = now or timezone.now()
    stats = {"sent": 0, "failed": 0, "skipped": 0, "retry": 0}
    # Claim a batch with a short lease so several workers never send the same
    # message, without holding a transaction open during network calls. If a
    # worker dies mid-send, the lease expires and the message is retried.
    with transaction.atomic():
        ids = list(
            Notification.objects.select_for_update(skip_locked=True)
            .filter(status=Notification.Status.PENDING, scheduled_for__lte=now)
            .order_by("scheduled_for")
            .values_list("id", flat=True)[:batch_size]
        )
        Notification.objects.filter(id__in=ids).update(scheduled_for=now + timedelta(minutes=10))

    for note in Notification.objects.select_related("tenant__settings").filter(id__in=ids):
        ns, _ = NotificationSettings.objects.get_or_create(tenant=note.tenant)
        sender = SENDERS.get(note.channel)
        note.attempts += 1
        try:
            if sender is None:
                raise NotConfigured(f"Unknown channel {note.channel}")
            note.provider_message_id = sender(note, ns) or ""
            note.status = Notification.Status.SENT
            note.sent_at = timezone.now()
            note.last_error = ""
            stats["sent"] += 1
        except NotConfigured as exc:
            note.status = Notification.Status.SKIPPED
            note.last_error = str(exc)
            stats["skipped"] += 1
        except Exception as exc:  # noqa: BLE001 - record any provider failure
            note.last_error = str(exc)[:1000]
            if note.attempts >= settings.NOTIFICATION_MAX_ATTEMPTS:
                note.status = Notification.Status.FAILED
                stats["failed"] += 1
            else:
                note.scheduled_for = timezone.now() + timedelta(minutes=2 ** note.attempts)
                stats["retry"] += 1
            logger.warning("Notification %s delivery failed: %s", note.pk, exc)
        note.save(update_fields=["status", "attempts", "last_error", "sent_at", "provider_message_id",
                                 "scheduled_for", "updated_at"])
    return stats


def run_once() -> dict[str, int]:
    reminders = schedule_reminders()
    stats = deliver_pending()
    stats["reminders_queued"] = reminders
    return stats
