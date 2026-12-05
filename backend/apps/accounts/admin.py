from django.contrib import admin
from django.contrib.auth.admin import UserAdmin as BaseUserAdmin

from apps.accounts.models import AuthSession, User


@admin.register(User)
class UserAdmin(BaseUserAdmin):
    list_display = (
        "email",
        "role",
        "is_adult_verified",
        "age_verification_status",
        "mfa_enabled",
        "is_active",
    )
    list_filter = ("role", "is_adult_verified", "age_verification_status", "mfa_enabled", "is_active")
    search_fields = ("email",)
    ordering = ("-created_at",)
    readonly_fields = ("id", "created_at", "updated_at", "deleted_at")

    fieldsets = (
        (None, {"fields": ("id", "email", "password")}),
        (
            "Role & Verification",
            {
                "fields": (
                    "role",
                    "date_of_birth",
                    "is_adult_verified",
                    "age_verification_status",
                    "is_email_verified",
                )
            },
        ),
        (
            "Security",
            {
                "fields": (
                    "mfa_enabled",
                    "is_staff",
                    "is_superuser",
                    "is_active",
                    "groups",
                    "user_permissions",
                )
            },
        ),
        ("Timestamps", {"fields": ("created_at", "updated_at", "deleted_at")}),
    )
    add_fieldsets = (
        (None, {"classes": ("wide",), "fields": ("email", "password1", "password2", "role")}),
    )


@admin.register(AuthSession)
class AuthSessionAdmin(admin.ModelAdmin):
    list_display = ("user", "created_at", "expires_at", "revoked_at")
    list_filter = ("revoked_at", "created_at")
    search_fields = ("user__email", "refresh_jti")
    readonly_fields = (
        "id",
        "user",
        "refresh_jti",
        "ip_hash",
        "user_agent",
        "expires_at",
        "revoked_at",
        "created_at",
    )
