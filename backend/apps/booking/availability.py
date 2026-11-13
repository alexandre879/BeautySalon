"""Availability engine.

All availability is computed here, on the server, from:

* the salon's business hours and holidays,
* each specialist's weekly working hours and breaks,
* specialist time off,
* existing time-blocking appointments (including their buffer time),
* the service duration and buffer (optionally overridden per specialist),
* the salon's slot interval, minimum notice and maximum booking window.

Times are computed in the salon's timezone and returned as aware datetimes.
"""

from __future__ import annotations

from collections import defaultdict
from dataclasses import dataclass
from datetime import date, datetime, time, timedelta
from zoneinfo import ZoneInfo

from django.db.models import Q
from django.utils import timezone

from apps.catalog.models import Service
from apps.staff.models import BreakTime, Employee, EmployeeService, TimeOff, WorkingHours
from apps.tenants.models import BusinessHours, Holiday, Tenant

from .models import Appointment

Interval = tuple[datetime, datetime]


def merge_intervals(intervals: list[Interval]) -> list[Interval]:
    ordered = sorted(i for i in intervals if i[0] < i[1])
    merged: list[Interval] = []
    for start, end in ordered:
        if merged and start <= merged[-1][1]:
            merged[-1] = (merged[-1][0], max(merged[-1][1], end))
        else:
            merged.append((start, end))
    return merged


def subtract_intervals(base: list[Interval], blocks: list[Interval]) -> list[Interval]:
    result = merge_intervals(base)
    for b_start, b_end in merge_intervals(blocks):
        next_result: list[Interval] = []
        for start, end in result:
            if b_end <= start or b_start >= end:
                next_result.append((start, end))
                continue
            if b_start > start:
                next_result.append((start, b_start))
            if b_end < end:
                next_result.append((b_end, end))
        result = next_result
    return result


def intersect_intervals(a: list[Interval], b: list[Interval]) -> list[Interval]:
    out: list[Interval] = []
    for a_start, a_end in merge_intervals(a):
        for b_start, b_end in merge_intervals(b):
            start, end = max(a_start, b_start), min(a_end, b_end)
            if start < end:
                out.append((start, end))
    return merge_intervals(out)


@dataclass(frozen=True)
class Slot:
    start: datetime
    end: datetime
    employee_ids: tuple[int, ...]


@dataclass(frozen=True)
class Assignment:
    employee: Employee
    duration: int
    buffer: int
    price_override: object


