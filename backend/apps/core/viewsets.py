from __future__ import annotations

from django.db import transaction
from rest_framework import mixins, viewsets
from rest_framework.permissions import IsAuthenticated

from .audit import diff, log_action, snapshot
from .permissions import TenantPermission
from .tenancy import resolve_admin_context


class TenantContextMixin:
    """Adds the acting salon to the serializer context for every admin view."""

    permission_classes = [IsAuthenticated, TenantPermission]

    @property
    def tenant(self):
        return resolve_admin_context(self.request).tenant

    def get_serializer_context(self):
        context = super().get_serializer_context()
        if self.request and self.request.user and self.request.user.is_authenticated:
            ctx = resolve_admin_context(self.request)
            context["tenant"] = ctx.tenant
            context["role"] = ctx.role
            settings = getattr(ctx.tenant, "settings", None)
            if settings is not None:
                context["default_language"] = settings.default_language
        return context


class TenantModelViewSet(TenantContextMixin, viewsets.ModelViewSet):
    """CRUD scoped to the acting salon, with audit logging.

    Subclasses define `queryset`, `serializer_class` and `required_permissions`.
    `tenant_field` names the path to the tenant for models that do not carry a
    direct tenant foreign key (e.g. "employee__tenant").
    """

    tenant_field = "tenant"
    audit = True
    bump_content_version = False

    def get_queryset(self):
        return super().get_queryset().filter(**{self.tenant_field: self.tenant})

    def perform_create(self, serializer):
        with transaction.atomic():
            extra = {"tenant": self.tenant} if self.tenant_field == "tenant" else {}
            instance = serializer.save(**extra)
            if self.audit:
                log_action(self.request, "create", instance, tenant=self.tenant, changes=snapshot(instance))
            self._after_change()

    def perform_update(self, serializer):
        with transaction.atomic():
            before = snapshot(serializer.instance)
            instance = serializer.save()
            if self.audit:
                changes = diff(before, snapshot(instance))
                if changes:
                    log_action(self.request, "update", instance, tenant=self.tenant, changes=changes)
            self._after_change()

    def perform_destroy(self, instance):
        with transaction.atomic():
            if self.audit:
                log_action(self.request, "delete", instance, tenant=self.tenant, changes=snapshot(instance))
            instance.delete()
            self._after_change()

    def _after_change(self):
        if self.bump_content_version:
            self.tenant.bump_content_version()


class TenantReadOnlyViewSet(TenantContextMixin, mixins.ListModelMixin, mixins.RetrieveModelMixin,
                            viewsets.GenericViewSet):
    tenant_field = "tenant"

    def get_queryset(self):
        return super().get_queryset().filter(**{self.tenant_field: self.tenant})
