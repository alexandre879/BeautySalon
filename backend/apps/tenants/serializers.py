from django.conf import settings as dj_settings
from rest_framework import serializers

from apps.core.serializers import TenantModelSerializer

from .models import BusinessHours, Domain, Holiday, SalonSettings, Tenant

CURRENCIES = ["GEL", "USD", "EUR", "GBP", "RUB", "TRY", "AMD", "AZN", "UAH", "KZT", "AED", "ILS", "PLN", "CHF"]


class SalonSettingsSerializer(TenantModelSerializer):
    slug = serializers.CharField(source="tenant.slug", read_only=True)
    public_url = serializers.SerializerMethodField()

    class Meta:
        model = SalonSettings
        exclude = ["tenant", "created_at"]
        read_only_fields = ["updated_at"]

    def get_public_url(self, obj):
        return obj.tenant.public_base_url()

    def validate_enabled_languages(self, value):
        value = [v for v in dict.fromkeys(value or []) if v]
        for code in value:
            if code not in dj_settings.SUPPORTED_LANGUAGES:
                raise serializers.ValidationError(f"Unsupported language '{code}'.")
        if not value:
            raise serializers.ValidationError("Enable at least one language.")
        return value

    def validate_currency(self, value):
        value = (value or "").upper()
        if value not in CURRENCIES:
            raise serializers.ValidationError(f"Choose one of: {', '.join(CURRENCIES)}.")
        return value

    def validate(self, attrs):
        langs = attrs.get("enabled_languages", getattr(self.instance, "enabled_languages", None)) or []
        default = attrs.get("default_language", getattr(self.instance, "default_language", None))
        if default not in dj_settings.SUPPORTED_LANGUAGES:
            raise serializers.ValidationError({"default_language": ["Unsupported language."]})
        if langs and default not in langs:
            raise serializers.ValidationError({"default_language": ["The default language must be enabled."]})
        lat = attrs.get("latitude", getattr(self.instance, "latitude", None))
        lng = attrs.get("longitude", getattr(self.instance, "longitude", None))
        if lat is not None and not (-90 <= lat <= 90):
            raise serializers.ValidationError({"latitude": ["Latitude must be between -90 and 90."]})
        if lng is not None and not (-180 <= lng <= 180):
            raise serializers.ValidationError({"longitude": ["Longitude must be between -180 and 180."]})
        return attrs


class BusinessHoursSerializer(serializers.ModelSerializer):
    opens_at = serializers.TimeField(format="%H:%M", allow_null=True, required=False)
    closes_at = serializers.TimeField(format="%H:%M", allow_null=True, required=False)

    class Meta:
        model = BusinessHours
        fields = ["weekday", "opens_at", "closes_at", "is_closed"]

    def validate(self, attrs):
        if not attrs.get("is_closed"):
            if not attrs.get("opens_at") or not attrs.get("closes_at"):
                raise serializers.ValidationError("Set opening and closing time, or mark the day as closed.")
            if attrs["opens_at"] >= attrs["closes_at"]:
                raise serializers.ValidationError("Closing time must be after opening time.")
        return attrs


class HolidaySerializer(TenantModelSerializer):
    class Meta:
        model = Holiday
        fields = ["id", "date", "name", "is_recurring"]

    def validate_date(self, value):
        tenant = self.context["tenant"]
        qs = Holiday.objects.filter(tenant=tenant, date=value)
        if self.instance:
            qs = qs.exclude(pk=self.instance.pk)
        if qs.exists():
            raise serializers.ValidationError("This date is already marked as closed.")
        return value


class DomainSerializer(serializers.ModelSerializer):
    class Meta:
        model = Domain
        fields = ["id", "domain", "is_primary", "is_verified", "created_at"]
        read_only_fields = ["is_verified", "created_at"]

    def validate_domain(self, value):
        from .models import DOMAIN_RE

        value = (value or "").strip().lower().rstrip(".")
        for prefix in ("https://", "http://"):
            if value.startswith(prefix):
                value = value[len(prefix):]
        value = value.split("/")[0]
        if not DOMAIN_RE.match(value):
            raise serializers.ValidationError("Enter a valid hostname such as salon.example.com")
        qs = Domain.objects.filter(domain=value)
        if self.instance:
            qs = qs.exclude(pk=self.instance.pk)
        if qs.exists():
            raise serializers.ValidationError("This domain is already connected to a salon.")
        return value


class TenantBriefSerializer(serializers.ModelSerializer):
    class Meta:
        model = Tenant
        fields = ["id", "name", "slug", "status", "is_demo"]
