import hashlib
import re
import secrets
import uuid

from django.conf import settings
from django.contrib.postgres.constraints import ExclusionConstraint
from django.contrib.postgres.fields import DateTimeRangeField, RangeBoundary, RangeOperators
from django.core.validators import MinValueValidator
from django.db import models
from django.db.models import Func, Q

from apps.core.fields import EncryptedTextField
from apps.core.models import TenantOwnedModel

REFERENCE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"


def normalize_phone(raw: str) -> str:
    """Normalise a phone number for display: keep a leading + and digits."""
    raw = (raw or "").strip()
    if raw.startswith("00"):
        raw = "+" + raw[2:]
    digits = re.sub(r"\D", "", raw)
    return ("+" + digits) if raw.startswith("+") else digits


def phone_key(raw: str) -> str:
    """Matching key so '+995 555 12 34 56' and '555123456' identify the same customer.

    The last nine digits are the subscriber number in Georgia and are unique
    enough for matching within a single salon's customer base elsewhere.
    """
    digits = re.sub(r"\D", "", raw or "")
    return digits[-9:] if len(digits) >= 9 else digits


def generate_reference() -> str:
    return "".join(secrets.choice(REFERENCE_ALPHABET) for _ in range(8))


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


class TsTzRange(Func):
    function = "TSTZRANGE"
    output_field = DateTimeRangeField()


class Customer(TenantOwnedModel):
    full_name = models.CharField(max_length=150)
    phone = models.CharField(max_length=32)
    phone_key = models.CharField(max_length=20, db_index=True)
    email = models.EmailField(blank=True)
    preferred_language = models.CharField(max_length=5, blank=True)
    notes = models.TextField(blank=True, help_text="Internal notes, never shown to the customer")
    marketing_consent = models.BooleanField(default=False)
    is_demo = models.BooleanField(default=False)

    class Meta:
        ordering = ["full_name"]
        constraints = [models.UniqueConstraint(fields=["tenant", "phone_key"], name="unique_customer_phone")]
        indexes = [models.Index(fields=["tenant", "full_name"])]

    def save(self, *args, **kwargs):
        self.phone = normalize_phone(self.phone)
        self.phone_key = phone_key(self.phone)
        if self.email:
            self.email = self.email.strip().lower()
        super().save(*args, **kwargs)

    def __str__(self):
        return f"{self.full_name} ({self.phone})"


