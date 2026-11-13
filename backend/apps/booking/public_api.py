"""Public booking API used by the customer-facing booking flow."""

from __future__ import annotations

import calendar
from datetime import date, timedelta

from django.http import Http404
from django.utils.dateparse import parse_date
from rest_framework import serializers, status
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle

from apps.catalog.models import Service
from apps.core.public import PublicAPIView
from apps.staff.models import Employee

from . import services as booking
from .availability import AvailabilityEngine
from .models import Appointment, hash_token, phone_key


class BookingCreateThrottle(ScopedRateThrottle):
    scope = "booking_create"


class BookingManageThrottle(ScopedRateThrottle):
    scope = "booking_manage"


def _service_or_404(tenant, raw) -> Service:
    try:
        return Service.objects.get(tenant=tenant, pk=int(raw), is_active=True, is_bookable_online=True)
    except (Service.DoesNotExist, ValueError, TypeError):
        raise serializers.ValidationError({"service": ["Choose a service."]}) from None


def _employee_or_none(tenant, raw) -> Employee | None:
    if raw in (None, "", "any", "null"):
        return None
    try:
        return Employee.objects.get(tenant=tenant, pk=int(raw), is_active=True, is_bookable_online=True)
    except (Employee.DoesNotExist, ValueError, TypeError):
        raise serializers.ValidationError({"employee": ["This specialist is not available."]}) from None


class AvailableDatesView(PublicAPIView):
    """GET ?service=&employee=&month=YYYY-MM → dates with at least one free slot."""

    def get(self, request):
        service = _service_or_404(self.tenant, request.query_params.get("service"))
        employee = _employee_or_none(self.tenant, request.query_params.get("employee"))
        engine = AvailabilityEngine(self.tenant)
        month = request.query_params.get("month")
        today = engine.today()
        if month:
            try:
                year, mon = (int(x) for x in month.split("-"))
                start = date(year, mon, 1)
            except ValueError:
                raise serializers.ValidationError({"month": ["Use the format YYYY-MM."]}) from None
        else:
            start = today.replace(day=1)
        end = start.replace(day=calendar.monthrange(start.year, start.month)[1])
        first_day = max(start, today)
        last_day = min(end, engine.last_bookable_date())
        dates = engine.available_dates(service, first_day, last_day, employee.pk if employee else None)
        return Response({
            "month": f"{start:%Y-%m}",
            "first_bookable": engine.earliest_start().astimezone(engine.tz).date().isoformat(),
            "last_bookable": engine.last_bookable_date().isoformat(),
            "dates": [d.isoformat() for d in dates],
            "timezone": str(engine.tz),
        })


class SlotsView(PublicAPIView):
    """GET ?service=&employee=&date=YYYY-MM-DD → free start times."""

    def get(self, request):
        service = _service_or_404(self.tenant, request.query_params.get("service"))
        employee = _employee_or_none(self.tenant, request.query_params.get("employee"))
        day = parse_date(request.query_params.get("date") or "")
        if day is None:
            raise serializers.ValidationError({"date": ["Choose a date."]})
        engine = AvailabilityEngine(self.tenant)
        slots = engine.slots_for_day(service, day, employee.pk if employee else None)
        return Response({
            "date": day.isoformat(),
            "timezone": str(engine.tz),
            "slots": [
                {"start": s.start.astimezone(engine.tz).isoformat(), "time": s.start.astimezone(engine.tz).strftime("%H:%M"),
                 "end_time": s.end.astimezone(engine.tz).strftime("%H:%M"), "employees": list(s.employee_ids)}
                for s in slots
            ],
        })


class CustomerFieldSerializer(serializers.Serializer):
    full_name = serializers.CharField(min_length=2, max_length=150)
    phone = serializers.CharField(max_length=32)
    email = serializers.EmailField(required=False, allow_blank=True)

    def validate_full_name(self, value):
        value = " ".join(value.split())
        if len(value) < 2:
            raise serializers.ValidationError("Enter your name.")
        return value

    def validate_phone(self, value):
        if len(phone_key(value)) < 9:
            raise serializers.ValidationError("Enter a valid phone number.")
        return value


class PublicBookingSerializer(serializers.Serializer):
    service = serializers.IntegerField()
    employee = serializers.IntegerField(required=False, allow_null=True)
    start = serializers.DateTimeField()
    customer = CustomerFieldSerializer()
    note = serializers.CharField(required=False, allow_blank=True, max_length=1000)
    language = serializers.CharField(required=False, allow_blank=True, max_length=5)
    website = serializers.CharField(required=False, allow_blank=True)  # honeypot: must stay empty


