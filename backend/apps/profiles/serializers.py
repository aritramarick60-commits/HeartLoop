from rest_framework import serializers

from apps.profiles.models import Interest, Profile, ProfilePhoto
from apps.verification.services import calculate_age

DEFAULT_INTERESTS = [
    ("coffee", "Coffee & Cafes", "lifestyle"),
    ("music", "Live Music", "arts"),
    ("travel", "Weekend Travel", "travel"),
    ("books", "Reading & Books", "arts"),
    ("fitness", "Fitness & Running", "wellness"),
    ("cooking", "Cooking", "food"),
    ("cinema", "Indie Cinema", "arts"),
    ("photography", "Photography", "creative"),
    ("gaming", "Co-op Gaming", "tech"),
    ("yoga", "Yoga & Mindfulness", "wellness"),
    ("art", "Art & Museums", "arts"),
    ("pets", "Dogs & Pets", "lifestyle"),
]


def ensure_default_interests() -> None:
    """Populate default interests if the table is empty."""
    if not Interest.objects.exists():
        Interest.objects.bulk_create(
            [Interest(slug=slug, name=name, category=cat) for slug, name, cat in DEFAULT_INTERESTS]
        )


class InterestSerializer(serializers.ModelSerializer):
    class Meta:
        model = Interest
        fields = ("id", "slug", "name", "category")


class ProfilePhotoSerializer(serializers.ModelSerializer):
    class Meta:
        model = ProfilePhoto
        fields = ("id", "object_key", "url", "is_primary", "position", "moderation_status", "created_at")
        read_only_fields = ("id", "moderation_status", "created_at")


class ProfilePhotoCreateSerializer(serializers.Serializer):
    object_key = serializers.CharField(max_length=255)
    url = serializers.URLField(max_length=500)
    is_primary = serializers.BooleanField(default=False)


class PresignUploadSerializer(serializers.Serializer):
    filename = serializers.CharField(max_length=120)
    content_type = serializers.ChoiceField(
        choices=["image/jpeg", "image/png", "image/webp"]
    )


class ProfileSerializer(serializers.ModelSerializer):
    """Full profile serializer for the profile owner."""

    interests = InterestSerializer(many=True, read_only=True)
    interest_slugs = serializers.ListField(
        child=serializers.SlugField(),
        write_only=True,
        required=False,
    )
    photos = ProfilePhotoSerializer(many=True, read_only=True)
    age = serializers.SerializerMethodField()
    is_adult_verified = serializers.BooleanField(source="user.is_adult_verified", read_only=True)

    class Meta:
        model = Profile
        fields = (
            "id",
            "user_id",
            "display_name",
            "bio",
            "gender",
            "interested_in",
            "city",
            "age",
            "min_age_pref",
            "max_age_pref",
            "max_distance_km",
            "interests",
            "interest_slugs",
            "photos",
            "show_online_status",
            "is_online",
            "last_seen_at",
            "show_distance",
            "is_discoverable",
            "is_profile_verified",
            "is_adult_verified",
            "updated_at",
        )
        read_only_fields = ("id", "user_id", "is_profile_verified", "is_adult_verified", "updated_at")

    def get_age(self, obj) -> int | None:
        if obj.user.date_of_birth:
            return calculate_age(obj.user.date_of_birth)
        return None

    def validate(self, attrs):
        min_age = attrs.get("min_age_pref", getattr(self.instance, "min_age_pref", 18))
        max_age = attrs.get("max_age_pref", getattr(self.instance, "max_age_pref", 45))
        if min_age < 18:
            raise serializers.ValidationError({"min_age_pref": "Minimum age preference must be 18+."})
        if max_age < min_age:
            raise serializers.ValidationError({"max_age_pref": "Max age cannot be less than min age."})

        interested_in = attrs.get("interested_in")
        if interested_in is not None:
            valid = {"woman", "man", "non_binary", "other", "everyone"}
            if not isinstance(interested_in, list) or any(g not in valid for g in interested_in):
                raise serializers.ValidationError({"interested_in": "Invalid gender preference value."})
        return attrs

    def create(self, validated_data):
        slugs = validated_data.pop("interest_slugs", None)
        profile = Profile.objects.create(**validated_data)
        if slugs is not None:
            ensure_default_interests()
            profile.interests.set(Interest.objects.filter(slug__in=slugs))
        return profile

    def update(self, instance, validated_data):
        slugs = validated_data.pop("interest_slugs", None)
        for attr, value in validated_data.items():
            setattr(instance, attr, value)
        instance.save()
        if slugs is not None:
            ensure_default_interests()
            instance.interests.set(Interest.objects.filter(slug__in=slugs))
        return instance


class PublicProfileSerializer(serializers.ModelSerializer):
    """Public card serializer that hides online status when the user disables it."""

    user_id = serializers.UUIDField(source="user.id", read_only=True)
    age = serializers.SerializerMethodField()
    interests = InterestSerializer(many=True, read_only=True)
    photos = serializers.SerializerMethodField()
    online_status = serializers.SerializerMethodField()
    is_adult_verified = serializers.BooleanField(source="user.is_adult_verified", read_only=True)

    class Meta:
        model = Profile
        fields = (
            "id",
            "user_id",
            "display_name",
            "bio",
            "gender",
            "city",
            "age",
            "interests",
            "photos",
            "online_status",
            "is_profile_verified",
            "is_adult_verified",
        )

    def get_age(self, obj) -> int | None:
        return calculate_age(obj.user.date_of_birth) if obj.user.date_of_birth else None

    def get_photos(self, obj):
        approved = obj.photos.filter(moderation_status=ProfilePhoto.ModerationStatus.APPROVED)
        return ProfilePhotoSerializer(approved, many=True).data

    def get_online_status(self, obj) -> str:
        if not obj.show_online_status:
            return "hidden"
        return "online" if obj.is_online else "offline"
