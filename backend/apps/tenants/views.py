from django.db import transaction
from rest_framework import serializers
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.core.audit import diff, log_action, snapshot
from apps.core.tenancy import resolve_admin_context
from apps.core.viewsets import TenantContextMixin, TenantModelViewSet

from .models import BusinessHours, Domain, Holiday
from .serializers import BusinessHoursSerializer, DomainSerializer, HolidaySerializer, SalonSettingsSerializer


class SalonSettingsView(TenantContextMixin, APIView):
    required_permissions = {"get": ("settings.manage", "dashboard.view", "appointments.view_own"), "*": "settings.manage"}
    permission_classes = TenantContextMixin.permission_classes

    def get_serializer_context(self):
        ctx = resolve_admin_context(self.request)
        return {"request": self.request, "tenant": ctx.tenant, "default_language": ctx.tenant.settings.default_language}

    def get(self, request):
        settings_obj = resolve_admin_context(request).tenant.settings
        return Response(SalonSettingsSerializer(settings_obj, context=self.get_serializer_context()).data)

    def patch(self, request):
        tenant = resolve_admin_context(request).tenant
        settings_obj = tenant.settings
        before = snapshot(settings_obj)
        serializer = SalonSettingsSerializer(settings_obj, data=request.data, partial=True,
                                             context=self.get_serializer_context())
        serializer.is_valid(raise_exception=True)
        with transaction.atomic():
            serializer.save()
            log_action(request, "update", settings_obj, tenant=tenant, summary="Updated salon settings",
                       changes=diff(before, snapshot(settings_obj)))
            tenant.bump_content_version()
        return Response(serializer.data)


class BusinessHoursView(APIView):
    permission_classes = TenantContextMixin.permission_classes
    required_permissions = {"get": ("settings.manage", "schedule.manage", "appointments.view_own"), "*": "settings.manage"}

    def get(self, request):
        tenant = resolve_admin_context(request).tenant
        rows = {bh.weekday: bh for bh in BusinessHours.objects.filter(tenant=tenant)}
        data = []
        for day in range(7):
            bh = rows.get(day)
            data.append(BusinessHoursSerializer(bh).data if bh else
                        {"weekday": day, "opens_at": None, "closes_at": None, "is_closed": True})
        return Response(data)

    def put(self, request):
        tenant = resolve_admin_context(request).tenant
        serializer = BusinessHoursSerializer(data=request.data, many=True)
        serializer.is_valid(raise_exception=True)
        days = [row["weekday"] for row in serializer.validated_data]
        if len(days) != len(set(days)):
            raise serializers.ValidationError({"detail": "Each weekday may appear only once."})
        with transaction.atomic():
            for row in serializer.validated_data:
                BusinessHours.objects.update_or_create(
                    tenant=tenant, weekday=row["weekday"],
                    defaults={"opens_at": row.get("opens_at"), "closes_at": row.get("closes_at"),
                              "is_closed": row.get("is_closed", False)},
                )
            log_action(request, "update", None, tenant=tenant, entity_type="businesshours",
                       summary="Updated opening hours", changes={"hours": request.data})
            tenant.bump_content_version()
        return self.get(request)


class HolidayViewSet(TenantModelViewSet):
    queryset = Holiday.objects.all()
    serializer_class = HolidaySerializer
    required_permissions = {"list": ("schedule.manage", "settings.manage", "appointments.view_own"), "*": "schedule.manage"}
    pagination_class = None
    bump_content_version = True


class DomainListView(APIView):
    """Salon owners can see their domains; connecting domains is done by the platform admin."""

    permission_classes = [*TenantContextMixin.permission_classes]
    required_permissions = {"*": "settings.manage"}

    def get(self, request):
        tenant = resolve_admin_context(request).tenant
        return Response(DomainSerializer(Domain.objects.filter(tenant=tenant), many=True).data)

