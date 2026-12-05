import uuid

from django.conf import settings
from django.db import models
from django.db.models import F, Q

from apps.discovery.models import Match


class CallSession(models.Model):
    """Free 1:1 voice or video call requiring mutual match, explicit consent, and no recording."""

    class CallType(models.TextChoices):
        VOICE = "voice", "Voice Call"
        VIDEO = "video", "Video Call"

    class Status(models.TextChoices):
        RINGING = "ringing", "Ringing"
        ACTIVE = "active", "Active"
        DECLINED = "declined", "Declined"
        MISSED = "missed", "Missed"
        ENDED = "ended", "Ended"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    match = models.ForeignKey(Match, on_delete=models.CASCADE, related_name="calls")
    caller = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="calls_made",
    )
    callee = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="calls_received",
    )
    call_type = models.CharField(max_length=10, choices=CallType.choices, default=CallType.VOICE)
    status = models.CharField(max_length=16, choices=Status.choices, default=Status.RINGING)

    # Consent & strict no-recording guarantee
    caller_consent = models.BooleanField(default=True)
    callee_consent = models.BooleanField(default=False)
    recording_allowed = models.BooleanField(default=False, editable=False)

    started_at = models.DateTimeField(null=True, blank=True)
    ended_at = models.DateTimeField(null=True, blank=True)
    end_reason = models.CharField(max_length=64, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.CheckConstraint(condition=~Q(caller=F("callee")), name="no_self_call"),
            models.CheckConstraint(condition=Q(recording_allowed=False), name="no_call_recording"),
        ]
        ordering = ["-created_at"]

    def is_participant(self, user) -> bool:
        return user.id in {self.caller_id, self.callee_id}

    def has_mutual_consent(self) -> bool:
        return bool(self.caller_consent and self.callee_consent)
