from django.db.models import Count, ProtectedError, Q
from django.utils import timezone
from rest_framework.decorators import action
from rest_framework.response import Response

from apps.cms.views import ReorderMixin
from apps.core.audit import log_action
from apps.core.exceptions import Conflict
from apps.core.i18n import translated_text_search_q
from apps.core.permissions import has_perm
from apps.core.viewsets import TenantModelViewSet

from .models import Employee, TimeOff
from .serializers import EmployeeSerializer, ScheduleSerializer, TimeOffSerializer

EMPLOYEE_PERMS = {
    "list": ("employees.view", "appointments.view", "appointments.view_own"),
    "retrieve": ("employees.view", "appointments.view_own"),
    "schedule": ("employees.view", "appointments.view_own"),
    "*": "employees.manage",
}


class EmployeeViewSet(ReorderMixin, TenantModelViewSet):
    queryset = Employee.objects.select_related("photo").prefetch_related("services", "working_hours", "breaks")
    serializer_class = EmployeeSerializer
    required_permissions = EMPLOYEE_PERMS
    pagination_class = None
    bump_content_version = True

    def get_queryset(self):
        qs = super().get_queryset().annotate(
            upcoming_appointments=Count(
                "appointments",
                filter=Q(appointments__start_at__gte=timezone.now(), appointments__status__in=["pending", "confirmed"]),
            )
        )
        # Specialists can only see their own profile.
        if not has_perm(self.request, "employees.view"):
            membership = getattr(self.request, "membership", None)
            qs = qs.filter(pk=getattr(membership, "employee_id", None))
        params = self.request.query_params
        if params.get("active") in ("true", "false"):
            qs = qs.filter(is_active=params["active"] == "true")
        if params.get("search"):
            qs = qs.filter(translated_text_search_q("name", params["search"]))
        return qs

    @action(detail=True, methods=["get", "put"])
    def schedule(self, request, pk=None):
        employee = self.get_object()
        if request.method == "PUT":
            if not has_perm(request, "schedule.manage"):
                return Response({"detail": "You do not have permission to change schedules."}, status=403)
            serializer = ScheduleSerializer(data=request.data)
            serializer.is_valid(raise_exception=True)
            serializer.save_for(employee)
            log_action(request, "update", employee, tenant=self.tenant, summary="Updated weekly schedule",
                       changes={"schedule": request.data})
            employee.refresh_from_db()
        return Response(ScheduleSerializer.for_employee(employee))

    def perform_destroy(self, instance):
        try:
            super().perform_destroy(instance)
        except ProtectedError as exc:
            raise Conflict(
                "This specialist has appointments and cannot be deleted. Deactivate them instead."
            ) from exc


class TimeOffViewSet(TenantModelViewSet):
    queryset = TimeOff.objects.select_related("employee")
    serializer_class = TimeOffSerializer
    tenant_field = "employee__tenant"
    required_permissions = {"list": ("employees.view", "appointments.view_own"), "*": "schedule.manage"}
    pagination_class = None

    def get_queryset(self):
        qs = super().get_queryset()
        if not has_perm(self.request, "employees.view"):
            membership = getattr(self.request, "membership", None)
            qs = qs.filter(employee_id=getattr(membership, "employee_id", None))
        params = self.request.query_params
        if params.get("employee"):
            qs = qs.filter(employee_id=params["employee"])
        if params.get("upcoming") == "true":
            qs = qs.filter(ends_at__gte=timezone.now())
        if params.get("start") and params.get("end"):
            qs = qs.filter(starts_at__lt=params["end"], ends_at__gt=params["start"])
        return qs
