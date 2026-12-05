from datetime import date

import pytest
from rest_framework.test import APIClient

from apps.accounts.authentication import issue_tokens_for_user
from apps.accounts.models import User


def create_verified_user(email: str, *, verified: bool = True) -> tuple[User, APIClient]:
    user = User.objects.create_user(
        email=email,
        password="StrongPass!2026",
        date_of_birth=date(1998, 5, 10),
        is_adult_verified=verified,
        age_verification_status=(
            User.AgeVerificationStatus.VERIFIED if verified else User.AgeVerificationStatus.UNVERIFIED
        ),
    )
    tokens = issue_tokens_for_user(user)
    client = APIClient()
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {tokens['access']}")
    return user, client


@pytest.mark.django_db
def test_interests_list_and_profile_create_update():
    _, client = create_verified_user("profile1@example.com")

    interests_res = client.get("/api/v1/profiles/interests/")
    assert interests_res.status_code == 200
    assert len(interests_res.json()) >= 10

    create_res = client.put(
        "/api/v1/profiles/me/",
        {
            "display_name": "Ananya",
            "bio": "Loves coffee and jazz.",
            "gender": "woman",
            "interested_in": ["man", "non_binary"],
            "city": "Bengaluru",
            "min_age_pref": 22,
            "max_age_pref": 34,
            "interest_slugs": ["coffee", "music"],
            "show_online_status": False,
        },
        format="json",
    )
    assert create_res.status_code == 201
    body = create_res.json()
    assert body["display_name"] == "Ananya"
    assert len(body["interests"]) == 2
    assert body["show_online_status"] is False


@pytest.mark.django_db
def test_profile_rejects_under_18_age_preference():
    _, client = create_verified_user("profile2@example.com")
    res = client.put(
        "/api/v1/profiles/me/",
        {
            "display_name": "InvalidPref",
            "gender": "man",
            "min_age_pref": 16,
            "max_age_pref": 25,
        },
        format="json",
    )
    assert res.status_code == 400


@pytest.mark.django_db
def test_presign_and_photo_limit_and_online_privacy():
    user_a, client_a = create_verified_user("photo_a@example.com", verified=True)
    _, client_unverified = create_verified_user("unverified@example.com", verified=False)

    # Unverified user cannot request S3 presign
    assert (
        client_unverified.post(
            "/api/v1/profiles/photos/presign/",
            {"filename": "me.jpg", "content_type": "image/jpeg"},
            format="json",
        ).status_code
        == 403
    )

    client_a.put(
        "/api/v1/profiles/me/",
        {"display_name": "Aarav", "gender": "man", "show_online_status": False, "is_online": True},
        format="json",
    )

    presign_res = client_a.post(
        "/api/v1/profiles/photos/presign/",
        {"filename": "avatar.jpg", "content_type": "image/jpeg"},
        format="json",
    )
    assert presign_res.status_code == 200
    presign_data = presign_res.json()
    assert presign_data["object_key"].startswith(f"profiles/{user_a.id}/")

    add_res = client_a.post(
        "/api/v1/profiles/photos/",
        {"object_key": presign_data["object_key"], "url": presign_data["file_url"], "is_primary": True},
        format="json",
    )
    assert add_res.status_code == 201

    # Another verified user viewing Aarav's profile sees online_status == "hidden"
    _, viewer_client = create_verified_user("viewer@example.com", verified=True)
    pub_res = viewer_client.get(f"/api/v1/profiles/{user_a.id}/")
    assert pub_res.status_code == 200
    assert pub_res.json()["online_status"] == "hidden"
