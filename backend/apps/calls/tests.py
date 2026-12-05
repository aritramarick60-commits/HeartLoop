from datetime import date

import pytest
from channels.testing import WebsocketCommunicator
from rest_framework.test import APIClient

from apps.accounts.authentication import issue_tokens_for_user
from apps.accounts.models import User
from apps.discovery.services import record_swipe
from apps.moderation.models import UserBlock
from apps.profiles.models import Profile
from config.asgi import application


def make_call_user(email: str, name: str) -> tuple[User, APIClient, str]:
    user = User.objects.create_user(
        email=email,
        password="StrongPass!2026",
        date_of_birth=date(1998, 5, 10),
        is_adult_verified=True,
        age_verification_status=User.AgeVerificationStatus.VERIFIED,
    )
    Profile.objects.create(user=user, display_name=name, gender="woman", interested_in=["everyone"])
    tokens = issue_tokens_for_user(user)
    client = APIClient()
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {tokens['access']}")
    return user, client, tokens["access"]


@pytest.mark.django_db
def test_calls_require_match_and_block_prevents_calling():
    user_a, client_a, _ = make_call_user("calla@example.com", "Aria")
    user_b, client_b, _ = make_call_user("callb@example.com", "Ben")

    # Unmatched cannot call
    unmatched = client_a.post(
        "/api/v1/calls/initiate/",
        {"callee_user_id": str(user_b.id), "call_type": "voice", "caller_consent": True},
        format="json",
    )
    assert unmatched.status_code == 403

    # Match, then block -> still blocked from calling
    record_swipe(actor=user_a, target=user_b, action="like")
    record_swipe(actor=user_b, target=user_a, action="like")
    UserBlock.objects.create(blocker=user_b, blocked=user_a)

    blocked = client_a.post(
        "/api/v1/calls/initiate/",
        {"callee_user_id": str(user_b.id), "call_type": "video", "caller_consent": True},
        format="json",
    )
    assert blocked.status_code == 403


@pytest.mark.django_db
def test_call_lifecycle_consent_and_no_recording():
    user_a, client_a, _ = make_call_user("ca@example.com", "Aria")
    user_b, client_b, _ = make_call_user("cb@example.com", "Ben")
    record_swipe(actor=user_a, target=user_b, action="like")
    record_swipe(actor=user_b, target=user_a, action="like")

    # Initiating without consent fails
    no_consent = client_a.post(
        "/api/v1/calls/initiate/",
        {"callee_user_id": str(user_b.id), "call_type": "video", "caller_consent": False},
        format="json",
    )
    assert no_consent.status_code == 400

    init_res = client_a.post(
        "/api/v1/calls/initiate/",
        {"callee_user_id": str(user_b.id), "call_type": "video", "caller_consent": True},
        format="json",
    )
    assert init_res.status_code == 201
    call = init_res.json()
    assert call["status"] == "ringing"
    assert call["recording_allowed"] is False

    # Accepting without consent fails
    bad_accept = client_b.post(
        f"/api/v1/calls/{call['id']}/respond/",
        {"accept": True, "consent_given": False},
        format="json",
    )
    assert bad_accept.status_code == 400

    # Accepting with consent activates call
    ok_accept = client_b.post(
        f"/api/v1/calls/{call['id']}/respond/",
        {"accept": True, "consent_given": True},
        format="json",
    )
    assert ok_accept.status_code == 200
    assert ok_accept.json()["status"] == "active"
    assert ok_accept.json()["callee_consent"] is True

    # End call
    end_res = client_a.post(f"/api/v1/calls/{call['id']}/end/", {"reason": "hangup"}, format="json")
    assert end_res.status_code == 200
    assert end_res.json()["status"] == "ended"


@pytest.mark.asyncio
@pytest.mark.django_db(transaction=True)
async def test_webrtc_signaling_requires_participant_and_mutual_consent():
    from asgiref.sync import sync_to_async

    user_a, client_a, token_a = await sync_to_async(make_call_user)("wca@example.com", "Aria")
    user_b, client_b, token_b = await sync_to_async(make_call_user)("wcb@example.com", "Ben")
    _, _, token_other = await sync_to_async(make_call_user)("wco@example.com", "Other")

    await sync_to_async(record_swipe)(actor=user_a, target=user_b, action="like")
    await sync_to_async(record_swipe)(actor=user_b, target=user_a, action="like")

    init_res = await sync_to_async(client_a.post)(
        "/api/v1/calls/initiate/",
        {"callee_user_id": str(user_b.id), "call_type": "voice", "caller_consent": True},
        format="json",
    )
    call_id = init_res.json()["id"]

    # Non-participant rejected
    bad_comm = WebsocketCommunicator(application, f"/ws/calls/{call_id}/?token={token_other}")
    assert (await bad_comm.connect())[0] is False

    comm_a = WebsocketCommunicator(application, f"/ws/calls/{call_id}/?token={token_a}")
    comm_b = WebsocketCommunicator(application, f"/ws/calls/{call_id}/?token={token_b}")
    assert (await comm_a.connect())[0] is True
    assert (await comm_b.connect())[0] is True

    # Offer before callee consent is blocked
    await comm_a.send_json_to({"type": "webrtc.offer", "data": {"sdp": "fake-sdp"}})
    err_evt = await comm_a.receive_json_from()
    assert err_evt["type"] == "error"

    # Callee accepts with consent -> REST notifies WS, then WebRTC offer/answer flow works
    await sync_to_async(client_b.post)(
        f"/api/v1/calls/{call_id}/respond/",
        {"accept": True, "consent_given": True},
        format="json",
    )
    accepted_a = await comm_a.receive_json_from()
    accepted_b = await comm_b.receive_json_from()
    assert accepted_a["type"] == "call.accepted"
    assert accepted_b["type"] == "call.accepted"

    await comm_a.send_json_to({"type": "webrtc.offer", "data": {"sdp": "offer-sdp"}})
    offer_on_b = await comm_b.receive_json_from()
    assert offer_on_b["type"] == "webrtc.offer"
    assert offer_on_b["data"]["sdp"] == "offer-sdp"

    await comm_a.disconnect()
    await comm_b.disconnect()
