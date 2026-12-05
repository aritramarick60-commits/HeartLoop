from urllib.parse import parse_qs

from channels.db import database_sync_to_async
from django.contrib.auth.models import AnonymousUser

from apps.accounts.authentication import SessionAwareJWTAuthentication


@database_sync_to_async
def authenticate_ws_token(raw_token: str):
    if not raw_token:
        return AnonymousUser()
    authenticator = SessionAwareJWTAuthentication()
    try:
        validated = authenticator.get_validated_token(raw_token)
        return authenticator.get_user(validated)
    except Exception:
        return AnonymousUser()


class JWTAuthMiddleware:
    """Authenticate WebSocket connections via ?token=<access_jwt>."""

    def __init__(self, inner):
        self.inner = inner

    async def __call__(self, scope, receive, send):
        query_string = scope.get("query_string", b"").decode("utf-8")
        params = parse_qs(query_string)
        token = (params.get("token") or [""])[0]
        scope["user"] = await authenticate_ws_token(token)
        return await self.inner(scope, receive, send)
