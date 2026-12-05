from django.urls import re_path

from apps.group_calls.consumers import GroupCallSignalingConsumer

websocket_urlpatterns = [
    re_path(r"^ws/group-calls/(?P<room_id>[0-9a-f-]+)/$", GroupCallSignalingConsumer.as_asgi()),
]
