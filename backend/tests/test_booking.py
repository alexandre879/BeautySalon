"""Public booking flow, double-booking prevention and customer cancellation."""

import threading
from datetime import timedelta

import pytest
from django.db import IntegrityError, close_old_connections, connection, transaction
from django.utils import timezone

from apps.booking import services as booking
from apps.booking.models import Appointment, Customer
from apps.notifications.models import Notification

from .conftest import SalonFactory, client_for, local, next_weekday

pytestmark = pytest.mark.django_db


def payload(salon, start, employee=None, phone="+995 599 11 22 33", **extra):
    data = {
        "service": salon.service.pk,
        "employee": employee.pk if employee else None,
        "start": start.isoformat(),
        "customer": {"full_name": "Nino Test", "phone": phone, "email": "nino@example.com"},
        "language": "en",
    }
    data.update(extra)
    return data


def test_public_booking_creates_appointment_customer_and_notifications(salon, public_client):
    salon.tenant.notification_settings.owner_alert_emails = "alerts@alpha.test"
    salon.tenant.notification_settings.save()
    start = local(next_weekday(0), "10:00")
    res = public_client.post("/api/public/bookings/", payload(salon, start, salon.employee), format="json")
    assert res.status_code == 201, res.data
    assert res.data["status"] == "pending"
    assert res.data["token"] and len(res.data["token"]) > 30
    appt = Appointment.objects.get(reference=res.data["reference"])
    assert appt.tenant == salon.tenant and appt.employee == salon.employee
    assert appt.end_at - appt.start_at == timedelta(minutes=60)
    assert str(appt.price) == "80.00"
    assert Customer.objects.filter(tenant=salon.tenant, phone_key="599112233").count() == 1
    events = set(Notification.objects.filter(appointment=appt).values_list("event", "channel"))
    assert ("booking_received", "email") in events
    assert ("staff_new_booking", "email") in events
    # The raw token is never stored.
    assert res.data["token"] not in (appt.manage_token_hash,)


def test_double_booking_is_rejected(salon, public_client):
    start = local(next_weekday(1), "11:00")
    assert public_client.post("/api/public/bookings/", payload(salon, start, salon.employee), format="json").status_code == 201
    res = public_client.post("/api/public/bookings/", payload(salon, start, salon.employee, phone="+995599000999"),
                             format="json")
    assert res.status_code == 409
    assert res.data["code"] == "slot_unavailable"
    partial = public_client.post("/api/public/bookings/",
                                 payload(salon, start + timedelta(minutes=30), salon.employee, phone="+995599000998"),
                                 format="json")
    assert partial.status_code == 409
    assert Appointment.objects.filter(tenant=salon.tenant).count() == 1


def test_database_constraint_blocks_overlap_even_without_service_layer(salon):
    customer = Customer.objects.create(tenant=salon.tenant, full_name="A", phone="+995555111222")
    start = local(next_weekday(2), "10:00")
    common = dict(tenant=salon.tenant, customer=customer, employee=salon.employee, service=salon.service)
    Appointment.objects.create(start_at=start, end_at=start + timedelta(hours=1),
                               blocked_until=start + timedelta(hours=1), status="confirmed", **common)
    with pytest.raises(IntegrityError), transaction.atomic():
        Appointment.objects.create(start_at=start + timedelta(minutes=15), end_at=start + timedelta(minutes=75),
                                   blocked_until=start + timedelta(minutes=75), status="pending", **common)
    # A cancelled appointment may overlap.
    Appointment.objects.create(start_at=start, end_at=start + timedelta(hours=1),
                               blocked_until=start + timedelta(hours=1), status="cancelled", **common)


def test_slot_outside_schedule_is_rejected(salon, public_client):
    day = next_weekday(3)
    for hhmm in ("08:00", "13:00", "17:30"):
        res = public_client.post("/api/public/bookings/", payload(salon, local(day, hhmm), salon.employee), format="json")
        assert res.status_code == 409, hhmm


def test_any_specialist_assigns_a_free_one(salon, public_client):
    second = salon.add_employee("bella")
    start = local(next_weekday(4), "10:00")
    first = public_client.post("/api/public/bookings/", payload(salon, start), format="json")
    second_res = public_client.post("/api/public/bookings/", payload(salon, start, phone="+995599777666"), format="json")
    third = public_client.post("/api/public/bookings/", payload(salon, start, phone="+995599777665"), format="json")
    assert first.status_code == 201 and second_res.status_code == 201
    assert {first.data["specialist"]["id"], second_res.data["specialist"]["id"]} == {salon.employee.pk, second.pk}
    assert third.status_code == 409


