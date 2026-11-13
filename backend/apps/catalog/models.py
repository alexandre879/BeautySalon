from __future__ import annotations

from dataclasses import dataclass
from datetime import date
from decimal import ROUND_HALF_UP, Decimal

from django.core.exceptions import ValidationError
from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models
from django.db.models import Q

from apps.core.fields import TranslatedField
from apps.core.models import TenantOwnedModel


class ServiceCategory(TenantOwnedModel):
    name = TranslatedField()
    slug = models.SlugField(max_length=80)
    description = TranslatedField()
    image = models.ForeignKey("cms.MediaAsset", null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    order = models.PositiveIntegerField(default=0)
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ["order", "id"]
        verbose_name_plural = "service categories"
        constraints = [models.UniqueConstraint(fields=["tenant", "slug"], name="unique_service_category_slug")]

    def __str__(self):
        return self.slug


class Service(TenantOwnedModel):
    category = models.ForeignKey(
        ServiceCategory, null=True, blank=True, on_delete=models.SET_NULL, related_name="services"
    )
    name = TranslatedField()
    slug = models.SlugField(max_length=100)
    short_description = TranslatedField()
    description = TranslatedField()
    duration_minutes = models.PositiveIntegerField(validators=[MinValueValidator(5), MaxValueValidator(12 * 60)])
    buffer_after_minutes = models.PositiveIntegerField(
        default=0, validators=[MaxValueValidator(240)], help_text="Cleanup / preparation time blocked after the service"
    )
    price = models.DecimalField(max_digits=10, decimal_places=2, validators=[MinValueValidator(0)])
    promo_price = models.DecimalField(
        max_digits=10, decimal_places=2, null=True, blank=True, validators=[MinValueValidator(0)],
        help_text="Optional discounted price shown instead of the regular price",
    )
    price_is_from = models.BooleanField(default=False, help_text="Display as 'from' price")
    image = models.ForeignKey("cms.MediaAsset", null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    is_active = models.BooleanField(default=True, help_text="Inactive services are hidden everywhere")
    is_bookable_online = models.BooleanField(default=True)
    is_featured = models.BooleanField(default=False)
    order = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["order", "id"]
        constraints = [
            models.UniqueConstraint(fields=["tenant", "slug"], name="unique_service_slug"),
            models.CheckConstraint(
                condition=Q(promo_price__isnull=True) | Q(promo_price__lt=models.F("price")),
                name="promo_price_below_price",
            ),
        ]
        indexes = [models.Index(fields=["tenant", "is_active", "order"])]

    def __str__(self):
        return self.slug

    def clean(self):
        if self.promo_price is not None and self.price is not None and self.promo_price >= self.price:
            raise ValidationError({"promo_price": "Promotional price must be lower than the regular price."})


class Offer(TenantOwnedModel):
    """A special offer / discount. Applied to bookings of the linked services while active."""

    class DiscountType(models.TextChoices):
        PERCENT = "percent", "Percentage"
        FIXED = "fixed", "Fixed amount"
        NONE = "none", "Informational (no automatic discount)"

    title = TranslatedField()
    description = TranslatedField()
    badge = TranslatedField(help_text="Short label such as '-20%'")
    image = models.ForeignKey("cms.MediaAsset", null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    discount_type = models.CharField(max_length=10, choices=DiscountType.choices, default=DiscountType.PERCENT)
    discount_value = models.DecimalField(max_digits=10, decimal_places=2, default=0, validators=[MinValueValidator(0)])
    services = models.ManyToManyField(Service, blank=True, related_name="offers")
    starts_on = models.DateField(null=True, blank=True)
    ends_on = models.DateField(null=True, blank=True)
    is_active = models.BooleanField(default=True)
    order = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["order", "-created_at"]

    def clean(self):
        if self.discount_type == self.DiscountType.PERCENT and self.discount_value > 100:
            raise ValidationError({"discount_value": "Percentage cannot exceed 100."})
        if self.starts_on and self.ends_on and self.starts_on > self.ends_on:
            raise ValidationError({"ends_on": "End date must be after start date."})

    def is_running_on(self, day: date) -> bool:
        if not self.is_active:
            return False
        if self.starts_on and day < self.starts_on:
            return False
        if self.ends_on and day > self.ends_on:
            return False
        return True

    def apply(self, amount: Decimal) -> Decimal:
        if self.discount_type == self.DiscountType.PERCENT:
            result = amount * (Decimal(100) - self.discount_value) / Decimal(100)
        elif self.discount_type == self.DiscountType.FIXED:
            result = amount - self.discount_value
        else:
            result = amount
        return max(Decimal("0"), result).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)


@dataclass(frozen=True)
class PriceQuote:
    original: Decimal
    final: Decimal
    offer: Offer | None

    @property
    def discounted(self) -> bool:
        return self.final < self.original


def running_offers_q(day: date) -> Q:
    return Q(is_active=True) & (Q(starts_on__isnull=True) | Q(starts_on__lte=day)) & (
        Q(ends_on__isnull=True) | Q(ends_on__gte=day)
    )


def quote_price(service: Service, day: date, price_override: Decimal | None = None,
                offers: list[Offer] | None = None) -> PriceQuote:
    """Compute the price a customer pays for `service` on `day`.

    Order: employee-specific price override (if any) or the service price;
    then the service promotional price if lower; then the best running offer.
    """
    base = price_override if price_override is not None else service.price
    best = base
    if price_override is None and service.promo_price is not None and service.promo_price < best:
        best = service.promo_price
    chosen: Offer | None = None
    candidates = offers if offers is not None else list(service.offers.filter(running_offers_q(day)))
    for offer in candidates:
        if not offer.is_running_on(day):
            continue
        discounted = offer.apply(best)
        if discounted < best:
            best, chosen = discounted, offer
    return PriceQuote(original=base, final=best, offer=chosen)
