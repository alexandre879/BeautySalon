"""Role-based authorization and strict tenant isolation."""

from datetime import timedelta
from decimal import Decimal

import pytest

from apps.accounts.models import Membership, User
from apps.booking import services as booking
from apps.booking.models import Appointment, Customer
from apps.catalog.models import Offer, Service
from apps.cms.models import GalleryImage

from .conftest import PASSWORD, client_for, local, next_weekday

pytestmark = pytest.mark.django_db


def make_appointment(salon, hhmm="10:00", weekday=0, employee=None):
    appt, _ = booking.create_booking(
        tenant=salon.tenant, service=salon.service, employee=employee or salon.employee,
        start=local(next_weekday(weekday), hhmm), customer=booking.CustomerInput("Client", "+995599100200"),
        public=False, notify=False,
    )
    return appt


# --------------------------------------------------------------- isolation
def test_owner_cannot_select_another_salon(salon, other_salon):
    client = client_for(salon.owner, tenant=other_salon.tenant)
    for url in ("/api/admin/customers/", "/api/admin/services/", "/api/admin/settings/", "/api/admin/dashboard/"):
        assert client.get(url).status_code == 404, url


def test_lists_only_contain_own_salon_data(salon, other_salon):
    make_appointment(salon)
    make_appointment(other_salon)
    client = client_for(salon.owner)
    appts = client.get("/api/admin/appointments/").data["results"]
    assert len(appts) == 1
    customers = client.get("/api/admin/customers/").data["results"]
    assert {c["id"] for c in customers} == set(Customer.objects.filter(tenant=salon.tenant).values_list("id", flat=True))
    services = client.get("/api/admin/services/").data
    assert [s["id"] for s in services] == [salon.service.pk]


def test_objects_of_other_salon_are_not_reachable_by_id(salon, other_salon):
    foreign_appt = make_appointment(other_salon)
    client = client_for(salon.owner)
    assert client.get(f"/api/admin/appointments/{foreign_appt.pk}/").status_code == 404
    assert client.patch(f"/api/admin/services/{other_salon.service.pk}/", {"price": "1.00"}, format="json").status_code == 404
    assert client.delete(f"/api/admin/employees/{other_salon.employee.pk}/").status_code == 404
    assert client.post(f"/api/admin/appointments/{foreign_appt.pk}/status/", {"status": "cancelled"},
                       format="json").status_code == 404
    other_salon.service.refresh_from_db()
    assert other_salon.service.price == Decimal("80.00")


def test_cross_tenant_foreign_keys_are_rejected(salon, other_salon):
    client = client_for(salon.owner)
    res = client.post("/api/admin/services/", {"name": {"en": "Sneaky"}, "duration_minutes": 30, "price": "10.00",
                                               "category": other_salon.category.pk}, format="json")
    assert res.status_code == 400 and "category" in res.data["errors"]
    res = client.post("/api/admin/services/", {"name": {"en": "Sneaky"}, "duration_minutes": 30, "price": "10.00",
                                               "employees": [{"employee": other_salon.employee.pk}]}, format="json")
    assert res.status_code == 400
    res = client.post("/api/admin/offers/", {"title": {"en": "X"}, "services": [other_salon.service.pk]}, format="json")
    assert res.status_code == 400
    res = client.post("/api/admin/appointments/", {
        "service": salon.service.pk, "employee": other_salon.employee.pk,
        "start_at": local(next_weekday(1), "10:00").isoformat(),
        "new_customer": {"full_name": "X Y", "phone": "+995599000000"}}, format="json")
    assert res.status_code == 400
    foreign_customer = Customer.objects.create(tenant=other_salon.tenant, full_name="Foreign", phone="+995577000000")
    res = client.post("/api/admin/appointments/", {
        "service": salon.service.pk, "customer": foreign_customer.pk,
        "start_at": local(next_weekday(1), "10:00").isoformat()}, format="json")
    assert res.status_code == 400
    assert Service.objects.filter(tenant=salon.tenant).count() == 1
    assert not Offer.objects.filter(tenant=salon.tenant).exists()
    assert not GalleryImage.objects.exists()


def test_public_site_is_resolved_by_host(salon, other_salon):
    a = client_for(host=salon.host).get("/api/public/services/")
    b = client_for(host=other_salon.host).get("/api/public/services/")
    assert a.status_code == b.status_code == 200
    assert a.data["services"][0]["id"] == salon.service.pk
    assert b.data["services"][0]["id"] == other_salon.service.pk
    assert client_for(host="unknown.example.org").get("/api/public/site/").status_code == 404


def test_suspended_salon_is_offline_and_locked(salon):
    salon.tenant.status = "suspended"
    salon.tenant.save()
    assert client_for(host=salon.host).get("/api/public/site/").status_code == 404
    assert client_for(salon.owner).get("/api/admin/services/").status_code == 403


