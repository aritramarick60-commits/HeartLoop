from apps.notifications.models import Notification


def create_notification(*, user, kind: str, title: str, body: str, payload: dict | None = None):
    return Notification.objects.create(
        user=user,
        kind=kind,
        title=title,
        body=body,
        payload=payload or {},
    )
