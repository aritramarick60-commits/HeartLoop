"""ASGI config for HeartLoop (ready for Django Channels in Phase 3)."""
import os

from django.core.asgi import get_asgi_application

env = os.environ.get("DJANGO_ENV", "dev")
os.environ.setdefault("DJANGO_SETTINGS_MODULE", f"config.settings.{env}")

application = get_asgi_application()
