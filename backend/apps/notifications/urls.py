from django.urls import path

from apps.notifications.views import (
    NotificationListView,
    NotificationMarkReadView,
    NotificationReadAllView,
)

app_name = "notifications"

urlpatterns = [
    path("", NotificationListView.as_view(), name="list"),
    path("read-all/", NotificationReadAllView.as_view(), name="read-all"),
    path("<uuid:notification_id>/read/", NotificationMarkReadView.as_view(), name="mark-read"),
]
