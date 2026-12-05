"""Session-aware JWT authentication so logged-out or deleted users are blocked immediately."""
from django.utils import timezone
from rest_framework.exceptions import AuthenticationFailed
from rest_framework_simplejwt.authentication import JWTAuthentication
from rest_framework_simplejwt.tokens import RefreshToken

from apps.accounts.models import AuthSession
from apps.audit.utils import get_client_ip, hash_identifier


class SessionAwareJWTAuthentication(JWTAuthentication):
    """Validates both the JWT signature and that the backing AuthSession is still active."""

    def get_user(self, validated_token):
        user = super().get_user(validated_token)
        if user.deleted_at is not None or not user.is_active:
            raise AuthenticationFailed("Account is inactive or deleted.")

        session_id = validated_token.get("sid")
        if not session_id:
            raise AuthenticationFailed("Token is missing a session identifier.")

        session = AuthSession.objects.filter(
            id=session_id,
            user=user,
            revoked_at__isnull=True,
            expires_at__gt=timezone.now(),
        ).first()
        if session is None:
            raise AuthenticationFailed("Session has been revoked or expired.")

        return user


def issue_tokens_for_user(user, request=None) -> dict:
    """Create a tracked AuthSession and return access/refresh JWT tokens with `sid` claim."""
    refresh = RefreshToken.for_user(user)
    expires_at = timezone.datetime.fromtimestamp(refresh["exp"], tz=timezone.get_current_timezone())

    user_agent = ""
    if request is not None:
        user_agent = request.META.get("HTTP_USER_AGENT", "")[:255]

    session = AuthSession.objects.create(
        user=user,
        refresh_jti=str(refresh["jti"]),
        ip_hash=hash_identifier(get_client_ip(request)),
        user_agent=user_agent,
        expires_at=expires_at,
    )

    refresh["sid"] = str(session.id)
    refresh["role"] = user.role
    access = refresh.access_token
    access["sid"] = str(session.id)
    access["role"] = user.role

    return {
        "access": str(access),
        "refresh": str(refresh),
        "session_id": str(session.id),
    }
