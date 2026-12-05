from django.urls import path

from apps.verification.views import (
    AgeVerificationStatusView,
    AgeVerificationSubmitView,
    ConsentListView,
    ConsentWithdrawView,
)

app_name = "verification"

urlpatterns = [
    path("age/submit/", AgeVerificationSubmitView.as_view(), name="age-submit"),
    path("age/status/", AgeVerificationStatusView.as_view(), name="age-status"),
    path("consents/", ConsentListView.as_view(), name="consent-list"),
    path("consents/withdraw/", ConsentWithdrawView.as_view(), name="consent-withdraw"),
]
