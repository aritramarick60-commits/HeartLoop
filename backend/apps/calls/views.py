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
from apps.calls.ice import get_ice_servers
from apps.calls.models import CallSession
from apps.calls.serializers import (
    CallEndSerializer,
    CallInitiateSerializer,
    CallRespondSerializer,
    CallSessionSerializer,
)
from apps.calls.services import end_call, initiate_call, respond_to_call


def _broadcast_call_state(call: CallSession, event_name: str) -> None:
    channel_layer = get_channel_layer()
    if channel_layer is not None:
        async_to_sync(channel_layer.group_send)(
            f"call_{call.id}",
            {
                "type": "call.signal",
                "payload": {
                    "type": event_name,
                    "call": CallSessionSerializer(call).data,
                },
            },
        )


class IceServersView(APIView):
    permission_classes = [IsVerifiedAdult]

    def get(self, request):
        return Response({"ice_servers": get_ice_servers()}, status=status.HTTP_200_OK)


class CallListView(APIView):
    permission_classes = [IsVerifiedAdult]

    def get(self, request):
        calls = CallSession.objects.select_related(
            "caller__profile", "callee__profile"
        ).filter(Q(caller=request.user) | Q(callee=request.user))[:30]
        return Response(CallSessionSerializer(calls, many=True).data, status=status.HTTP_200_OK)


class CallDetailView(APIView):
    permission_classes = [IsVerifiedAdult]

    def get(self, request, call_id):
        call = get_object_or_404(
            CallSession.objects.select_related("caller__profile", "callee__profile"),
            id=call_id,
        )
        if not call.is_participant(request.user):
            return Response(
                {"detail": "Only call participants can view this call."},
                status=status.HTTP_403_FORBIDDEN,
            )
        return Response(CallSessionSerializer(call).data, status=status.HTTP_200_OK)


class CallInitiateView(APIView):
    permission_classes = [IsVerifiedAdult]

    def post(self, request):
        serializer = CallInitiateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        callee = get_object_or_404(User, id=serializer.validated_data["callee_user_id"])

        try:
            call = initiate_call(
                caller=request.user,
                callee=callee,
                call_type=serializer.validated_data["call_type"],
                caller_consent=serializer.validated_data["caller_consent"],
                request=request,
            )
        except PermissionDenied as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_403_FORBIDDEN)
        except ValueError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        return Response(CallSessionSerializer(call).data, status=status.HTTP_201_CREATED)


class CallRespondView(APIView):
    permission_classes = [IsVerifiedAdult]

    def post(self, request, call_id):
        call = get_object_or_404(CallSession.objects.select_related("caller", "callee"), id=call_id)
        serializer = CallRespondSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        try:
            call = respond_to_call(
                call=call,
                user=request.user,
                accept=serializer.validated_data["accept"],
                consent_given=serializer.validated_data["consent_given"],
                request=request,
            )
        except PermissionDenied as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_403_FORBIDDEN)
        except ValueError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        _broadcast_call_state(
            call, "call.accepted" if call.status == CallSession.Status.ACTIVE else "call.declined"
        )
        return Response(CallSessionSerializer(call).data, status=status.HTTP_200_OK)


class CallEndView(APIView):
    permission_classes = [IsVerifiedAdult]

    def post(self, request, call_id):
        call = get_object_or_404(CallSession, id=call_id)
        serializer = CallEndSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        try:
            call = end_call(
                call=call,
                user=request.user,
                reason=serializer.validated_data["reason"],
                request=request,
            )
        except PermissionDenied as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_403_FORBIDDEN)

        _broadcast_call_state(call, "call.ended")
        return Response(CallSessionSerializer(call).data, status=status.HTTP_200_OK)
