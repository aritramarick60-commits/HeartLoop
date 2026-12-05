from django.urls import path

from apps.profiles.views import (
    InterestListView,
    MyProfileView,
    ProfilePhotoCreateView,
    ProfilePhotoDeleteView,
    ProfilePhotoPresignView,
    PublicProfileDetailView,
)

app_name = "profiles"

urlpatterns = [
    path("interests/", InterestListView.as_view(), name="interest-list"),
    path("me/", MyProfileView.as_view(), name="my-profile"),
    path("photos/presign/", ProfilePhotoPresignView.as_view(), name="photo-presign"),
    path("photos/", ProfilePhotoCreateView.as_view(), name="photo-create"),
    path("photos/<uuid:photo_id>/", ProfilePhotoDeleteView.as_view(), name="photo-delete"),
    path("<uuid:user_id>/", PublicProfileDetailView.as_view(), name="public-profile"),
]
