from django.db.models import Count, ProtectedError
from apps.cms.views import ReorderMixin
from apps.core.exceptions import Conflict
from apps.core.i18n import translated_text_search_q
from apps.core.viewsets import TenantModelViewSet

from .models import Offer, Service, ServiceCategory
from .serializers import OfferSerializer, ServiceCategorySerializer, ServiceSerializer

SERVICE_PERMS = {"list": "services.view", "retrieve": "services.view", "*": "services.manage"}


class ServiceCategoryViewSet(ReorderMixin, TenantModelViewSet):
    queryset = ServiceCategory.objects.select_related("image").annotate(services_count=Count("services"))
    serializer_class = ServiceCategorySerializer
    required_permissions = SERVICE_PERMS
    pagination_class = None
    bump_content_version = True


class ServiceViewSet(ReorderMixin, TenantModelViewSet):
    queryset = (
        Service.objects.select_related("image", "category")
        .prefetch_related("employee_links")
        .annotate(appointments_count=Count("appointments", distinct=True))
    )
    serializer_class = ServiceSerializer
    required_permissions = SERVICE_PERMS
    pagination_class = None
    bump_content_version = True

    def get_queryset(self):
        qs = super().get_queryset()
        params = self.request.query_params
        if params.get("category"):
            qs = qs.filter(category_id=params["category"])
        if params.get("active") in ("true", "false"):
            qs = qs.filter(is_active=params["active"] == "true")
        if params.get("search"):
            qs = qs.filter(translated_text_search_q("name", params["search"]))
        return qs.order_by("order", "id")

    def perform_destroy(self, instance):
        try:
            super().perform_destroy(instance)
        except ProtectedError as exc:
            raise Conflict(
                "This service has appointments and cannot be deleted. Deactivate it instead to hide it from the website."
            ) from exc


class OfferViewSet(ReorderMixin, TenantModelViewSet):
    queryset = Offer.objects.select_related("image").prefetch_related("services")
    serializer_class = OfferSerializer
    required_permissions = SERVICE_PERMS
    pagination_class = None
    bump_content_version = True

