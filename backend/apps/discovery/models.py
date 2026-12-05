import uuid

from django.conf import settings
from django.db import models
from django.db.models import F, Q


def canonical_user_pair(user_a, user_b):
    """Return (user_low, user_high) ordered deterministically by UUID so duplicates are impossible."""
    if str(user_a.id) < str(user_b.id):
        return user_a, user_b
    return user_b, user_a


class SwipeAction(models.Model):
    """Like or pass action on another 18+ verified user."""

    class Action(models.TextChoices):
        LIKE = "like", "Like"
        PASS = "pass", "Pass"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    actor = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="swipes_sent",
    )
    target = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="swipes_received",
    )
    action = models.CharField(max_length=10, choices=Action.choices)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["actor", "target"], name="unique_swipe_actor_target"),
            models.CheckConstraint(condition=~Q(actor=F("target")), name="no_self_swipe"),
        ]
        ordering = ["-updated_at"]

    def __str__(self) -> str:
        return f"{self.actor_id} -> {self.target_id} ({self.action})"


class Match(models.Model):
    """Mutual match between two distinct adult users (no self-matches or duplicate pairs)."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user_low = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="matches_as_low",
    )
    user_high = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="matches_as_high",
    )
    is_active = models.BooleanField(default=True, db_index=True)
    matched_at = models.DateTimeField(auto_now_add=True)
    unmatched_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["user_low", "user_high"], name="unique_match_pair"),
            models.CheckConstraint(condition=~Q(user_low=F("user_high")), name="no_self_match"),
        ]
        ordering = ["-matched_at"]

    def __str__(self) -> str:
        return f"Match({self.user_low_id}, {self.user_high_id}, active={self.is_active})"

    def other_user(self, current_user):
        return self.user_high if self.user_low_id == current_user.id else self.user_low

    @classmethod
    def get_active_between(cls, user_a, user_b):
        if user_a.id == user_b.id:
            return None
        low, high = canonical_user_pair(user_a, user_b)
        return cls.objects.filter(user_low=low, user_high=high, is_active=True).first()
