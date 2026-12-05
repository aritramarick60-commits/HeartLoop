from django.contrib import admin

from apps.profiles.models import Interest, Profile, ProfilePhoto


@admin.register(Interest)
class InterestAdmin(admin.ModelAdmin):
    list_display = ("name", "slug", "category")
    search_fields = ("name", "slug")


@admin.register(Profile)
class ProfileAdmin(admin.ModelAdmin):
    list_display = ("display_name", "user", "gender", "city", "is_discoverable", "is_profile_verified")
    list_filter = ("gender", "is_discoverable", "is_profile_verified", "show_online_status")
    search_fields = ("display_name", "user__email", "city")


@admin.register(ProfilePhoto)
class ProfilePhotoAdmin(admin.ModelAdmin):
    list_display = ("profile", "is_primary", "position", "moderation_status", "created_at")
    list_filter = ("moderation_status", "is_primary")
