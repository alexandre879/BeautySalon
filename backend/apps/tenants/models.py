import re
import uuid
from zoneinfo import available_timezones

from django.conf import settings
from django.contrib.postgres.fields import ArrayField
from django.core.exceptions import ValidationError
from django.core.validators import MaxValueValidator, MinValueValidator, RegexValidator
from django.db import models

from apps.core.fields import TranslatedField
from apps.core.models import TenantOwnedModel, TimeStampedModel

hex_color = RegexValidator(r"^#[0-9a-fA-F]{6}$", "Use a 6-digit hex colour like #B08D57.")
DOMAIN_RE = re.compile(r"^(?=.{1,253}$)(?!-)[a-z0-9-]{1,63}(?<!-)(\.(?!-)[a-z0-9-]{1,63}(?<!-))*$")


def validate_timezone(value):
    if value not in available_timezones():
        raise ValidationError(f"Unknown timezone '{value}'.")


def validate_languages(value):
    for code in value or []:
        if code not in settings.SUPPORTED_LANGUAGES:
            raise ValidationError(f"Unsupported language '{code}'.")


class Plan(TimeStampedModel):
    """Subscription plan offered by the platform."""

    code = models.SlugField(max_length=40, unique=True)
    name = models.CharField(max_length=80)
    monthly_price = models.DecimalField(max_digits=10, decimal_places=2, default=0)
    currency = models.CharField(max_length=3, default="GEL")
    max_employees = models.PositiveIntegerField(null=True, blank=True, help_text="Empty = unlimited")
    max_staff_accounts = models.PositiveIntegerField(null=True, blank=True, help_text="Empty = unlimited")
    allow_custom_domain = models.BooleanField(default=True)
    is_active = models.BooleanField(default=True)
    sort_order = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["sort_order", "monthly_price"]

    def __str__(self):
        return self.name


class Tenant(TimeStampedModel):
    class Status(models.TextChoices):
        ACTIVE = "active", "Active"
        TRIAL = "trial", "Trial"
        SUSPENDED = "suspended", "Suspended"
        CANCELLED = "cancelled", "Cancelled"

    class SubscriptionStatus(models.TextChoices):
        TRIALING = "trialing", "Trialing"
        ACTIVE = "active", "Active"
        PAST_DUE = "past_due", "Past due"
        CANCELLED = "cancelled", "Cancelled"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    name = models.CharField(max_length=150, help_text="Legal / internal business name")
    slug = models.SlugField(max_length=63, unique=True, help_text="Used for the default subdomain")
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.TRIAL, db_index=True)
    is_demo = models.BooleanField(default=False, help_text="Demonstration tenant. Never mix with real data.")
    plan = models.ForeignKey(Plan, null=True, blank=True, on_delete=models.SET_NULL, related_name="tenants")
    subscription_status = models.CharField(
        max_length=20, choices=SubscriptionStatus.choices, default=SubscriptionStatus.TRIALING
    )
    trial_ends_at = models.DateField(null=True, blank=True)
    current_period_end = models.DateField(null=True, blank=True)
    contact_email = models.EmailField(blank=True, help_text="Platform contact for billing")
    internal_notes = models.TextField(blank=True)
    content_version = models.PositiveIntegerField(default=1, help_text="Bumped on content changes (cache key)")

    class Meta:
        ordering = ["name"]

    def __str__(self):
        return self.name

    @property
    def is_operational(self) -> bool:
        return self.status in (self.Status.ACTIVE, self.Status.TRIAL)

    def primary_host(self) -> str:
        domain = self.domains.filter(is_primary=True).first() or self.domains.first()
        if domain:
            return domain.domain
        root = settings.PLATFORM_ROOT_DOMAIN
        return f"{self.slug}.{root}"

    def public_base_url(self) -> str:
        host = self.primary_host()
        port = settings.PUBLIC_SITE_PORT
        suffix = f":{port}" if port and port not in ("80", "443") else ""
        return f"{settings.PUBLIC_SITE_SCHEME}://{host}{suffix}"

    def bump_content_version(self):
        Tenant.objects.filter(pk=self.pk).update(content_version=models.F("content_version") + 1)


class Domain(TimeStampedModel):
    tenant = models.ForeignKey(Tenant, on_delete=models.CASCADE, related_name="domains")
    domain = models.CharField(max_length=253, unique=True, help_text="Hostname without scheme or port")
    is_primary = models.BooleanField(default=False)
    is_verified = models.BooleanField(default=False)

    class Meta:
        ordering = ["-is_primary", "domain"]
        constraints = [
            models.UniqueConstraint(
                fields=["tenant"], condition=models.Q(is_primary=True), name="one_primary_domain_per_tenant"
            )
        ]

    def clean(self):
        self.domain = (self.domain or "").strip().lower().rstrip(".")
        if not DOMAIN_RE.match(self.domain):
            raise ValidationError({"domain": "Enter a valid hostname such as salon.example.com"})

    def save(self, *args, **kwargs):
        self.domain = (self.domain or "").strip().lower().rstrip(".")
        super().save(*args, **kwargs)

    def __str__(self):
        return self.domain


