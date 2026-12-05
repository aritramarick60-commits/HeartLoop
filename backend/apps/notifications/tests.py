from datetime import date

import pytest
from rest_framework.test import APIClient

from apps.accounts.authentication import issue_tokens_for_user
from apps.accounts.models import User
from apps.discovery.services import record_swipe
from apps.profiles.models import Profile


@pytest.mark.django_db
def test_notifications_created_on_match_and_marked_read():
    u1 = User.objects.create_user(
        email="n1@example.com",
        password="StrongPass!2026",
        date_of_birth=date(1998, 1, 1),
        is_adult_verified=True,
    )
    u2 = User.objects.create_user(
        email="n2@example.com",
        password="StrongPass!2026",
        date_of_birth=date(1997, 2, 2),
        is_adult_verified=True,
    )
    Profile.objects.create(user=u1, display_name="Nia")
    Profile.objects.create(user=u2, display_name="Dev")

    record_swipe(actor=u1, target=u2, action="like")
    record_swipe(actor=u2, target=u1, action="like")

    client = APIClient()
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {issue_tokens_for_user(u1)['access']}")

    list_res = client.get("/api/v1/notifications/")
    assert list_res.status_code == 200
    items = list_res.json()
    assert len(items) == 1
    assert items[0]["kind"] == "match"
    assert items[0]["is_read"] is False

    read_res = client.post("/api/v1/notifications/read-all/")
    assert read_res.status_code == 200
    assert read_res.json()["marked_read"] == 1
