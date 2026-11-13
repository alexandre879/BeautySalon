from datetime import datetime

from django.db import transaction
from django.db.models import Count, DecimalField, F, Max, Min, ProtectedError, Q, Sum, Value
from django.db.models.functions import Coalesce
from django.utils import timezone
from django.utils.dateparse import parse_date, parse_datetime
from rest_framework import serializers, status
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.catalog.models import Service
from apps.core.audit import log_action
from apps.core.exceptions import Conflict
from apps.core.permissions import SPECIALIST_STATUS_TRANSITIONS, has_perm
from apps.core.tenancy import resolve_admin_context
from apps.core.viewsets import TenantContextMixin, TenantModelViewSet
from apps.staff.models import Employee

from . import services as booking
from .availability import AvailabilityEngine
from .models import Appointment, Customer, Payment
from .serializers import (
    AppointmentCreateSerializer, AppointmentSerializer, AppointmentUpdateSerializer, CustomerSerializer,
    PaymentSerializer, StatusChangeSerializer,
)

MONEY = DecimalField(max_digits=12, decimal_places=2)


def _parse_dt(value, field):
    if not value:
        return None
    dt = parse_datetime(value)
    if dt is None:
        d = parse_date(value)
        if d is None:
            raise serializers.ValidationError({field: ["Invalid date."]})
        dt = datetime.combine(d, datetime.min.time())
    if timezone.is_naive(dt):
        dt = timezone.make_aware(dt, timezone.get_default_timezone())
    return dt


class CustomerViewSet(TenantModelViewSet):
    queryset = Customer.objects.all()
    serializer_class = CustomerSerializer
    required_permissions = {"list": "customers.view", "retrieve": "customers.view", "history": "customers.view",
                            "create": ("customers.manage", "appointments.manage"), "*": "customers.manage"}

    def get_queryset(self):
        now = timezone.now()
        qs = super().get_queryset().annotate(
            total_appointments=Count("appointments", distinct=True),
            completed_appointments=Count("appointments", filter=Q(appointments__status="completed"), distinct=True),
            last_visit=Max("appointments__start_at", filter=Q(appointments__status="completed")),
            next_visit=Min("appointments__start_at",
                           filter=Q(appointments__start_at__gte=now, appointments__status__in=["pending", "confirmed"])),
        )
        params = self.request.query_params
        search = (params.get("search") or "").strip()
        if search:
            digits = "".join(ch for ch in search if ch.isdigit())
            cond = Q(full_name__icontains=search) | Q(email__icontains=search)
            if len(digits) >= 3:
                cond |= Q(phone_key__contains=digits[-9:]) | Q(phone__contains=digits)
            qs = qs.filter(cond)
        ordering = params.get("ordering") or "full_name"
        allowed = {"full_name", "-full_name", "created_at", "-created_at", "last_visit", "-last_visit",
                   "total_appointments", "-total_appointments"}
        if ordering in allowed:
            if ordering.lstrip("-") == "last_visit":
                expr = F("last_visit")
                qs = qs.order_by(expr.desc(nulls_last=True) if ordering.startswith("-") else expr.asc(nulls_last=True))
            else:
                qs = qs.order_by(ordering)
        return qs

    def retrieve(self, request, *args, **kwargs):
        customer = self.get_object()
        data = self.get_serializer(customer).data
        spent = Payment.objects.filter(tenant=self.tenant, customer=customer, status=Payment.Status.PAID).aggregate(
            total=Coalesce(Sum("amount"), Value(0, output_field=MONEY)))
        data["total_spent"] = str(spent["total"])
        return Response(data)

    @action(detail=True, methods=["get"])
    def history(self, request, pk=None):
        customer = self.get_object()
        appts = (Appointment.objects.filter(tenant=self.tenant, customer=customer)
                 .select_related("customer", "employee", "service", "created_by").prefetch_related("payments")
                 .order_by("-start_at")[:200])
        return Response(AppointmentSerializer(appts, many=True).data)

    def perform_destroy(self, instance):
        try:
            super().perform_destroy(instance)
        except ProtectedError as exc:
            raise Conflict("This customer has appointments and cannot be deleted.") from exc