def public_appointment(view: PublicAPIView, appt: Appointment) -> dict:
    engine_tz = AvailabilityEngine(view.tenant).tz
    local = appt.start_at.astimezone(engine_tz)
    can_cancel, reason = booking.customer_can_cancel(appt)
    deadline = appt.start_at - timedelta(hours=view.salon.cancellation_notice_hours)
    phone = appt.contact_phone or appt.customer.phone
    masked = (phone[:4] + " •••• " + phone[-2:]) if len(phone) > 6 else phone
    return {
        "reference": appt.reference,
        "status": appt.status,
        "start": local.isoformat(),
        "end": appt.end_at.astimezone(engine_tz).isoformat(),
        "date": local.date().isoformat(),
        "time": local.strftime("%H:%M"),
        "end_time": appt.end_at.astimezone(engine_tz).strftime("%H:%M"),
        "timezone": str(engine_tz),
        "service": {"id": appt.service_id, "name": view.tr(appt.service.name), "duration_minutes":
                    int((appt.end_at - appt.start_at).total_seconds() // 60)},
        "specialist": {"id": appt.employee_id, "name": view.tr(appt.employee.name), "slug": appt.employee.slug},
        "price": str(appt.price) if view.salon.show_prices else None,
        "original_price": str(appt.original_price) if view.salon.show_prices else None,
        "currency": appt.currency,
        "customer_name": appt.contact_name or appt.customer.full_name,
        "customer_phone_masked": masked,
        "can_cancel": can_cancel,
        "cancel_blocked_reason": reason,
        "cancel_deadline": deadline.isoformat(),
        "cancellation_policy": view.tr(view.salon.cancellation_policy),
    }


class BookingCreateView(PublicAPIView):
    throttle_classes = [BookingCreateThrottle]

    def post(self, request):
        ser = PublicBookingSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        data = ser.validated_data
        if data.get("website"):
            raise serializers.ValidationError({"detail": "Unable to process this booking."})
        salon = self.salon
        email = (data["customer"].get("email") or "").strip()
        if salon.require_customer_email and not email:
            raise serializers.ValidationError({"customer": {"email": ["Email is required."]}})
        service = _service_or_404(self.tenant, data["service"])
        employee = _employee_or_none(self.tenant, data.get("employee"))
        lang = data.get("language") if data.get("language") in salon.languages else self.lang
        appointment, token = booking.create_booking(
            tenant=self.tenant, service=service, employee=employee, start=data["start"],
            customer=booking.CustomerInput(data["customer"]["full_name"], data["customer"]["phone"], email, lang),
            language=lang, note=data.get("note", ""), source=Appointment.Source.ONLINE, public=True,
            is_demo=self.tenant.is_demo,
        )
        payload = public_appointment(self, appointment)
        payload["token"] = token
        return Response(payload, status=status.HTTP_201_CREATED)


class ManageBookingView(PublicAPIView):
    throttle_classes = [BookingManageThrottle]

    def get_appointment(self, token: str) -> Appointment:
        if not token or len(token) < 20:
            raise Http404
        appt = (Appointment.objects.select_related("service", "employee", "customer")
                .filter(tenant=self.tenant, manage_token_hash=hash_token(token)).first())
        if appt is None:
            raise Http404
        return appt

    def get(self, request, token):
        return Response(public_appointment(self, self.get_appointment(token)))


class CancelBookingView(ManageBookingView):
    def post(self, request, token):
        appt = self.get_appointment(token)
        reason = str(request.data.get("reason", ""))[:300]
        booking.cancel_by_customer(appt, reason)
        appt.refresh_from_db()
        return Response(public_appointment(self, appt))


class NextAvailableView(PublicAPIView):
    """Earliest free start time for a service (default: the most booked bookable service).

    Powers the live "next available" widget on salon websites.
    """

    def get(self, request):
        engine = AvailabilityEngine(self.tenant)
        services = Service.objects.filter(tenant=self.tenant, is_active=True, is_bookable_online=True)
        raw = request.query_params.get("service")
        if raw:
            service = _service_or_404(self.tenant, raw)
        else:
            from django.db.models import Count, Q

            service = (services.filter(is_featured=True) or services).annotate(
                n=Count("appointments", filter=Q(appointments__status="completed"))
            ).order_by("-n", "order").first()
        if service is None or not self.salon.booking_enabled:
            return Response({"available": False})
        today = engine.today()
        horizon = min(engine.last_bookable_date(), today + timedelta(days=14))
        for day in engine.available_dates(service, today, horizon):
            slots = engine.slots_for_day(service, day)
            if slots:
                first = slots[0]
                local = first.start.astimezone(engine.tz)
                return Response({
                    "available": True,
                    "service": {"id": service.pk, "name": self.tr(service.name), "slug": service.slug},
                    "date": local.date().isoformat(),
                    "time": local.strftime("%H:%M"),
                    "start": local.isoformat(),
                    "is_today": local.date() == today,
                    "is_tomorrow": local.date() == today + timedelta(days=1),
                })
        return Response({"available": False})
