from django.db import connection
from django.http import JsonResponse
from rest_framework import serializers

from .models import AuditLog
from .viewsets import TenantReadOnlyViewSet


def health(request):
    """Liveness/readiness probe used by Docker and load balancers."""
    try:
        with connection.cursor() as cursor:
            cursor.execute("SELECT 1")
        return JsonResponse({"status": "ok"})
    except Exception:  # noqa: BLE001
        return JsonResponse({"status": "error"}, status=503)


def tls_check(request):
    """Caddy on-demand TLS "ask" hook: 200 only for hostnames that belong to a salon
    (or the platform itself), so certificates are never issued for random domains."""
    from django.conf import settings

    from .tenancy import clean_host, tenant_for_host

    host = clean_host(request.GET.get("domain", ""))
    if host and (host in settings.PLATFORM_HOSTS or tenant_for_host(host) is not None):
        return JsonResponse({"ok": True})
    return JsonResponse({"ok": False}, status=404)


class AuditLogSerializer(serializers.ModelSerializer):
    actor_email = serializers.CharField(source="actor.email", default=None, read_only=True)
    actor_name = serializers.CharField(source="actor.full_name", default=None, read_only=True)

    class Meta:
        model = AuditLog
        fields = ["id", "action", "entity_type", "entity_id", "summary", "changes", "ip_address", "actor_email",
                  "actor_name", "created_at"]


class AuditLogViewSet(TenantReadOnlyViewSet):
    queryset = AuditLog.objects.select_related("actor")
    serializer_class = AuditLogSerializer
    required_permissions = {"*": "audit.view"}

    def get_queryset(self):
        qs = super().get_queryset()
        params = self.request.query_params
        if params.get("action"):
            qs = qs.filter(action=params["action"])
        if params.get("entity_type"):
            qs = qs.filter(entity_type=params["entity_type"])
        return qs
