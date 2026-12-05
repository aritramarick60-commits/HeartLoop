import uuid
from datetime import date

from django.conf import settings
from django.db import transaction
from django.utils import timezone

from apps.accounts.models import User
from apps.audit.services import log_audit_event
from apps.audit.utils import get_client_ip, hash_identifier
from apps.verification.models import AgeVerificationAttempt, ConsentRecord


def calculate_age(dob: date, today: date | None = None) -> int:
    """Return exact completed years of age."""
    ref = today or timezone.localdate()
    had_birthday_this_year = (ref.month, ref.day) >= (dob.month, dob.day)
    return ref.year - dob.year - (0 if had_birthday_this_year else 1)


@transaction.atomic
def process_age_verification(
    *,
    user: User,
    method: str,
    document_type: str,
    document_last4: str,
    submitted_dob: date,
    liveness_passed: bool,
    liveness_confidence: float,
    provider_reference_id: str = "",
    request=None,
) -> AgeVerificationAttempt:
    """
    Verify that a user is 18+ using ID + selfie liveness evidence (not just a typed birthday).
    Never stores raw government ID numbers — only a salted SHA-256 hash.
    """
    ip_hash = hash_identifier(get_client_ip(request))
    ConsentRecord.objects.create(
        user=user,
        purpose=ConsentRecord.Purpose.AGE_VERIFICATION,
        policy_version=settings.DPDP_POLICY_VERSION,
        granted=True,
        ip_hash=ip_hash,
    )

    doc_hash = hash_identifier(f"{document_type}:{document_last4}")
    provider_ref = provider_reference_id or f"hlv_{uuid.uuid4().hex[:16]}"
    age_years = calculate_age(submitted_dob)

    status_value = AgeVerificationAttempt.Status.PENDING
    rejection_reason = ""
    verified_at = None

    if age_years < settings.MIN_ADULT_AGE:
        status_value = AgeVerificationAttempt.Status.REJECTED
        rejection_reason = "Submitted document indicates user is under 18."
    elif user.date_of_birth and user.date_of_birth != submitted_dob:
        status_value = AgeVerificationAttempt.Status.REJECTED
        rejection_reason = "Submitted document date of birth does not match registered profile DOB."
    elif not liveness_passed or liveness_confidence < 0.60:
        status_value = AgeVerificationAttempt.Status.REJECTED
        rejection_reason = "Selfie liveness check failed. Please retry in good lighting."
    elif liveness_confidence >= 0.85:
        status_value = AgeVerificationAttempt.Status.APPROVED
        verified_at = timezone.now()
    else:
        status_value = AgeVerificationAttempt.Status.PENDING

    attempt = AgeVerificationAttempt.objects.create(
        user=user,
        method=method,
        document_type=document_type,
        document_reference_hash=doc_hash,
        submitted_dob=submitted_dob,
        liveness_passed=liveness_passed,
        liveness_confidence=liveness_confidence,
        provider_reference_id=provider_ref,
        status=status_value,
        rejection_reason=rejection_reason,
        verified_at=verified_at,
    )

    if status_value == AgeVerificationAttempt.Status.APPROVED:
        user.is_adult_verified = True
        user.age_verification_status = User.AgeVerificationStatus.VERIFIED
        if user.date_of_birth is None:
            user.date_of_birth = submitted_dob
        user.save(update_fields=["is_adult_verified", "age_verification_status", "date_of_birth"])
    elif status_value == AgeVerificationAttempt.Status.REJECTED:
        user.is_adult_verified = False
        user.age_verification_status = User.AgeVerificationStatus.REJECTED
        user.save(update_fields=["is_adult_verified", "age_verification_status"])
    else:
        user.age_verification_status = User.AgeVerificationStatus.PENDING
        user.save(update_fields=["age_verification_status"])

    log_audit_event(
        action=f"verification.age_{status_value}",
        actor=user,
        target_type="AgeVerificationAttempt",
        target_id=attempt.id,
        request=request,
        metadata={"method": method, "document_type": document_type, "status": status_value},
    )
    return attempt