class Appointment(TenantOwnedModel):
    class Status(models.TextChoices):
        PENDING = "pending", "Pending"
        CONFIRMED = "confirmed", "Confirmed"
        COMPLETED = "completed", "Completed"
        CANCELLED = "cancelled", "Cancelled"
        NO_SHOW = "no_show", "No-show"

    class Source(models.TextChoices):
        ONLINE = "online", "Online booking"
        ADMIN = "admin", "Created by staff"
        PHONE = "phone", "Phone"
        WALK_IN = "walk_in", "Walk-in"

    # Statuses that occupy the specialist's time.
    BLOCKING_STATUSES = (Status.PENDING, Status.CONFIRMED, Status.COMPLETED)

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    reference = models.CharField(max_length=12, default=generate_reference)
    customer = models.ForeignKey(Customer, on_delete=models.PROTECT, related_name="appointments")
    employee = models.ForeignKey("staff.Employee", on_delete=models.PROTECT, related_name="appointments")
    service = models.ForeignKey("catalog.Service", on_delete=models.PROTECT, related_name="appointments")
    start_at = models.DateTimeField()
    end_at = models.DateTimeField(help_text="End of the service")
    blocked_until = models.DateTimeField(help_text="End of the service plus buffer time")
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.PENDING, db_index=True)
    source = models.CharField(max_length=20, choices=Source.choices, default=Source.ONLINE)

    original_price = models.DecimalField(max_digits=10, decimal_places=2, default=0)
    price = models.DecimalField(max_digits=10, decimal_places=2, default=0, validators=[MinValueValidator(0)])
    currency = models.CharField(max_length=3, default="GEL")
    offer = models.ForeignKey("catalog.Offer", null=True, blank=True, on_delete=models.SET_NULL, related_name="+")

    # What the customer entered at booking time (the customer record is not
    # overwritten by public bookings).
    contact_name = models.CharField(max_length=150, blank=True)
    contact_phone = models.CharField(max_length=32, blank=True)
    contact_email = models.EmailField(blank=True)
    language = models.CharField(max_length=5, default="ka")
    customer_note = models.TextField(blank=True, max_length=1000)
    internal_note = models.TextField(blank=True)

    manage_token_hash = models.CharField(max_length=64, blank=True, db_index=True)
    # Encrypted copy so reminders can include the customer's manage link.
    manage_token = EncryptedTextField(blank=True)
    confirmed_at = models.DateTimeField(null=True, blank=True)
    cancelled_at = models.DateTimeField(null=True, blank=True)
    cancelled_by = models.CharField(max_length=20, blank=True, help_text="customer / staff")
    cancellation_reason = models.CharField(max_length=300, blank=True)
    completed_at = models.DateTimeField(null=True, blank=True)
    reminder_sent_at = models.DateTimeField(null=True, blank=True)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL,
                                   related_name="+")
    is_demo = models.BooleanField(default=False)

    class Meta:
        ordering = ["start_at"]
        indexes = [
            models.Index(fields=["tenant", "start_at"]),
            models.Index(fields=["tenant", "status", "start_at"]),
            models.Index(fields=["employee", "start_at"]),
            models.Index(fields=["customer", "start_at"]),
        ]
        constraints = [
            models.UniqueConstraint(fields=["tenant", "reference"], name="unique_appointment_reference"),
            models.CheckConstraint(condition=Q(start_at__lt=models.F("end_at")), name="appointment_valid_range"),
            models.CheckConstraint(condition=Q(end_at__lte=models.F("blocked_until")), name="appointment_valid_buffer"),
            # The core double-booking guarantee: two time-blocking appointments
            # of the same specialist can never overlap, even under concurrency.
            ExclusionConstraint(
                name="exclude_overlapping_appointments",
                expressions=[
                    (TsTzRange("start_at", "blocked_until", RangeBoundary()), RangeOperators.OVERLAPS),
                    ("employee", RangeOperators.EQUAL),
                ],
                condition=Q(status__in=["pending", "confirmed", "completed"]),
            ),
        ]

    def __str__(self):
        return f"{self.reference} {self.start_at:%Y-%m-%d %H:%M}"

    def issue_manage_token(self) -> str:
        token = secrets.token_urlsafe(32)
        self.manage_token_hash = hash_token(token)
        self.manage_token = token
        return token


class Payment(TenantOwnedModel):
    """A recorded payment. Revenue analytics are computed exclusively from these rows."""

    class Method(models.TextChoices):
        CASH = "cash", "Cash"
        CARD = "card", "Card"
        BANK_TRANSFER = "bank_transfer", "Bank transfer"
        ONLINE = "online", "Online"
        GIFT_CARD = "gift_card", "Gift card"
        OTHER = "other", "Other"

    class Status(models.TextChoices):
        PAID = "paid", "Paid"
        REFUNDED = "refunded", "Refunded"
        VOID = "void", "Void"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    appointment = models.ForeignKey(Appointment, null=True, blank=True, on_delete=models.SET_NULL, related_name="payments")
    customer = models.ForeignKey(Customer, null=True, blank=True, on_delete=models.SET_NULL, related_name="payments")
    amount = models.DecimalField(max_digits=10, decimal_places=2, validators=[MinValueValidator(0)])
    tip_amount = models.DecimalField(max_digits=10, decimal_places=2, default=0, validators=[MinValueValidator(0)])
    currency = models.CharField(max_length=3, default="GEL")
    method = models.CharField(max_length=20, choices=Method.choices, default=Method.CASH)
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.PAID, db_index=True)
    paid_at = models.DateTimeField()
    # Future payment-provider integration (e.g. Stripe, TBC Pay, BOG iPay).
    provider = models.CharField(max_length=30, default="manual")
    provider_reference = models.CharField(max_length=120, blank=True)
    note = models.CharField(max_length=300, blank=True)
    recorded_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL,
                                    related_name="+")
    is_demo = models.BooleanField(default=False)

    class Meta:
        ordering = ["-paid_at"]
        indexes = [models.Index(fields=["tenant", "status", "paid_at"])]
