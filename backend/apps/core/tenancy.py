"""Tenant resolution.

Two distinct paths, deliberately kept separate:

* Public website requests resolve the salon from the hostname. They only ever
  expose public information, so the host header is an acceptable selector.
* Admin requests resolve the salon from the authenticated user's memberships.
  The host is never trusted for authorization.
"""

from __future__ import annotations

from django.conf import settings
from django.core.exceptions import DisallowedHost
from rest_framework.exceptions import NotFound, PermissionDenied, ValidationError

from apps.tenants.models import Domain, Tenant


def clean_host(raw: str | None) -> str:
    if not raw:
        return ""
    host = raw.split(",")[0].strip().lower()
    if host.startswith("["):  # IPv6 literal
        return host.split("]")[0] + "]"
    return host.split(":")[0].rstrip(".")


def request_host(request) -> str:
    """The hostname the visitor used. The Next.js server forwards it as X-Tenant-Host."""
    for header in ("HTTP_X_TENANT_HOST", "HTTP_X_FORWARDED_HOST"):
        value = request.META.get(header)
        if value:
            return clean_host(value)
    try:
        return clean_host(request.get_host())
    except DisallowedHost:
        return ""


def tenant_for_host(host: str) -> Tenant | None:
    if not host:
        return None
    domain = Domain.objects.select_related("tenant").filter(domain=host).first()
    if domain:
        return domain.tenant
    root = settings.PLATFORM_ROOT_DOMAIN
    if root and host.endswith("." + root):
        sub = host[: -(len(root) + 1)]
        if sub and "." not in sub:
            tenant = Tenant.objects.filter(slug=sub).first()
            if tenant:
                return tenant
    return None


def resolve_public_tenant(request) -> Tenant | None:
    host = request_host(request)
    tenant = tenant_for_host(host)
    if tenant is None and settings.DEBUG:
        slug = request.GET.get("tenant")
        if slug:
            tenant = Tenant.objects.filter(slug=slug).first()
    if tenant is None and settings.DEFAULT_TENANT_SLUG and host not in settings.PLATFORM_HOSTS:
        tenant = Tenant.objects.filter(slug=settings.DEFAULT_TENANT_SLUG).first()
    if tenant is not None and not tenant.is_operational:
        return None
    return tenant


def require_public_tenant(request) -> Tenant:
    tenant = getattr(request, "public_tenant", None)
    if tenant is None:
        tenant = resolve_public_tenant(request)
    if not tenant:
        raise NotFound("Salon not found.")
    return tenant


class AdminContext:
    __slots__ = ("tenant", "membership", "role", "is_superadmin")

    def __init__(self, tenant, membership, role, is_superadmin):
        self.tenant = tenant
        self.membership = membership
        self.role = role
        self.is_superadmin = is_superadmin


def resolve_admin_context(request) -> AdminContext:
    """Determine which salon an authenticated user is acting on, and with what role."""
    cached = getattr(request, "_admin_context", None)
    if cached is not None:
        return cached

    from apps.accounts.models import Membership

    user = request.user
    if not user or not user.is_authenticated:
        raise PermissionDenied("Authentication required.")

    memberships = Membership.objects.select_related("tenant", "employee").filter(user=user, is_active=True)
    selector = (request.META.get("HTTP_X_TENANT") or "").strip()

    tenant = None
    membership = None
    if selector:
        lookup = {"slug": selector}
        try:
            import uuid

            lookup = {"pk": uuid.UUID(selector)}
        except ValueError:
            pass
        tenant = Tenant.objects.filter(**lookup).first()
        if tenant is None:
            raise NotFound("Salon not found.")
        membership = next((m for m in memberships if m.tenant_id == tenant.pk), None)
    else:
        member_list = list(memberships)
        if len(member_list) == 1:
            membership = member_list[0]
            tenant = membership.tenant
        else:
            host_tenant = tenant_for_host(request_host(request))
            if host_tenant:
                membership = next((m for m in member_list if m.tenant_id == host_tenant.pk), None)
                if membership or user.is_superuser:
                    tenant = host_tenant
            if tenant is None:
                raise ValidationError({"detail": "Select a salon (X-Tenant header).", "code": "tenant_required"})

    if membership is None and not user.is_superuser:
        # Do not reveal whether the salon exists.
        raise NotFound("Salon not found.")

    if not user.is_superuser and not tenant.is_operational:
        raise PermissionDenied("This salon account is suspended. Contact the platform administrator.")

    ctx = AdminContext(
        tenant=tenant,
        membership=membership,
        role="owner" if user.is_superuser and membership is None else membership.role,
        is_superadmin=bool(user.is_superuser),
    )
    request._admin_context = ctx
    request.tenant = tenant
    request.membership = membership
    request.role = ctx.role
    return ctx
