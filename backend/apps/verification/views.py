from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.audit.services import log_audit_event
from apps.verification.models import AgeVerificationAttempt, ConsentRecord
from apps.verification.serializers import (
    AgeVerificationAttemptSerializer,
    AgeVerificationSubmitSerializer,
    ConsentRecordSerializer,
    ConsentWithdrawSerializer,
)
from apps.verification.services import process_age_verification


class AgeVerificationSubmitView(APIView):
    """Submit 18+ identity & selfie liveness check."""

    permission_classes = [IsAuthenticated]
    throttle_scope = "age_verify"

    def post(self, request):
        serializer = AgeVerificationSubmitSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        attempt = process_age_verification(
            user=request.user,
            method=data["method"],
            document_type=data["document_type"],
            document_last4=data["document_last4"],
            submitted_dob=data["submitted_dob"],
            liveness_passed=data["liveness_passed"],
            liveness_confidence=data["liveness_confidence"],
            provider_reference_id=data.get("provider_reference_id", ""),
            request=request,
        )

        return Response(
            {
                "is_adult_verified": request.user.is_adult_verified,
                "age_verification_status": request.user.age_verification_status,
                "attempt": AgeVerificationAttemptSerializer(attempt).data,
            },
            status=status.HTTP_201_CREATED,
        )


class AgeVerificationStatusView(APIView):
    """View current 18+ verification status and past attempts."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        attempts = AgeVerificationAttempt.objects.filter(user=request.user)[:5]
        return Response(
            {
                "is_adult_verified": request.user.is_adult_verified,
                "age_verification_status": request.user.age_verification_status,
                "attempts": AgeVerificationAttemptSerializer(attempts, many=True).data,
            },
            status=status.HTTP_200_OK,
        )


class ConsentListView(APIView):
    """List user's DPDP Act consent history."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        consents = ConsentRecord.objects.filter(user=request.user)
        return Response(ConsentRecordSerializer(consents, many=True).data, status=status.HTTP_200_OK)


class ConsentWithdrawView(APIView):
    """Withdraw an optional DPDP consent."""

    permission_classes = [IsAuthenticated]

    def post(self, request):
        serializer = ConsentWithdrawSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        purpose = serializer.validated_data["purpose"]

        if purpose == ConsentRecord.Purpose.TERMS_AND_PRIVACY:
            return Response(
                {
                    "detail": (
                        "Core Terms & Privacy consent is required to keep an account. "
                        "Use DELETE /api/v1/auth/me/delete/ to erase your account."
                    )
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        active_consents = ConsentRecord.objects.filter(user=request.user, purpose=purpose, granted=True)
        count = 0
        for consent in active_consents:
            consent.withdraw()
            count += 1

        log_audit_event(
            action="verification.consent_withdrawn",
            actor=request.user,
            target_type="ConsentRecord",
            request=request,
            metadata={"purpose": purpose, "withdrawn_count": count},
        )
        return Response({"purpose": purpose, "withdrawn_count": count}, status=status.HTTP_200_OK)
