import uuid

from django.conf import settings
from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models

from apps.core.fields import TranslatedField
from apps.core.models import TenantOwnedModel


def media_upload_path(instance, filename):
    return f"tenants/{instance.tenant_id}/media/{instance.id}/{filename}"


class MediaAsset(TenantOwnedModel):
    """An uploaded image, re-encoded and resized into responsive variants.

    Every image on a salon website references a MediaAsset, which gives the
    owner a reusable media library and the frontend predictable srcsets.
    """

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    file = models.FileField(upload_to=media_upload_path, max_length=255)
    file_sm = models.FileField(upload_to=media_upload_path, max_length=255, blank=True)
    file_md = models.FileField(upload_to=media_upload_path, max_length=255, blank=True)
    file_lg = models.FileField(upload_to=media_upload_path, max_length=255, blank=True)
    file_jpg = models.FileField(upload_to=media_upload_path, max_length=255, blank=True,
                                help_text="JPEG rendition for social previews and email")
    original_name = models.CharField(max_length=255, blank=True)
    width = models.PositiveIntegerField(default=0)
    height = models.PositiveIntegerField(default=0)
    dominant_color = models.CharField(max_length=7, default="#D9D2C7")
    size_bytes = models.PositiveIntegerField(default=0)
    alt = TranslatedField()
    folder = models.CharField(max_length=40, blank=True, db_index=True, help_text="Optional grouping in the media library")
    uploaded_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL,
                                    related_name="+")

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return self.original_name or str(self.id)

    def delete_files(self):
        for f in (self.file, self.file_sm, self.file_md, self.file_lg, self.file_jpg):
            if f:
                f.delete(save=False)


