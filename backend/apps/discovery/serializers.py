from rest_framework import serializers

from apps.discovery.models import SwipeAction
from apps.profiles.serializers import PublicProfileSerializer


class SwipeInputSerializer(serializers.Serializer):
    target_user_id = serializers.UUIDField()
    action = serializers.ChoiceField(choices=SwipeAction.Action.choices)


class DiscoveryCardSerializer(serializers.Serializer):
    profile = PublicProfileSerializer()
    shared_interest_count = serializers.IntegerField()
    shared_interest_slugs = serializers.ListField(child=serializers.CharField())


class MatchSerializer(serializers.Serializer):
    id = serializers.UUIDField()
    matched_at = serializers.DateTimeField()
    partner = serializers.SerializerMethodField()

    def get_partner(self, obj):
        request_user = self.context["request"].user
        other = obj.other_user(request_user)
        profile = getattr(other, "profile", None)
        if profile is None:
            return {"user_id": str(other.id), "display_name": "Member"}
        return PublicProfileSerializer(profile).data
