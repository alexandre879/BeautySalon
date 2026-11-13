import uuid

from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models

from apps.core.fields import EncryptedTextField
from apps.core.models import TenantOwnedModel, TimeStampedModel


class NotificationSettings(TimeStampedModel):
    """Per-salon notification preferences and integration credentials.

    Secrets are encrypted at rest and never returned by the API.
    """

    tenant = models.OneToOneField("tenants.Tenant", on_delete=models.CASCADE, primary_key=True,
                                  related_name="notification_settings")

    # Email
    email_enabled = models.BooleanField(default=True)
    customer_confirmation_email = models.BooleanField(default=True)
    customer_reminder_email = models.BooleanField(default=True)
    owner_alert_emails = models.CharField(max_length=500, blank=True, help_text="Comma-separated addresses for staff alerts")
    reply_to_email = models.EmailField(blank=True)
    smtp_host = models.CharField(max_length=255, blank=True, help_text="Leave empty to use the platform mail server")
    smtp_port = models.PositiveIntegerField(default=587)
    smtp_username = models.CharField(max_length=255, blank=True)
    smtp_password = EncryptedTextField(blank=True)
    smtp_use_tls = models.BooleanField(default=True)
    smtp_from_email = models.EmailField(blank=True)

    # Reminders
    reminders_enabled = models.BooleanField(default=True)
    reminder_hours_before = models.PositiveIntegerField(default=24, validators=[MinValueValidator(1), MaxValueValidator(168)])

    # Telegram (staff alerts)
    telegram_enabled = models.BooleanField(default=False)
    telegram_bot_token = EncryptedTextField(blank=True)
    telegram_chat_id = models.CharField(max_length=64, blank=True)

    # WhatsApp Business Cloud API (customer messages via approved templates)
    whatsapp_enabled = models.BooleanField(default=False)
    whatsapp_phone_number_id = models.CharField(max_length=64, blank=True)
    whatsapp_access_token = EncryptedTextField(blank=True)
    whatsapp_template_confirmation = models.CharField(max_length=120, blank=True)
    whatsapp_template_reminder = models.CharField(max_length=120, blank=True)
    whatsapp_template_cancellation = models.CharField(max_length=120, blank=True)

    # Event toggles
    notify_owner_new_booking = models.BooleanField(default=True)
    notify_owner_cancellation = models.BooleanField(default=True)
    notify_customer_cancellation = models.BooleanField(default=True)
    notify_customer_changes = models.BooleanField(default=True)

    def __str__(self):
        return f"Notifications for {self.tenant_id}"

    @property
    def telegram_configured(self) -> bool:
        return bool(self.telegram_bot_token and self.telegram_chat_id)

    @property
    def whatsapp_configured(self) -> bool:
        return bool(self.whatsapp_phone_number_id and self.whatsapp_access_token)

    def owner_emails(self) -> list[str]:
        return [e.strip() for e in self.owner_alert_emails.split(",") if e.strip()]


class Notification(TenantOwnedModel):
    """Outbox row. Created transactionally with the event, delivered by the worker."""

    class Channel(models.TextChoices):
        EMAIL = "email", "Email"
        TELEGRAM = "telegram", "Telegram"
        WHATSAPP = "whatsapp", "WhatsApp"

    class Event(models.TextChoices):
        BOOKING_RECEIVED = "booking_received", "Booking received (pending)"
        BOOKING_CONFIRMED = "booking_confirmed", "Booking confirmed"
        BOOKING_CANCELLED = "booking_cancelled", "Booking cancelled"
        BOOKING_RESCHEDULED = "booking_rescheduled", "Booking changed"
        REMINDER = "reminder", "Reminder"
        STAFF_NEW_BOOKING = "staff_new_booking", "Staff: new booking"
        STAFF_CANCELLATION = "staff_cancellation", "Staff: cancellation"
        PASSWORD_RESET = "password_reset", "Password reset"
        TEST = "test", "Test message"

    class Status(models.TextChoices):
        PENDING = "pending", "Pending"
        SENT = "sent", "Sent"
        FAILED = "failed", "Failed"
        SKIPPED = "skipped", "Skipped"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    appointment = models.ForeignKey("booking.Appointment", null=True, blank=True, on_delete=models.SET_NULL,
                                    related_name="notifications")
    event = models.CharField(max_length=30, choices=Event.choices)
    channel = models.CharField(max_length=20, choices=Channel.choices)
    recipient = models.CharField(max_length=255)
    language = models.CharField(max_length=5, default="ka")
    subject = models.CharField(max_length=255, blank=True)
    body = models.TextField()
    template_params = models.JSONField(default=list, blank=True, help_text="Parameters for WhatsApp templates")
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.PENDING, db_index=True)
    attempts = models.PositiveSmallIntegerField(default=0)
    last_error = models.TextField(blank=True)
    scheduled_for = models.DateTimeField(db_index=True)
    sent_at = models.DateTimeField(null=True, blank=True)
    provider_message_id = models.CharField(max_length=120, blank=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [models.Index(fields=["status", "scheduled_for"]), models.Index(fields=["tenant", "-created_at"])]
