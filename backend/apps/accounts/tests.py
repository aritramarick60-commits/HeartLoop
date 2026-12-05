from datetime import date, timedelta

import pyotp
import pytest
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts.models import AuthSession, User
from apps.audit.models import AuditLog
from apps.verification.models import ConsentRecord


def adult_dob(years: int = 24) -> str:
    today = timezone.localdate()
    return date(today.year - years, today.month, min(today.day, 28)).isoformat()


def minor_dob() -> str:
    today = timezone.localdate()
    return (today - timedelta(days=17 * 365)).isoformat()


@pytest.mark.django_db
def test_health_endpoint():
    client = APIClient()
    res = client.get("/health/")
    assert res.status_code == 200
    assert res.json()["status"] == "ok"


@pytest.mark.django_db
def test_register_blocks_under_18():
    client = APIClient()
    res = client.post(
        "/api/v1/auth/register/",
        {
            "email": "young@example.com",
            "password": "StrongPass!2026",
            "date_of_birth": minor_dob(),
            "accepted_terms": True,
            "accepted_privacy": True,
        },
        format="json",
    )
    assert res.status_code == 400
    assert "18+" in str(res.json())
    assert User.objects.count() == 0


@pytest.mark.django_db
def test_register_requires_dpdp_consents():
    client = APIClient()
    res = client.post(
        "/api/v1/auth/register/",
        {
            "email": "noconsent@example.com",
            "password": "StrongPass!2026",
            "date_of_birth": adult_dob(),
            "accepted_terms": True,
            "accepted_privacy": False,
        },
        format="json",
    )
    assert res.status_code == 400
    assert User.objects.count() == 0


@pytest.mark.django_db
def test_register_login_refresh_and_logout_revokes_session():
    client = APIClient()
    reg_res = client.post(
        "/api/v1/auth/register/",
        {
            "email": "Alex@Example.com",
            "password": "StrongPass!2026",
            "date_of_birth": adult_dob(),
            "accepted_terms": True,
            "accepted_privacy": True,
        },
        format="json",
    )
    assert reg_res.status_code == 201
    payload = reg_res.json()
    assert payload["user"]["email"] == "alex@example.com"
    assert payload["user"]["is_adult_verified"] is False
    assert ConsentRecord.objects.filter(purpose=ConsentRecord.Purpose.TERMS_AND_PRIVACY).count() == 1

    # Access /me/ with issued token
    access = payload["tokens"]["access"]
    refresh = payload["tokens"]["refresh"]
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {access}")
    me_res = client.get("/api/v1/auth/me/")
    assert me_res.status_code == 200
    assert me_res.json()["email"] == "alex@example.com"

    # Refresh rotates tokens
    refresh_res = client.post("/api/v1/auth/refresh/", {"refresh": refresh}, format="json")
    assert refresh_res.status_code == 200
    new_access = refresh_res.json()["access"]
    new_refresh = refresh_res.json()["refresh"]
    assert new_refresh != refresh

    # Logout revokes session, so old access token is rejected immediately
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {new_access}")
    logout_res = client.post("/api/v1/auth/logout/")
    assert logout_res.status_code == 200

    blocked_res = client.get("/api/v1/auth/me/")
    assert blocked_res.status_code == 401
    assert AuthSession.objects.filter(revoked_at__isnull=False).count() == 1


@pytest.mark.django_db
def test_mfa_setup_verify_and_login_flow():
    client = APIClient()
    reg = client.post(
        "/api/v1/auth/register/",
        {
            "email": "mfauser@example.com",
            "password": "StrongPass!2026",
            "date_of_birth": adult_dob(),
            "accepted_terms": True,
            "accepted_privacy": True,
        },
        format="json",
    ).json()

    client.credentials(HTTP_AUTHORIZATION=f"Bearer {reg['tokens']['access']}")
    setup_res = client.post("/api/v1/auth/mfa/setup/")
    assert setup_res.status_code == 200
    secret = setup_res.json()["secret"]

    # Confirm user secret is encrypted at rest in DB (not plaintext)
    user = User.objects.get(email="mfauser@example.com")
    assert user.mfa_secret_encrypted != secret
    assert user.get_mfa_secret() == secret

    totp = pyotp.TOTP(secret)
    verify_res = client.post("/api/v1/auth/mfa/verify/", {"code": totp.now()}, format="json")
    assert verify_res.status_code == 200
    assert verify_res.json()["mfa_enabled"] is True

    # Login without totp_code must fail
    anon = APIClient()
    no_code_res = anon.post(
        "/api/v1/auth/login/",
        {"email": "mfauser@example.com", "password": "StrongPass!2026"},
        format="json",
    )
    assert no_code_res.status_code == 400

    # Login with valid totp_code succeeds
    ok_res = anon.post(
        "/api/v1/auth/login/",
        {"email": "mfauser@example.com", "password": "StrongPass!2026", "totp_code": totp.now()},
        format="json",
    )
    assert ok_res.status_code == 200
    assert "access" in ok_res.json()["tokens"]


@pytest.mark.django_db
def test_dpdp_account_erasure_anonymizes_user_and_revokes_tokens():
    client = APIClient()
    reg = client.post(
        "/api/v1/auth/register/",
        {
            "email": "erase@example.com",
            "password": "StrongPass!2026",
            "date_of_birth": adult_dob(),
            "accepted_terms": True,
            "accepted_privacy": True,
        },
        format="json",
    ).json()

    access = reg["tokens"]["access"]
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {access}")
    del_res = client.delete(
        "/api/v1/auth/me/delete/",
        {"password": "StrongPass!2026", "confirm_erasure": True},
        format="json",
    )
    assert del_res.status_code == 200

    user = User.objects.get(id=reg["user"]["id"])
    assert user.is_active is False
    assert user.deleted_at is not None
    assert user.date_of_birth is None
    assert user.email.startswith("deleted-")
    assert AuditLog.objects.filter(action="auth.account_erased").exists()

    # Token must no longer work
    assert client.get("/api/v1/auth/me/").status_code == 401
