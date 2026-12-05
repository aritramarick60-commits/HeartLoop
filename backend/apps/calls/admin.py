from django.contrib import admin

from apps.calls.models import CallSession


@admin.register(CallSession)
class CallSessionAdmin(admin.ModelAdmin):
    list_display = (
        "id",
        "caller",
        "callee",
        "call_type",
        "status",
        "caller_consent",
        "callee_consent",
        "recording_allowed",
        "created_at",
    )
    list_filter = ("call_type", "status")
