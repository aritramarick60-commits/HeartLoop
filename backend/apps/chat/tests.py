from datetime import date

import pytest
from channels.testing import WebsocketCommunicator
from rest_framework.test import APIClient

from apps.accounts.authentication import issue_tokens_for_user
from apps.accounts.models import User
from apps.chat.models import Conversation
from apps.discovery.services import record_swipe
from apps.profiles.models import Profile
from config.asgi import application


def make_user_client(email: str, display_name: str) -> tuple[User, APIClient, str]:
    user = User.objects.create_user(
        email=email,
        password="StrongPass!2026",
        date_of_birth=date(1998, 5, 10),
        is_adult_verified=True,
        age_verification_status=User.AgeVerificationStatus.VERIFIED,
    )
    Profile.objects.create(user=user, display_name=display_name, gender="woman", interested_in=["everyone"])
    tokens = issue_tokens_for_user(user)
    client = APIClient()
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {tokens['access']}")
    return user, client, tokens["access"]


def create_matched_conversation(user_a: User, user_b: User) -> Conversation:
    record_swipe(actor=user_a, target=user_b, action="like")
    res = record_swipe(actor=user_b, target=user_a, action="like")
    conv, _ = Conversation.objects.get_or_create(match=res["match"])
    return conv


@pytest.mark.django_db
def test_only_participants_can_access_conversation():
    user_a, client_a, _ = make_user_client("chata@example.com", "Alice")
    user_b, client_b, _ = make_user_client("chatb@example.com", "Bob")
    _, client_intruder, _ = make_user_client("intruder@example.com", "Eve")

    conv = create_matched_conversation(user_a, user_b)

    # Intruder cannot read or send messages
    assert client_intruder.get(f"/api/v1/chat/conversations/{conv.id}/messages/").status_code == 403
    assert (
        client_intruder.post(
            f"/api/v1/chat/conversations/{conv.id}/messages/",
            {"message_type": "text", "body": "sneaky"},
            format="json",
        ).status_code
        == 403
    )

    # Participants can chat (text + voice note)
    send_res = client_a.post(
        f"/api/v1/chat/conversations/{conv.id}/messages/",
        {"message_type": "text", "body": "Hey Bob!"},
        format="json",
    )
    assert send_res.status_code == 201

    voice_res = client_b.post(
        f"/api/v1/chat/conversations/{conv.id}/messages/",
        {
            "message_type": "voice_note",
            "media_key": "chat_media/voice.webm",
            "media_url": "https://media.heartloop.local/voice.webm",
            "duration_seconds": 8,
        },
        format="json",
    )
    assert voice_res.status_code == 201

    history = client_b.get(f"/api/v1/chat/conversations/{conv.id}/messages/").json()
    assert len(history) == 2


@pytest.mark.django_db
def test_chat_image_moderation_and_block_prevents_messaging():
    user_a, client_a, _ = make_user_client("moda@example.com", "Alice")
    user_b, client_b, _ = make_user_client("modb@example.com", "Bob")
    conv = create_matched_conversation(user_a, user_b)

    # Unsafe image rejected
    unsafe_res = client_a.post(
        f"/api/v1/chat/conversations/{conv.id}/messages/",
        {
            "message_type": "image",
            "media_key": "chat_media/nsfw_test.jpg",
            "media_url": "https://media.heartloop.local/nsfw_test.jpg",
        },
        format="json",
    )
    assert unsafe_res.status_code == 400

    # Safe image approved
    safe_res = client_a.post(
        f"/api/v1/chat/conversations/{conv.id}/messages/",
        {
            "message_type": "image",
            "media_key": "chat_media/coffee.jpg",
            "media_url": "https://media.heartloop.local/coffee.jpg",
        },
        format="json",
    )
    assert safe_res.status_code == 201
    assert safe_res.json()["moderation_status"] == "approved"

    # Blocking user A stops messaging immediately
    block_res = client_b.post(
        "/api/v1/safety/blocks/",
        {"target_user_id": str(user_a.id)},
        format="json",
    )
    assert block_res.status_code == 201

    blocked_msg = client_a.post(
        f"/api/v1/chat/conversations/{conv.id}/messages/",
        {"message_type": "text", "body": "Can you see this?"},
        format="json",
    )
    assert blocked_msg.status_code == 403


@pytest.mark.asyncio
@pytest.mark.django_db(transaction=True)
async def test_websocket_chat_and_typing_and_intruder_rejected():
    from asgiref.sync import sync_to_async

    user_a, _, token_a = await sync_to_async(make_user_client)("wsa@example.com", "AliceWS")
    user_b, _, token_b = await sync_to_async(make_user_client)("wsb@example.com", "BobWS")
    _, _, token_intruder = await sync_to_async(make_user_client)("wsi@example.com", "IntruderWS")
    conv = await sync_to_async(create_matched_conversation)(user_a, user_b)

    # Intruder rejected
    bad_comm = WebsocketCommunicator(
        application, f"/ws/chat/{conv.id}/?token={token_intruder}"
    )
    connected, _ = await bad_comm.connect()
    assert connected is False

    # Participants connect and exchange typing + message
    comm_a = WebsocketCommunicator(application, f"/ws/chat/{conv.id}/?token={token_a}")
    comm_b = WebsocketCommunicator(application, f"/ws/chat/{conv.id}/?token={token_b}")
    assert (await comm_a.connect())[0] is True
    assert (await comm_b.connect())[0] is True

    await comm_a.send_json_to({"type": "typing.start"})
    typing_evt = await comm_b.receive_json_from()
    assert typing_evt["type"] == "typing.start"

    await comm_a.send_json_to({"type": "message", "message_type": "text", "body": "Live hello!"})
    msg_a = await comm_a.receive_json_from()
    msg_b = await comm_b.receive_json_from()
    assert msg_a["message"]["body"] == "Live hello!"
    assert msg_b["message"]["body"] == "Live hello!"

    await comm_a.disconnect()
    await comm_b.disconnect()
