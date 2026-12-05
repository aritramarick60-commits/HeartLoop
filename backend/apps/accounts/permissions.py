"""Role and verification permissions for HeartLoop."""
from rest_framework.permissions import BasePermission


class IsVerifiedAdult(BasePermission):
    """Allows access only to users who have completed 18+ age verification."""

    message = "Complete 18+ age verification before accessing this feature."

    def has_permission(self, request, view):
        user = request.user
        return bool(
            user
            and user.is_authenticated
            and user.is_active
            and user.deleted_at is None
            and user.is_adult_verified
        )


class IsAdminWithMFA(BasePermission):
    """Requires admin/moderator role AND active MFA (for Phase 3 admin panel)."""

    message = "Staff role with enabled MFA is required."

    def has_permission(self, request, view):
        user = request.user
        return bool(
            user
            and user.is_authenticated
            and user.role in {"moderator", "admin", "superadmin"}
            and user.mfa_enabled
        )