def test_cross_tenant_service_or_employee_rejected(salon, other_salon, public_client):
    start = local(next_weekday(0), "10:00")
    data = payload(salon, start, other_salon.employee)
    assert public_client.post("/api/public/bookings/", data, format="json").status_code == 400
    data = payload(salon, start)
    data["service"] = other_salon.service.pk
    assert public_client.post("/api/public/bookings/", data, format="json").status_code == 400
    assert Appointment.objects.count() == 0


def test_validation_honeypot_and_disabled_booking(salon, public_client):
    start = local(next_weekday(1), "10:00")
    bad_phone = payload(salon, start, salon.employee, phone="123")
    assert public_client.post("/api/public/bookings/", bad_phone, format="json").status_code == 400
    bot = payload(salon, start, salon.employee, website="http://spam")
    assert public_client.post("/api/public/bookings/", bot, format="json").status_code == 400
    salon.tenant.settings.booking_enabled = False
    salon.tenant.settings.save()
    assert public_client.post("/api/public/bookings/", payload(salon, start, salon.employee), format="json").status_code == 400


def test_existing_customer_is_reused_and_not_overwritten(salon, public_client):
    Customer.objects.create(tenant=salon.tenant, full_name="Original Name", phone="599112233")
    res = public_client.post("/api/public/bookings/", payload(salon, local(next_weekday(2), "10:00"), salon.employee),
                             format="json")
    assert res.status_code == 201
    customer = Customer.objects.get(tenant=salon.tenant)
    assert customer.full_name == "Original Name"  # public input never overwrites the CRM record
    assert customer.email == "nino@example.com"  # but missing details are filled in


def test_customer_can_view_and_cancel_within_policy(salon, public_client):
    res = public_client.post("/api/public/bookings/", payload(salon, local(next_weekday(3), "10:00"), salon.employee),
                             format="json")
    token = res.data["token"]
    view = public_client.get(f"/api/public/bookings/{token}/")
    assert view.status_code == 200 and view.data["can_cancel"] is True
    assert "599" not in view.data["customer_phone_masked"][5:-2]  # phone is masked
    cancel = public_client.post(f"/api/public/bookings/{token}/cancel/")
    assert cancel.status_code == 200 and cancel.data["status"] == "cancelled"
    assert public_client.get("/api/public/bookings/not-a-real-token-at-all-xxxxxx/").status_code == 404
    # The slot is free again.
    again = public_client.post("/api/public/bookings/",
                               payload(salon, local(next_weekday(3), "10:00"), salon.employee, phone="+995599123000"),
                               format="json")
    assert again.status_code == 201


def test_customer_cannot_cancel_too_late(salon):
    salon.tenant.settings.cancellation_notice_hours = 24
    salon.tenant.settings.save()
    start = timezone.now() + timedelta(hours=5)
    appt, _ = booking.create_booking(
        tenant=salon.tenant, service=salon.service, employee=salon.employee, start=start, public=False,
        enforce_schedule=False, customer=booking.CustomerInput("Late", "+995599555444"), notify=False,
    )
    allowed, reason = booking.customer_can_cancel(appt)
    assert not allowed and reason == "too_late"


def test_token_of_other_salon_not_accepted(salon, other_salon, public_client):
    res = public_client.post("/api/public/bookings/", payload(salon, local(next_weekday(4), "10:00"), salon.employee),
                             format="json")
    other_public = client_for(host=other_salon.host)
    assert other_public.get(f"/api/public/bookings/{res.data['token']}/").status_code == 404


@pytest.mark.django_db(transaction=True)
def test_concurrent_bookings_only_one_wins():
    salon = SalonFactory("race")
    start = local(next_weekday(5), "10:00")
    results = []
    barrier = threading.Barrier(6)

    def attempt(i):
        close_old_connections()
        try:
            barrier.wait()
            booking.create_booking(
                tenant=salon.tenant, service=salon.service, employee=salon.employee, start=start,
                customer=booking.CustomerInput(f"Racer {i}", f"+99559900000{i}"), notify=False,
            )
            results.append("ok")
        except Exception as exc:  # noqa: BLE001
            results.append(type(exc).__name__)
        finally:
            connection.close()

    threads = [threading.Thread(target=attempt, args=(i,)) for i in range(6)]
    for th in threads:
        th.start()
    for th in threads:
        th.join()
    assert results.count("ok") == 1, results
    assert Appointment.objects.filter(employee=salon.employee, status__in=["pending", "confirmed"]).count() == 1
