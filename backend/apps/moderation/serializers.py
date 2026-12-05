from rest_framework import serializers

from apps.accounts.models import User
from apps.audit.models import AuditLog
from apps.moderation.models import Suspension, UserBlock, UserReport
from apps.verification.models import AgeVerificationAttempt


class BlockCreateSerializer(serializers.Serializer):
    target_user_id = serializers.UUIDField()


class UserBlockSerializer(serializers.ModelSerializer):
    blocked_email = serializers.EmailField(source="blocked.email", read_only=True)

    class Meta:
        model = UserBlock
        fields = ("id", "blocked_id", "blocked_email", "created_at")


class ReportCreateSerializer(serializers.Serializer):
    reported_user_id = serializers.UUIDField()
    reason = serializers.ChoiceField(choices=UserReport.Reason.choices)
    details = serializers.CharField(max_length=1000, required=False, allow_blank=True)


class UserReportSerializer(serializers.ModelSerializer):
    reporter_email = serializers.EmailField(source="reporter.email", read_only=True)
    reported_email = serializers.EmailField(source="reported_user.email", read_only=True)

    class Meta:
        model = UserReport
        fields = (
            "id",
            "reporter_id",
            "reporter_email",
            "reported_user_id",
            "reported_email",
            "reason",
            "details",
            "status",
            "resolution_note",
            "created_at",
            "reviewed_at",
        )


class ReportResolveSerializer(serializers.Serializer):
    status = serializers.ChoiceField(
        choices=[UserReport.Status.RESOLVED, UserReport.Status.DISMISSED, UserReport.Status.UNDER_REVIEW]
    )
    resolution_note = serializers.CharField(max_length=500, required=False, allow_blank=True)


class SuspensionCreateSerializer(serializers.Serializer):
    user_id = serializers.UUIDField()
    reason = serializers.CharField(max_length=255)
    is_permanent = serializers.BooleanField(default=False)
    ends_at = serializers.DateTimeField(required=False, allow_null=True)


class SuspensionSerializer(serializers.ModelSerializer):
    user_email = serializers.EmailField(source="user.email", read_only=True)

    class Meta:
        model = Suspension
        fields = (
            "id",
            "user_id",
            "user_email",
            "reason",
            "is_permanent",
            "starts_at",
            "ends_at",
            "revoked_at",
        )


class VerificationDecisionSerializer(serializers.Serializer):
    decision = serializers.ChoiceField(choices=["approved", "rejected"])
    rejection_reason = serializers.CharField(max_length=255, required=False, allow_blank=True)


class AdminUserSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = (
            "id",
            "email",
            "role",
            "is_adult_verified",
            "age_verification_status",
            "mfa_enabled",
            "is_active",
            "created_at",
        )


class AdminVerificationSerializer(serializers.ModelSerializer):
    user_email = serializers.EmailField(source="user.email", read_only=True)

    class Meta:
        model = AgeVerificationAttempt
        fields = (
            "id",
            "user_id",
            "user_email",
            "method",
            "document_type",
            "liveness_passed",
            "liveness_confidence",
            "status",
            "rejection_reason",
            "created_at",
        )


class AdminAuditLogSerializer(serializers.ModelSerializer):
    actor_email = serializers.EmailField(source="actor.email", read_only=True, default=None)

    class Meta:
        model = AuditLog
        fields = ("id", "actor_email", "action", "target_type", "target_id", "metadata", "created_at")
