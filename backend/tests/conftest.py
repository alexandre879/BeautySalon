from __future__ import annotations

from datetime import date, time, timedelta
from decimal import Decimal
from zoneinfo import ZoneInfo

import pytest
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts.models import Membership, User
from apps.catalog.models import Service, ServiceCategory
from apps.staff.models import BreakTime, Employee, EmployeeService, WorkingHours
from apps.tenants.models import BusinessHours
from apps.tenants.provisioning import create_tenant

PASSWORD = "Sup3r-Secret-Pass!"
TZ = ZoneInfo("Asia/Tbilisi")


def next_weekday(weekday: int, weeks_ahead: int = 1) -> date:
    """A date on `weekday` at least a week in the future (inside the booking window)."""
    today = timezone.now().astimezone(TZ).date()
    days = (weekday - today.weekday()) % 7 + 7 * weeks_ahead
    return today + timedelta(days=days)


def local(day: date, hhmm: str):
    h, m = (int(x) for x in hhmm.split(":"))
    return timezone.datetime.combine(day, time(h, m), tzinfo=TZ)


class SalonFactory:
    """Builds a minimal but complete salon for tests."""

    def __init__(self, slug: str):
        self.tenant = create_tenant(name=f"Salon {slug}", slug=slug, owner_email=f"owner@{slug}.test",
                                    owner_password=PASSWORD, status="active", with_defaults=False)
        s = self.tenant.settings
        s.min_booking_notice_minutes = 60
        s.max_booking_days_ahead = 60
        s.slot_interval_minutes = 30
        s.auto_confirm_bookings = False
        s.save()
        # Open every day 09:00-20:00 for predictable tests.
        BusinessHours.objects.filter(tenant=self.tenant).update(opens_at=time(9), closes_at=time(20), is_closed=False)
        self.category = ServiceCategory.objects.create(tenant=self.tenant, slug="hair", name={"en": "Hair"})
        self.service = Service.objects.create(tenant=self.tenant, category=self.category, slug="cut",
                                              name={"en": "Haircut", "ka": "შეჭრა"}, duration_minutes=60,
                                              price=Decimal("80.00"))
        self.employee = self.add_employee("anna")
        self.owner = User.objects.get(email=f"owner@{slug}.test")

    def add_employee(self, slug: str, services=None, start="10:00", end="18:00", breaks=(("13:00", "14:00"),)):
        emp = Employee.objects.create(tenant=self.tenant, slug=slug, name={"en": slug.title()})
        for svc in services or [self.service]:
            EmployeeService.objects.create(employee=emp, service=svc)
        for weekday in range(7):
            WorkingHours.objects.create(employee=emp, weekday=weekday, start_time=time.fromisoformat(start),
                                        end_time=time.fromisoformat(end))
            for b_start, b_end in breaks:
                BreakTime.objects.create(employee=emp, weekday=weekday, start_time=time.fromisoformat(b_start),
                                         end_time=time.fromisoformat(b_end))
        return emp

    def user(self, role: str, email: str | None = None, employee=None) -> User:
        email = email or f"{role}@{self.tenant.slug}.test"
        user = User.objects.create_user(email=email, password=PASSWORD, full_name=role.title())
        Membership.objects.create(user=user, tenant=self.tenant, role=role, employee=employee)
        return user

    @property
    def host(self) -> str:
        return f"{self.tenant.slug}.salons.test"


@pytest.fixture
def salon(db):
    return SalonFactory("alpha")


@pytest.fixture
def other_salon(db):
    return SalonFactory("beta")


def client_for(user: User | None = None, tenant=None, host: str | None = None) -> APIClient:
    client = APIClient()
    if user is not None:
        client.force_authenticate(user=user)
    headers = {}
    if tenant is not None:
        headers["HTTP_X_TENANT"] = tenant.slug
    if host is not None:
        headers["HTTP_X_TENANT_HOST"] = host
    client.credentials(**headers)
    return client


@pytest.fixture
def owner_client(salon):
    return client_for(salon.owner)


@pytest.fixture
def public_client(salon):
    return client_for(host=salon.host)
