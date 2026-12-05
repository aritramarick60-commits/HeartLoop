"""Root URL routing for HeartLoop backend."""
from django.contrib import admin
from django.http import JsonResponse
from django.urls import include, path


def health_check(_request):
    """Lightweight health probe for load balancers and local smoke tests."""
    return JsonResponse(
        {
            "status": "ok",
            "service": "heartloop-api",
            "version": "1.0.0",
            "phase": 7,
        }
    )


urlpatterns = [
    path("health/", health_check, name="health-check"),
    path("api/v1/health/", health_check, name="api-health-check"),
    path("admin/", admin.site.urls),
    path("api/v1/auth/", include("apps.accounts.urls")),
    path("api/v1/verification/", include("apps.verification.urls")),
    path("api/v1/profiles/", include("apps.profiles.urls")),
    path("api/v1/discovery/", include("apps.discovery.urls")),
    path("api/v1/chat/", include("apps.chat.urls")),
    path("api/v1/calls/", include("apps.calls.urls")),
    path("api/v1/payments/", include("apps.payments.urls")),
    path("api/v1/group-calls/", include("apps.group_calls.urls")),
    path("api/v1/notifications/", include("apps.notifications.urls")),
    path("api/v1/safety/", include("apps.moderation.urls_safety")),
    path("api/v1/admin-panel/", include("apps.moderation.urls_admin")),
]
