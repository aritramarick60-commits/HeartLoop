from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.models import User
from apps.accounts.permissions import IsVerifiedAdult
from apps.discovery.serializers import DiscoveryCardSerializer, MatchSerializer, SwipeInputSerializer
from apps.discovery.services import get_discovery_feed, list_active_matches, record_swipe, unmatch_users


class DiscoveryFeedView(APIView):
    """Browse interest-ranked 18+ verified profiles."""

    permission_classes = [IsVerifiedAdult]

    def get(self, request):
        cards = get_discovery_feed(request.user)
        return Response(DiscoveryCardSerializer(cards, many=True).data, status=status.HTTP_200_OK)


class SwipeView(APIView):
    """Record a Like or Pass and immediately detect mutual matches."""

    permission_classes = [IsVerifiedAdult]

    def post(self, request):
        serializer = SwipeInputSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        target = get_object_or_404(User, id=serializer.validated_data["target_user_id"])

        try:
            result = record_swipe(
                actor=request.user,
                target=target,
                action=serializer.validated_data["action"],
                request=request,
            )
        except ValueError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        payload = {
            "action": result["swipe"].action,
            "matched": result["matched"],
            "match": (
                MatchSerializer(result["match"], context={"request": request}).data
                if result["match"]
                else None
            ),
        }
        return Response(payload, status=status.HTTP_200_OK)


class MatchListView(APIView):
    """List current user's active mutual matches."""

    permission_classes = [IsVerifiedAdult]

    def get(self, request):
        matches = list_active_matches(request.user)
        return Response(
            MatchSerializer(matches, many=True, context={"request": request}).data,
            status=status.HTTP_200_OK,
        )


class UnmatchView(APIView):
    """End an existing mutual match."""

    permission_classes = [IsVerifiedAdult]

    def post(self, request, match_id):
        try:
            unmatch_users(actor=request.user, match_id=match_id, request=request)
        except LookupError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_404_NOT_FOUND)
        return Response({"detail": "Unmatched successfully."}, status=status.HTTP_200_OK)
