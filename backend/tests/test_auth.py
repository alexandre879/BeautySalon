"""Authentication: login, cookie refresh with rotation, logout, password reset."""

import re

import pytest
from django.core import mail
from rest_framework.test import APIClient

from apps.accounts.models import User
from apps.core.models import AuditLog

from .conftest import PASSWORD

pytestmark = pytest.mark.django_db
XHR = {"HTTP_X_REQUESTED_WITH": "XMLHttpRequest"}


def login(client, email, password=PASSWORD):
    return client.post("/api/auth/login/", {"email": email, "password": password}, format="json")


def test_login_returns_access_token_and_httponly_refresh_cookie(salon):
    client = APIClient()
    res = login(client, "OWNER@alpha.test")  # case-insensitive email
    assert res.status_code == 200
    assert res.data["access"]
    assert res.data["active"]["role"] == "owner"
    assert "settings.manage" in res.data["active"]["permissions"]
    cookie = res.cookies["bs_refresh"]
    assert cookie["httponly"] and cookie["path"] == "/api/auth/"
    assert "refresh" not in res.data  # never exposed to JavaScript
    me = client.get("/api/auth/me/", HTTP_AUTHORIZATION=f"Bearer {res.data['access']}")
    assert me.status_code == 200 and me.data["user"]["email"] == "owner@alpha.test"


def test_wrong_password_and_inactive_user_rejected_and_audited(salon):
    client = APIClient()
    res = login(client, "owner@alpha.test", "wrong-password")
    assert res.status_code == 401
    assert res.data["detail"] == "Invalid email or password."
    assert AuditLog.objects.filter(action="login_failed").exists()
    User.objects.filter(email="owner@alpha.test").update(is_active=False)
    assert login(client, "owner@alpha.test").status_code == 401


def test_refresh_requires_header_rotates_and_blacklists(salon):
    client = APIClient()
    login(client, "owner@alpha.test")
    old_cookie = client.cookies["bs_refresh"].value
    assert client.post("/api/auth/refresh/").status_code == 403  # missing CSRF header
    res = client.post("/api/auth/refresh/", **XHR)
    assert res.status_code == 200 and res.data["access"]
    assert client.cookies["bs_refresh"].value != old_cookie
    # Re-using the rotated (old) refresh token fails.
    stale = APIClient()
    stale.cookies["bs_refresh"] = old_cookie
    assert stale.post("/api/auth/refresh/", **XHR).status_code == 401


def test_logout_invalidates_refresh_token(salon):
    client = APIClient()
    login(client, "owner@alpha.test")
    token = client.cookies["bs_refresh"].value
    assert client.post("/api/auth/logout/", **XHR).status_code == 200
    replay = APIClient()
    replay.cookies["bs_refresh"] = token
    assert replay.post("/api/auth/refresh/", **XHR).status_code == 401


def test_protected_endpoints_require_authentication(salon):
    client = APIClient()
    for url in ("/api/admin/appointments/", "/api/admin/customers/", "/api/admin/settings/", "/api/auth/me/",
                "/api/platform/tenants/"):
        assert client.get(url).status_code == 401, url


def test_password_reset_flow_without_user_enumeration(salon):
    client = APIClient()
    unknown = client.post("/api/auth/password-reset/", {"email": "nobody@nowhere.test"}, format="json")
    known = client.post("/api/auth/password-reset/", {"email": "owner@alpha.test"}, format="json")
    assert unknown.status_code == known.status_code == 200
    assert unknown.data == known.data
    assert len(mail.outbox) == 1
    link = re.search(r"uid=([^&\s]+)&token=([^\s]+)", mail.outbox[0].body)
    uid, token = link.group(1), link.group(2)
    weak = client.post("/api/auth/password-reset/confirm/", {"uid": uid, "token": token, "new_password": "123"}, format="json")
    assert weak.status_code == 400
    ok = client.post("/api/auth/password-reset/confirm/",
                     {"uid": uid, "token": token, "new_password": "A-much-better-pass-42"}, format="json")
    assert ok.status_code == 200
    assert login(client, "owner@alpha.test", "A-much-better-pass-42").status_code == 200
    reuse = client.post("/api/auth/password-reset/confirm/",
                        {"uid": uid, "token": token, "new_password": "Another-good-pass-43"}, format="json")
    assert reuse.status_code == 400  # tokens are single-use


def test_change_password_requires_current_password(salon):
    client = APIClient()
    access = login(client, "owner@alpha.test").data["access"]
    auth = {"HTTP_AUTHORIZATION": f"Bearer {access}"}
    bad = client.post("/api/auth/change-password/", {"current_password": "x", "new_password": "New-pass-for-owner-1"},
                      format="json", **auth)
    assert bad.status_code == 400
    good = client.post("/api/auth/change-password/", {"current_password": PASSWORD, "new_password": "New-pass-for-owner-1"},
                       format="json", **auth)
    assert good.status_code == 200
