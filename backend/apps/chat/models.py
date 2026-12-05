import uuid

from django.conf import settings
from django.db import models

from apps.discovery.models import Match


class Conversation(models.Model):
    """1:1 conversation strictly tied to an active mutual Match."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    match = models.OneToOneField(Match, on_delete=models.CASCADE, related_name="conversation")
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-updated_at"]

    def is_participant(self, user) -> bool:
        return user.id in {self.match.user_low_id, self.match.user_high_id}

    def other_participant(self, user):
        return self.match.other_user(user)


class Message(models.Model):
    """Chat message supporting text, voice notes, and moderated images."""

    class MessageType(models.TextChoices):
        TEXT = "text", "Text"
        VOICE_NOTE = "voice_note", "Voice Note"
        IMAGE = "image", "Image"

    class ModerationStatus(models.TextChoices):
        APPROVED = "approved", "Approved"
        PENDING_REVIEW = "pending_review", "Pending Review"
        REJECTED = "rejected", "Rejected"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    conversation = models.ForeignKey(
        Conversation,
        on_delete=models.CASCADE,
        related_name="messages",
    )
    sender = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="sent_messages",
    )
    message_type = models.CharField(
        max_length=20,
        choices=MessageType.choices,
        default=MessageType.TEXT,
    )
    body = models.TextField(max_length=2000, blank=True)
    media_key = models.CharField(max_length=255, blank=True)
    media_url = models.URLField(max_length=500, blank=True)
    duration_seconds = models.PositiveSmallIntegerField(null=True, blank=True)

    moderation_status = models.CharField(
        max_length=20,
        choices=ModerationStatus.choices,
        default=ModerationStatus.APPROVED,
    )
    moderation_reason = models.CharField(max_length=255, blank=True)
    read_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["created_at"]