class SalonSettings(TimeStampedModel):
    """Branding, contact, localisation and booking configuration of a salon."""

    class FontPreset(models.TextChoices):
        CLASSIC = "classic", "Classic elegance (Cormorant + Manrope)"
        MODERN = "modern", "Modern minimal (Jost)"
        EDITORIAL = "editorial", "Editorial (Playfair Display + Inter)"
        SOFT = "soft", "Soft luxury (Prata + Montserrat)"

    class HeroStyle(models.TextChoices):
        FULL = "full", "Full-bleed image"
        SPLIT = "split", "Split image and text"
        MINIMAL = "minimal", "Typographic"

    tenant = models.OneToOneField(Tenant, on_delete=models.CASCADE, primary_key=True, related_name="settings")

    # Identity
    display_name = TranslatedField()
    tagline = TranslatedField()
    short_description = TranslatedField()
    logo = models.ForeignKey("cms.MediaAsset", null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    logo_light = models.ForeignKey(
        "cms.MediaAsset", null=True, blank=True, on_delete=models.SET_NULL, related_name="+",
        help_text="Variant for dark backgrounds"
    )
    favicon = models.ForeignKey("cms.MediaAsset", null=True, blank=True, on_delete=models.SET_NULL, related_name="+")

    # Branding
    color_primary = models.CharField(max_length=7, default="#1F1A17", validators=[hex_color])
    color_accent = models.CharField(max_length=7, default="#B08D57", validators=[hex_color])
    color_background = models.CharField(max_length=7, default="#FAF7F2", validators=[hex_color])
    color_surface = models.CharField(max_length=7, default="#F1EBE2", validators=[hex_color])
    color_text = models.CharField(max_length=7, default="#1F1A17", validators=[hex_color])
    font_preset = models.CharField(max_length=20, choices=FontPreset.choices, default=FontPreset.CLASSIC)
    hero_style = models.CharField(max_length=20, choices=HeroStyle.choices, default=HeroStyle.FULL)
    rounded_corners = models.BooleanField(default=False)

    # Contact
    phone = models.CharField(max_length=32, blank=True)
    phone_secondary = models.CharField(max_length=32, blank=True)
    email = models.EmailField(blank=True)
    whatsapp = models.CharField(max_length=32, blank=True, help_text="International format, e.g. +995555123456")
    instagram_url = models.URLField(blank=True)
    facebook_url = models.URLField(blank=True)
    tiktok_url = models.URLField(blank=True)
    telegram_url = models.URLField(blank=True)
    address = TranslatedField()
    city = TranslatedField()
    latitude = models.DecimalField(max_digits=9, decimal_places=6, null=True, blank=True)
    longitude = models.DecimalField(max_digits=9, decimal_places=6, null=True, blank=True)
    google_maps_url = models.URLField(blank=True, max_length=500)

    # Localisation
    timezone = models.CharField(max_length=64, default="Asia/Tbilisi", validators=[validate_timezone])
    currency = models.CharField(max_length=3, default="GEL")
    default_language = models.CharField(max_length=5, default="ka")
    enabled_languages = ArrayField(
        models.CharField(max_length=5), default=list, blank=True, validators=[validate_languages]
    )

    # Booking configuration
    booking_enabled = models.BooleanField(default=True)
    slot_interval_minutes = models.PositiveIntegerField(
        default=15, validators=[MinValueValidator(5), MaxValueValidator(120)]
    )
    min_booking_notice_minutes = models.PositiveIntegerField(default=120, validators=[MaxValueValidator(60 * 24 * 14)])
    max_booking_days_ahead = models.PositiveIntegerField(
        default=60, validators=[MinValueValidator(1), MaxValueValidator(365)]
    )
    cancellation_notice_hours = models.PositiveIntegerField(default=24, validators=[MaxValueValidator(24 * 30)])
    auto_confirm_bookings = models.BooleanField(default=False)
    allow_any_specialist = models.BooleanField(default=True)
    require_customer_email = models.BooleanField(default=False)
    show_prices = models.BooleanField(default=True)
    cancellation_policy = TranslatedField()
    booking_note = TranslatedField(help_text="Shown to customers on the booking page")

    # SEO defaults
    meta_title = TranslatedField()
    meta_description = TranslatedField()
    og_image = models.ForeignKey("cms.MediaAsset", null=True, blank=True, on_delete=models.SET_NULL, related_name="+")

    class Meta:
        verbose_name_plural = "salon settings"

    def __str__(self):
        return f"Settings for {self.tenant}"

    def clean(self):
        langs = self.enabled_languages or []
        if langs and self.default_language not in langs:
            raise ValidationError({"default_language": "Default language must be one of the enabled languages."})

    @property
    def languages(self) -> list[str]:
        return self.enabled_languages or [self.default_language]


class BusinessHours(TenantOwnedModel):
    """Opening hours of the salon per weekday (0 = Monday)."""

    weekday = models.PositiveSmallIntegerField(validators=[MaxValueValidator(6)])
    opens_at = models.TimeField(null=True, blank=True)
    closes_at = models.TimeField(null=True, blank=True)
    is_closed = models.BooleanField(default=False)

    class Meta:
        ordering = ["weekday"]
        constraints = [models.UniqueConstraint(fields=["tenant", "weekday"], name="unique_business_hours_weekday")]

    def clean(self):
        if not self.is_closed:
            if not self.opens_at or not self.closes_at:
                raise ValidationError("Opening and closing time are required unless the day is closed.")
            if self.opens_at >= self.closes_at:
                raise ValidationError("Closing time must be after opening time.")


class Holiday(TenantOwnedModel):
    """A date when the whole salon is closed."""

    date = models.DateField()
    name = models.CharField(max_length=120, blank=True)
    is_recurring = models.BooleanField(default=False, help_text="Repeats every year on the same day")

    class Meta:
        ordering = ["date"]
        constraints = [models.UniqueConstraint(fields=["tenant", "date"], name="unique_holiday_date")]

    def __str__(self):
        return f"{self.date} {self.name}"