class WebsiteSection(TenantOwnedModel):
    """A configurable block on the salon homepage. Order and visibility are owner-controlled."""

    class Kind(models.TextChoices):
        HERO = "hero", "Hero"
        ABOUT = "about", "About"
        FEATURED_SERVICES = "featured_services", "Featured services"
        CATEGORIES = "categories", "Service categories"
        SPECIALISTS = "specialists", "Specialists"
        GALLERY = "gallery", "Gallery"
        OFFERS = "offers", "Special offers"
        TESTIMONIALS = "testimonials", "Testimonials"
        BOOKING_CTA = "booking_cta", "Booking call-to-action"
        FAQ = "faq", "FAQ"
        CONTACT = "contact", "Location & contact"
        FEATURES = "features", "Highlights / why us"
        TEXT = "text", "Custom text"

    class Background(models.TextChoices):
        DEFAULT = "default", "Default"
        MUTED = "muted", "Muted"
        DARK = "dark", "Dark"
        ACCENT = "accent", "Accent"

    kind = models.CharField(max_length=30, choices=Kind.choices)
    order = models.PositiveIntegerField(default=0)
    is_enabled = models.BooleanField(default=True)
    anchor = models.SlugField(max_length=50, blank=True, help_text="Optional #anchor for navigation links")
    eyebrow = TranslatedField()
    title = TranslatedField()
    subtitle = TranslatedField()
    body = TranslatedField()
    primary_button_label = TranslatedField()
    primary_button_link = models.CharField(max_length=300, blank=True)
    secondary_button_label = TranslatedField()
    secondary_button_link = models.CharField(max_length=300, blank=True)
    image = models.ForeignKey(MediaAsset, null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    image_secondary = models.ForeignKey(MediaAsset, null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    background = models.CharField(max_length=20, choices=Background.choices, default=Background.DEFAULT)
    items_limit = models.PositiveIntegerField(null=True, blank=True, validators=[MaxValueValidator(48)])

    class Meta:
        ordering = ["order", "created_at"]
        indexes = [models.Index(fields=["tenant", "order"])]

    def __str__(self):
        return f"{self.kind} #{self.order}"


class SectionItem(TenantOwnedModel):
    """Repeating items inside a section: stats, highlights, steps."""

    section = models.ForeignKey(WebsiteSection, on_delete=models.CASCADE, related_name="items")
    value = models.CharField(max_length=40, blank=True, help_text="e.g. '12+' for a statistic")
    title = TranslatedField()
    text = TranslatedField()
    icon = models.CharField(max_length=40, blank=True, help_text="Lucide icon name")
    order = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["order", "id"]


class GalleryCategory(TenantOwnedModel):
    name = TranslatedField()
    slug = models.SlugField(max_length=80)
    order = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["order", "id"]
        verbose_name_plural = "gallery categories"
        constraints = [models.UniqueConstraint(fields=["tenant", "slug"], name="unique_gallery_category_slug")]


class GalleryImage(TenantOwnedModel):
    image = models.ForeignKey(MediaAsset, on_delete=models.CASCADE, related_name="+")
    before_image = models.ForeignKey(
        MediaAsset, null=True, blank=True, on_delete=models.SET_NULL, related_name="+",
        help_text="Set to show a before/after comparison",
    )
    category = models.ForeignKey(GalleryCategory, null=True, blank=True, on_delete=models.SET_NULL, related_name="images")
    caption = TranslatedField()
    service = models.ForeignKey("catalog.Service", null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    employee = models.ForeignKey("staff.Employee", null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    is_featured = models.BooleanField(default=False)
    is_published = models.BooleanField(default=True)
    order = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["order", "-created_at"]
        indexes = [models.Index(fields=["tenant", "is_published", "order"])]


class Testimonial(TenantOwnedModel):
    author_name = models.CharField(max_length=120)
    author_detail = TranslatedField(help_text="e.g. 'Bridal client'")
    text = TranslatedField()
    rating = models.PositiveSmallIntegerField(default=5, validators=[MinValueValidator(1), MaxValueValidator(5)])
    photo = models.ForeignKey(MediaAsset, null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    service = models.ForeignKey("catalog.Service", null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    source = models.CharField(max_length=40, blank=True, help_text="e.g. Google, Instagram")
    is_published = models.BooleanField(default=True)
    order = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["order", "-created_at"]


class FAQItem(TenantOwnedModel):
    question = TranslatedField()
    answer = TranslatedField()
    order = models.PositiveIntegerField(default=0)
    is_published = models.BooleanField(default=True)

    class Meta:
        ordering = ["order", "id"]


class NavigationItem(TenantOwnedModel):
    class Location(models.TextChoices):
        HEADER = "header", "Header"
        FOOTER = "footer", "Footer"

    label = TranslatedField()
    link = models.CharField(max_length=300, help_text="Internal path (/services), anchor (/#about) or full URL")
    location = models.CharField(max_length=10, choices=Location.choices, default=Location.HEADER)
    order = models.PositiveIntegerField(default=0)
    is_visible = models.BooleanField(default=True)
    open_in_new_tab = models.BooleanField(default=False)

    class Meta:
        ordering = ["location", "order", "id"]


class PromoBanner(TenantOwnedModel):
    class Style(models.TextChoices):
        ACCENT = "accent", "Accent"
        DARK = "dark", "Dark"
        LIGHT = "light", "Light"

    text = TranslatedField()
    link_label = TranslatedField()
    link = models.CharField(max_length=300, blank=True)
    style = models.CharField(max_length=10, choices=Style.choices, default=Style.DARK)
    starts_at = models.DateTimeField(null=True, blank=True)
    ends_at = models.DateTimeField(null=True, blank=True)
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ["-created_at"]


class PageSEO(TenantOwnedModel):
    class Page(models.TextChoices):
        HOME = "home", "Home"
        SERVICES = "services", "Services"
        SPECIALISTS = "specialists", "Specialists"
        GALLERY = "gallery", "Gallery"
        OFFERS = "offers", "Offers"
        CONTACT = "contact", "Contact"
        BOOK = "book", "Booking"

    page = models.CharField(max_length=20, choices=Page.choices)
    title = TranslatedField()
    description = TranslatedField()
    og_image = models.ForeignKey(MediaAsset, null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    noindex = models.BooleanField(default=False)

    class Meta:
        ordering = ["page"]
        constraints = [models.UniqueConstraint(fields=["tenant", "page"], name="unique_page_seo")]
