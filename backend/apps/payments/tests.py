import hashlib
import hmac
import json
from datetime import date

import pytest
from django.conf import settings
from django.db import IntegrityError, transaction
from rest_framework.test import APIClient

from apps.accounts.authentication import issue_tokens_for_user
from apps.accounts.models import User
from apps.audit.models import AuditLog
from apps.payments.models import Payment
from apps.payments.services import SANDBOX_SIGNATURE_TOKEN, compute_razorpay_signature
from apps.profiles.models import Profile


def make_payment_user(email: str, name: str) -> tuple[User, APIClient]:
    user = User.objects.create_user(
        email=email,
        password="StrongPass!2026",
        date_of_birth=date(1997, 4, 12),
        is_adult_verified=True,
        age_verification_status=User.AgeVerificationStatus.VERIFIED,
    )
    Profile.objects.create(user=user, display_name=name, gender="woman", interested_in=["everyone"])
    tokens = issue_tokens_for_user(user)
    client = APIClient()
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {tokens['access']}")
    return user, client


@pytest.mark.django_db
def test_create_order_and_verify_with_hmac_and_sandbox_token():
    user, client = make_payment_user("pay1@example.com", "Asha")
    _, other_client = make_payment_user("pay2@example.com", "Vikram")

    order_res = client.post("/api/v1/payments/orders/", {}, format="json")
    assert order_res.status_code == 201
    order = order_res.json()
    assert order["amount_paise"] == 500
    assert order["currency"] == "INR"
    assert order["status"] == "created"
    assert order["sandbox"] is True
    assert order["razorpay_order_id"].startswith("order_sandbox_")
    assert order["key_id"] == settings.RAZORPAY_KEY_ID

    # Invalid signature rejected even in sandbox mode
    bad_sig = client.post(
        "/api/v1/payments/verify/",
        {
            "payment_id": order["id"],
            "razorpay_order_id": order["razorpay_order_id"],
            "razorpay_payment_id": "pay_sandbox_001",
            "razorpay_signature": "invalid_signature",
        },
        format="json",
    )
    assert bad_sig.status_code == 400

    # Other user cannot verify someone else's payment
    valid_sig = compute_razorpay_signature(
        order_id=order["razorpay_order_id"],
        payment_id="pay_sandbox_001",
        secret=settings.RAZORPAY_KEY_SECRET,
    )
    other_verify = other_client.post(
        "/api/v1/payments/verify/",
        {
            "payment_id": order["id"],
            "razorpay_order_id": order["razorpay_order_id"],
            "razorpay_payment_id": "pay_sandbox_001",
            "razorpay_signature": valid_sig,
        },
        format="json",
    )
    assert other_verify.status_code == 404

    # Valid HMAC-SHA256 verifies payment and logs audit event
    ok_res = client.post(
        "/api/v1/payments/verify/",
        {
            "payment_id": order["id"],
            "razorpay_order_id": order["razorpay_order_id"],
            "razorpay_payment_id": "pay_sandbox_001",
            "razorpay_signature": valid_sig,
        },
        format="json",
    )
    assert ok_res.status_code == 200
    verified = ok_res.json()
    assert verified["id"] == order["id"]
    assert verified["status"] == "verified"
    assert verified["amount_paise"] == 500
    assert verified["currency"] == "INR"
    assert verified["verified_at"] is not None
    assert AuditLog.objects.filter(action="payments.verified", target_id=order["id"]).exists()

    # Second order can also verify with explicit sandbox token in sandbox mode
    order2 = client.post("/api/v1/payments/orders/", {}, format="json").json()
    ok_sandbox = client.post(
        "/api/v1/payments/verify/",
        {
            "payment_id": order2["id"],
            "razorpay_order_id": order2["razorpay_order_id"],
            "razorpay_payment_id": "pay_sandbox_002",
            "razorpay_signature": SANDBOX_SIGNATURE_TOKEN,
        },
        format="json",
    )
    assert ok_sandbox.status_code == 200
    assert ok_sandbox.json()["status"] == "verified"

    # List payments returns only user's own payments
    list_res = client.get("/api/v1/payments/")
    assert list_res.status_code == 200
    assert len(list_res.json()) == 2
    assert len(other_client.get("/api/v1/payments/").json()) == 0


@pytest.mark.django_db
def test_sandbox_token_rejected_when_sandbox_disabled(settings):
    _, client = make_payment_user("livepay@example.com", "Meera")
    order = client.post("/api/v1/payments/orders/", {}, format="json").json()

    settings.RAZORPAY_SANDBOX = False
    res = client.post(
        "/api/v1/payments/verify/",
        {
            "payment_id": order["id"],
            "razorpay_order_id": order["razorpay_order_id"],
            "razorpay_payment_id": "pay_live_001",
            "razorpay_signature": SANDBOX_SIGNATURE_TOKEN,
        },
        format="json",
    )
    assert res.status_code == 400


@pytest.mark.django_db
def test_webhook_verifies_hmac_and_is_idempotent():
    _, client = make_payment_user("hook@example.com", "Rohan")
    order = client.post("/api/v1/payments/orders/", {}, format="json").json()

    payload_dict = {
        "event": "payment.captured",
        "payload": {
            "payment": {
                "entity": {
                    "id": "pay_hook_123",
                    "order_id": order["razorpay_order_id"],
                    "amount": 500,
                    "currency": "INR",
                }
            }
        },
    }
    raw_body = json.dumps(payload_dict).encode("utf-8")

    anon_client = APIClient()

    # Bad signature rejected
    bad_res = anon_client.post(
        "/api/v1/payments/webhook/",
        data=raw_body,
        content_type="application/json",
        HTTP_X_RAZORPAY_SIGNATURE="deadbeef",
    )
    assert bad_res.status_code == 400

    # Valid signature verifies payment
    sig = hmac.new(
        settings.RAZORPAY_WEBHOOK_SECRET.encode(),
        raw_body,
        hashlib.sha256,
    ).hexdigest()
    ok_res = anon_client.post(
        "/api/v1/payments/webhook/",
        data=raw_body,
        content_type="application/json",
        HTTP_X_RAZORPAY_SIGNATURE=sig,
    )
    assert ok_res.status_code == 200
    assert ok_res.json()["processed"] is True

    payment = Payment.objects.get(id=order["id"])
    assert payment.status == Payment.Status.VERIFIED
    assert payment.razorpay_payment_id == "pay_hook_123"
    first_verified_at = payment.verified_at

    # Second identical webhook is idempotent
    repeat_res = anon_client.post(
        "/api/v1/payments/webhook/",
        data=raw_body,
        content_type="application/json",
        HTTP_X_RAZORPAY_SIGNATURE=sig,
    )
    assert repeat_res.status_code == 200
    payment.refresh_from_db()
    assert payment.verified_at == first_verified_at


@pytest.mark.django_db
def test_payment_one_time_db_constraint():
    user, _ = make_payment_user("onetime@example.com", "Kiran")
    with pytest.raises(IntegrityError):
        with transaction.atomic():
            Payment.objects.create(
                user=user,
                razorpay_order_id="order_bad_sub",
                is_one_time=False,
            )
