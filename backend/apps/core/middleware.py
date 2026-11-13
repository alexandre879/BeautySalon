from django.utils.functional import SimpleLazyObject

from .tenancy import resolve_public_tenant


class PublicTenantMiddleware:
    """Attach the salon resolved from the hostname as `request.public_tenant` (lazily)."""

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        cache = {}

        def _resolve():
            if "tenant" not in cache:
                cache["tenant"] = resolve_public_tenant(request)
            return cache["tenant"]

        request.public_tenant = SimpleLazyObject(_resolve)
        request.get_public_tenant = _resolve
        return self.get_response(request)
