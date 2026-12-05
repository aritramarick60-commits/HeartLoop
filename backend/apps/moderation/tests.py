from datetime import date

import pytest
from rest_framework.test import APIClient

from apps.accounts.authentication import issue_tokens_for_user
from apps.accounts.models import AuthSession, User
from apps.audit.models import AuditLog
from apps.verification.models import AgeVerificationAttempt


def make_client(email: str, *, role: str = "member", mfa: bool = False) -> tuple[User, APIClient]:
    user = User.objects.create_user(
        email=email,
        password="StrongPass!2026",
        date_of_birth=date(1995, 3, 15),
        role=role,
        is_staff=role in {"moderator", "admin", "superadmin"},
        mfa_enabled=mfa,
        is_adult_verified=True,
        age_verification_status=User.AgeVerificationStatus.VERIFIED,
    )
    tokens = issue_tokens_for_user(user)
    client = APIClient()
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {tokens['access']}")
    return user, client


@pytest.mark.django_db
def test_admin_panel_requires_role_and_mfa():
    _, member_client = make_client("member_adm@example.com", role="member", mfa=True)
    _, admin_no_mfa = make_client("nomfa@example.com", role="admin", mfa=False)
    _, admin_mfa = make_client("mfaadmin@example.com", role="admin", mfa=True)

    assert member_client.get("/api/v1/admin-panel/analytics/").status_code == 403
    assert admin_no_mfa.get("/api/v1/admin-panel/analytics/").status_code == 403

    res = admin_mfa.get("/api/v1/admin-panel/analytics/")
    assert res.status_code == 200
    assert "total_users" in res.json()


@pytest.mark.django_db
def test_report_suspension_and_verification_moderation_with_audit_logs():
    reporter, reporter_client = make_client("rep1@example.com")
    bad_user, bad_client = make_client("bad1@example.com")
    _, admin_client = make_client("mod@example.com", role="moderator", mfa=True)

    # Create a pending age verification attempt
    attempt = AgeVerificationAttempt.objects.create(
        user=bad_user,
        method=AgeVerificationAttempt.Method.GOVT_ID_OCR,
        document_type=AgeVerificationAttempt.DocumentType.AADHAAR,
        document_reference_hash="a" * 64,
        submitted_dob=date(1995, 3, 15),
        liveness_passed=True,
        liveness_confidence=0.72,
        status=AgeVerificationAttempt.Status.PENDING,
    )

    # Moderator approves verification
    dec_res = admin_client.post(
        f"/api/v1/admin-panel/verifications/{attempt.id}/decision/",
        {"decision": "approved"},
        format="json",
    )
    assert dec_res.status_code == 200
    assert dec_res.json()["status"] == "approved"

    # Member files report
    rep_res = reporter_client.post(
        "/api/v1/safety/reports/",
        {"reported_user_id": str(bad_user.id), "reason": "harassment", "details": "Abusive chat"},
        format="json",
    )
    assert rep_res.status_code == 201
    report_id = rep_res.json()["id"]

    # Moderator resolves report & suspends bad user
    resolve_res = admin_client.post(
        f"/api/v1/admin-panel/reports/{report_id}/resolve/",
        {"status": "resolved", "resolution_note": "Confirmed harassment."},
        format="json",
    )
    assert resolve_res.status_code == 200

    susp_res = admin_client.post(
        "/api/v1/admin-panel/suspensions/",
        {"user_id": str(bad_user.id), "reason": "Harassment policy violation", "is_permanent": True},
        format="json",
    )
    assert susp_res.status_code == 201

    # Suspended user's sessions are revoked immediately
    assert AuthSession.objects.filter(user=bad_user, revoked_at__isnull=True).count() == 0
    assert bad_client.get("/api/v1/auth/me/").status_code == 401
    assert AuditLog.objects.filter(action="admin.user_suspended").exists()
