from datetime import date, timedelta

import pytest
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts.models import User
from apps.verification.models import AgeVerificationAttempt, ConsentRecord


def adult_dob(years: int = 25) -> str:
    today = timezone.localdate()
    return date(today.year - years, today.month, min(today.day, 28)).isoformat()


def register_and_auth_client(email: str, dob: str | None = None) -> tuple[APIClient, dict]:
    client = APIClient()
    res = client.post(
        "/api/v1/auth/register/",
        {
            "email": email,
            "password": "StrongPass!2026",
            "date_of_birth": dob or adult_dob(),
            "accepted_terms": True,
            "accepted_privacy": True,
        },
        format="json",
    )
    data = res.json()
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {data['tokens']['access']}")
    return client, data


@pytest.mark.django_db
def test_age_verification_approves_valid_id_and_liveness():
    dob = adult_dob(26)
    client, data = register_and_auth_client("verified@example.com", dob=dob)

    res = client.post(
        "/api/v1/verification/age/submit/",
        {
            "method": "govt_id_ocr",
            "document_type": "aadhaar",
            "document_last4": "4821",
            "submitted_dob": dob,
            "liveness_passed": True,
            "liveness_confidence": 0.94,
            "consent_to_verify": True,
        },
        format="json",
    )
    assert res.status_code == 201
    body = res.json()
    assert body["is_adult_verified"] is True
    assert body["age_verification_status"] == "verified"
    assert body["attempt"]["status"] == "approved"

    # Confirm raw last4 is hashed and never stored in plaintext
    attempt = AgeVerificationAttempt.objects.get(id=body["attempt"]["id"])
    assert "4821" not in attempt.document_reference_hash
    assert len(attempt.document_reference_hash) == 64


@pytest.mark.django_db
def test_age_verification_rejects_dob_mismatch_spoofing():
    client, _ = register_and_auth_client("spoof@example.com", dob=adult_dob(25))

    # User submits a different DOB on their ID than what they typed at signup
    res = client.post(
        "/api/v1/verification/age/submit/",
        {
            "method": "digilocker",
            "document_type": "pan",
            "document_last4": "991A",
            "submitted_dob": adult_dob(30),
            "liveness_passed": True,
            "liveness_confidence": 0.98,
            "consent_to_verify": True,
        },
        format="json",
    )
    assert res.status_code == 201
    assert res.json()["is_adult_verified"] is False
    assert res.json()["attempt"]["status"] == "rejected"


@pytest.mark.django_db
def test_age_verification_rejects_under_18_document_even_if_liveness_passes():
    client, _ = register_and_auth_client("underageid@example.com", dob=adult_dob(21))
    underage_doc_dob = (timezone.localdate() - timedelta(days=16 * 365)).isoformat()

    res = client.post(
        "/api/v1/verification/age/submit/",
        {
            "method": "govt_id_ocr",
            "document_type": "passport",
            "document_last4": "1122",
            "submitted_dob": underage_doc_dob,
            "liveness_passed": True,
            "liveness_confidence": 0.99,
            "consent_to_verify": True,
        },
        format="json",
    )
    assert res.status_code == 201
    assert res.json()["is_adult_verified"] is False
    assert res.json()["attempt"]["status"] == "rejected"


@pytest.mark.django_db
def test_age_verification_routes_borderline_liveness_to_pending():
    dob = adult_dob(23)
    client, _ = register_and_auth_client("borderline@example.com", dob=dob)

    res = client.post(
        "/api/v1/verification/age/submit/",
        {
            "method": "govt_id_ocr",
            "document_type": "driving_license",
            "document_last4": "7744",
            "submitted_dob": dob,
            "liveness_passed": True,
            "liveness_confidence": 0.72,
            "consent_to_verify": True,
        },
        format="json",
    )
    assert res.status_code == 201
    assert res.json()["is_adult_verified"] is False
    assert res.json()["age_verification_status"] == "pending"
    assert res.json()["attempt"]["status"] == "pending"


@pytest.mark.django_db
def test_dpdp_consent_list_and_withdraw():
    client, data = register_and_auth_client("consent@example.com")
    user = User.objects.get(id=data["user"]["id"])
    ConsentRecord.objects.create(
        user=user,
        purpose=ConsentRecord.Purpose.NOTIFICATIONS,
        policy_version="2026.1",
        granted=True,
    )

    list_res = client.get("/api/v1/verification/consents/")
    assert list_res.status_code == 200
    assert len(list_res.json()) == 2

    # Withdrawing mandatory terms_and_privacy should guide user to account erasure
    bad_withdraw = client.post(
        "/api/v1/verification/consents/withdraw/",
        {"purpose": "terms_and_privacy"},
        format="json",
    )
    assert bad_withdraw.status_code == 400

    # Withdrawing optional notifications consent succeeds
    ok_withdraw = client.post(
        "/api/v1/verification/consents/withdraw/",
        {"purpose": "notifications"},
        format="json",
    )
    assert ok_withdraw.status_code == 200
    assert ok_withdraw.json()["withdrawn_count"] == 1
