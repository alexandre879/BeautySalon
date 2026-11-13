from __future__ import annotations

from django.conf import settings
from rest_framework import serializers

from .i18n import translate


class TranslatedTextField(serializers.Field):
    """Read/write a translated value.

    * Admin context (no `lang` in serializer context): reads and writes the
      full {"ka": ..., "en": ..., "ru": ...} object.
    * Public context (`lang` set): renders the resolved string with fallbacks.
    """

    def __init__(self, *, max_length: int | None = None, required_language: bool = False, **kwargs):
        kwargs.setdefault("required", False)
        self.max_length = max_length
        self.required_language = required_language
        super().__init__(**kwargs)

    def to_representation(self, value):
        lang = self.context.get("lang")
        if lang:
            return translate(value, lang, self.context.get("fallback_languages", ()))
        value = value if isinstance(value, dict) else ({} if value in (None, "") else {"en": str(value)})
        return {code: value.get(code, "") for code in settings.SUPPORTED_LANGUAGES}

    def to_internal_value(self, data):
        if data is None or data == "":
            data = {}
        if isinstance(data, str):
            data = {self.context.get("default_language", settings.DEFAULT_CONTENT_LANGUAGE): data}
        if not isinstance(data, dict):
            raise serializers.ValidationError("Expected an object with a value per language.")
        cleaned = {}
        for code, text in data.items():
            if code not in settings.SUPPORTED_LANGUAGES:
                raise serializers.ValidationError(f"Unsupported language '{code}'.")
            if text is None:
                continue
            if not isinstance(text, str):
                raise serializers.ValidationError("Each translation must be text.")
            text = text.strip()
            if self.max_length and len(text) > self.max_length:
                raise serializers.ValidationError(f"Keep each translation under {self.max_length} characters.")
            if text:
                cleaned[code] = text
        if self.required_language and not cleaned:
            raise serializers.ValidationError("Enter this in at least one language.")
        return cleaned


def asset_payload(asset, lang: str | None = None, fallbacks=()):
    if asset is None:
        return None

    def url(f):
        return f.url if f else None

    alt = translate(asset.alt, lang, fallbacks) if lang else asset.alt
    return {
        "id": str(asset.id),
        "url": url(asset.file),
        "sm": url(asset.file_sm) or url(asset.file),
        "md": url(asset.file_md) or url(asset.file),
        "lg": url(asset.file_lg) or url(asset.file),
        "jpg": url(asset.file_jpg),
        "width": asset.width,
        "height": asset.height,
        "color": asset.dominant_color,
        "alt": alt,
    }


class TenantScopedPrimaryKeyRelatedField(serializers.PrimaryKeyRelatedField):
    """A PK relation that only accepts objects belonging to the acting salon.

    Prevents cross-tenant references such as booking another salon's
    specialist by guessing an ID.
    """

    def __init__(self, model=None, tenant_path: str = "tenant", extra_filter=None, **kwargs):
        self.model = model
        self.tenant_path = tenant_path
        self.extra_filter = extra_filter or {}
        if not kwargs.get("read_only"):
            kwargs.setdefault("queryset", model._default_manager.all() if model is not None else None)
        super().__init__(**kwargs)

    @classmethod
    def many_init(cls, *args, **kwargs):
        # Keep our custom kwargs on the child relation only.
        return super().many_init(*args, **kwargs)

    def get_queryset(self):
        qs = super().get_queryset()
        tenant = self.context.get("tenant")
        if tenant is None:
            return qs.none()
        return qs.filter(**{self.tenant_path: tenant}, **self.extra_filter)


class TenantModelSerializer(serializers.ModelSerializer):
    """ModelSerializer with platform conventions applied automatically.

    * TranslatedField model fields become TranslatedTextField.
    * Foreign keys to MediaAsset become MediaAssetField (id in, image out).
    * Foreign keys / M2M to any tenant-owned model only accept objects of
      the acting salon (TenantScopedPrimaryKeyRelatedField).
    * The `tenant` field itself is never exposed.
    """

    def get_field_names(self, declared_fields, info):
        names = super().get_field_names(declared_fields, info)
        return [n for n in names if n != "tenant"]

    def build_standard_field(self, field_name, model_field):
        from .fields import TranslatedField

        if isinstance(model_field, TranslatedField):
            return TranslatedTextField, {"required": False}
        return super().build_standard_field(field_name, model_field)

    def build_relational_field(self, field_name, relation_info):
        field_class, kwargs = super().build_relational_field(field_name, relation_info)
        related = relation_info.related_model
        if related is None or kwargs.get("read_only"):
            return field_class, kwargs
        from apps.cms.models import MediaAsset

        if related is MediaAsset and not relation_info.to_many:
            kwargs.pop("queryset", None)
            return MediaAssetField, kwargs
        if any(f.name == "tenant" for f in related._meta.get_fields()):
            kwargs["model"] = related
            return TenantScopedPrimaryKeyRelatedField, kwargs
        return field_class, kwargs


class MediaAssetField(TenantScopedPrimaryKeyRelatedField):
    """Write a media asset by id; read it back as a full image payload."""

    def __init__(self, **kwargs):
        from apps.cms.models import MediaAsset

        kwargs.setdefault("required", False)
        kwargs.setdefault("allow_null", True)
        super().__init__(model=MediaAsset, **kwargs)

    def use_pk_only_optimization(self):
        return False

    def to_representation(self, value):
        return asset_payload(value, self.context.get("lang"), self.context.get("fallback_languages", ()))
