"""Availability engine: schedules, breaks, holidays, time off, buffers, notice and window."""

from datetime import time, timedelta
from decimal import Decimal

import pytest
from django.utils import timezone

from apps.booking.availability import AvailabilityEngine, merge_intervals, subtract_intervals
from apps.booking.models import Appointment, Customer
from apps.catalog.models import Service
from apps.staff.models import EmployeeService, TimeOff
from apps.tenants.models import BusinessHours, Holiday

from .conftest import local, next_weekday

pytestmark = pytest.mark.django_db


def times(slots):
    return [s.start.astimezone(local(next_weekday(0), "00:00").tzinfo).strftime("%H:%M") for s in slots]


def book(salon, start, minutes=60, status="confirmed", employee=None, buffer=0):
    customer, _ = Customer.objects.get_or_create(tenant=salon.tenant, phone="+995555000111",
                                                 defaults={"full_name": "Busy Customer"})
    return Appointment.objects.create(
        tenant=salon.tenant, customer=customer, employee=employee or salon.employee, service=salon.service,
        start_at=start, end_at=start + timedelta(minutes=minutes),
        blocked_until=start + timedelta(minutes=minutes + buffer), status=status,
    )


def test_interval_helpers():
    a = [(1, 5), (4, 8), (10, 12)]
    assert merge_intervals(a) == [(1, 8), (10, 12)]
    assert subtract_intervals([(0, 10)], [(2, 3), (5, 7)]) == [(0, 2), (3, 5), (7, 10)]


def test_slots_respect_working_hours_break_and_duration(salon):
    day = next_weekday(0)
    slots = times(AvailabilityEngine(salon.tenant).slots_for_day(salon.service, day))
    # 10:00–18:00 with a 13:00–14:00 break and a 60-minute service on a 30-minute grid.
    assert slots[0] == "10:00"
    assert "12:00" in slots and "12:30" not in slots  # would run into the break
    assert "13:00" not in slots and "13:30" not in slots
    assert "14:00" in slots
    assert slots[-1] == "17:00"  # must finish by 18:00


def test_existing_appointment_and_buffer_block_slots(salon):
    day = next_weekday(1)
    book(salon, local(day, "15:00"), minutes=60, buffer=30)
    slots = times(AvailabilityEngine(salon.tenant).slots_for_day(salon.service, day))
    assert "14:00" in slots  # ends exactly at 15:00
    assert "14:30" not in slots and "15:00" not in slots and "15:30" not in slots
    assert "16:00" not in slots  # still inside the 30-minute buffer
    assert "16:30" in slots


def test_cancelled_and_no_show_do_not_block(salon):
    day = next_weekday(2)
    book(salon, local(day, "11:00"), status="cancelled")
    book(salon, local(day, "15:00"), status="no_show")
    slots = times(AvailabilityEngine(salon.tenant).slots_for_day(salon.service, day))
    assert "11:00" in slots and "15:00" in slots


def test_service_buffer_is_required_after_service(salon):
    salon.service.buffer_after_minutes = 30
    salon.service.save()
    day = next_weekday(3)
    slots = times(AvailabilityEngine(salon.tenant).slots_for_day(salon.service, day))
    assert slots[-1] == "16:30"  # 60 min + 30 min buffer must fit before 18:00
    assert "12:00" not in slots  # 12:00–13:30 would overlap the break


def test_holidays_and_recurring_holidays_close_the_salon(salon):
    day = next_weekday(4)
    Holiday.objects.create(tenant=salon.tenant, date=day, name="Closed")
    assert AvailabilityEngine(salon.tenant).slots_for_day(salon.service, day) == []
    day2 = next_weekday(4, weeks_ahead=2)
    Holiday.objects.create(tenant=salon.tenant, date=day2.replace(year=day2.year - 3), is_recurring=True)
    assert AvailabilityEngine(salon.tenant).slots_for_day(salon.service, day2) == []


def test_business_hours_closed_day_and_intersection(salon):
    day = next_weekday(5)
    BusinessHours.objects.filter(tenant=salon.tenant, weekday=5).update(is_closed=True)
    assert AvailabilityEngine(salon.tenant).slots_for_day(salon.service, day) == []
    day = next_weekday(6)
    BusinessHours.objects.filter(tenant=salon.tenant, weekday=6).update(opens_at=time(12), closes_at=time(16))
    slots = times(AvailabilityEngine(salon.tenant).slots_for_day(salon.service, day))
    assert slots[0] == "12:00" and slots[-1] == "15:00"


def test_time_off_blocks_partial_day(salon):
    day = next_weekday(0, weeks_ahead=2)
    TimeOff.objects.create(employee=salon.employee, starts_at=local(day, "10:00"), ends_at=local(day, "12:00"))
    slots = times(AvailabilityEngine(salon.tenant).slots_for_day(salon.service, day))
    assert slots[0] == "12:00"


def test_minimum_notice_and_max_window(salon):
    engine = AvailabilityEngine(salon.tenant)
    beyond = engine.today() + timedelta(days=salon.tenant.settings.max_booking_days_ahead + 1)
    assert engine.slots_for_day(salon.service, beyond) == []
    # With "now" at 10:20 on a working day and 60 minutes notice, the first slot is 11:30.
    day = next_weekday(1, weeks_ahead=2)
    engine = AvailabilityEngine(salon.tenant, now=local(day, "10:20"))
    assert times(engine.slots_for_day(salon.service, day))[0] == "11:30"
    past_day = day - timedelta(days=1)
    assert engine.slots_for_day(salon.service, past_day) == []


def test_employee_duration_override(salon):
    link = EmployeeService.objects.get(employee=salon.employee, service=salon.service)
    link.duration_override = 120
    link.save()
    slots = times(AvailabilityEngine(salon.tenant).slots_for_day(salon.service, next_weekday(2, weeks_ahead=2)))
    assert "11:30" not in slots and "11:00" in slots  # 11:00–13:00 fits, 11:30 would hit the break
    assert slots[-1] == "16:00"


def test_any_specialist_merges_slots(salon):
    second = salon.add_employee("bella", start="14:00", end="20:00", breaks=())
    day = next_weekday(3, weeks_ahead=2)
    slots = AvailabilityEngine(salon.tenant).slots_for_day(salon.service, day)
    by_time = {s.start.astimezone(local(day, "00:00").tzinfo).strftime("%H:%M"): s.employee_ids for s in slots}
    assert by_time["10:00"] == (salon.employee.pk,)
    assert set(by_time["15:00"]) == {salon.employee.pk, second.pk}
    assert by_time["19:00"] == (second.pk,)


def test_available_dates_lists_only_open_days(salon):
    engine = AvailabilityEngine(salon.tenant)
    start = next_weekday(0, weeks_ahead=3)
    Holiday.objects.create(tenant=salon.tenant, date=start + timedelta(days=2))
    dates = engine.available_dates(salon.service, start, start + timedelta(days=6))
    assert start + timedelta(days=2) not in dates
    assert len(dates) == 6


def test_inactive_or_unlinked_employee_is_not_offered(salon):
    other = Service.objects.create(tenant=salon.tenant, slug="color", name={"en": "Colour"}, duration_minutes=30,
                                   price=Decimal("50"))
    assert AvailabilityEngine(salon.tenant).slots_for_day(other, next_weekday(0)) == []
    salon.employee.is_active = False
    salon.employee.save()
    assert AvailabilityEngine(salon.tenant).slots_for_day(salon.service, next_weekday(0)) == []
    assert timezone.now()  # keep linters quiet about unused import
