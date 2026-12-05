from rest_framework import serializers

from apps.calls.models import CallSession


class CallInitiateSerializer(serializers.Serializer):
    callee_user_id = serializers.UUIDField()
    call_type = serializers.ChoiceField(choices=CallSession.CallType.choices)
    caller_consent = serializers.BooleanField()


class CallRespondSerializer(serializers.Serializer):
    accept = serializers.BooleanField()
    consent_given = serializers.BooleanField(default=False)


class CallEndSerializer(serializers.Serializer):
    reason = serializers.CharField(max_length=64, required=False, default="hangup")


class CallSessionSerializer(serializers.ModelSerializer):
    id = serializers.UUIDField(read_only=True)
    match_id = serializers.UUIDField(read_only=True)
    caller_id = serializers.UUIDField(read_only=True)
    callee_id = serializers.UUIDField(read_only=True)
    caller_name = serializers.SerializerMethodField()
    callee_name = serializers.SerializerMethodField()

    class Meta:
        model = CallSession
        fields = (
            "id",
            "match_id",
            "caller_id",
            "callee_id",
            "caller_name",
            "callee_name",
            "call_type",
            "status",
            "caller_consent",
            "callee_consent",
            "recording_allowed",
            "started_at",
            "ended_at",
            "end_reason",
            "created_at",
        )

    def get_caller_name(self, obj) -> str:
        return getattr(getattr(obj.caller, "profile", None), "display_name", "Caller")

    def get_callee_name(self, obj) -> str:
        return getattr(getattr(obj.callee, "profile", None), "display_name", "Callee")