class AppointmentViewSet(TenantModelViewSet):
    queryset = Appointment.objects.select_related("customer", "employee", "service", "created_by").prefetch_related("payments")
    serializer_class = AppointmentSerializer
    http_method_names = ["get", "post", "patch", "head", "options"]
    required_permissions = {
        "list": ("appointments.view", "appointments.view_own"),
        "retrieve": ("appointments.view", "appointments.view_own"),
        "set_status": ("appointments.manage", "appointments.update_own_status"),
        "*": "appointments.manage",
    }

    def get_queryset(self):
        qs = super().get_queryset()
        if not has_perm(self.request, "appointments.view"):
            membership = getattr(self.request, "membership", None)
            qs = qs.filter(employee_id=getattr(membership, "employee_id", None) or -1)
        params = self.request.query_params
        start = _parse_dt(params.get("start"), "start")
        end = _parse_dt(params.get("end"), "end")
        if start:
            qs = qs.filter(end_at__gt=start)
        if end:
            qs = qs.filter(start_at__lt=end)
        if params.get("employee"):
            qs = qs.filter(employee_id__in=[e for e in params["employee"].split(",") if e.isdigit()])
        if params.get("service"):
            qs = qs.filter(service_id=params["service"])
        if params.get("customer"):
            qs = qs.filter(customer_id=params["customer"])
        if params.get("status"):
            qs = qs.filter(status__in=params["status"].split(","))
        search = (params.get("search") or "").strip()
        if search:
            digits = "".join(ch for ch in search if ch.isdigit())
            cond = (Q(reference__iexact=search) | Q(customer__full_name__icontains=search)
                    | Q(contact_name__icontains=search))
            if len(digits) >= 3:
                cond |= Q(customer__phone__contains=digits)
            qs = qs.filter(cond)
        ordering = params.get("ordering")
        if ordering in ("start_at", "-start_at", "created_at", "-created_at"):
            qs = qs.order_by(ordering)
        return qs

    def list(self, request, *args, **kwargs):
        # Calendar views request a bounded range and need every appointment in it.
        if request.query_params.get("all") == "true":
            qs = self.filter_queryset(self.get_queryset())[:2000]
            return Response(self.get_serializer(qs, many=True).data)
        return super().list(request, *args, **kwargs)

    def create(self, request, *args, **kwargs):
        ser = AppointmentCreateSerializer(data=request.data, context=self.get_serializer_context())
        ser.is_valid(raise_exception=True)
        data = ser.validated_data
        customer_input = None
        if not data.get("customer"):
            nc = data["new_customer"]
            customer_input = booking.CustomerInput(nc["full_name"], nc["phone"], nc.get("email", ""))
        appointment, _token = booking.create_booking(
            tenant=self.tenant, service=data["service"], employee=data.get("employee"), start=data["start_at"],
            customer=customer_input, customer_obj=data.get("customer"), language=data.get("language", ""),
            note=data.get("customer_note", ""), internal_note=data.get("internal_note", ""), source=data["source"],
            created_by=request.user, public=False, enforce_schedule=not data["override_schedule"],
            status=data.get("status"), price=data.get("price"), notify=data["notify_customer"],
        )
        log_action(request, "create", appointment, tenant=self.tenant,
                   summary=f"Created appointment {appointment.reference}")
        return Response(self.get_serializer(appointment).data, status=status.HTTP_201_CREATED)

    def partial_update(self, request, *args, **kwargs):
        appointment = self.get_object()
        ser = AppointmentUpdateSerializer(data=request.data, context=self.get_serializer_context())
        ser.is_valid(raise_exception=True)
        data = ser.validated_data
        before = {"start_at": appointment.start_at.isoformat(), "employee": appointment.employee_id,
                  "service": appointment.service_id, "price": str(appointment.price)}
        with transaction.atomic():
            if any(k in data for k in ("start_at", "employee", "service")):
                booking.reschedule(appointment, start=data.get("start_at"), employee=data.get("employee"),
                                   service=data.get("service"), enforce_schedule=not data["override_schedule"],
                                   notify=data["notify_customer"])
            fields = []
            for key in ("price", "customer_note", "internal_note"):
                if key in data:
                    setattr(appointment, key, data[key])
                    fields.append(key)
            if fields:
                appointment.save(update_fields=fields + ["updated_at"])
            log_action(request, "update", appointment, tenant=self.tenant, changes={
                "before": before, "after": {"start_at": appointment.start_at.isoformat(),
                                            "employee": appointment.employee_id, "service": appointment.service_id,
                                            "price": str(appointment.price)}})
        appointment.refresh_from_db()
        return Response(self.get_serializer(appointment).data)

    def update(self, request, *args, **kwargs):
        return self.partial_update(request, *args, **kwargs)

    @action(detail=True, methods=["post"], url_path="status")
    def set_status(self, request, pk=None):
        appointment = self.get_object()
        ser = StatusChangeSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        new_status = ser.validated_data["status"]
        if not has_perm(request, "appointments.manage"):
            allowed = SPECIALIST_STATUS_TRANSITIONS.get(appointment.status, set())
            if new_status not in allowed:
                return Response({"detail": "You cannot make this status change.", "code": "permission_denied"},
                                status=status.HTTP_403_FORBIDDEN)
        old = appointment.status
        booking.change_status(appointment, new_status, by="staff", reason=ser.validated_data.get("reason", ""),
                              notify=ser.validated_data["notify_customer"])
        log_action(request, "status", appointment, tenant=self.tenant,
                   summary=f"{appointment.reference}: {old} → {new_status}",
                   changes={"status": {"from": old, "to": new_status}})
        return Response(self.get_serializer(appointment).data)


