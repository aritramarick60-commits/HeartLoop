import base64
import hashlib
import hmac
import json
import secrets
import urllib.error
import urllib.request

from django.conf import settings
from django.db import transaction
from django.utils import timezone

from apps.audit.services import log_audit_event
from apps.payments.models import Payment

GROUP_CALL_PRICE_PAISE = 500
GROUP_CALL_CURRENCY = "INR"
SANDBOX_SIGNATURE_TOKEN = "sandbox_verified_token"


def compute_razorpay_signature(*, order_id: str, payment_id: str, secret: str) -> str:
    """Compute Razorpay checkout HMAC-SHA256 signature for `order_id|payment_id`."""
    message = f"{order_id}|{payment_id}".encode()
    return hmac.new(secret.encode(), message, hashlib.sha256).hexdigest()


def verify_razorpay_signature(
    *,
    order_id: str,
    payment_id: str,
    signature: str,
    sandbox: bool = False,
) -> bool:
    """Verify Razorpay HMAC-SHA256 signature (plus explicit sandbox token when in sandbox mode)."""
    if not order_id or not payment_id or not signature:
        return False

    secret = getattr(settings, "RAZORPAY_KEY_SECRET", "")
    if secret:
        expected = compute_razorpay_signature(
            order_id=order_id,
            payment_id=payment_id,
            secret=secret,
        )
        if hmac.compare_digest(expected, signature):
            return True

    if sandbox and getattr(settings, "RAZORPAY_SANDBOX", True):
        if hmac.compare_digest(SANDBOX_SIGNATURE_TOKEN, signature):
            return True

    return False


def verify_webhook_signature(*, raw_body: bytes, signature: str) -> bool:
    """Verify Razorpay `X-Razorpay-Signature` HMAC-SHA256 over the raw webhook payload."""
    secret = getattr(settings, "RAZORPAY_WEBHOOK_SECRET", "")
    if not secret or not signature:
        return False
    expected = hmac.new(secret.encode(), raw_body, hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, signature)


def _create_live_razorpay_order(*, amount_paise: int, currency: str, receipt: str) -> str:
    """Call Razorpay Orders REST API when RAZORPAY_SANDBOX is False."""
    key_id = getattr(settings, "RAZORPAY_KEY_ID", "")
    key_secret = getattr(settings, "RAZORPAY_KEY_SECRET", "")
    if not key_id or not key_secret:
        raise ValueError("Razorpay credentials are not configured.")

    payload = json.dumps(
        {
            "amount": amount_paise,
            "currency": currency,
            "receipt": receipt,
            "payment_capture": 1,
            "notes": {"purpose": Payment.Purpose.GROUP_CALL, "one_time": "true"},
        }
    ).encode()
    auth_token = base64.b64encode(f"{key_id}:{key_secret}".encode()).decode()
    req = urllib.request.Request(
        "https://api.razorpay.com/v1/orders",
        data=payload,
        headers={
            "Authorization": f"Basic {auth_token}",
            "Content-Type": "application/json",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            body = json.loads(resp.read().decode())
    except urllib.error.URLError as exc:
        raise RuntimeError(f"Unable to create Razorpay order: {exc}") from exc

    order_id = body.get("id")
    if not order_id:
        raise RuntimeError("Razorpay order response did not include an order id.")
    return str(order_id)


@transaction.atomic
def create_group_call_order(*, user, request=None) -> Payment:
    """Create a one-time ₹5 (500 paise, INR) Razorpay order for Group Connect."""
    is_sandbox = bool(getattr(settings, "RAZORPAY_SANDBOX", True))
    receipt = f"hl_gc_{secrets.token_hex(8)}"

    if is_sandbox:
        razorpay_order_id = f"order_sandbox_{secrets.token_hex(10)}"
    else:
        razorpay_order_id = _create_live_razorpay_order(
            amount_paise=GROUP_CALL_PRICE_PAISE,
            currency=GROUP_CALL_CURRENCY,
            receipt=receipt,
        )

    payment = Payment.objects.create(
        user=user,
        purpose=Payment.Purpose.GROUP_CALL,
        amount_paise=GROUP_CALL_PRICE_PAISE,
        currency=GROUP_CALL_CURRENCY,
        is_one_time=True,
        status=Payment.Status.CREATED,
        razorpay_order_id=razorpay_order_id,
        sandbox=is_sandbox,
    )
    log_audit_event(
        action="payments.order_created",
        actor=user,
        target_type="Payment",
        target_id=payment.id,
        request=request,
        metadata={
            "amount_paise": payment.amount_paise,
            "currency": payment.currency,
            "purpose": payment.purpose,
            "sandbox": payment.sandbox,
        },
    )
    return payment


@transaction.atomic
def verify_payment(
    *,
    payment: Payment,
    razorpay_order_id: str,
    razorpay_payment_id: str,
    razorpay_signature: str,
    request=None,
) -> Payment:
    """Verify Razorpay payment signature and mark the payment verified."""
    if payment.razorpay_order_id != razorpay_order_id:
        raise ValueError("Razorpay order ID does not match this payment.")

    if not verify_razorpay_signature(
        order_id=razorpay_order_id,
        payment_id=razorpay_payment_id,
        signature=razorpay_signature,
        sandbox=payment.sandbox,
    ):
        raise ValueError("Invalid Razorpay payment signature.")

    if payment.status == Payment.Status.VERIFIED:
        return payment

    payment.status = Payment.Status.VERIFIED
    payment.razorpay_payment_id = razorpay_payment_id
    payment.razorpay_signature = razorpay_signature
    payment.verified_at = timezone.now()
    payment.save(
        update_fields=[
            "status",
            "razorpay_payment_id",
            "razorpay_signature",
            "verified_at",
            "updated_at",
        ]
    )
    log_audit_event(
        action="payments.verified",
        actor=payment.user,
        target_type="Payment",
        target_id=payment.id,
        request=request,
        metadata={
            "razorpay_order_id": payment.razorpay_order_id,
            "razorpay_payment_id": payment.razorpay_payment_id,
            "amount_paise": payment.amount_paise,
        },
    )
    return payment


@transaction.atomic
def process_webhook_event(*, payload: dict, request=None) -> tuple[bool, Payment | None]:
    """Idempotently mark a payment verified on `payment.captured` or `order.paid`."""
    event_name = payload.get("event", "")
    if event_name not in {"payment.captured", "order.paid"}:
        return False, None

    event_payload = payload.get("payload") or {}
    payment_entity = (event_payload.get("payment") or {}).get("entity") or {}
    order_entity = (event_payload.get("order") or {}).get("entity") or {}

    razorpay_order_id = payment_entity.get("order_id") or order_entity.get("id") or ""
    razorpay_payment_id = payment_entity.get("id") or ""

    if not razorpay_order_id:
        return False, None

    payment = Payment.objects.select_for_update().filter(razorpay_order_id=razorpay_order_id).first()
    if payment is None:
        return False, None

    if payment.status == Payment.Status.VERIFIED:
        return True, payment

    payment.status = Payment.Status.VERIFIED
    if razorpay_payment_id:
        payment.razorpay_payment_id = razorpay_payment_id
    payment.verified_at = timezone.now()
    payment.save(update_fields=["status", "razorpay_payment_id", "verified_at", "updated_at"])

    log_audit_event(
        action="payments.webhook_verified",
        actor=payment.user,
        target_type="Payment",
        target_id=payment.id,
        request=request,
        metadata={
            "event": event_name,
            "razorpay_order_id": payment.razorpay_order_id,
            "razorpay_payment_id": payment.razorpay_payment_id,
        },
    )
    return True, payment
