from rest_framework import serializers

from apps.verification.models import AgeVerificationAttempt, ConsentRecord


class AgeVerificationSubmitSerializer(serializers.Serializer):
    """Validates 18+ verification evidence (Govt ID + Selfie Liveness / DigiLocker)."""

    method = serializers.ChoiceField(choices=AgeVerificationAttempt.Method.choices)
    document_type = serializers.ChoiceField(choices=AgeVerificationAttempt.DocumentType.choices)
    document_last4 = serializers.RegexField(
        regex=r"^[A-Za-z0-9]{4}$",
        help_text="Only the last 4 characters of your ID are hashed for deduplication.",
    )
    submitted_dob = serializers.DateField()
    liveness_passed = serializers.BooleanField()
    liveness_confidence = serializers.FloatField(min_value=0.0, max_value=1.0)
    provider_reference_id = serializers.CharField(max_length=128, required=False, allow_blank=True)
    consent_to_verify = serializers.BooleanField()

    def validate_consent_to_verify(self, value: bool) -> bool:
        if not value:
            raise serializers.ValidationError("Explicit consent is required under the DPDP Act.")
        return value


class AgeVerificationAttemptSerializer(serializers.ModelSerializer):
    """Safe public representation (excludes document_reference_hash)."""

    class Meta:
        model = AgeVerificationAttempt
        fields = (
            "id",
            "method",
            "document_type",
            "liveness_passed",
            "status",
            "rejection_reason",
            "verified_at",
            "purge_after",
            "created_at",
        )
        read_only_fields = fields


class ConsentRecordSerializer(serializers.ModelSerializer):
    class Meta:
        model = ConsentRecord
        fields = ("id", "purpose", "policy_version", "granted", "granted_at", "withdrawn_at")
        read_only_fields = fields


class ConsentWithdrawSerializer(serializers.Serializer):
    purpose = serializers.ChoiceField(choices=ConsentRecord.Purpose.choices)
