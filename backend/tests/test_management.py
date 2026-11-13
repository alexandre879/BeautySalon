"""Service, employee, schedule, appointment, payment, media and notification management."""

import io
from datetime import timedelta
from decimal import Decimal

import pytest
from django.core import mail
from PIL import Image

from apps.booking.models import Appointment, Customer, Payment
from apps.cms.models import MediaAsset
from apps.notifications.models import Notification, NotificationSettings
from apps.notifications.worker import deliver_pending
from apps.staff.models import BreakTime, WorkingHours

from .conftest import client_for, local, next_weekday

pytestmark = pytest.mark.django_db


# ----------------------------------------------------------------- services
def test_service_crud_with_translations_and_slug(salon, owner_client):
    res = owner_client.post("/api/admin/services/", {
        "name": {"ka": "მანიკური", "ru": "Маникюр"}, "duration_minutes": 45, "price": "50.00",
        "category": salon.category.pk, "employees": [{"employee": salon.employee.pk, "price_override": "60.00"}],
    }, format="json")
    assert res.status_code == 201, res.data
    assert res.data["slug"] == "manikuri"  # transliterated from Georgian
    assert res.data["name"] == {"ka": "მანიკური", "en": "", "ru": "Маникюр"}
    assert res.data["employee_links"][0]["price_override"] == "60.00"
    sid = res.data["id"]
    bad = owner_client.patch(f"/api/admin/services/{sid}/", {"promo_price": "55.00"}, format="json")
    assert bad.status_code == 400 and "promo_price" in bad.data["errors"]
    assert owner_client.patch(f"/api/admin/services/{sid}/", {"promo_price": "40.00", "is_active": False},
                              format="json").status_code == 200
    public = client_for(host=salon.host).get("/api/public/services/").data["services"]
    assert sid not in [s["id"] for s in public]  # inactive services disappear from the website
    assert owner_client.delete(f"/api/admin/services/{sid}/").status_code == 204


def test_service_with_appointments_cannot_be_deleted(salon, owner_client):
    owner_client.post("/api/admin/appointments/", {
        "service": salon.service.pk, "employee": salon.employee.pk,
        "start_at": local(next_weekday(0), "10:00").isoformat(),
        "new_customer": {"full_name": "Keep Me", "phone": "+995599000321"}}, format="json")
    res = owner_client.delete(f"/api/admin/services/{salon.service.pk}/")
    assert res.status_code == 409


def test_offer_discount_applies_to_public_price_and_booking(salon, owner_client):
    res = owner_client.post("/api/admin/offers/", {"title": {"en": "Promo"}, "discount_type": "percent",
                                                   "discount_value": "25", "services": [salon.service.pk]}, format="json")
    assert res.status_code == 201
    svc = client_for(host=salon.host).get("/api/public/services/").data["services"][0]
    assert svc["price"] == "80.00" and svc["final_price"] == "60.00" and svc["discounted"]
    booked = client_for(host=salon.host).post("/api/public/bookings/", {
        "service": salon.service.pk, "employee": salon.employee.pk, "start": local(next_weekday(2), "10:00").isoformat(),
        "customer": {"full_name": "Promo Client", "phone": "+995599444333"}}, format="json")
    assert booked.data["price"] == "60.00"
    assert owner_client.post("/api/admin/offers/", {"title": {"en": "Bad"}, "discount_type": "percent",
                                                    "discount_value": "150"}, format="json").status_code == 400


# --------------------------------------------------------------- employees
def test_employee_schedule_editor(salon, owner_client):
    url = f"/api/admin/employees/{salon.employee.pk}/schedule/"
    overlap = {"working_hours": [{"weekday": 0, "start_time": "09:00", "end_time": "13:00"},
                                 {"weekday": 0, "start_time": "12:00", "end_time": "18:00"}]}
    assert owner_client.put(url, overlap, format="json").status_code == 400
    good = {"working_hours": [{"weekday": 0, "start_time": "09:00", "end_time": "13:00"},
                              {"weekday": 0, "start_time": "15:00", "end_time": "19:00"},
                              {"weekday": 2, "start_time": "10:00", "end_time": "16:00"}],
            "breaks": [{"weekday": 2, "start_time": "12:00", "end_time": "12:30"}]}
    res = owner_client.put(url, good, format="json")
    assert res.status_code == 200 and len(res.data["working_hours"]) == 3
    assert WorkingHours.objects.filter(employee=salon.employee).count() == 3
    assert BreakTime.objects.filter(employee=salon.employee).count() == 1
    slots = client_for(host=salon.host).get(
        f"/api/public/availability/slots/?service={salon.service.pk}&employee={salon.employee.pk}"
        f"&date={next_weekday(1).isoformat()}").data["slots"]
    assert slots == []  # Tuesday is now a day off


def test_time_off_and_employee_crud(salon, owner_client):
    day = next_weekday(3)
    res = owner_client.post("/api/admin/time-off/", {"employee": salon.employee.pk, "starts_at": local(day, "00:00").isoformat(),
                                                     "ends_at": local(day, "23:59").isoformat(), "reason": "Vacation"},
                            format="json")
    assert res.status_code == 201
    slots = client_for(host=salon.host).get(
        f"/api/public/availability/slots/?service={salon.service.pk}&date={day.isoformat()}").data["slots"]
    assert slots == []
    emp = owner_client.post("/api/admin/employees/", {"name": {"en": "Dana", "ka": "დანა"}, "services": [salon.service.pk]},
                            format="json")
    assert emp.status_code == 201 and emp.data["slug"] == "dana" and emp.data["services"] == [salon.service.pk]
    assert owner_client.patch(f"/api/admin/employees/{emp.data['id']}/", {"is_active": False}, format="json").status_code == 200


