from django.db import transaction
from django.db.models import Q, Sum
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.models import AuthSession, User
from apps.accounts.permissions import IsAdminWithMFA
from apps.audit.models import AuditLog
from apps.audit.services import log_audit_event
from apps.discovery.models import Match
from apps.group_calls.models import GroupCallRoom
from apps.moderation.models import Suspension, UserBlock, UserReport
from apps.moderation.serializers import (
    AdminAuditLogSerializer,
    AdminUserSerializer,
    AdminVerificationSerializer,
    BlockCreateSerializer,
    ReportCreateSerializer,
    ReportResolveSerializer,
    SuspensionCreateSerializer,
    SuspensionSerializer,
    UserBlockSerializer,
    UserReportSerializer,
    VerificationDecisionSerializer,
)
from apps.payments.models import Payment
from apps.verification.models import AgeVerificationAttempt


class BlockListCreateView(APIView):
    """List or create user blocks (immediately disables matching, messaging, and calls)."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        blocks = UserBlock.objects.filter(blocker=request.user).select_related("blocked")
        return Response(UserBlockSerializer(blocks, many=True).data, status=status.HTTP_200_OK)

    @transaction.atomic
    def post(self, request):
        serializer = BlockCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        target = get_object_or_404(User, id=serializer.validated_data["target_user_id"])

        if target.id == request.user.id:
            return Response({"detail": "Cannot block yourself."}, status=status.HTTP_400_BAD_REQUEST)

        block, _ = UserBlock.objects.get_or_create(blocker=request.user, blocked=target)

        # Deactivate any active match between them
        Match.objects.filter(
            (Q(user_low=request.user, user_high=target) | Q(user_low=target, user_high=request.user)),
            is_active=True,
        ).update(is_active=False, unmatched_at=timezone.now())

        log_audit_event(
            action="safety.user_blocked",
            actor=request.user,
            target_type="User",
            target_id=target.id,
            request=request,
        )
        return Response(UserBlockSerializer(block).data, status=status.HTTP_201_CREATED)


class BlockDeleteView(APIView):
    """Remove an existing block."""

    permission_classes = [IsAuthenticated]

    def delete(self, request, user_id):
        deleted, _ = UserBlock.objects.filter(blocker=request.user, blocked_id=user_id).delete()
        if not deleted:
            return Response({"detail": "Block not found."}, status=status.HTTP_404_NOT_FOUND)
        return Response(status=status.HTTP_204_NO_CONTENT)


class ReportCreateView(APIView):
    """Submit a safety report against another user."""

    permission_classes = [IsAuthenticated]

    def post(self, request):
        serializer = ReportCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        target = get_object_or_404(User, id=serializer.validated_data["reported_user_id"])

        if target.id == request.user.id:
            return Response({"detail": "Cannot report yourself."}, status=status.HTTP_400_BAD_REQUEST)

        report = UserReport.objects.create(
            reporter=request.user,
            reported_user=target,
            reason=serializer.validated_data["reason"],
            details=serializer.validated_data.get("details", ""),
        )
        log_audit_event(
            action="safety.report_created",
            actor=request.user,
            target_type="UserReport",
            target_id=report.id,
            request=request,
            metadata={"reason": report.reason},
        )
        return Response(UserReportSerializer(report).data, status=status.HTTP_201_CREATED)


# --- Admin Panel APIs (require staff role + active MFA) ---


class AdminAnalyticsView(APIView):
    permission_classes = [IsAdminWithMFA]

    def get(self, request):
        now = timezone.now()
        verified_payments = Payment.objects.filter(status=Payment.Status.VERIFIED)
        return Response(
            {
                "total_users": User.objects.filter(deleted_at__isnull=True).count(),
                "verified_adults": User.objects.filter(is_adult_verified=True, is_active=True).count(),
                "pending_verifications": AgeVerificationAttempt.objects.filter(
                    status=AgeVerificationAttempt.Status.PENDING
                ).count(),
                "active_matches": Match.objects.filter(is_active=True).count(),
                "open_reports": UserReport.objects.filter(status=UserReport.Status.OPEN).count(),
                "active_suspensions": Suspension.objects.filter(revoked_at__isnull=True).count(),
                "group_calls": {
                    "total_rooms": GroupCallRoom.objects.count(),
                    "active_rooms": GroupCallRoom.objects.filter(
                        status=GroupCallRoom.Status.ACTIVE,
                        expires_at__gt=now,
                    ).count(),
                    "total_verified_payments": verified_payments.count(),
                    "total_revenue_paise": verified_payments.aggregate(total=Sum("amount_paise"))["total"]
                    or 0,
                },
            },
            status=status.HTTP_200_OK,
        )


class AdminUserListView(APIView):
    permission_classes = [IsAdminWithMFA]

    def get(self, request):
        users = User.objects.filter(deleted_at__isnull=True)[:50]
        return Response(AdminUserSerializer(users, many=True).data, status=status.HTTP_200_OK)


class AdminVerificationQueueView(APIView):
    permission_classes = [IsAdminWithMFA]

    def get(self, request):
        attempts = AgeVerificationAttempt.objects.select_related("user").order_by("-created_at")[:50]
        return Response(AdminVerificationSerializer(attempts, many=True).data, status=status.HTTP_200_OK)


class AdminVerificationDecisionView(APIView):
    permission_classes = [IsAdminWithMFA]

    @transaction.atomic
    def post(self, request, attempt_id):
        attempt = get_object_or_404(AgeVerificationAttempt.objects.select_related("user"), id=attempt_id)
        serializer = VerificationDecisionSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        decision = serializer.validated_data["decision"]

        attempt.status = decision
        attempt.reviewed_by = request.user
        if decision == AgeVerificationAttempt.Status.APPROVED:
            attempt.verified_at = timezone.now()
            attempt.rejection_reason = ""
            attempt.user.is_adult_verified = True
            attempt.user.age_verification_status = User.AgeVerificationStatus.VERIFIED
        else:
            attempt.rejection_reason = serializer.validated_data.get(
                "rejection_reason", "Rejected by moderator review."
            )
            attempt.user.is_adult_verified = False
            attempt.user.age_verification_status = User.AgeVerificationStatus.REJECTED

        attempt.save()
        attempt.user.save(update_fields=["is_adult_verified", "age_verification_status"])

        log_audit_event(
            action=f"admin.verification_{decision}",
            actor=request.user,
            target_type="AgeVerificationAttempt",
            target_id=attempt.id,
            request=request,
        )
        return Response(AdminVerificationSerializer(attempt).data, status=status.HTTP_200_OK)


class AdminReportListView(APIView):
    permission_classes = [IsAdminWithMFA]

    def get(self, request):
        reports = UserReport.objects.select_related("reporter", "reported_user")[:50]
        return Response(UserReportSerializer(reports, many=True).data, status=status.HTTP_200_OK)


class AdminReportResolveView(APIView):
    permission_classes = [IsAdminWithMFA]

    def post(self, request, report_id):
        report = get_object_or_404(UserReport, id=report_id)
        serializer = ReportResolveSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        report.status = serializer.validated_data["status"]
        report.resolution_note = serializer.validated_data.get("resolution_note", "")
        report.reviewed_by = request.user
        report.reviewed_at = timezone.now()
        report.save()

        log_audit_event(
            action="admin.report_resolved",
            actor=request.user,
            target_type="UserReport",
            target_id=report.id,
            request=request,
            metadata={"status": report.status},
        )
        return Response(UserReportSerializer(report).data, status=status.HTTP_200_OK)


class AdminSuspensionListCreateView(APIView):
    permission_classes = [IsAdminWithMFA]

    def get(self, request):
        suspensions = Suspension.objects.select_related("user")[:50]
        return Response(SuspensionSerializer(suspensions, many=True).data, status=status.HTTP_200_OK)

    @transaction.atomic
    def post(self, request):
        serializer = SuspensionCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        target = get_object_or_404(User, id=serializer.validated_data["user_id"])

        suspension = Suspension.objects.create(
            user=target,
            reason=serializer.validated_data["reason"],
            issued_by=request.user,
            is_permanent=serializer.validated_data["is_permanent"],
            ends_at=serializer.validated_data.get("ends_at"),
        )
        target.is_active = False
        target.save(update_fields=["is_active"])
        AuthSession.objects.filter(user=target, revoked_at__isnull=True).update(revoked_at=timezone.now())

        log_audit_event(
            action="admin.user_suspended",
            actor=request.user,
            target_type="User",
            target_id=target.id,
            request=request,
            metadata={"reason": suspension.reason},
        )
        return Response(SuspensionSerializer(suspension).data, status=status.HTTP_201_CREATED)


class AdminSuspensionLiftView(APIView):
    permission_classes = [IsAdminWithMFA]

    @transaction.atomic
    def post(self, request, suspension_id):
        suspension = get_object_or_404(Suspension.objects.select_related("user"), id=suspension_id)
        suspension.revoked_at = timezone.now()
        suspension.save(update_fields=["revoked_at"])
        suspension.user.is_active = True
        suspension.user.save(update_fields=["is_active"])

        log_audit_event(
            action="admin.suspension_lifted",
            actor=request.user,
            target_type="Suspension",
            target_id=suspension.id,
            request=request,
        )
        return Response(SuspensionSerializer(suspension).data, status=status.HTTP_200_OK)


class AdminAuditLogListView(APIView):
    permission_classes = [IsAdminWithMFA]

    def get(self, request):
        logs = AuditLog.objects.select_related("actor")[:100]
        return Response(AdminAuditLogSerializer(logs, many=True).data, status=status.HTTP_200_OK)
