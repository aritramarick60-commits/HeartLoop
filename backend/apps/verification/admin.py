from django.contrib import admin

from apps.verification.models import AgeVerificationAttempt, ConsentRecord


@admin.register(ConsentRecord)
class ConsentRecordAdmin(admin.ModelAdmin):
    list_display = ("user", "purpose", "policy_version", "granted", "granted_at", "withdrawn_at")
    list_filter = ("purpose", "granted", "policy_version")
    search_fields = ("user__email",)
    readonly_fields = (
        "id",
        "user",
        "purpose",
        "policy_version",
        "granted",
        "ip_hash",
        "granted_at",
        "withdrawn_at",
    )


@admin.register(AgeVerificationAttempt)
class AgeVerificationAttemptAdmin(admin.ModelAdmin):
    list_display = (
        "user",
        "method",
        "document_type",
        "status",
        "liveness_passed",
        "liveness_confidence",
        "created_at",
    )
    list_filter = ("status", "method", "document_type", "liveness_passed")
    search_fields = ("user__email", "provider_reference_id")
    readonly_fields = ("id", "document_reference_hash", "provider_reference_id", "created_at", "purge_after")