# ------------------------------------------------------------ appointments
def test_manual_appointment_payment_and_revenue(salon, owner_client):
    start = local(next_weekday(4), "11:00")
    res = owner_client.post("/api/admin/appointments/", {
        "service": salon.service.pk, "employee": salon.employee.pk, "start_at": start.isoformat(),
        "new_customer": {"full_name": "Walk In", "phone": "+995 555 12 12 12", "email": "walk@example.com"},
        "source": "phone"}, format="json")
    assert res.status_code == 201, res.data
    appt_id = res.data["id"]
    assert res.data["status"] == "confirmed"
    assert Customer.objects.filter(tenant=salon.tenant, phone_key="555121212").exists()
    # A booking alone is not revenue.
    assert owner_client.get("/api/admin/analytics/").data["totals"]["revenue"] == "0.00"
    owner_client.post(f"/api/admin/appointments/{appt_id}/status/", {"status": "completed"}, format="json")
    pay = owner_client.post("/api/admin/payments/", {"appointment": appt_id, "amount": "80.00", "method": "card",
                                                     "paid_at": start.isoformat()}, format="json")
    assert pay.status_code == 201
    payment = Payment.objects.get()
    assert payment.customer.full_name == "Walk In" and payment.recorded_by == salon.owner
    analytics = owner_client.get(f"/api/admin/analytics/?start={(start - timedelta(days=1)).date()}&end={start.date()}").data
    assert analytics["totals"]["revenue"] == "80.00"
    assert analytics["revenue_by_service"][0]["revenue"] == "80.00"


def test_appointment_filters_and_calendar_range(salon, owner_client):
    day = next_weekday(5)
    for hhmm in ("10:00", "11:00", "15:00"):
        owner_client.post("/api/admin/appointments/", {
            "service": salon.service.pk, "employee": salon.employee.pk, "start_at": local(day, hhmm).isoformat(),
            "new_customer": {"full_name": f"C {hhmm}", "phone": f"+99559900{hhmm.replace(':', '')}"}}, format="json")
    start, end = local(day, "00:00"), local(day, "23:59")
    res = owner_client.get(f"/api/admin/appointments/?all=true&start={start.isoformat()}&end={end.isoformat()}".replace("+", "%2B"))
    assert res.status_code == 200 and len(res.data) == 3
    assert len(owner_client.get("/api/admin/appointments/?search=C 11").data["results"]) == 1
    assert Appointment.objects.filter(tenant=salon.tenant).count() == 3


# ------------------------------------------------------------------- media
def _png(size=(1600, 900)):
    buf = io.BytesIO()
    Image.new("RGB", size, (200, 150, 120)).save(buf, "PNG")
    buf.seek(0)
    buf.name = "photo.png"
    return buf


def test_image_upload_is_processed_into_variants(salon, owner_client, settings, tmp_path):
    settings.MEDIA_ROOT = tmp_path
    res = owner_client.post("/api/admin/media/", {"file": _png()}, format="multipart")
    assert res.status_code == 201, res.data
    asset = MediaAsset.objects.get()
    assert asset.file.name.endswith(".webp") and asset.file_sm and asset.file_md and not asset.file_lg
    assert res.data["image"]["width"] == 1600 and res.data["image"]["color"].startswith("#")


def test_non_images_are_rejected(salon, owner_client, settings, tmp_path):
    settings.MEDIA_ROOT = tmp_path
    fake = io.BytesIO(b"<svg onload=alert(1)></svg>")
    fake.name = "evil.svg"
    assert owner_client.post("/api/admin/media/", {"file": fake}, format="multipart").status_code == 400
    php = io.BytesIO(b"\x89PNG\r\n\x1a\n<?php system($_GET['c']); ?>")
    php.name = "shell.png"
    assert owner_client.post("/api/admin/media/", {"file": php}, format="multipart").status_code == 400
    assert not MediaAsset.objects.exists()


# ----------------------------------------------------------- notifications
def test_notifications_delivery_and_secret_handling(salon, owner_client):
    ns = NotificationSettings.objects.get(tenant=salon.tenant)
    ns.telegram_enabled = True
    ns.telegram_chat_id = "12345"
    ns.owner_alert_emails = "boss@alpha.test"
    ns.save()
    client_for(host=salon.host).post("/api/public/bookings/", {
        "service": salon.service.pk, "employee": salon.employee.pk, "start": local(next_weekday(1), "10:00").isoformat(),
        "customer": {"full_name": "Mail Me", "phone": "+995599777111", "email": "mail@example.com"}}, format="json")
    stats = deliver_pending()
    assert stats["sent"] == 2  # customer + owner email via the test mail backend
    assert stats["skipped"] == 1  # telegram has no bot token: honestly skipped, not "sent"
    assert {m.to[0] for m in mail.outbox} == {"mail@example.com", "boss@alpha.test"}
    skipped = Notification.objects.get(channel="telegram")
    assert skipped.status == "skipped" and "token" in skipped.last_error.lower()

    res = owner_client.patch("/api/admin/notification-settings/", {"telegram_bot_token": "123:secret"}, format="json")
    assert res.status_code == 200
    assert "telegram_bot_token" not in res.data and res.data["has_telegram_bot_token"] is True
    ns.refresh_from_db()
    assert ns.telegram_bot_token == "123:secret"
    from django.db import connection

    with connection.cursor() as cursor:
        cursor.execute("SELECT telegram_bot_token FROM notifications_notificationsettings WHERE tenant_id = %s",
                       [str(salon.tenant.pk)])
        raw = cursor.fetchone()[0]
    assert raw.startswith("enc::") and "secret" not in raw  # encrypted at rest
    assert Decimal("1")  # noqa
