import json

from channels.db import database_sync_to_async
from channels.generic.websocket import AsyncWebsocketConsumer

from apps.group_calls.models import GroupCallParticipant, GroupCallRoom
from apps.moderation.models import is_blocked_between


@database_sync_to_async
def _authorize_ws_participant(room_id: str, user) -> dict | None:
    """Verify user is a joined, consented participant of an active, non-expired room."""
    if not user or not getattr(user, "is_authenticated", False) or not user.is_adult_verified:
        return None
    if not user.is_active or user.deleted_at is not None:
        return None

    room = GroupCallRoom.objects.select_related("host").filter(id=room_id).first()
    if room is None:
        return None

    room.sync_expiry()
    if room.status != GroupCallRoom.Status.ACTIVE:
        return None

    if is_blocked_between(room.host, user):
        return None

    participant = (
        GroupCallParticipant.objects.select_related("user__profile")
        .filter(
            room=room,
            user=user,
            status=GroupCallParticipant.Status.JOINED,
            consent_given=True,
        )
        .first()
    )
    if participant is None:
        return None

    profile = getattr(participant.user, "profile", None)
    display_name = profile.display_name if profile else "HeartLoop Member"
    return {
        "user_id": str(user.id),
        "display_name": display_name,
        "remaining_seconds": room.remaining_seconds(),
        "expires_at": room.expires_at.isoformat(),
    }


@database_sync_to_async
def _get_room_timer_state(room_id: str) -> dict | None:
    room = GroupCallRoom.objects.filter(id=room_id).first()
    if room is None:
        return None
    room.sync_expiry()
    return {
        "active": room.status == GroupCallRoom.Status.ACTIVE,
        "status": room.status,
        "remaining_seconds": room.remaining_seconds(),
        "expires_at": room.expires_at.isoformat(),
    }


class GroupCallSignalingConsumer(AsyncWebsocketConsumer):
    """Mesh WebRTC signaling relay for consented, paid 30-min Group Connect rooms."""

    MESH_SIGNALS = {"offer", "answer", "ice_candidate"}

    async def connect(self):
        self.room_id = str(self.scope["url_route"]["kwargs"]["room_id"])
        self.room_group_name = f"group_call_{self.room_id}"
        user = self.scope.get("user")

        auth_info = await _authorize_ws_participant(self.room_id, user)
        if auth_info is None:
            await self.close(code=4403)
            return

        self.user_id = auth_info["user_id"]
        self.display_name = auth_info["display_name"]

        await self.channel_layer.group_add(self.room_group_name, self.channel_name)
        await self.accept()

        await self.send(
            text_data=json.dumps(
                {
                    "type": "timer_sync",
                    "room_id": self.room_id,
                    "remaining_seconds": auth_info["remaining_seconds"],
                    "expires_at": auth_info["expires_at"],
                }
            )
        )
        await self.channel_layer.group_send(
            self.room_group_name,
            {
                "type": "group.call.event",
                "sender_channel": self.channel_name,
                "target_user_id": None,
                "payload": {
                    "type": "peer_joined",
                    "user_id": self.user_id,
                    "display_name": self.display_name,
                },
            },
        )

    async def disconnect(self, close_code):
        if hasattr(self, "user_id"):
            await self.channel_layer.group_send(
                self.room_group_name,
                {
                    "type": "group.call.event",
                    "sender_channel": self.channel_name,
                    "target_user_id": None,
                    "payload": {
                        "type": "peer_left",
                        "user_id": self.user_id,
                    },
                },
            )
            await self.channel_layer.group_discard(self.room_group_name, self.channel_name)

    async def receive(self, text_data=None, bytes_data=None):
        if not text_data:
            return
        try:
            data = json.loads(text_data)
        except json.JSONDecodeError:
            await self.send(text_data=json.dumps({"type": "error", "detail": "Invalid JSON."}))
            return

        timer_state = await _get_room_timer_state(self.room_id)
        if not timer_state or not timer_state["active"]:
            await self.channel_layer.group_send(
                self.room_group_name,
                {
                    "type": "group.call.event",
                    "sender_channel": None,
                    "target_user_id": None,
                    "payload": {
                        "type": "room_ended",
                        "room_id": self.room_id,
                        "reason": timer_state["status"] if timer_state else "ended",
                    },
                },
            )
            await self.close(code=4400)
            return

        msg_type = data.get("type")
        if msg_type == "timer_sync":
            await self.send(
                text_data=json.dumps(
                    {
                        "type": "timer_sync",
                        "room_id": self.room_id,
                        "remaining_seconds": timer_state["remaining_seconds"],
                        "expires_at": timer_state["expires_at"],
                    }
                )
            )
            return

        if msg_type in self.MESH_SIGNALS:
            target_user_id = data.get("target_user_id")
            if not target_user_id:
                await self.send(
                    text_data=json.dumps(
                        {"type": "error", "detail": "target_user_id is required for signaling."}
                    )
                )
                return

            await self.channel_layer.group_send(
                self.room_group_name,
                {
                    "type": "group.call.event",
                    "sender_channel": self.channel_name,
                    "target_user_id": str(target_user_id),
                    "payload": {
                        "type": msg_type,
                        "from_user_id": self.user_id,
                        "target_user_id": str(target_user_id),
                        "payload": data.get("payload"),
                    },
                },
            )
            return

        await self.send(
            text_data=json.dumps({"type": "error", "detail": "Unsupported signal type."})
        )

    async def group_call_event(self, event):
        if event.get("sender_channel") == self.channel_name:
            return
        target_user_id = event.get("target_user_id")
        if target_user_id is not None and str(target_user_id) != getattr(self, "user_id", None):
            return
        await self.send(text_data=json.dumps(event["payload"], default=str))