class PaymentViewSet(TenantModelViewSet):
    queryset = Payment.objects.select_related("appointment", "customer", "recorded_by")
    serializer_class = PaymentSerializer
    required_permissions = {"*": "payments.manage"}

    def get_queryset(self):
        qs = super().get_queryset()
        params = self.request.query_params
        if params.get("appointment"):
            qs = qs.filter(appointment_id=params["appointment"])
        if params.get("customer"):
            qs = qs.filter(customer_id=params["customer"])
        start = _parse_dt(params.get("start"), "start")
        end = _parse_dt(params.get("end"), "end")
        if start:
            qs = qs.filter(paid_at__gte=start)
        if end:
            qs = qs.filter(paid_at__lt=end)
        return qs

    def perform_create(self, serializer):
        with transaction.atomic():
            instance = serializer.save(tenant=self.tenant, recorded_by=self.request.user)
            log_action(self.request, "create", instance, tenant=self.tenant,
                       summary=f"Payment {instance.amount} {instance.currency} ({instance.method})")


class AdminAvailabilityView(TenantContextMixin, APIView):
    """Slots for staff booking: respects schedules and conflicts, but not public notice/window limits."""

    required_permissions = {"*": "appointments.manage"}

    def get(self, request):
        ctx = resolve_admin_context(request)
        try:
            service = Service.objects.get(tenant=ctx.tenant, pk=request.query_params.get("service"))
        except (Service.DoesNotExist, ValueError, TypeError):
            raise serializers.ValidationError({"service": ["Choose a service."]}) from None
        day = parse_date(request.query_params.get("date") or "")
        if day is None:
            raise serializers.ValidationError({"date": ["Choose a date."]})
        employee_id = request.query_params.get("employee")
        if employee_id:
            if not Employee.objects.filter(tenant=ctx.tenant, pk=employee_id).exists():
                raise serializers.ValidationError({"employee": ["Unknown specialist."]})
            employee_id = int(employee_id)
        engine = AvailabilityEngine(ctx.tenant, public=False)
        slots = engine.slots_for_day(service, day, employee_id)
        tz = engine.tz
        return Response({
            "date": day.isoformat(),
            "timezone": str(tz),
            "slots": [{"start": s.start.astimezone(tz).isoformat(), "time": s.start.astimezone(tz).strftime("%H:%M"),
                       "employees": list(s.employee_ids)} for s in slots],
        })

