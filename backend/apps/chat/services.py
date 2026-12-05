from django.core.exceptions import PermissionDenied
from django.db import transaction
from django.utils import timezone

from apps.chat.models import Conversation, Message
from apps.chat.moderation import moderate_message_payload
from apps.moderation.models import is_blocked_between
from apps.notifications.models import Notification
from apps.notifications.services import create_notification


def assert_conversation_access(conversation: Conversation, user) -> None:
    """Enforce participant-only access, active match, and block checks."""
    if not conversation.is_participant(user):
        raise PermissionDenied("Only participants can access this conversation.")
    if not conversation.match.is_active:
        raise PermissionDenied("This match is no longer active.")
    other = conversation.other_participant(user)
    if is_blocked_between(user, other):
        raise PermissionDenied("Messaging is disabled because a user is blocked.")


@transaction.atomic
def create_chat_message(
    *,
    conversation: Conversation,
    sender,
    message_type: str,
    body: str = "",
    media_key: str = "",
    media_url: str = "",
    duration_seconds: int | None = None,
) -> Message:
    """Validate permissions, screen content, persist message, and notify recipient."""
    assert_conversation_access(conversation, sender)

    mod_status, mod_reason = moderate_message_payload(
        message_type=message_type,
        body=body,
        media_key=media_key,
        media_url=media_url,
    )
    if mod_status == Message.ModerationStatus.REJECTED:
        raise ValueError(mod_reason)

    msg = Message.objects.create(
        conversation=conversation,
        sender=sender,
        message_type=message_type,
        body=body,
        media_key=media_key,
        media_url=media_url,
        duration_seconds=duration_seconds,
        moderation_status=mod_status,
        moderation_reason=mod_reason,
    )
    conversation.updated_at = timezone.now()
    conversation.save(update_fields=["updated_at"])

    if mod_status == Message.ModerationStatus.APPROVED:
        recipient = conversation.other_participant(sender)
        sender_name = getattr(getattr(sender, "profile", None), "display_name", "A match")
        preview = (
            body[:80]
            if message_type == Message.MessageType.TEXT
            else f"Sent a {message_type.replace('_', ' ')}"
        )
        create_notification(
            user=recipient,
            kind=Notification.Kind.MESSAGE,
            title=f"New message from {sender_name}",
            body=preview,
            payload={"conversation_id": str(conversation.id), "message_id": str(msg.id)},
        )

    return msg
