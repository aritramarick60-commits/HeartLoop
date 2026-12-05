import pyotp
from django.conf import settings
from django.db import transaction
from django.utils import timezone
from rest_framework import status
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.exceptions import TokenError
from rest_framework_simplejwt.tokens import RefreshToken

from apps.accounts.authentication import issue_tokens_for_user
from apps.accounts.models import AuthSession, User
from apps.accounts.serializers import (
    AccountDeleteSerializer,
    LoginSerializer,
    MFASetupVerifySerializer,
    RefreshTokenInputSerializer,
    RegisterSerializer,
    UserMeSerializer,
)
from apps.audit.services import log_audit_event
from apps.audit.utils import get_client_ip, hash_identifier
from apps.verification.models import ConsentRecord


class RegisterView(APIView):
    """Register a new 18+ HeartLoop user and record DPDP Act consent."""

    permission_classes = [AllowAny]
    throttle_scope = "auth_register"

    @transaction.atomic
    def post(self, request):
        serializer = RegisterSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        user = User.objects.create_user(
            email=data["email"],
            password=data["password"],
            date_of_birth=data["date_of_birth"],
        )

        ip_hash = hash_identifier(get_client_ip(request))
        ConsentRecord.objects.create(
            user=user,
            purpose=ConsentRecord.Purpose.TERMS_AND_PRIVACY,
            policy_version=settings.DPDP_POLICY_VERSION,
            granted=True,
            ip_hash=ip_hash,
        )

        log_audit_event(
            action="auth.register",
            actor=user,
            target_type="User",
            target_id=user.id,
            request=request,
            metadata={"age_verification_status": user.age_verification_status},
        )

        tokens = issue_tokens_for_user(user, request=request)
        return Response(
            {
                "user": UserMeSerializer(user).data,
                "tokens": tokens,
                "next_step": "Complete 18+ age verification via /api/v1/verification/age/submit/",
            },
            status=status.HTTP_201_CREATED,
        )


class LoginView(APIView):
    """Authenticate with email + password (plus TOTP code if MFA is enabled)."""

    permission_classes = [AllowAny]
    throttle_scope = "auth_login"

    def post(self, request):
        serializer = LoginSerializer(data=request.data, context={"request": request})
        serializer.is_valid(raise_exception=True)
        user = serializer.validated_data["user"]

        tokens = issue_tokens_for_user(user, request=request)
        log_audit_event(
            action="auth.login",
            actor=user,
            target_type="AuthSession",
            target_id=tokens["session_id"],
            request=request,
        )
        return Response(
            {
                "user": UserMeSerializer(user).data,
                "tokens": tokens,
            },
            status=status.HTTP_200_OK,
        )


class TokenRefreshView(APIView):
    """Rotate a refresh token while verifying the backing AuthSession is not revoked."""

    permission_classes = [AllowAny]

    def post(self, request):
        serializer = RefreshTokenInputSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        try:
            old_refresh = RefreshToken(serializer.validated_data["refresh"])
        except TokenError:
            return Response(
                {"detail": "Invalid or expired refresh token."},
                status=status.HTTP_401_UNAUTHORIZED,
            )

        session_id = old_refresh.get("sid")
        old_jti = str(old_refresh.get("jti", ""))
        session = AuthSession.objects.select_related("user").filter(
            id=session_id,
            refresh_jti=old_jti,
            revoked_at__isnull=True,
            expires_at__gt=timezone.now(),
        ).first()

        if session is None or not session.user.is_active or session.user.deleted_at is not None:
            return Response({"detail": "Session revoked or expired."}, status=status.HTTP_401_UNAUTHORIZED)

        # Rotate token and bind new JTI to the same AuthSession
        new_refresh = RefreshToken.for_user(session.user)
        new_refresh["sid"] = str(session.id)
        new_refresh["role"] = session.user.role
        new_access = new_refresh.access_token
        new_access["sid"] = str(session.id)
        new_access["role"] = session.user.role

        session.refresh_jti = str(new_refresh["jti"])
        session.expires_at = timezone.datetime.fromtimestamp(
            new_refresh["exp"], tz=timezone.get_current_timezone()
        )
        session.save(update_fields=["refresh_jti", "expires_at"])

        return Response(
            {
                "access": str(new_access),
                "refresh": str(new_refresh),
                "session_id": str(session.id),
            },
            status=status.HTTP_200_OK,
        )


class LogoutView(APIView):
    """Revoke the current AuthSession immediately."""

    permission_classes = [IsAuthenticated]

    def post(self, request):
        session_id = request.auth.get("sid") if request.auth else None
        if session_id:
            AuthSession.objects.filter(id=session_id, user=request.user, revoked_at__isnull=True).update(
                revoked_at=timezone.now()
            )
        log_audit_event(
            action="auth.logout",
            actor=request.user,
            target_type="AuthSession",
            target_id=session_id or "",
            request=request,
        )
        return Response({"detail": "Logged out successfully."}, status=status.HTTP_200_OK)


class MeView(APIView):
    """Return current authenticated user summary."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        return Response(UserMeSerializer(request.user).data, status=status.HTTP_200_OK)


class MFASetupView(APIView):
    """Generate an encrypted TOTP secret and provisioning URI for authenticator apps."""

    permission_classes = [IsAuthenticated]

    def post(self, request):
        secret = pyotp.random_base32()
        request.user.set_mfa_secret(secret)
        request.user.mfa_enabled = False
        request.user.save(update_fields=["mfa_secret_encrypted", "mfa_enabled"])

        totp_uri = pyotp.TOTP(secret).provisioning_uri(
            name=request.user.email,
            issuer_name="HeartLoop",
        )
        log_audit_event(
            action="auth.mfa_setup_initiated",
            actor=request.user,
            target_type="User",
            target_id=request.user.id,
            request=request,
        )
        return Response(
            {"secret": secret, "provisioning_uri": totp_uri},
            status=status.HTTP_200_OK,
        )


class MFAVerifyView(APIView):
    """Confirm TOTP code from authenticator app to activate MFA."""

    permission_classes = [IsAuthenticated]

    def post(self, request):
        serializer = MFASetupVerifySerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        if not request.user.verify_totp(serializer.validated_data["code"]):
            return Response({"detail": "Invalid authenticator code."}, status=status.HTTP_400_BAD_REQUEST)

        request.user.mfa_enabled = True
        request.user.save(update_fields=["mfa_enabled"])
        log_audit_event(
            action="auth.mfa_enabled",
            actor=request.user,
            target_type="User",
            target_id=request.user.id,
            request=request,
        )
        return Response({"mfa_enabled": True}, status=status.HTTP_200_OK)


class AccountDeleteView(APIView):
    """DPDP Act right to erasure: anonymizes PII, revokes all sessions, and deactivates user."""

    permission_classes = [IsAuthenticated]

    @transaction.atomic
    def delete(self, request):
        serializer = AccountDeleteSerializer(data=request.data, context={"request": request})
        serializer.is_valid(raise_exception=True)

        user_id = str(request.user.id)
        log_audit_event(
            action="auth.account_erased",
            actor=request.user,
            target_type="User",
            target_id=user_id,
            request=request,
        )
        request.user.anonymize_and_deactivate()
        return Response(
            {"detail": "Your account has been deactivated and personal identifiers erased."},
            status=status.HTTP_200_OK,
        )
