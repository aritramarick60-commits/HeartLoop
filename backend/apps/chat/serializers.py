from rest_framework import serializers

from apps.chat.models import Conversation, Message
from apps.profiles.serializers import PublicProfileSerializer


class MessageSerializer(serializers.ModelSerializer):
    sender_id = serializers.UUIDField(source="sender.id", read_only=True)
    conversation_id = serializers.UUIDField(read_only=True)

    class Meta:
        model = Message
        fields = (
            "id",
            "conversation_id",
            "sender_id",
            "message_type",
            "body",
            "media_key",
            "media_url",
            "duration_seconds",
            "moderation_status",
            "moderation_reason",
            "read_at",
            "created_at",
        )


class MessageCreateSerializer(serializers.Serializer):
    message_type = serializers.ChoiceField(
        choices=Message.MessageType.choices,
        default=Message.MessageType.TEXT,
    )
    body = serializers.CharField(max_length=2000, required=False, allow_blank=True)
    media_key = serializers.CharField(max_length=255, required=False, allow_blank=True)
    media_url = serializers.URLField(max_length=500, required=False, allow_blank=True)
    duration_seconds = serializers.IntegerField(min_value=1, max_value=300, required=False, allow_null=True)

    def validate(self, attrs):
        msg_type = attrs.get("message_type", Message.MessageType.TEXT)
        if msg_type == Message.MessageType.TEXT and not attrs.get("body", "").strip():
            raise serializers.ValidationError({"body": "Text message cannot be empty."})
        if msg_type in {Message.MessageType.IMAGE, Message.MessageType.VOICE_NOTE} and not attrs.get(
            "media_url"
        ):
            raise serializers.ValidationError(
                {"media_url": "Media URL is required for images or voice notes."}
            )
        return attrs


class ChatMediaPresignSerializer(serializers.Serializer):
    filename = serializers.CharField(max_length=120)
    content_type = serializers.ChoiceField(
        choices=["image/jpeg", "image/png", "image/webp", "audio/webm", "audio/ogg", "audio/mpeg"]
    )


class OnlineStatusUpdateSerializer(serializers.Serializer):
    is_online = serializers.BooleanField(required=False)
    show_online_status = serializers.BooleanField(required=False)


class ConversationSerializer(serializers.ModelSerializer):
    partner = serializers.SerializerMethodField()
    last_message = serializers.SerializerMethodField()

    class Meta:
        model = Conversation
        fields = ("id", "match_id", "partner", "last_message", "updated_at")

    def get_partner(self, obj):
        user = self.context["request"].user
        other = obj.other_participant(user)
        profile = getattr(other, "profile", None)
        if profile is None:
            return {"user_id": str(other.id), "display_name": "Member", "online_status": "hidden"}
        return PublicProfileSerializer(profile).data

    def get_last_message(self, obj):
        msg = obj.messages.filter(moderation_status=Message.ModerationStatus.APPROVED).last()
        return MessageSerializer(msg).data if msg else None
