from django.urls import path

from apps.moderation.views import (
    AdminAnalyticsView,
    AdminAuditLogListView,
    AdminReportListView,
    AdminReportResolveView,
    AdminSuspensionLiftView,
    AdminSuspensionListCreateView,
    AdminUserListView,
    AdminVerificationDecisionView,
    AdminVerificationQueueView,
)

app_name = "admin_panel"

urlpatterns = [
    path("analytics/", AdminAnalyticsView.as_view(), name="analytics"),
    path("users/", AdminUserListView.as_view(), name="users"),
    path("verifications/", AdminVerificationQueueView.as_view(), name="verifications"),
    path(
        "verifications/<uuid:attempt_id>/decision/",
        AdminVerificationDecisionView.as_view(),
        name="verification-decision",
    ),
    path("reports/", AdminReportListView.as_view(), name="reports"),
    path("reports/<uuid:report_id>/resolve/", AdminReportResolveView.as_view(), name="report-resolve"),
    path("suspensions/", AdminSuspensionListCreateView.as_view(), name="suspensions"),
    path(
        "suspensions/<uuid:suspension_id>/lift/",
        AdminSuspensionLiftView.as_view(),
        name="suspension-lift",
    ),
    path("audit-logs/", AdminAuditLogListView.as_view(), name="audit-logs"),
]
