"""Booking operations. All writes to appointments go through these functions.

Double-booking protection has two layers:

1. Inside a transaction, candidate specialists are locked with
   SELECT ... FOR UPDATE (in a stable order to avoid deadlocks) and the slot
   is re-validated against the database, so concurrent requests for the same
   specialist are serialised.
2. The PostgreSQL exclusion constraint `exclude_overlapping_appointments`
   makes overlapping time-blocking appointments impossible regardless of how
   the row was written.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timedelta

from django.db import IntegrityError, transaction
from django.utils import timezone
from rest_framework.exceptions import PermissionDenied, ValidationError

from apps.catalog.models import Service, quote_price
from apps.core.exceptions import SlotUnavailable
from apps.notifications.service import enqueue_for_appointment
from apps.staff.models import Employee

from .availability import Assignment, AvailabilityEngine
from .models import Appointment, Customer, normalize_phone, phone_key

Status = Appointment.Status


@dataclass
class CustomerInput:
    full_name: str
    phone: str
    email: str = ""
    language: str = ""


def find_or_create_customer(tenant, data: CustomerInput, *, update_existing: bool = False, is_demo: bool = False) -> Customer:
    key = phone_key(data.phone)
    if not key or len(key) < 6:
        raise ValidationError({"phone": ["Enter a valid phone number."]})
    customer = Customer.objects.filter(tenant=tenant, phone_key=key).first()
    if customer is None:
        try:
            with transaction.atomic():
                return Customer.objects.create(
                    tenant=tenant, full_name=data.full_name.strip(), phone=normalize_phone(data.phone),
                    email=(data.email or "").strip().lower(), preferred_language=data.language or "", is_demo=is_demo,
                )
        except IntegrityError:
            customer = Customer.objects.get(tenant=tenant, phone_key=key)
    changed = []
    if data.email and not customer.email:
        customer.email = data.email.strip().lower()
        changed.append("email")
    if data.language and not customer.preferred_language:
        customer.preferred_language = data.language
        changed.append("preferred_language")
    if update_existing and data.full_name and customer.full_name != data.full_name.strip():
        customer.full_name = data.full_name.strip()
        changed.append("full_name")
    if changed:
        customer.save(update_fields=changed + ["updated_at"])
    return customer


def _lock_employees(ids: list[int]) -> None:
    list(Employee.objects.select_for_update().filter(pk__in=sorted(ids)).order_by("pk").values_list("pk", flat=True))


def create_booking(
    *, tenant, service: Service, start: datetime, customer: CustomerInput | None = None,
    customer_obj: Customer | None = None, employee: Employee | None = None, language: str = "",
    note: str = "", source: str = Appointment.Source.ONLINE, created_by=None, public: bool = True,
    enforce_schedule: bool = True, status: str | None = None, internal_note: str = "",
    price: object = None, notify: bool = True, is_demo: bool = False,
) -> tuple[Appointment, str]:
    """Create an appointment. Returns (appointment, raw manage token)."""
    if timezone.is_naive(start):
        raise ValidationError({"start": ["Start time must include a timezone offset."]})
    salon = tenant.settings
    if public and not salon.booking_enabled:
        raise ValidationError({"detail": "Online booking is currently disabled."})
    if service.tenant_id != tenant.pk or not service.is_active:
        raise ValidationError({"service": ["This service is not available."]})
    if public and not service.is_bookable_online:
        raise ValidationError({"service": ["This service cannot be booked online."]})
    if employee is not None and employee.tenant_id != tenant.pk:
        raise ValidationError({"employee": ["This specialist is not available."]})
    if public and employee is None and not salon.allow_any_specialist:
        raise ValidationError({"employee": ["Please choose a specialist."]})

    engine = AvailabilityEngine(tenant, public=public)
    assignments = engine.assignments(service, employee.pk if employee else None)
    if not assignments:
        raise ValidationError({"employee": ["No specialist offers this service."]})

    with transaction.atomic():
        _lock_employees([a.employee.pk for a in assignments])
        local_day = start.astimezone(engine.tz).date()
        if employee is None and len(assignments) > 1:
            load = engine.employee_day_load([a.employee.pk for a in assignments], local_day)
            assignments.sort(key=lambda a: (load.get(a.employee.pk, 0), a.employee.order, a.employee.pk))

        chosen: Assignment | None = None
        for assignment in assignments:
            if engine.is_available(assignment, start, enforce_schedule=enforce_schedule):
                chosen = assignment
                break
        if chosen is None:
            raise SlotUnavailable()

        if customer_obj is None:
            customer_obj = find_or_create_customer(tenant, customer, update_existing=not public, is_demo=is_demo)
        contact = customer or CustomerInput(customer_obj.full_name, customer_obj.phone, customer_obj.email)

        quote = quote_price(service, local_day, chosen.price_override)
        final_price = quote.final if price is None else price
        if status is None:
            status = Status.CONFIRMED if (salon.auto_confirm_bookings or not public) else Status.PENDING

        appointment = Appointment(
            tenant=tenant, customer=customer_obj, employee=chosen.employee, service=service,
            start_at=start, end_at=start + timedelta(minutes=chosen.duration),
            blocked_until=start + timedelta(minutes=chosen.duration + chosen.buffer),
            status=status, source=source, original_price=quote.original, price=final_price,
            currency=salon.currency, offer=quote.offer, contact_name=contact.full_name.strip(),
            contact_phone=normalize_phone(contact.phone), contact_email=(contact.email or "").strip().lower(),
            language=language or customer_obj.preferred_language or salon.default_language,
            customer_note=(note or "")[:1000], internal_note=internal_note, created_by=created_by,
            confirmed_at=timezone.now() if status == Status.CONFIRMED else None, is_demo=is_demo,
        )
        token = appointment.issue_manage_token()
        try:
            with transaction.atomic():
                appointment.save()
        except IntegrityError as exc:
            if "exclude_overlapping_appointments" in str(exc):
                raise SlotUnavailable() from exc
            raise

        if notify:
            first_event = "booking_confirmed" if status == Status.CONFIRMED else "booking_received"
            if source == Appointment.Source.ONLINE or appointment.contact_email:
                enqueue_for_appointment(appointment, first_event, manage_token=token)
            if source == Appointment.Source.ONLINE:
                enqueue_for_appointment(appointment, "staff_new_booking")
    return appointment, token


def reschedule(appointment: Appointment, *, start: datetime | None = None, employee: Employee | None = None,
               service: Service | None = None, enforce_schedule: bool = False, notify: bool = True,
               recalculate_price: bool = False) -> Appointment:
    """Move or change an appointment (staff only)."""
    tenant = appointment.tenant
    new_service = service or appointment.service
    new_employee = employee or appointment.employee
    new_start = start or appointment.start_at
    if new_employee.tenant_id != tenant.pk or new_service.tenant_id != tenant.pk:
        raise ValidationError({"detail": "Invalid specialist or service."})
    engine = AvailabilityEngine(tenant, public=False)
    link = new_employee.service_links.filter(service=new_service).first()
    if link is None and enforce_schedule:
        raise ValidationError({"employee": ["This specialist does not offer the selected service."]})
    duration = (link.duration_override if link and link.duration_override else None) or new_service.duration_minutes
    assignment = Assignment(employee=new_employee, duration=duration, buffer=new_service.buffer_after_minutes,
                            price_override=link.price_override if link else None)

    with transaction.atomic():
        _lock_employees([new_employee.pk])
        if appointment.status in Appointment.BLOCKING_STATUSES and not engine.is_available(
            assignment, new_start, exclude_appointment=appointment.pk, enforce_schedule=enforce_schedule
        ):
            raise SlotUnavailable()
        changed = (new_start != appointment.start_at or new_employee.pk != appointment.employee_id
                   or new_service.pk != appointment.service_id)
        appointment.start_at = new_start
        appointment.end_at = new_start + timedelta(minutes=duration)
        appointment.blocked_until = new_start + timedelta(minutes=duration + new_service.buffer_after_minutes)
        appointment.employee = new_employee
        if new_service.pk != appointment.service_id or recalculate_price:
            quote = quote_price(new_service, new_start.astimezone(engine.tz).date(), assignment.price_override)
            appointment.original_price, appointment.price, appointment.offer = quote.original, quote.final, quote.offer
        appointment.service = new_service
        try:
            with transaction.atomic():
                appointment.save()
        except IntegrityError as exc:
            if "exclude_overlapping_appointments" in str(exc):
                raise SlotUnavailable() from exc
            raise
        if notify and changed and appointment.status in (Status.PENDING, Status.CONFIRMED):
            enqueue_for_appointment(appointment, "booking_rescheduled")
    return appointment


ALLOWED_TRANSITIONS = {
    Status.PENDING: {Status.CONFIRMED, Status.CANCELLED, Status.COMPLETED, Status.NO_SHOW},
    Status.CONFIRMED: {Status.PENDING, Status.COMPLETED, Status.CANCELLED, Status.NO_SHOW},
    Status.COMPLETED: {Status.CONFIRMED},
    Status.NO_SHOW: {Status.CONFIRMED, Status.COMPLETED},
    Status.CANCELLED: {Status.PENDING, Status.CONFIRMED},
}


def change_status(appointment: Appointment, new_status: str, *, by: str = "staff", reason: str = "",
                  notify: bool = True) -> Appointment:
    old = appointment.status
    if new_status == old:
        return appointment
    if new_status not in ALLOWED_TRANSITIONS.get(old, set()):
        raise ValidationError({"status": [f"Cannot change status from {old} to {new_status}."]})
    now = timezone.now()
    with transaction.atomic():
        appointment.status = new_status
        if new_status == Status.CONFIRMED and not appointment.confirmed_at:
            appointment.confirmed_at = now
        if new_status == Status.COMPLETED:
            appointment.completed_at = now
        if new_status == Status.CANCELLED:
            appointment.cancelled_at = now
            appointment.cancelled_by = by
            appointment.cancellation_reason = reason[:300]
        if old == Status.CANCELLED:
            appointment.cancelled_at = None
            appointment.cancelled_by = ""
        try:
            with transaction.atomic():
                appointment.save()
        except IntegrityError as exc:
            if "exclude_overlapping_appointments" in str(exc):
                raise SlotUnavailable("This time has been booked by someone else in the meantime.") from exc
            raise
        if notify:
            if new_status == Status.CONFIRMED and old == Status.PENDING:
                enqueue_for_appointment(appointment, "booking_confirmed")
            elif new_status == Status.CANCELLED:
                enqueue_for_appointment(appointment, "booking_cancelled")
                if by == "customer":
                    enqueue_for_appointment(appointment, "staff_cancellation")
    return appointment


def customer_can_cancel(appointment: Appointment, now=None) -> tuple[bool, str]:
    now = now or timezone.now()
    if appointment.status not in (Status.PENDING, Status.CONFIRMED):
        return False, "not_active"
    if appointment.start_at <= now:
        return False, "past"
    hours = appointment.tenant.settings.cancellation_notice_hours
    if appointment.start_at - now < timedelta(hours=hours):
        return False, "too_late"
    return True, ""


def cancel_by_customer(appointment: Appointment, reason: str = "") -> Appointment:
    allowed, code = customer_can_cancel(appointment)
    if not allowed:
        messages = {
            "not_active": "This booking can no longer be cancelled.",
            "past": "This appointment has already started.",
            "too_late": "Online cancellation is closed for this appointment. Please call the salon.",
        }
        raise PermissionDenied(messages[code])
    return change_status(appointment, Status.CANCELLED, by="customer", reason=reason)
