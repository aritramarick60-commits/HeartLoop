from datetime import date

import pytest
from django.core.management import call_command
from rest_framework.test import APIClient

from apps.accounts.authentication import issue_tokens_for_user
from apps.accounts.models import User
from apps.discovery.models import Match
from apps.profiles.models import Interest, Profile
from apps.profiles.serializers import ensure_default_interests


def make_verified_profile_user(
    email: str,
    *,
    display_name: str,
    gender: str = "woman",
    interested_in: list[str] | None = None,
    interests: list[str] | None = None,
    dob: date = date(1998, 5, 10),
) -> tuple[User, APIClient]:
    ensure_default_interests()
    user = User.objects.create_user(
        email=email,
        password="StrongPass!2026",
        date_of_birth=dob,
        is_adult_verified=True,
        age_verification_status=User.AgeVerificationStatus.VERIFIED,
    )
    profile = Profile.objects.create(
        user=user,
        display_name=display_name,
        gender=gender,
        interested_in=interested_in or ["everyone"],
        min_age_pref=18,
        max_age_pref=45,
    )
    if interests:
        profile.interests.set(Interest.objects.filter(slug__in=interests))
    tokens = issue_tokens_for_user(user)
    client = APIClient()
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {tokens['access']}")
    return user, client


@pytest.mark.django_db
def test_discovery_ranks_by_shared_interests():
    _, client_viewer = make_verified_profile_user(
        "viewer_disc@example.com",
        display_name="Viewer",
        gender="man",
        interested_in=["woman"],
        interests=["coffee", "music", "travel"],
    )
    make_verified_profile_user(
        "low_match@example.com",
        display_name="LowMatch",
        gender="woman",
        interests=["gaming"],
    )
    high_user, _ = make_verified_profile_user(
        "high_match@example.com",
        display_name="HighMatch",
        gender="woman",
        interests=["coffee", "music", "travel"],
    )

    res = client_viewer.get("/api/v1/discovery/feed/")
    assert res.status_code == 200
    cards = res.json()
    assert len(cards) == 2
    assert cards[0]["profile"]["user_id"] == str(high_user.id)
    assert cards[0]["shared_interest_count"] == 3


@pytest.mark.django_db
def test_mutual_match_only_no_self_match_no_duplicates():
    user_a, client_a = make_verified_profile_user("a@example.com", display_name="UserA")
    user_b, client_b = make_verified_profile_user("b@example.com", display_name="UserB")

    # Self-swipe blocked
    self_res = client_a.post(
        "/api/v1/discovery/swipe/",
        {"target_user_id": str(user_a.id), "action": "like"},
        format="json",
    )
    assert self_res.status_code == 400
    assert Match.objects.count() == 0

    # One-sided like does not create a match
    one_way = client_a.post(
        "/api/v1/discovery/swipe/",
        {"target_user_id": str(user_b.id), "action": "like"},
        format="json",
    )
    assert one_way.status_code == 200
    assert one_way.json()["matched"] is False
    assert Match.objects.count() == 0

    # Reciprocal like creates exactly 1 mutual match
    mutual = client_b.post(
        "/api/v1/discovery/swipe/",
        {"target_user_id": str(user_a.id), "action": "like"},
        format="json",
    )
    assert mutual.status_code == 200
    assert mutual.json()["matched"] is True
    assert Match.objects.count() == 1

    # Repeated like does not create duplicate matches
    repeat = client_b.post(
        "/api/v1/discovery/swipe/",
        {"target_user_id": str(user_a.id), "action": "like"},
        format="json",
    )
    assert repeat.status_code == 200
    assert Match.objects.count() == 1

    # Both users see the match, and unmatching removes it
    matches_res = client_a.get("/api/v1/discovery/matches/")
    assert matches_res.status_code == 200
    assert len(matches_res.json()) == 1
    match_id = matches_res.json()[0]["id"]

    unmatch_res = client_a.post(f"/api/v1/discovery/matches/{match_id}/unmatch/")
    assert unmatch_res.status_code == 200
    assert len(client_b.get("/api/v1/discovery/matches/").json()) == 0


@pytest.mark.django_db
def test_seed_test_profiles_command():
    call_command("seed_test_profiles")
    assert Profile.objects.count() == 5
