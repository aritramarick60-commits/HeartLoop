from asgiref.sync import async_to_sync
from channels.layers import get_channel_layer
from django.core.exceptions import PermissionDenied
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.permissions import IsVerifiedAdult
from apps.chat.models import Conversation, Message
from apps.chat.serializers import (
    ChatMediaPresignSerializer,
    ConversationSerializer,
    MessageCreateSerializer,
    MessageSerializer,
    OnlineStatusUpdateSerializer,
)
from apps.chat.services import assert_conversation_access, create_chat_message
from apps.discovery.services import list_active_matches
from apps.moderation.models import is_blocked_between
from apps.profiles.models import Profile
from apps.profiles.storage import generate_presigned_upload


class ConversationListView(APIView):
    """List active 1:1 conversations for the current user's mutual matches."""

    permission_classes = [IsVerifiedAdult]

    def get(self, request):
        matches = list_active_matches(request.user)
        conversations = []
        for match in matches:
            other = match.other_user(request.user)
            if is_blocked_between(request.user, other):
                continue
            conv, _ = Conversation.objects.get_or_create(match=match)
            conversations.append(conv)

        conversations.sort(key=lambda c: c.updated_at, reverse=True)
        return Response(
            ConversationSerializer(conversations, many=True, context={"request": request}).data,
            status=status.HTTP_200_OK,
        )


class ConversationMessagesView(APIView):
    """Fetch history or send a 1:1 message (participants only, blocked users rejected)."""

    permission_classes = [IsVerifiedAdult]

    def get(self, request, conversation_id):
        conv = get_object_or_404(Conversation.objects.select_related("match"), id=conversation_id)
        try:
            assert_conversation_access(conv, request.user)
        except PermissionDenied as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_403_FORBIDDEN)

        # Mark incoming approved messages as read
        conv.messages.exclude(sender=request.user).filter(read_at__isnull=True).update(
            read_at=timezone.now()
        )
        messages = conv.messages.exclude(moderation_status=Message.ModerationStatus.REJECTED)
        return Response(MessageSerializer(messages, many=True).data, status=status.HTTP_200_OK)

    def post(self, request, conversation_id):
        conv = get_object_or_404(Conversation.objects.select_related("match"), id=conversation_id)
        serializer = MessageCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        try:
            msg = create_chat_message(
                conversation=conv,
                sender=request.user,
                message_type=data["message_type"],
                body=data.get("body", ""),
                media_key=data.get("media_key", ""),
                media_url=data.get("media_url", ""),
                duration_seconds=data.get("duration_seconds"),
            )
        except PermissionDenied as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_403_FORBIDDEN)
        except ValueError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        serialized = MessageSerializer(msg).data
        if msg.moderation_status == Message.ModerationStatus.APPROVED:
            channel_layer = get_channel_layer()
            if channel_layer is not None:
                async_to_sync(channel_layer.group_send)(
                    f"chat_{conv.id}",
                    {"type": "chat.message", "message": serialized},
                )

        return Response(serialized, status=status.HTTP_201_CREATED)


class ChatMediaPresignView(APIView):
    """Issue S3-compatible presigned URL for chat voice notes or moderated images."""

    permission_classes = [IsVerifiedAdult]

    def post(self, request):
        serializer = ChatMediaPresignSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = generate_presigned_upload(
            user_id=str(request.user.id),
            folder="chat_media",
            filename=serializer.validated_data["filename"],
            content_type=serializer.validated_data["content_type"],
        )
        return Response(data, status=status.HTTP_200_OK)


class OnlineStatusUpdateView(APIView):
    """Allow users to toggle online visibility and update online presence."""

    permission_classes = [IsVerifiedAdult]

    def post(self, request):
        profile = get_object_or_404(Profile, user=request.user)
        serializer = OnlineStatusUpdateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        if "show_online_status" in data:
            profile.show_online_status = data["show_online_status"]
        if "is_online" in data:
            profile.is_online = data["is_online"]
        profile.last_seen_at = timezone.now()
        profile.save(update_fields=["show_online_status", "is_online", "last_seen_at"])

        return Response(
            {
                "show_online_status": profile.show_online_status,
                "is_online": profile.is_online,
            },
            status=status.HTTP_200_OK,
        )