def test_superadmin_can_act_on_any_salon(salon, other_salon):
    admin = User.objects.create_superuser(email="root@platform.test", password=PASSWORD)
    client = client_for(admin, tenant=other_salon.tenant)
    assert client.get("/api/admin/services/").data[0]["id"] == other_salon.service.pk
    assert client_for(admin).get("/api/platform/tenants/").status_code == 200
    assert client_for(salon.owner).get("/api/platform/tenants/").status_code == 403


# -------------------------------------------------------------------- roles
def test_manager_permissions(salon):
    manager = salon.user("manager")
    client = client_for(manager)
    assert client.get("/api/admin/appointments/").status_code == 200
    assert client.get("/api/admin/customers/").status_code == 200
    assert client.post("/api/admin/services/", {"name": {"en": "New"}, "duration_minutes": 30, "price": "5"},
                       format="json").status_code == 201
    assert client.patch("/api/admin/settings/", {"phone": "1"}, format="json").status_code == 403
    assert client.get("/api/admin/analytics/").status_code == 403
    assert client.get("/api/admin/team/").status_code == 403
    assert client.post("/api/admin/sections/", {"kind": "text"}, format="json").status_code == 403
    customer = Customer.objects.create(tenant=salon.tenant, full_name="C", phone="+995599888777")
    assert client.patch(f"/api/admin/customers/{customer.pk}/", {"notes": "x"}, format="json").status_code == 403
    assert client.get("/api/admin/dashboard/").data["revenue"] is None


def test_specialist_sees_only_own_schedule_and_limited_status_changes(salon):
    other_emp = salon.add_employee("bella")
    mine = make_appointment(salon, "10:00")
    theirs = make_appointment(salon, "10:00", employee=other_emp)
    specialist = salon.user("specialist", employee=salon.employee)
    client = client_for(specialist)
    ids = [a["id"] for a in client.get("/api/admin/appointments/").data["results"]]
    assert ids == [str(mine.pk)]
    assert client.get(f"/api/admin/appointments/{theirs.pk}/").status_code == 404
    assert client.get("/api/admin/customers/").status_code == 403
    assert client.get("/api/admin/dashboard/").status_code == 403
    assert client.post("/api/admin/services/", {"name": {"en": "x"}, "duration_minutes": 5, "price": 1},
                       format="json").status_code == 403
    # confirmed -> completed is allowed, cancelling is not.
    assert client.post(f"/api/admin/appointments/{mine.pk}/status/", {"status": "cancelled"},
                       format="json").status_code == 403
    assert client.post(f"/api/admin/appointments/{mine.pk}/status/", {"status": "completed"},
                       format="json").status_code == 200
    assert client.put(f"/api/admin/employees/{salon.employee.pk}/schedule/", {"working_hours": []},
                      format="json").status_code == 403


def test_team_management_guards(salon, other_salon):
    client = client_for(salon.owner)
    res = client.post("/api/admin/team/", {"email": "new@alpha.test", "full_name": "New", "role": "manager",
                                           "password": "Strong-pass-123!"}, format="json")
    assert res.status_code == 201
    # Last owner cannot be demoted or removed.
    owner_m = Membership.objects.get(user=salon.owner, tenant=salon.tenant)
    assert client.patch(f"/api/admin/team/{owner_m.pk}/", {"role": "manager"}, format="json").status_code == 409
    assert client.delete(f"/api/admin/team/{owner_m.pk}/").status_code == 409
    # Cannot reset the password of an account shared with another salon.
    shared = User.objects.create_user(email="shared@x.test", password=PASSWORD)
    Membership.objects.create(user=shared, tenant=other_salon.tenant, role="owner")
    m = Membership.objects.create(user=shared, tenant=salon.tenant, role="manager")
    res = client.post(f"/api/admin/team/{m.pk}/set-password/", {"new_password": "Hijack-pass-123!"}, format="json")
    assert res.status_code == 403
    assert client_for(salon.owner).get("/api/admin/team/").status_code == 200


def test_reschedule_conflict_and_invalid_transition(salon):
    first = make_appointment(salon, "10:00")
    second = make_appointment(salon, "15:00")
    client = client_for(salon.owner)
    res = client.patch(f"/api/admin/appointments/{second.pk}/", {"start_at": first.start_at.isoformat()}, format="json")
    assert res.status_code == 409
    res = client.patch(f"/api/admin/appointments/{second.pk}/",
                       {"start_at": (first.start_at + timedelta(hours=1)).isoformat()}, format="json")
    assert res.status_code == 200
    assert client.post(f"/api/admin/appointments/{second.pk}/status/", {"status": "completed"},
                       format="json").status_code == 200
    assert client.post(f"/api/admin/appointments/{second.pk}/status/", {"status": "pending"},
                       format="json").status_code == 400
    assert Appointment.objects.get(pk=second.pk).status == "completed"
