import uuid
from datetime import timedelta

from django.conf import settings
from django.db import models
from django.utils import timezone


def default_purge_deadline():
    """Automatically schedule verification metadata purge after 30 days (DPDP data minimisation)."""
    return timezone.now() + timedelta(days=30)


class ConsentRecord(models.Model):
    """Explicit, auditable consent log required by India's DPDP Act."""

    class Purpose(models.TextChoices):
        TERMS_AND_PRIVACY = "terms_and_privacy", "Terms of Service & Privacy Policy"
        AGE_VERIFICATION = "age_verification", "18+ Age Verification Processing"
        DISCOVERY_MATCHING = "discovery_matching", "Profile Discovery & Matching"
        NOTIFICATIONS = "notifications", "Safety & Match Notifications"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="consents",
    )
    purpose = models.CharField(max_length=40, choices=Purpose.choices)
    policy_version = models.CharField(max_length=20)
    granted = models.BooleanField(default=True)
    ip_hash = models.CharField(max_length=64, blank=True)
    granted_at = models.DateTimeField(auto_now_add=True)
    withdrawn_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-granted_at"]

    def withdraw(self) -> None:
        if self.granted:
            self.granted = False
            self.withdrawn_at = timezone.now()
            self.save(update_fields=["granted", "withdrawn_at"])


class AgeVerificationAttempt(models.Model):
    """
    18+ verification attempt beyond a typed birthday.
    Uses DigiLocker / Govt ID OCR / Selfie liveness checks without storing raw ID numbers.
    """

    class Method(models.TextChoices):
        DIGILOCKER = "digilocker", "DigiLocker OAuth"
        GOVT_ID_OCR = "govt_id_ocr", "Government ID + Selfie Liveness"
        SANDBOX_MOCK = "sandbox_mock", "Sandbox Verification Provider"

    class DocumentType(models.TextChoices):
        AADHAAR = "aadhaar", "Aadhaar (Last 4 Hash Only)"
        PAN = "pan", "PAN Card"
        PASSPORT = "passport", "Passport"
        DRIVING_LICENSE = "driving_license", "Driving License"

    class Status(models.TextChoices):
        PENDING = "pending", "Pending Manual Review"
        APPROVED = "approved", "Approved (18+)"
        REJECTED = "rejected", "Rejected"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="age_verification_attempts",
    )
    method = models.CharField(max_length=32, choices=Method.choices)
    document_type = models.CharField(max_length=32, choices=DocumentType.choices)
    document_reference_hash = models.CharField(max_length=64)
    submitted_dob = models.DateField()

    liveness_passed = models.BooleanField(default=False)
    liveness_confidence = models.FloatField(default=0.0)
    provider_reference_id = models.CharField(max_length=128, blank=True)

    status = models.CharField(max_length=20, choices=Status.choices, default=Status.PENDING)
    rejection_reason = models.CharField(max_length=255, blank=True)
    reviewed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="reviewed_age_verifications",
    )
    verified_at = models.DateTimeField(null=True, blank=True)
    purge_after = models.DateTimeField(default=default_purge_deadline)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self) -> str:
        return f"AgeCheck({self.user.email}, {self.method}, {self.status})"
