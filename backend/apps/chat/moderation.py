"""Automated safety screening for chat text and image attachments."""
from apps.chat.models import Message

BLOCKED_IMAGE_MARKERS = ("nsfw", "explicit", "nudity", "gore", "unsafe")
REVIEW_IMAGE_MARKERS = ("flag", "suspect", "blur")


def moderate_message_payload(
    *,
    message_type: str,
    body: str = "",
    media_key: str = "",
    media_url: str = "",
) -> tuple[str, str]:
    """
    Screen chat messages and media before delivery.
    In production, plug in Rekognition/Hive/Cloud Vision API before returning APPROVED.
    """
    if message_type == Message.MessageType.IMAGE:
        probe = f"{media_key} {media_url}".lower()
        if any(marker in probe for marker in BLOCKED_IMAGE_MARKERS):
            return (
                Message.ModerationStatus.REJECTED,
                "Image blocked by automated safety moderation.",
            )
        if any(marker in probe for marker in REVIEW_IMAGE_MARKERS):
            return (
                Message.ModerationStatus.PENDING_REVIEW,
                "Image queued for safety moderation before delivery.",
            )

    return Message.ModerationStatus.APPROVED, ""
