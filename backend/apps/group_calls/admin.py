from django.contrib import admin

from apps.group_calls.models import GroupCallParticipant, GroupCallRoom


@admin.register(GroupCallRoom)
class GroupCallRoomAdmin(admin.ModelAdmin):
    list_display = ("id", "title", "host", "call_type", "status", "started_at", "expires_at")
    list_filter = ("status", "call_type")
    search_fields = ("title", "host__email")
    readonly_fields = ("id", "recording_allowed", "created_at")


@admin.register(GroupCallParticipant)
class GroupCallParticipantAdmin(admin.ModelAdmin):
    list_display = ("id", "room", "user", "role", "status", "consent_given", "joined_at")
    list_filter = ("role", "status", "consent_given")
    search_fields = ("user__email", "room__title")
