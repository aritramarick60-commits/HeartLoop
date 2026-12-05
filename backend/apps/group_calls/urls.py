from django.urls import path

from apps.group_calls.views import (
    GroupCallDeclineView,
    GroupCallDetailView,
    GroupCallEndView,
    GroupCallInviteView,
    GroupCallJoinView,
    GroupCallLeaveView,
    GroupCallListCreateView,
)

urlpatterns = [
    path("", GroupCallListCreateView.as_view(), name="group-call-list-create"),
    path("<uuid:room_id>/", GroupCallDetailView.as_view(), name="group-call-detail"),
    path("<uuid:room_id>/invite/", GroupCallInviteView.as_view(), name="group-call-invite"),
    path("<uuid:room_id>/join/", GroupCallJoinView.as_view(), name="group-call-join"),
    path("<uuid:room_id>/decline/", GroupCallDeclineView.as_view(), name="group-call-decline"),
    path("<uuid:room_id>/leave/", GroupCallLeaveView.as_view(), name="group-call-leave"),
    path("<uuid:room_id>/end/", GroupCallEndView.as_view(), name="group-call-end"),
]
