import uuid

import pyotp
from django.contrib.auth.models import AbstractBaseUser, BaseUserManager, PermissionsMixin
from django.db import models
from django.utils import timezone

from apps.audit.utils import decrypt_value, encrypt_value


class UserManager(BaseUserManager):
    """Custom manager using email as the unique login identifier."""

    def create_user(self, email: str, password: str | None = None, **extra_fields):
        if not email:
            raise ValueError("An email address is required.")
        normalized_email = self.normalize_email(email).lower()
        user = self.model(email=normalized_email, **extra_fields)
        if password:
            user.set_password(password)
        else:
            user.set_unusable_password()
        user.save(using=self._db)
        return user

    def create_superuser(self, email: str, password: str | None = None, **extra_fields):
        extra_fields.setdefault("is_staff", True)
        extra_fields.setdefault("is_superuser", True)
        extra_fields.setdefault("is_active", True)
        extra_fields.setdefault("role", User.Role.SUPERADMIN)
        extra_fields.setdefault("is_adult_verified", True)
        extra_fields.setdefault("age_verification_status", User.AgeVerificationStatus.VERIFIED)

        if not extra_fields.get("is_staff") or not extra_fields.get("is_superuser"):
            raise ValueError("Superuser must have is_staff=True and is_superuser=True.")
        return self.create_user(email=email, password=password, **extra_fields)


class User(AbstractBaseUser, PermissionsMixin):
    """Core user account with role permissions, MFA, 18+ verification status, and DPDP deletion."""

    class Role(models.TextChoices):
        MEMBER = "member", "Member"
        MODERATOR = "moderator", "Moderator"
        ADMIN = "admin", "Admin"
        SUPERADMIN = "superadmin", "Super Admin"

    class AgeVerificationStatus(models.TextChoices):
        UNVERIFIED = "unverified", "Unverified"
        PENDING = "pending", "Pending Review"
        VERIFIED = "verified", "Verified 18+"
        REJECTED = "rejected", "Rejected"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    email = models.EmailField(unique=True, max_length=254)
    phone_number = models.CharField(max_length=20, unique=True, null=True, blank=True)
    role = models.CharField(max_length=20, choices=Role.choices, default=Role.MEMBER)

    # Minimal age fields; raw identity docs are never stored on User
    date_of_birth = models.DateField(null=True, blank=True)
    is_adult_verified = models.BooleanField(default=False, db_index=True)
    age_verification_status = models.CharField(
        max_length=20,
        choices=AgeVerificationStatus.choices,
        default=AgeVerificationStatus.UNVERIFIED,
    )
    is_email_verified = models.BooleanField(default=False)

    # MFA (required for admin/moderator portals, optional for members)
    mfa_enabled = models.BooleanField(default=False)
    mfa_secret_encrypted = models.TextField(blank=True)

    is_staff = models.BooleanField(default=False)
    is_active = models.BooleanField(default=True)
    deleted_at = models.DateTimeField(null=True, blank=True)

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    objects = UserManager()

    USERNAME_FIELD = "email"
    REQUIRED_FIELDS = []

    class Meta:
        ordering = ["-created_at"]

    def __str__(self) -> str:
        return f"{self.email} ({self.role})"

    def set_mfa_secret(self, raw_secret: str) -> None:
        """Encrypt TOTP secret before storing at rest."""
        self.mfa_secret_encrypted = encrypt_value(raw_secret)

    def get_mfa_secret(self) -> str:
        """Decrypt stored TOTP secret."""
        return decrypt_value(self.mfa_secret_encrypted)

    def verify_totp(self, code: str) -> bool:
        """Verify a 6-digit TOTP code with a 30-second drift tolerance."""
        secret = self.get_mfa_secret()
        if not secret or not code:
            return False
        return pyotp.TOTP(secret).verify(code.strip(), valid_window=1)

    def anonymize_and_deactivate(self) -> None:
        """DPDP Act right to erasure: scrub PII, revoke sessions, and deactivate account."""
        now = timezone.now()
        self.email = f"deleted-{self.id}@erased.heartloop.local"
        self.phone_number = None
        self.date_of_birth = None
        self.mfa_enabled = False
        self.mfa_secret_encrypted = ""
        self.is_active = False
        self.deleted_at = now
        self.set_unusable_password()
        self.save()
        self.sessions.filter(revoked_at__isnull=True).update(revoked_at=now)


class AuthSession(models.Model):
    """Tracks issued JWT sessions so tokens can be revoked on logout or deletion."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="sessions")
    refresh_jti = models.CharField(max_length=64, db_index=True)
    ip_hash = models.CharField(max_length=64, blank=True)
    user_agent = models.CharField(max_length=255, blank=True)
    expires_at = models.DateTimeField()
    revoked_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]

    @property
    def is_active_session(self) -> bool:
        return self.revoked_at is None and self.expires_at > timezone.now()

    def revoke(self) -> None:
        if self.revoked_at is None:
            self.revoked_at = timezone.now()
            self.save(update_fields=["revoked_at"])
