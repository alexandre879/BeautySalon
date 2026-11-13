from django.db import transaction
from rest_framework import serializers

from apps.core.serializers import TenantModelSerializer, TenantScopedPrimaryKeyRelatedField
from apps.core.slugs import slug_from_translated, unique_slug
from apps.staff.models import Employee, EmployeeService

from .models import Offer, Service, ServiceCategory


class SlugMixin:
    slug_source = "name"

    def _ensure_slug(self, validated_data, instance=None):
        tenant = self.context["tenant"]
        model = self.Meta.model
        raw = validated_data.get("slug")
        if raw:
            base = raw
        elif instance is not None and instance.slug:
            return
        else:
            base = slug_from_translated(validated_data.get(self.slug_source) or {})
        validated_data["slug"] = unique_slug(model, tenant, base, exclude_pk=getattr(instance, "pk", None),
                                             fallback=model._meta.model_name)


class ServiceCategorySerializer(SlugMixin, TenantModelSerializer):
    services_count = serializers.IntegerField(read_only=True, required=False)

    class Meta:
        model = ServiceCategory
        fields = ["id", "name", "slug", "description", "image", "order", "is_active", "services_count"]
        extra_kwargs = {"slug": {"required": False, "allow_blank": True}}

    def validate_name(self, value):
        if not value:
            raise serializers.ValidationError("Enter a category name in at least one language.")
        return value

    def create(self, validated_data):
        self._ensure_slug(validated_data)
        return super().create(validated_data)

    def update(self, instance, validated_data):
        self._ensure_slug(validated_data, instance)
        return super().update(instance, validated_data)


class EmployeeLinkSerializer(serializers.Serializer):
    employee = TenantScopedPrimaryKeyRelatedField(model=Employee)
    price_override = serializers.DecimalField(max_digits=10, decimal_places=2, required=False, allow_null=True, min_value=0)
    duration_override = serializers.IntegerField(required=False, allow_null=True, min_value=5, max_value=720)


class ServiceSerializer(SlugMixin, TenantModelSerializer):
    employees = EmployeeLinkSerializer(many=True, required=False, write_only=True)
    employee_links = serializers.SerializerMethodField()
    appointments_count = serializers.IntegerField(read_only=True, required=False)

    class Meta:
        model = Service
        fields = [
            "id", "category", "name", "slug", "short_description", "description", "duration_minutes",
            "buffer_after_minutes", "price", "promo_price", "price_is_from", "image", "is_active",
            "is_bookable_online", "is_featured", "order", "employees", "employee_links", "appointments_count",
            "created_at", "updated_at",
        ]
        read_only_fields = ["created_at", "updated_at"]
        extra_kwargs = {"slug": {"required": False, "allow_blank": True}}

    def get_employee_links(self, obj):
        return [
            {"employee": link.employee_id, "price_override": str(link.price_override) if link.price_override is not None else None,
             "duration_override": link.duration_override}
            for link in obj.employee_links.all()
        ]

    def validate_name(self, value):
        if not value:
            raise serializers.ValidationError("Enter a service name in at least one language.")
        return value

    def validate(self, attrs):
        price = attrs.get("price", getattr(self.instance, "price", None))
        promo = attrs.get("promo_price", getattr(self.instance, "promo_price", None))
        if promo is not None and price is not None and promo >= price:
            raise serializers.ValidationError({"promo_price": ["Promotional price must be lower than the regular price."]})
        return attrs

    def _save_links(self, service, links):
        keep = []
        for link in links:
            obj, _ = EmployeeService.objects.update_or_create(
                employee=link["employee"], service=service,
                defaults={"price_override": link.get("price_override"), "duration_override": link.get("duration_override")},
            )
            keep.append(obj.pk)
        EmployeeService.objects.filter(service=service).exclude(pk__in=keep).delete()

    @transaction.atomic
    def create(self, validated_data):
        links = validated_data.pop("employees", None)
        self._ensure_slug(validated_data)
        service = super().create(validated_data)
        if links is not None:
            self._save_links(service, links)
        return service

    @transaction.atomic
    def update(self, instance, validated_data):
        links = validated_data.pop("employees", None)
        self._ensure_slug(validated_data, instance)
        service = super().update(instance, validated_data)
        if links is not None:
            self._save_links(service, links)
        return service


class OfferSerializer(TenantModelSerializer):
    class Meta:
        model = Offer
        fields = ["id", "title", "description", "badge", "image", "discount_type", "discount_value", "services",
                  "starts_on", "ends_on", "is_active", "order", "created_at"]
        read_only_fields = ["created_at"]

    def validate_title(self, value):
        if not value:
            raise serializers.ValidationError("Enter a title in at least one language.")
        return value

    def validate(self, attrs):
        dtype = attrs.get("discount_type", getattr(self.instance, "discount_type", None))
        value = attrs.get("discount_value", getattr(self.instance, "discount_value", 0))
        if dtype == Offer.DiscountType.PERCENT and value is not None and value > 100:
            raise serializers.ValidationError({"discount_value": ["Percentage cannot exceed 100."]})
        start = attrs.get("starts_on", getattr(self.instance, "starts_on", None))
        end = attrs.get("ends_on", getattr(self.instance, "ends_on", None))
        if start and end and start > end:
            raise serializers.ValidationError({"ends_on": ["End date must be after the start date."]})
        return attrs
