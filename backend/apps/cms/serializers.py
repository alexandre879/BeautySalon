from rest_framework import serializers

from apps.core.serializers import TenantModelSerializer, TranslatedTextField, asset_payload

from .models import (
    FAQItem, GalleryCategory, GalleryImage, MediaAsset, NavigationItem, PageSEO, PromoBanner, SectionItem,
    Testimonial, WebsiteSection,
)


SAFE_LINK_ERROR = "Use a path like /services, an anchor like /#about, or a full URL."


def validate_safe_link(value: str) -> str:
    """Allow internal paths, anchors and http(s)/mailto/tel links only (no javascript: etc.)."""
    value = (value or "").strip()
    if not value:
        return value
    lowered = value.lower()
    if lowered.startswith(("javascript:", "data:", "vbscript:")):
        raise serializers.ValidationError("This link type is not allowed.")
    if value.startswith("//") or not (
        value.startswith("/") or value.startswith("#") or lowered.startswith(("https://", "http://", "mailto:", "tel:"))
    ):
        raise serializers.ValidationError(SAFE_LINK_ERROR)
    return value


class MediaAssetSerializer(TenantModelSerializer):
    file = serializers.FileField(write_only=True, required=True)
    image = serializers.SerializerMethodField()
    alt = TranslatedTextField(max_length=250)

    class Meta:
        model = MediaAsset
        fields = ["id", "file", "image", "original_name", "width", "height", "size_bytes", "alt", "folder", "created_at"]
        read_only_fields = ["id", "original_name", "width", "height", "size_bytes", "created_at"]

    def get_image(self, obj):
        return asset_payload(obj)


class MediaAssetUpdateSerializer(TenantModelSerializer):
    alt = TranslatedTextField(max_length=250)
    image = serializers.SerializerMethodField()

    class Meta:
        model = MediaAsset
        fields = ["id", "image", "original_name", "width", "height", "size_bytes", "alt", "folder", "created_at"]
        read_only_fields = ["id", "original_name", "width", "height", "size_bytes", "created_at"]

    def get_image(self, obj):
        return asset_payload(obj)


class SectionItemSerializer(TenantModelSerializer):
    id = serializers.IntegerField(required=False)

    class Meta:
        model = SectionItem
        fields = ["id", "value", "title", "text", "icon", "order"]


class WebsiteSectionSerializer(TenantModelSerializer):
    items = SectionItemSerializer(many=True, required=False)

    class Meta:
        model = WebsiteSection
        fields = [
            "id", "kind", "order", "is_enabled", "anchor", "eyebrow", "title", "subtitle", "body",
            "primary_button_label", "primary_button_link", "secondary_button_label", "secondary_button_link",
            "image", "image_secondary", "background", "items_limit", "items", "updated_at",
        ]
        read_only_fields = ["updated_at"]

    def validate_primary_button_link(self, value):
        return validate_safe_link(value)

    def validate_secondary_button_link(self, value):
        return validate_safe_link(value)

    def _save_items(self, section, items):
        keep = []
        for index, item in enumerate(items):
            item_id = item.pop("id", None)
            item.setdefault("order", index)
            obj = section.items.filter(pk=item_id).first() if item_id else None
            if obj is None:
                obj = SectionItem(section=section, tenant=section.tenant)
            for key, value in item.items():
                setattr(obj, key, value)
            obj.save()
            keep.append(obj.pk)
        section.items.exclude(pk__in=keep).delete()

    def create(self, validated_data):
        items = validated_data.pop("items", None)
        section = super().create(validated_data)
        if items is not None:
            self._save_items(section, items)
        return section

    def update(self, instance, validated_data):
        items = validated_data.pop("items", None)
        section = super().update(instance, validated_data)
        if items is not None:
            self._save_items(section, items)
        return section


class GalleryCategorySerializer(TenantModelSerializer):
    class Meta:
        model = GalleryCategory
        fields = ["id", "name", "slug", "order"]


class GalleryImageSerializer(TenantModelSerializer):
    class Meta:
        model = GalleryImage
        fields = ["id", "image", "before_image", "category", "caption", "service", "employee", "is_featured",
                  "is_published", "order", "created_at"]
        read_only_fields = ["created_at"]
        extra_kwargs = {"image": {"required": True, "allow_null": False}}


class TestimonialSerializer(TenantModelSerializer):
    class Meta:
        model = Testimonial
        fields = ["id", "author_name", "author_detail", "text", "rating", "photo", "service", "source",
                  "is_published", "order", "created_at"]
        read_only_fields = ["created_at"]


class FAQItemSerializer(TenantModelSerializer):
    class Meta:
        model = FAQItem
        fields = ["id", "question", "answer", "order", "is_published"]


class NavigationItemSerializer(TenantModelSerializer):
    class Meta:
        model = NavigationItem
        fields = ["id", "label", "link", "location", "order", "is_visible", "open_in_new_tab"]

    def validate_link(self, value):
        if not value or not value.strip():
            raise serializers.ValidationError("Enter a link.")
        return validate_safe_link(value)


class PromoBannerSerializer(TenantModelSerializer):
    class Meta:
        model = PromoBanner
        fields = ["id", "text", "link_label", "link", "style", "starts_at", "ends_at", "is_active", "created_at"]
        read_only_fields = ["created_at"]

    def validate_link(self, value):
        return validate_safe_link(value)

    def validate(self, attrs):
        start = attrs.get("starts_at", getattr(self.instance, "starts_at", None))
        end = attrs.get("ends_at", getattr(self.instance, "ends_at", None))
        if start and end and start >= end:
            raise serializers.ValidationError({"ends_at": ["End must be after start."]})
        return attrs


class PageSEOSerializer(TenantModelSerializer):
    class Meta:
        model = PageSEO
        fields = ["id", "page", "title", "description", "og_image", "noindex"]

    def validate_page(self, value):
        tenant = self.context["tenant"]
        qs = PageSEO.objects.filter(tenant=tenant, page=value)
        if self.instance:
            qs = qs.exclude(pk=self.instance.pk)
        if qs.exists():
            raise serializers.ValidationError("SEO settings for this page already exist.")
        return value
