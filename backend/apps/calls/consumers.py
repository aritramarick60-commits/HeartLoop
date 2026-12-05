import json

from channels.db import database_sync_to_async
from channels.generic.websocket import AsyncWebsocketConsumer

from apps.calls.models import CallSession
from apps.moderation.models import is_blocked_between


@database_sync_to_async
def _check_call_participant(call_id: str, user) -> bool:
    if not user or not getattr(user, "is_authenticated", False) or not user.is_adult_verified:
        return False
    call = CallSession.objects.select_related("match", "caller", "callee").filter(id=call_id).first()
    if call is None or not call.is_participant(user) or not call.match.is_active:
        return False
    if is_blocked_between(call.caller, call.callee):
        return False
    return True


@database_sync_to_async
def _can_negotiate_webrtc(call_id: str) -> bool:
    call = CallSession.objects.select_related("caller", "callee").filter(id=call_id).first()
    if call is None or is_blocked_between(call.caller, call.callee):
        return False
    return call.status == CallSession.Status.ACTIVE and call.has_mutual_consent()


class CallSignalingConsumer(AsyncWebsocketConsumer):
    """WebRTC signaling relay for consented, non-recorded 1:1 calls."""

    ALLOWED_SIGNALS = {"webrtc.offer", "webrtc.answer", "webrtc.ice"}

    async def connect(self):
        self.call_id = str(self.scope["url_route"]["kwargs"]["call_id"])
        self.room_group_name = f"call_{self.call_id}"
        user = self.scope.get("user")

        if not await _check_call_participant(self.call_id, user):
            await self.close(code=4403)
            return

        await self.channel_layer.group_add(self.room_group_name, self.channel_name)
        await self.accept()

    async def disconnect(self, close_code):
        if hasattr(self, "room_group_name"):
            await self.channel_layer.group_discard(self.room_group_name, self.channel_name)

    async def receive(self, text_data=None, bytes_data=None):
        if not text_data:
            return
        data = json.loads(text_data)
        signal_type = data.get("type")

        if signal_type not in self.ALLOWED_SIGNALS:
            await self.send(
                text_data=json.dumps({"type": "error", "detail": "Unsupported signal type."})
            )
            return

        if not await _can_negotiate_webrtc(self.call_id):
            await self.send(
                text_data=json.dumps(
                    {
                        "type": "error",
                        "detail": "Mutual consent is required before WebRTC negotiation.",
                    }
                )
            )
            return

        await self.channel_layer.group_send(
            self.room_group_name,
            {
                "type": "call.signal",
                "sender_channel": self.channel_name,
                "payload": {
                    "type": signal_type,
                    "from_user_id": str(self.scope["user"].id),
                    "data": data.get("data"),
                },
            },
        )

    async def call_signal(self, event):
        if event.get("sender_channel") == self.channel_name:
            return
        await self.send(text_data=json.dumps(event["payload"], default=str))