class AvailabilityEngine:
    def __init__(self, tenant: Tenant, *, now: datetime | None = None, public: bool = True):
        self.tenant = tenant
        self.settings = tenant.settings
        self.tz = ZoneInfo(self.settings.timezone)
        self.now = now or timezone.now()
        self.public = public

    # ------------------------------------------------------------------ window
    def today(self) -> date:
        return self.now.astimezone(self.tz).date()

    def earliest_start(self) -> datetime:
        if not self.public:
            return self.now - timedelta(days=3650)
        return self.now + timedelta(minutes=self.settings.min_booking_notice_minutes)

    def last_bookable_date(self) -> date:
        return self.today() + timedelta(days=self.settings.max_booking_days_ahead)

    def date_in_window(self, day: date) -> bool:
        if not self.public:
            return True
        return self.earliest_start().astimezone(self.tz).date() <= day <= self.last_bookable_date()

    def local(self, day: date, at: time) -> datetime:
        return datetime.combine(day, at, tzinfo=self.tz)

    def day_bounds(self, day: date) -> Interval:
        return self.local(day, time.min), self.local(day + timedelta(days=1), time.min)

    # ------------------------------------------------------------- employees
    def assignments(self, service: Service, employee_id: int | None = None) -> list[Assignment]:
        links = (
            EmployeeService.objects.select_related("employee")
            .filter(service=service, employee__tenant=self.tenant, employee__is_active=True)
            .order_by("employee__order", "employee_id")
        )
        if self.public:
            links = links.filter(employee__is_bookable_online=True)
        if employee_id is not None:
            links = links.filter(employee_id=employee_id)
        return [
            Assignment(
                employee=link.employee,
                duration=link.duration_override or service.duration_minutes,
                buffer=service.buffer_after_minutes,
                price_override=link.price_override,
            )
            for link in links
        ]

    # ------------------------------------------------------------ schedules
    def _load(self, employee_ids: list[int], start_day: date, end_day: date, exclude_appointment=None):
        range_start = self.day_bounds(start_day)[0]
        range_end = self.day_bounds(end_day)[1]

        hours = defaultdict(list)
        for wh in WorkingHours.objects.filter(employee_id__in=employee_ids):
            hours[(wh.employee_id, wh.weekday)].append((wh.start_time, wh.end_time))
        breaks = defaultdict(list)
        for br in BreakTime.objects.filter(employee_id__in=employee_ids):
            breaks[(br.employee_id, br.weekday)].append((br.start_time, br.end_time))
        time_off = defaultdict(list)
        for off in TimeOff.objects.filter(employee_id__in=employee_ids, starts_at__lt=range_end, ends_at__gt=range_start):
            time_off[off.employee_id].append((off.starts_at, off.ends_at))
        busy = defaultdict(list)
        appts = Appointment.objects.filter(
            employee_id__in=employee_ids,
            status__in=Appointment.BLOCKING_STATUSES,
            start_at__lt=range_end,
            blocked_until__gt=range_start,
        )
        if exclude_appointment is not None:
            appts = appts.exclude(pk=exclude_appointment)
        for appt in appts.only("employee_id", "start_at", "blocked_until"):
            busy[appt.employee_id].append((appt.start_at, appt.blocked_until))

        business = {bh.weekday: bh for bh in BusinessHours.objects.filter(tenant=self.tenant)}
        holidays = list(Holiday.objects.filter(tenant=self.tenant))
        return hours, breaks, time_off, busy, business, holidays

    @staticmethod
    def _is_holiday(day: date, holidays) -> bool:
        for h in holidays:
            if h.date == day:
                return True
            if h.is_recurring and h.date.month == day.month and h.date.day == day.day:
                return True
        return False

    def _free_intervals(self, employee_id: int, day: date, data) -> list[Interval]:
        hours, breaks, time_off, busy, business, holidays = data
        if self._is_holiday(day, holidays):
            return []
        weekday = day.weekday()
        bh = business.get(weekday)
        if bh is not None and bh.is_closed:
            return []

        windows = [(self.local(day, s), self.local(day, e)) for s, e in hours.get((employee_id, weekday), [])]
        if not windows:
            return []
        if bh is not None and bh.opens_at and bh.closes_at:
            windows = intersect_intervals(windows, [(self.local(day, bh.opens_at), self.local(day, bh.closes_at))])

        blocks = [(self.local(day, s), self.local(day, e)) for s, e in breaks.get((employee_id, weekday), [])]
        day_start, day_end = self.day_bounds(day)
        blocks += [(max(s, day_start), min(e, day_end)) for s, e in time_off.get(employee_id, []) if s < day_end and e > day_start]
        blocks += [(s, e) for s, e in busy.get(employee_id, []) if s < day_end and e > day_start]
        return subtract_intervals(windows, blocks)

    def _slot_starts(self, free: list[Interval], day: date, total_minutes: int) -> list[datetime]:
        step = timedelta(minutes=self.settings.slot_interval_minutes)
        need = timedelta(minutes=total_minutes)
        earliest = self.earliest_start()
        midnight = self.day_bounds(day)[0]
        starts: list[datetime] = []
        for start, end in free:
            # Align to the salon's clock grid (e.g. :00, :15, :30, :45).
            offset = (start - midnight) % step
            t = start if offset == timedelta(0) else start + (step - offset)
            while t + need <= end:
                if t >= earliest:
                    starts.append(t)
                t += step
        return starts

    # ----------------------------------------------------------------- API
    def slots_for_day(self, service: Service, day: date, employee_id: int | None = None) -> list[Slot]:
        if not self.date_in_window(day):
            return []
        assignments = self.assignments(service, employee_id)
        if not assignments:
            return []
        data = self._load([a.employee.pk for a in assignments], day, day)
        by_start: dict[datetime, list[int]] = defaultdict(list)
        ends: dict[tuple[datetime, int], datetime] = {}
        for a in assignments:
            free = self._free_intervals(a.employee.pk, day, data)
            for start in self._slot_starts(free, day, a.duration + a.buffer):
                by_start[start].append(a.employee.pk)
                ends[(start, a.employee.pk)] = start + timedelta(minutes=a.duration)
        slots = []
        for start in sorted(by_start):
            emp_ids = tuple(by_start[start])
            end = min(ends[(start, e)] for e in emp_ids)
            slots.append(Slot(start=start, end=end, employee_ids=emp_ids))
        return slots

    def available_dates(self, service: Service, start_day: date, end_day: date,
                        employee_id: int | None = None) -> list[date]:
        assignments = self.assignments(service, employee_id)
        if not assignments or start_day > end_day:
            return []
        data = self._load([a.employee.pk for a in assignments], start_day, end_day)
        result = []
        day = start_day
        while day <= end_day:
            if self.date_in_window(day):
                for a in assignments:
                    free = self._free_intervals(a.employee.pk, day, data)
                    if self._slot_starts(free, day, a.duration + a.buffer):
                        result.append(day)
                        break
            day += timedelta(days=1)
        return result

    def is_available(self, assignment: Assignment, start: datetime, *, exclude_appointment=None,
                     enforce_schedule: bool = True) -> bool:
        """Check a specific start time for one specialist (used inside the booking transaction)."""
        start = start.astimezone(self.tz)
        day = start.date()
        end = start + timedelta(minutes=assignment.duration + assignment.buffer)
        data = self._load([assignment.employee.pk], day, end.date(), exclude_appointment=exclude_appointment)
        if not enforce_schedule:
            busy = data[3].get(assignment.employee.pk, [])
            return all(end <= s or start >= e for s, e in busy)
        if not self.date_in_window(day) or start < self.earliest_start():
            return False
        free = self._free_intervals(assignment.employee.pk, day, data)
        return any(s <= start and end <= e for s, e in free)

    def employee_day_load(self, employee_ids: list[int], day: date) -> dict[int, int]:
        start, end = self.day_bounds(day)
        counts = defaultdict(int)
        for emp_id in Appointment.objects.filter(
            employee_id__in=employee_ids, status__in=Appointment.BLOCKING_STATUSES,
            start_at__gte=start, start_at__lt=end,
        ).values_list("employee_id", flat=True):
            counts[emp_id] += 1
        return counts


def employee_schedule_summary(employee: Employee) -> dict:
    """Weekly schedule summary for display on public profiles."""
    days = defaultdict(list)
    for wh in employee.working_hours.all():
        days[wh.weekday].append({"start": wh.start_time.strftime("%H:%M"), "end": wh.end_time.strftime("%H:%M")})
    return {str(d): days.get(d, []) for d in range(7)}


def overlapping_q(start: datetime, end: datetime) -> Q:
    return Q(start_at__lt=end, blocked_until__gt=start)
