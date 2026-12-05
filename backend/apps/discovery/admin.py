from django.contrib import admin

from apps.discovery.models import Match, SwipeAction


@admin.register(SwipeAction)
class SwipeActionAdmin(admin.ModelAdmin):
    list_display = ("actor", "target", "action", "updated_at")
    list_filter = ("action",)


@admin.register(Match)
class MatchAdmin(admin.ModelAdmin):
    list_display = ("user_low", "user_high", "is_active", "matched_at", "unmatched_at")
    list_filter = ("is_active",)
