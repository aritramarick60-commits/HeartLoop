from django.urls import re_path

from apps.calls.consumers import CallSignalingConsumer

websocket_urlpatterns = [
    re_path(r"^ws/calls/(?P<call_id>[0-9a-f-]+)/$", CallSignalingConsumer.as_asgi()),
]
