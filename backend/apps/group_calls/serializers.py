from rest_framework import serializers

from apps.group_calls.models import GroupCallParticipant, GroupCallRoom


class GroupCallParticipantSerializer(serializers.ModelSerializer):
    user_id = serializers.UUIDField(source="user.id", read_only=True)
    display_name = serializers.SerializerMethodField()

    class Meta:
        model = GroupCallParticipant
        fields = [
            "id",
            "user_id",
            "display_name",
            "role",
            "status",
            "consent_given",
            "joined_at",
        ]

    def get_display_name(self, obj: GroupCallParticipant) -> str:
        profile = getattr(obj.user, "profile", None)
        return profile.display_name if profile else "HeartLoop Member"


class GroupCallRoomSerializer(serializers.ModelSerializer):
    host_id = serializers.UUIDField(source="host.id", read_only=True)
    host_name = serializers.SerializerMethodField()
    remaining_seconds = serializers.SerializerMethodField()
    participants = GroupCallParticipantSerializer(many=True, read_only=True)

    class Meta:
        model = GroupCallRoom
        fields = [
            "id",
            "title",
            "call_type",
            "host_id",
            "host_name",
            "status",
            "recording_allowed",
            "max_participants",
            "duration_minutes",
            "started_at",
            "expires_at",
            "remaining_seconds",
            "ended_at",
            "participants",
        ]

    def get_host_name(self, obj: GroupCallRoom) -> str:
        profile = getattr(obj.host, "profile", None)
        return profile.display_name if profile else "HeartLoop Member"

    def get_remaining_seconds(self, obj: GroupCallRoom) -> int:
        return obj.remaining_seconds()


class GroupCallCreateSerializer(serializers.Serializer):
    payment_id = serializers.UUIDField()
    title = serializers.CharField(max_length=120, required=False, default="HeartLoop Group Connect")
    call_type = serializers.ChoiceField(
        choices=GroupCallRoom.CallType.choices,
        required=False,
        default=GroupCallRoom.CallType.VIDEO,
    )


class GroupCallInviteSerializer(serializers.Serializer):
    user_id = serializers.UUIDField()


class GroupCallJoinSerializer(serializers.Serializer):
    consent_given = serializers.BooleanField()
