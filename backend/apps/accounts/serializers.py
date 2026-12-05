from django.contrib.auth import authenticate
from django.contrib.auth.password_validation import validate_password
from rest_framework import serializers

from apps.accounts.models import User
from apps.verification.services import calculate_age


class RegisterSerializer(serializers.Serializer):
    """Validates registration data, enforces 18+ DOB check, and captures DPDP consent."""

    email = serializers.EmailField()
    password = serializers.CharField(write_only=True, min_length=10)
    date_of_birth = serializers.DateField()
    accepted_terms = serializers.BooleanField()
    accepted_privacy = serializers.BooleanField()

    def validate_email(self, value: str) -> str:
        normalized = value.strip().lower()
        if User.objects.filter(email=normalized).exists():
            raise serializers.ValidationError("An account with this email already exists.")
        return normalized

    def validate_password(self, value: str) -> str:
        validate_password(value)
        return value

    def validate_date_of_birth(self, value):
        if calculate_age(value) < 18:
            raise serializers.ValidationError("HeartLoop is strictly for adults 18+ only.")
        return value

    def validate(self, attrs):
        if not attrs.get("accepted_terms") or not attrs.get("accepted_privacy"):
            raise serializers.ValidationError(
                "You must accept both the Terms of Service and DPDP Privacy Policy."
            )
        return attrs


class LoginSerializer(serializers.Serializer):
    """Authenticates email + password, and checks TOTP code if MFA is enabled."""

    email = serializers.EmailField()
    password = serializers.CharField(write_only=True)
    totp_code = serializers.CharField(write_only=True, required=False, allow_blank=True)

    def validate(self, attrs):
        email = attrs["email"].strip().lower()
        password = attrs["password"]
        user = authenticate(request=self.context.get("request"), username=email, password=password)

        if user is None or not user.is_active or user.deleted_at is not None:
            raise serializers.ValidationError("Invalid email or password.")

        if user.mfa_enabled:
            code = attrs.get("totp_code", "")
            if not code:
                raise serializers.ValidationError({"totp_code": "MFA code is required for this account."})
            if not user.verify_totp(code):
                raise serializers.ValidationError({"totp_code": "Invalid MFA code."})

        attrs["user"] = user
        return attrs


class RefreshTokenInputSerializer(serializers.Serializer):
    refresh = serializers.CharField()


class MFASetupVerifySerializer(serializers.Serializer):
    code = serializers.CharField(min_length=6, max_length=8)


class AccountDeleteSerializer(serializers.Serializer):
    password = serializers.CharField(write_only=True)
    confirm_erasure = serializers.BooleanField()

    def validate(self, attrs):
        if not attrs.get("confirm_erasure"):
            raise serializers.ValidationError("Please confirm permanent account erasure.")
        user = self.context["request"].user
        if not user.check_password(attrs["password"]):
            raise serializers.ValidationError({"password": "Incorrect password."})
        return attrs


class UserMeSerializer(serializers.ModelSerializer):
    """Safe representation of the logged-in user."""

    class Meta:
        model = User
        fields = (
            "id",
            "email",
            "role",
            "is_adult_verified",
            "age_verification_status",
            "is_email_verified",
            "mfa_enabled",
            "created_at",
        )
        read_only_fields = fields
