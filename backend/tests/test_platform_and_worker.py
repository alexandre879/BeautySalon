"""Platform administration, TLS hook, reminders and demo-data safety."""

from datetime import timedelta

import pytest
from django.core.management import call_command
from django.core.management.base import CommandError
from django.utils import timezone

from apps.accounts.models import User
from apps.booking import services as booking
from apps.booking.models import Appointment
from apps.notifications.models import Notification
from apps.notifications.worker import schedule_reminders
from apps.tenants.models import Domain, Tenant

from .conftest import PASSWORD, client_for

pytestmark = pytest.mark.django_db


def test_superadmin_creates_salon_with_owner_and_defaults(db):
    admin = User.objects.create_superuser(email="root@platform.test", password=PASSWORD)
    client = client_for(admin)
    res = client.post("/api/platform/tenants/", {
        "name": "Gamma Nails", "owner_email": "owner@gamma.test", "owner_password": "Gamma-pass-2026!",
        "domain": "gamma-nails.example.com",
    }, format="json")
    assert res.status_code == 201, res.data
    tenant = Tenant.objects.get(slug="gamma-nails")
    assert tenant.settings.enabled_languages == ["ka", "en", "ru"]
    assert tenant.memberships.get().role == "owner"
    assert Domain.objects.get(tenant=tenant).domain == "gamma-nails.example.com"
    assert client.post(f"/api/platform/tenants/{tenant.pk}/suspend/").status_code == 200
    tenant.refresh_from_db()
    assert tenant.status == "suspended"
    dup = client.post("/api/platform/tenants/", {"name": "Gamma Nails", "owner_email": "x@y.test", "owner_password": "Another-pass-2026!"}, format="json")
    assert dup.status_code == 400


def test_tls_check_only_allows_known_hosts(salon, client):
    Domain.objects.create(tenant=salon.tenant, domain="alpha-beauty.ge")
    assert client.get("/api/tls-check/?domain=alpha-beauty.ge").status_code == 200
    assert client.get(f"/api/tls-check/?domain={salon.host}").status_code == 200
    assert client.get("/api/tls-check/?domain=evil.example.com").status_code == 404


def test_reminders_are_queued_once_and_skip_late_bookings(salon):
    ns = salon.tenant.notification_settings
    ns.reminder_hours_before = 24
    ns.save()
    start = timezone.now() + timedelta(hours=20)
    appt, _ = booking.create_booking(
        tenant=salon.tenant, service=salon.service, employee=salon.employee, start=start, public=False,
        enforce_schedule=False, customer=booking.CustomerInput("Remind Me", "+995599321321", "remind@example.com"),
        notify=False,
    )
    Appointment.objects.filter(pk=appt.pk).update(created_at=timezone.now() - timedelta(days=3))
    assert schedule_reminders() == 1
    assert schedule_reminders() == 0  # never twice
    assert Notification.objects.filter(appointment=appt, event="reminder", channel="email").count() == 1
    # A booking made inside the reminder window gets no separate reminder.
    late, _ = booking.create_booking(
        tenant=salon.tenant, service=salon.service, employee=salon.employee, start=start + timedelta(hours=2),
        public=False, enforce_schedule=False, customer=booking.CustomerInput("Late", "+995599321322", "l@example.com"),
        notify=False,
    )
    assert schedule_reminders() == 0
    late.refresh_from_db()
    assert late.reminder_sent_at is not None


def test_demo_seed_refuses_to_touch_real_salons(db):
    from apps.tenants.provisioning import create_tenant

    create_tenant(name="Real Lumiere", slug="lumiere", is_demo=False, with_defaults=False)
    with pytest.raises(CommandError):
        call_command("seed_demo", "--reset", "--password", "Demo-pass-2026!")
    assert Tenant.objects.get(slug="lumiere").is_demo is False
