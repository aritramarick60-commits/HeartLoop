from asgiref.sync import async_to_sync
from channels.layers import get_channel_layer
from django.core.exceptions import PermissionDenied
from django.db.models import Q
from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.models import User
from apps.accounts.permissions import IsVerifiedAdult
from apps.group_calls.models import GroupCallRoom
from apps.group_calls.serializers import (
    GroupCallCreateSerializer,
    GroupCallInviteSerializer,
    GroupCallJoinSerializer,
    GroupCallRoomSerializer,
)
from apps.group_calls.services import (
    create_group_call_room,
    decline_group_call,
    end_group_call,
    expire_overdue_rooms,
    invite_participant,
    join_group_call,
    leave_group_call,
)


def _room_queryset():
    return GroupCallRoom.objects.select_related("host__profile", "payment").prefetch_related(
        "participants__user__profile"
    )


def _broadcast_room_event(room_id, payload: dict) -> None:
    channel_layer = get_channel_layer()
    if channel_layer is not None:
        async_to_sync(channel_layer.group_send)(
            f"group_call_{room_id}",
            {
                "type": "group.call.event",
                "sender_channel": None,
                "target_user_id": None,
                "payload": payload,
            },
        )


class GroupCallListCreateView(APIView):
    """List rooms for the current user or create a new 30-min paid Group Connect room."""

    permission_classes = [IsVerifiedAdult]

    def get(self, request):
        expire_overdue_rooms()
        rooms = (
            _room_queryset()
            .filter(Q(host=request.user) | Q(participants__user=request.user))
            .distinct()[:50]
        )
        return Response(GroupCallRoomSerializer(rooms, many=True).data, status=status.HTTP_200_OK)

    def post(self, request):
        serializer = GroupCallCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            room = create_group_call_room(
                host=request.user,
                payment_id=serializer.validated_data["payment_id"],
                title=serializer.validated_data["title"],
                call_type=serializer.validated_data["call_type"],
                request=request,
            )
        except PermissionDenied as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_403_FORBIDDEN)
        except ValueError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        room = _room_queryset().get(id=room.id)
        return Response(GroupCallRoomSerializer(room).data, status=status.HTTP_201_CREATED)


class GroupCallDetailView(APIView):
    """Retrieve Group Connect room details and participants (auto-expires overdue rooms)."""

    permission_classes = [IsVerifiedAdult]

    def get(self, request, room_id):
        room = get_object_or_404(_room_queryset(), id=room_id)
        is_member = room.host_id == request.user.id or room.participants.filter(user=request.user).exists()
        if not is_member:
            return Response(
                {"detail": "Only room participants can view this Group Connect room."},
                status=status.HTTP_403_FORBIDDEN,
            )
        room.sync_expiry()
        return Response(GroupCallRoomSerializer(room).data, status=status.HTTP_200_OK)


class GroupCallInviteView(APIView):
    """Invite a mutually matched, non-blocked user to an active Group Connect room (host-only)."""

    permission_classes = [IsVerifiedAdult]

    def post(self, request, room_id):
        room = get_object_or_404(_room_queryset(), id=room_id)
        serializer = GroupCallInviteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        invitee = get_object_or_404(User, id=serializer.validated_data["user_id"])

        try:
            invite_participant(room=room, host=request.user, invitee=invitee, request=request)
        except PermissionDenied as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_403_FORBIDDEN)
        except ValueError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        room = _room_queryset().get(id=room.id)
        return Response(GroupCallRoomSerializer(room).data, status=status.HTTP_201_CREATED)


class GroupCallJoinView(APIView):
    """Join an active Group Connect room with explicit consent."""

    permission_classes = [IsVerifiedAdult]

    def post(self, request, room_id):
        room = get_object_or_404(_room_queryset(), id=room_id)
        serializer = GroupCallJoinSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        try:
            join_group_call(
                room=room,
                user=request.user,
                consent_given=serializer.validated_data["consent_given"],
                request=request,
            )
        except PermissionDenied as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_403_FORBIDDEN)
        except ValueError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        display_name = getattr(getattr(request.user, "profile", None), "display_name", "HeartLoop Member")
        _broadcast_room_event(
            room.id,
            {
                "type": "peer_joined",
                "user_id": str(request.user.id),
                "display_name": display_name,
            },
        )
        room = _room_queryset().get(id=room.id)
        return Response(GroupCallRoomSerializer(room).data, status=status.HTTP_200_OK)


class GroupCallDeclineView(APIView):
    """Decline a Group Connect room invitation."""

    permission_classes = [IsVerifiedAdult]

    def post(self, request, room_id):
        room = get_object_or_404(_room_queryset(), id=room_id)
        try:
            decline_group_call(room=room, user=request.user, request=request)
        except PermissionDenied as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_403_FORBIDDEN)
        except ValueError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        room = _room_queryset().get(id=room.id)
        return Response(GroupCallRoomSerializer(room).data, status=status.HTTP_200_OK)


class GroupCallLeaveView(APIView):
    """Leave a Group Connect room."""

    permission_classes = [IsVerifiedAdult]

    def post(self, request, room_id):
        room = get_object_or_404(_room_queryset(), id=room_id)
        try:
            leave_group_call(room=room, user=request.user, request=request)
        except PermissionDenied as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_403_FORBIDDEN)

        _broadcast_room_event(
            room.id,
            {
                "type": "peer_left",
                "user_id": str(request.user.id),
            },
        )
        room = _room_queryset().get(id=room.id)
        return Response(GroupCallRoomSerializer(room).data, status=status.HTTP_200_OK)


class GroupCallEndView(APIView):
    """End a Group Connect room (host-only)."""

    permission_classes = [IsVerifiedAdult]

    def post(self, request, room_id):
        room = get_object_or_404(_room_queryset(), id=room_id)
        try:
            end_group_call(room=room, user=request.user, request=request)
        except PermissionDenied as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_403_FORBIDDEN)

        _broadcast_room_event(
            room.id,
            {
                "type": "room_ended",
                "room_id": str(room.id),
                "reason": "ended_by_host",
            },
        )
        room = _room_queryset().get(id=room.id)
        return Response(GroupCallRoomSerializer(room).data, status=status.HTTP_200_OK)
