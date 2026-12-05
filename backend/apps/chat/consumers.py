import json

from channels.db import database_sync_to_async
from channels.generic.websocket import AsyncWebsocketConsumer
from django.core.exceptions import PermissionDenied

from apps.chat.models import Conversation, Message
from apps.chat.serializers import MessageSerializer
from apps.chat.services import assert_conversation_access, create_chat_message


@database_sync_to_async
def _check_access(conversation_id: str, user) -> bool:
    if not user or not getattr(user, "is_authenticated", False) or not user.is_adult_verified:
        return False
    conv = Conversation.objects.select_related("match").filter(id=conversation_id).first()
    if conv is None:
        return False
    try:
        assert_conversation_access(conv, user)
        return True
    except PermissionDenied:
        return False


@database_sync_to_async
def _persist_message(conversation_id: str, user, payload: dict) -> dict:
    conv = Conversation.objects.select_related("match").get(id=conversation_id)
    msg = create_chat_message(
        conversation=conv,
        sender=user,
        message_type=payload.get("message_type", Message.MessageType.TEXT),
        body=payload.get("body", ""),
        media_key=payload.get("media_key", ""),
        media_url=payload.get("media_url", ""),
        duration_seconds=payload.get("duration_seconds"),
    )
    return MessageSerializer(msg).data


class ChatConsumer(AsyncWebsocketConsumer):
    """Real-time 1:1 WebSocket consumer for messages and typing indicators."""

    async def connect(self):
        self.conversation_id = str(self.scope["url_route"]["kwargs"]["conversation_id"])
        self.room_group_name = f"chat_{self.conversation_id}"
        user = self.scope.get("user")

        allowed = await _check_access(self.conversation_id, user)
        if not allowed:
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
        event_type = data.get("type", "message")
        user = self.scope["user"]

        if event_type in {"typing.start", "typing.stop"}:
            await self.channel_layer.group_send(
                self.room_group_name,
                {
                    "type": "chat.typing",
                    "event": event_type,
                    "user_id": str(user.id),
                    "sender_channel": self.channel_name,
                },
            )
            return

        if event_type == "message":
            try:
                serialized = await _persist_message(self.conversation_id, user, data)
            except (PermissionDenied, ValueError) as exc:
                await self.send(text_data=json.dumps({"type": "error", "detail": str(exc)}))
                return

            if serialized["moderation_status"] == Message.ModerationStatus.APPROVED:
                await self.channel_layer.group_send(
                    self.room_group_name,
                    {"type": "chat.message", "message": serialized},
                )
            else:
                await self.send(text_data=json.dumps({"type": "message.queued", "message": serialized}))

    async def chat_message(self, event):
        await self.send(
            text_data=json.dumps({"type": "message", "message": event["message"]}, default=str)
        )

    async def chat_typing(self, event):
        if event.get("sender_channel") == self.channel_name:
            return
        await self.send(
            text_data=json.dumps(
                {"type": event["event"], "user_id": str(event["user_id"])}
            )
        )
