"""Root URL routing for HeartLoop backend."""
from django.contrib import admin
from django.http import JsonResponse
from django.urls import include, path


def health_check(_request):
    """Lightweight health probe for load balancers and local smoke tests."""
    return JsonResponse({"status": "ok", "service": "heartloop-api", "phase": 1})


urlpatterns = [
    path("health/", health_check, name="health-check"),
    path("admin/", admin.site.urls),
    path("api/v1/auth/", include("apps.accounts.urls")),
    path("api/v1/verification/", include("apps.verification.urls")),
    path("api/v1/profiles/", include("apps.profiles.urls")),
    path("api/v1/discovery/", include("apps.discovery.urls")),
]
