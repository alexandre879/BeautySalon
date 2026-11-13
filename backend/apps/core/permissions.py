"""Role-based permissions for salon staff.

The matrix below is the single source of truth. The frontend receives the
resolved permission list via /api/auth/me to hide UI it cannot use, but every
check is enforced here on the backend.
"""

from rest_framework.permissions import BasePermission

from .tenancy import resolve_admin_context

ALL_PERMISSIONS = {
    "dashboard.view",
    "appointments.view",
    "appointments.view_own",
    "appointments.manage",
    "appointments.update_own_status",
    "customers.view",
    "customers.manage",
    "services.view",
    "services.manage",
    "employees.view",
    "employees.manage",
    "schedule.manage",
    "payments.manage",
    "analytics.view",
    "media.manage",
    "cms.manage",
    "settings.manage",
    "notifications.manage",
    "team.manage",
    "audit.view",
}

ROLE_PERMISSIONS = {
    "owner": set(ALL_PERMISSIONS),
    "manager": {
        "dashboard.view",
        "appointments.view",
        "appointments.view_own",
        "appointments.manage",
        "customers.view",
        "services.view",
        "services.manage",
        "employees.view",
        "employees.manage",
        "schedule.manage",
        "payments.manage",
        "media.manage",
    },
    "specialist": {
        "appointments.view_own",
        "appointments.update_own_status",
        "services.view",
    },
}

# Status changes a specialist may make on their own appointments.
SPECIALIST_STATUS_TRANSITIONS = {
    "pending": {"confirmed"},
    "confirmed": {"completed", "no_show"},
}


def permissions_for_role(role: str | None) -> set[str]:
    return ROLE_PERMISSIONS.get(role or "", set())


def has_perm(request, perm: str) -> bool:
    ctx = resolve_admin_context(request)
    if ctx.is_superadmin:
        return True
    return perm in permissions_for_role(ctx.role)


class TenantPermission(BasePermission):
    """Resolve the acting salon and check the view's required permission.

    Views declare `required_permissions` as a dict mapping action names to a
    permission string (or a tuple meaning "any of"). A "*" key is the default.
    """

    message = "You do not have permission to perform this action."

    def has_permission(self, request, view):
        if not request.user or not request.user.is_authenticated:
            return False
        resolve_admin_context(request)
        required = getattr(view, "required_permissions", None)
        if not required:
            return True
        action = getattr(view, "action", None) or request.method.lower()
        perm = required.get(action, required.get("*"))
        if perm is None:
            return False
        if isinstance(perm, (tuple, list, set)):
            return any(has_perm(request, p) for p in perm)
        return has_perm(request, perm)


class IsSuperAdmin(BasePermission):
    def has_permission(self, request, view):
        return bool(request.user and request.user.is_authenticated and request.user.is_superuser)
