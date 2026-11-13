from rest_framework.permissions import AllowAny
from rest_framework.views import APIView

from .i18n import normalize_language
from .tenancy import require_public_tenant


class PublicAPIView(APIView):
    """Base for unauthenticated, tenant-by-host public endpoints."""

    authentication_classes: list = []
    permission_classes = [AllowAny]

    def initial(self, request, *args, **kwargs):
        super().initial(request, *args, **kwargs)
        self.tenant = require_public_tenant(request)
        salon = self.tenant.settings
        self.salon = salon
        languages = salon.languages
        requested = request.query_params.get("lang") or request.headers.get("Accept-Language")
        self.lang = normalize_language(requested, languages, salon.default_language)
        self.fallbacks = [salon.default_language] + [code for code in languages if code != salon.default_language]

    def ctx(self, **extra):
        return {"lang": self.lang, "fallback_languages": self.fallbacks, "tenant": self.tenant,
                "request": self.request, **extra}

    def tr(self, value) -> str:
        from .i18n import translate

        return translate(value, self.lang, self.fallbacks)
