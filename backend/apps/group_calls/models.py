import uuid

from django.conf import settings
from django.db import models
from django.db.models import Q
from django.utils import timezone


class GroupCallRoom(models.Model):
    """Paid (₹5 / 30-min) Group Connect room for up to 6 consented adults, strictly no recording."""

    class CallType(models.TextChoices):
        VIDEO = "video", "Video Call"
        AUDIO = "audio", "Audio Call"

    class Status(models.TextChoices):
        ACTIVE = "active", "Active"
        ENDED = "ended", "Ended"
        EXPIRED = "expired", "Expired"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    host = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="hosted_group_calls",
    )
    payment = models.OneToOneField(
        "payments.Payment",
        on_delete=models.PROTECT,
        related_name="group_call_room",
    )
    title = models.CharField(max_length=120, default="HeartLoop Group Connect")
    call_type = models.CharField(
        max_length=10,
        choices=CallType.choices,
        default=CallType.VIDEO,
    )
    status = models.CharField(
        max_length=16,
        choices=Status.choices,
        default=Status.ACTIVE,
        db_index=True,
    )
    max_participants = models.PositiveSmallIntegerField(default=6)
    duration_minutes = models.PositiveSmallIntegerField(default=30)
    recording_allowed = models.BooleanField(default=False, editable=False)
    started_at = models.DateTimeField(default=timezone.now)
    expires_at = models.DateTimeField()
    ended_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.CheckConstraint(
                condition=Q(recording_allowed=False),
                name="no_group_call_recording",
            ),
            models.CheckConstraint(
                condition=Q(max_participants__lte=6),
                name="group_call_max_6_participants",
            ),
        ]
        ordering = ["-created_at"]

    def __str__(self) -> str:
        return f"GroupCallRoom({self.id}, {self.title}, {self.status})"

    def is_expired(self, now=None) -> bool:
        current = now or timezone.now()
        return current >= self.expires_at

    def remaining_seconds(self, now=None) -> int:
        if self.status != self.Status.ACTIVE:
            return 0
        current = now or timezone.now()
        delta = (self.expires_at - current).total_seconds()
        return max(0, int(delta))

    def sync_expiry(self) -> bool:
        """Auto-expire room if current time has reached or passed `expires_at`."""
        if self.status == self.Status.ACTIVE and self.is_expired():
            self.status = self.Status.EXPIRED
            self.ended_at = self.expires_at
            self.save(update_fields=["status", "ended_at"])
            return True
        return False


class GroupCallParticipant(models.Model):
    """Participant membership, invite status, and explicit consent for a GroupCallRoom."""

    class Role(models.TextChoices):
        HOST = "host", "Host"
        PARTICIPANT = "participant", "Participant"

    class Status(models.TextChoices):
        INVITED = "invited", "Invited"
        JOINED = "joined", "Joined"
        DECLINED = "declined", "Declined"
        LEFT = "left", "Left"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    room = models.ForeignKey(
        GroupCallRoom,
        on_delete=models.CASCADE,
        related_name="participants",
    )
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="group_call_participations",
    )
    role = models.CharField(max_length=16, choices=Role.choices, default=Role.PARTICIPANT)
    status = models.CharField(
        max_length=16,
        choices=Status.choices,
        default=Status.INVITED,
        db_index=True,
    )
    consent_given = models.BooleanField(default=False)
    invited_at = models.DateTimeField(auto_now_add=True)
    joined_at = models.DateTimeField(null=True, blank=True)
    left_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["room", "user"],
                name="unique_group_call_participant",
            ),
        ]
        ordering = ["invited_at"]

    def __str__(self) -> str:
        return f"GroupCallParticipant({self.room_id}, {self.user_id}, {self.status})"
