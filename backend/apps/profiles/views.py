from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.permissions import IsVerifiedAdult
from apps.audit.services import log_audit_event
from apps.profiles.models import Interest, Profile, ProfilePhoto
from apps.profiles.serializers import (
    InterestSerializer,
    PresignUploadSerializer,
    ProfilePhotoCreateSerializer,
    ProfilePhotoSerializer,
    ProfileSerializer,
    PublicProfileSerializer,
    ensure_default_interests,
)
from apps.profiles.storage import generate_presigned_upload


class InterestListView(APIView):
    """List curated interests for onboarding and discovery filters."""

    permission_classes = [AllowAny]

    def get(self, request):
        ensure_default_interests()
        interests = Interest.objects.all()
        return Response(InterestSerializer(interests, many=True).data, status=status.HTTP_200_OK)


class MyProfileView(APIView):
    """Read, create, or update the authenticated user's dating profile."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        profile = Profile.objects.filter(user=request.user).prefetch_related("interests", "photos").first()
        if profile is None:
            return Response(
                {"detail": "Profile not created yet. Send PUT or PATCH to create one."},
                status=status.HTTP_404_NOT_FOUND,
            )
        return Response(ProfileSerializer(profile).data, status=status.HTTP_200_OK)

    def put(self, request):
        return self._save_profile(request, partial=False)

    def patch(self, request):
        return self._save_profile(request, partial=True)

    def _save_profile(self, request, *, partial: bool):
        profile = Profile.objects.filter(user=request.user).first()
        if profile is None:
            serializer = ProfileSerializer(data=request.data)
            serializer.is_valid(raise_exception=True)
            profile = serializer.save(user=request.user)
            status_code = status.HTTP_201_CREATED
        else:
            serializer = ProfileSerializer(profile, data=request.data, partial=partial)
            serializer.is_valid(raise_exception=True)
            profile = serializer.save()
            status_code = status.HTTP_200_OK

        log_audit_event(
            action="profile.updated",
            actor=request.user,
            target_type="Profile",
            target_id=profile.id,
            request=request,
        )
        return Response(ProfileSerializer(profile).data, status=status_code)


class ProfilePhotoPresignView(APIView):
    """Issue an S3-compatible presigned URL for profile photo uploads."""

    permission_classes = [IsVerifiedAdult]

    def post(self, request):
        serializer = PresignUploadSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = generate_presigned_upload(
            user_id=str(request.user.id),
            folder="profiles",
            filename=serializer.validated_data["filename"],
            content_type=serializer.validated_data["content_type"],
        )
        return Response(data, status=status.HTTP_200_OK)


class ProfilePhotoCreateView(APIView):
    """Register an uploaded photo on the user's profile (max 6 photos)."""

    permission_classes = [IsVerifiedAdult]

    def post(self, request):
        profile = get_object_or_404(Profile, user=request.user)
        if profile.photos.count() >= 6:
            return Response(
                {"detail": "Maximum of 6 profile photos allowed."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        serializer = ProfilePhotoCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        if data["is_primary"]:
            profile.photos.update(is_primary=False)

        photo = ProfilePhoto.objects.create(
            profile=profile,
            object_key=data["object_key"],
            url=data["url"],
            is_primary=data["is_primary"] or not profile.photos.exists(),
            position=profile.photos.count(),
        )
        return Response(ProfilePhotoSerializer(photo).data, status=status.HTTP_201_CREATED)


class ProfilePhotoDeleteView(APIView):
    """Remove one of the user's own profile photos."""

    permission_classes = [IsVerifiedAdult]

    def delete(self, request, photo_id):
        photo = get_object_or_404(ProfilePhoto, id=photo_id, profile__user=request.user)
        photo.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class PublicProfileDetailView(APIView):
    """View another verified adult's profile (requires 18+ verified viewer)."""

    permission_classes = [IsVerifiedAdult]

    def get(self, request, user_id):
        profile = get_object_or_404(
            Profile.objects.select_related("user").prefetch_related("interests", "photos"),
            user__id=user_id,
            user__is_active=True,
            user__deleted_at__isnull=True,
            user__is_adult_verified=True,
            is_discoverable=True,
        )
        return Response(PublicProfileSerializer(profile).data, status=status.HTTP_200_OK)
