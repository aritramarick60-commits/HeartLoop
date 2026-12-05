from django.urls import path

from apps.calls.views import (
    CallDetailView,
    CallEndView,
    CallInitiateView,
    CallListView,
    CallRespondView,
    IceServersView,
)

app_name = "calls"

urlpatterns = [
    path("ice-servers/", IceServersView.as_view(), name="ice-servers"),
    path("", CallListView.as_view(), name="list"),
    path("initiate/", CallInitiateView.as_view(), name="initiate"),
    path("<uuid:call_id>/", CallDetailView.as_view(), name="detail"),
    path("<uuid:call_id>/respond/", CallRespondView.as_view(), name="respond"),
    path("<uuid:call_id>/end/", CallEndView.as_view(), name="end"),
]
