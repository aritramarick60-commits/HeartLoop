import uuid

from django.conf import settings
from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models


class Interest(models.Model):
    """Curated interest tags used for interest-based discovery ranking."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    slug = models.SlugField(max_length=50, unique=True)
    name = models.CharField(max_length=50)
    category = models.CharField(max_length=40, default="lifestyle")

    class Meta:
        ordering = ["name"]

    def __str__(self) -> str:
        return self.name


class Profile(models.Model):
    """Dating profile, discovery preferences, and privacy controls for an 18+ user."""

    class Gender(models.TextChoices):
        WOMAN = "woman", "Woman"
        MAN = "man", "Man"
        NON_BINARY = "non_binary", "Non-binary"
        OTHER = "other", "Other"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="profile",
    )
    display_name = models.CharField(max_length=60)
    bio = models.TextField(max_length=500, blank=True)
    gender = models.CharField(max_length=20, choices=Gender.choices, default=Gender.OTHER)
    interested_in = models.JSONField(default=list, blank=True)
    city = models.CharField(max_length=80, blank=True)

    # Discovery preferences (18+ minimum strictly enforced)
    min_age_pref = models.PositiveSmallIntegerField(
        default=18,
        validators=[MinValueValidator(18), MaxValueValidator(99)],
    )
    max_age_pref = models.PositiveSmallIntegerField(
        default=45,
        validators=[MinValueValidator(18), MaxValueValidator(99)],
    )
    max_distance_km = models.PositiveSmallIntegerField(
        default=50,
        validators=[MinValueValidator(1), MaxValueValidator(500)],
    )
    interests = models.ManyToManyField(Interest, related_name="profiles", blank=True)

    # Privacy & online status controls
    show_online_status = models.BooleanField(default=True)
    is_online = models.BooleanField(default=False)
    last_seen_at = models.DateTimeField(null=True, blank=True)
    show_distance = models.BooleanField(default=True)
    is_discoverable = models.BooleanField(default=True)
    is_profile_verified = models.BooleanField(default=False)

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-updated_at"]

    def __str__(self) -> str:
        return f"{self.display_name} ({self.user.email})"


class ProfilePhoto(models.Model):
    """Profile photo stored in S3-compatible object storage."""

    class ModerationStatus(models.TextChoices):
        PENDING = "pending", "Pending"
        APPROVED = "approved", "Approved"
        REJECTED = "rejected", "Rejected"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    profile = models.ForeignKey(Profile, on_delete=models.CASCADE, related_name="photos")
    object_key = models.CharField(max_length=255)
    url = models.URLField(max_length=500)
    is_primary = models.BooleanField(default=False)
    position = models.PositiveSmallIntegerField(default=0)
    moderation_status = models.CharField(
        max_length=20,
        choices=ModerationStatus.choices,
        default=ModerationStatus.APPROVED,
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["position", "created_at"]

    def __str__(self) -> str:
        return f"Photo({self.profile.display_name}, pos={self.position})"
