import uuid

from django.conf import settings
from django.db import models
from django.db.models import F, Q


class UserBlock(models.Model):
    """Directional block that prevents discovery, messaging, and calls in both directions."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    blocker = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="blocks_initiated",
    )
    blocked = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="blocks_received",
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["blocker", "blocked"], name="unique_user_block"),
            models.CheckConstraint(condition=~Q(blocker=F("blocked")), name="no_self_block"),
        ]
        ordering = ["-created_at"]


def is_blocked_between(user_a, user_b) -> bool:
    """Return True if either user has blocked the other."""
    return UserBlock.objects.filter(
        Q(blocker=user_a, blocked=user_b) | Q(blocker=user_b, blocked=user_a)
    ).exists()


def get_blocked_user_ids(user) -> set:
    """Return all user IDs blocked by or blocking `user`."""
    pairs = UserBlock.objects.filter(Q(blocker=user) | Q(blocked=user)).values_list(
        "blocker_id", "blocked_id"
    )
    blocked_ids = set()
    for blocker_id, blocked_id in pairs:
        if blocker_id != user.id:
            blocked_ids.add(blocker_id)
        if blocked_id != user.id:
            blocked_ids.add(blocked_id)
    return blocked_ids


class UserReport(models.Model):
    """Safety report submitted by a user against another user."""

    class Reason(models.TextChoices):
        HARASSMENT = "harassment", "Harassment or Abuse"
        UNDERAGE = "underage_concern", "Suspected Underage User"
        SCAM = "spam_scam", "Spam or Scam"
        INAPPROPRIATE_MEDIA = "inappropriate_media", "Inappropriate Media"
        IMPERSONATION = "impersonation", "Fake Profile / Impersonation"
        OTHER = "other", "Other Safety Concern"

    class Status(models.TextChoices):
        OPEN = "open", "Open"
        UNDER_REVIEW = "under_review", "Under Review"
        RESOLVED = "resolved", "Resolved"
        DISMISSED = "dismissed", "Dismissed"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    reporter = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="reports_filed",
    )
    reported_user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="reports_received",
    )
    reason = models.CharField(max_length=32, choices=Reason.choices)
    details = models.TextField(max_length=1000, blank=True)
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.OPEN)
    reviewed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="reports_reviewed",
    )
    resolution_note = models.TextField(max_length=500, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    reviewed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at"]


class Suspension(models.Model):
    """Account suspension issued by an MFA-authenticated moderator/admin."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="suspensions",
    )
    reason = models.CharField(max_length=255)
    issued_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        related_name="suspensions_issued",
    )
    starts_at = models.DateTimeField(auto_now_add=True)
    ends_at = models.DateTimeField(null=True, blank=True)
    is_permanent = models.BooleanField(default=False)
    revoked_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-starts_at"]
