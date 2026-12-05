"""ASGI config for HeartLoop with Django Channels WebSocket routing."""
import os

from channels.routing import ProtocolTypeRouter, URLRouter
from django.core.asgi import get_asgi_application

env = os.environ.get("DJANGO_ENV", "dev")
os.environ.setdefault("DJANGO_SETTINGS_MODULE", f"config.settings.{env}")

django_asgi_app = get_asgi_application()

from apps.calls.routing import websocket_urlpatterns as call_ws_patterns  # noqa: E402
from apps.chat.middleware import JWTAuthMiddleware  # noqa: E402
from apps.chat.routing import websocket_urlpatterns as chat_ws_patterns  # noqa: E402
from apps.group_calls.routing import websocket_urlpatterns as group_call_ws_patterns  # noqa: E402

application = ProtocolTypeRouter(
    {
        "http": django_asgi_app,
        "websocket": JWTAuthMiddleware(
            URLRouter(chat_ws_patterns + call_ws_patterns + group_call_ws_patterns)
        ),
    }
)
