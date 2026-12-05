from datetime import date, timedelta

import pytest
from asgiref.sync import sync_to_async
from channels.testing import WebsocketCommunicator
from django.conf import settings
from django.db import IntegrityError, transaction
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts.authentication import issue_tokens_for_user
from apps.accounts.models import User
from apps.discovery.services import record_swipe
from apps.group_calls.models import GroupCallRoom
from apps.moderation.models import UserBlock
from apps.notifications.models import Notification
from apps.payments.models import Payment
from apps.payments.services import compute_razorpay_signature
from apps.profiles.models import Profile
from config.asgi import application


def make_gc_user(
    email: str,
    name: str,
    *,
    role: str = "member",
    mfa: bool = False,
) -> tuple[User, APIClient, str]:
    user = User.objects.create_user(
        email=email,
        password="StrongPass!2026",
        date_of_birth=date(1996, 6, 15),
        role=role,
        is_staff=role in {"moderator", "admin", "superadmin"},
        mfa_enabled=mfa,
        is_adult_verified=True,
        age_verification_status=User.AgeVerificationStatus.VERIFIED,
    )
    Profile.objects.create(user=user, display_name=name, gender="woman", interested_in=["everyone"])
    tokens = issue_tokens_for_user(user)
    client = APIClient()
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {tokens['access']}")
    return user, client, tokens["access"]


def create_verified_payment(client: APIClient) -> str:
    order = client.post("/api/v1/payments/orders/", {}, format="json").json()
    pay_id = f"pay_{order['id'][:8]}"
    sig = compute_razorpay_signature(
        order_id=order["razorpay_order_id"],
        payment_id=pay_id,
        secret=settings.RAZORPAY_KEY_SECRET,
    )
    res = client.post(
        "/api/v1/payments/verify/",
        {
            "payment_id": order["id"],
            "razorpay_order_id": order["razorpay_order_id"],
            "razorpay_payment_id": pay_id,
            "razorpay_signature": sig,
        },
        format="json",
    )
    assert res.status_code == 200
    return order["id"]


def match_users(user_a: User, user_b: User) -> None:
    record_swipe(actor=user_a, target=user_b, action="like")
    record_swipe(actor=user_b, target=user_a, action="like")


@pytest.mark.django_db
def test_group_call_recording_allowed_db_constraint():
    host, host_client, _ = make_gc_user("rec@example.com", "Host")
    payment_id = create_verified_payment(host_client)
    payment = Payment.objects.get(id=payment_id)

    with pytest.raises(IntegrityError):
        with transaction.atomic():
            GroupCallRoom.objects.create(
                host=host,
                payment=payment,
                recording_allowed=True,
                expires_at=timezone.now() + timedelta(minutes=30),
            )


@pytest.mark.django_db
def test_group_call_payment_gating_invites_max_6_consent_and_lifecycle():
    host, host_client, _ = make_gc_user("gchost@example.com", "Host")
    unmatched, unmatched_client, _ = make_gc_user("gcunm@example.com", "Unmatched")

    # Unverified payment cannot create a room
    unverified_order = host_client.post("/api/v1/payments/orders/", {}, format="json").json()
    res_unverified = host_client.post(
        "/api/v1/group-calls/",
        {"payment_id": unverified_order["id"], "title": "Friday Hangout"},
        format="json",
    )
    assert res_unverified.status_code == 400

    # Verified payment creates a 30-min room
    payment_id = create_verified_payment(host_client)
    create_res = host_client.post(
        "/api/v1/group-calls/",
        {"payment_id": payment_id, "title": "Friday Hangout", "call_type": "video"},
        format="json",
    )
    assert create_res.status_code == 201
    room = create_res.json()
    room_id = room["id"]
    assert room["title"] == "Friday Hangout"
    assert room["call_type"] == "video"
    assert room["host_id"] == str(host.id)
    assert room["host_name"] == "Host"
    assert room["status"] == "active"
    assert room["recording_allowed"] is False
    assert room["max_participants"] == 6
    assert room["duration_minutes"] == 30
    assert room["remaining_seconds"] > 0
    assert len(room["participants"]) == 1
    assert room["participants"][0]["role"] == "host"
    assert room["participants"][0]["status"] == "joined"
    assert room["participants"][0]["consent_given"] is True

    # Reusing the same payment fails
    reuse_res = host_client.post(
        "/api/v1/group-calls/",
        {"payment_id": payment_id, "title": "Second Room"},
        format="json",
    )
    assert reuse_res.status_code == 400

    # Unmatched user cannot be invited
    inv_unmatched = host_client.post(
        f"/api/v1/group-calls/{room_id}/invite/",
        {"user_id": str(unmatched.id)},
        format="json",
    )
    assert inv_unmatched.status_code == 403

    # Uninvited user cannot view or join
    assert unmatched_client.get(f"/api/v1/group-calls/{room_id}/").status_code == 403
    assert (
        unmatched_client.post(
            f"/api/v1/group-calls/{room_id}/join/",
            {"consent_given": True},
            format="json",
        ).status_code
        == 403
    )

    # Create 6 matched users: 5 can be invited (host + 5 = 6), 6th is rejected by max_participants=6
    guests = []
    for idx in range(6):
        u, c, _ = make_gc_user(f"guest{idx}@example.com", f"Guest {idx}")
        match_users(host, u)
        guests.append((u, c))

    # Block guest 5 -> blocked invite fails
    UserBlock.objects.create(blocker=guests[5][0], blocked=host)
    blocked_inv = host_client.post(
        f"/api/v1/group-calls/{room_id}/invite/",
        {"user_id": str(guests[5][0].id)},
        format="json",
    )
    assert blocked_inv.status_code == 403
    UserBlock.objects.filter(blocker=guests[5][0], blocked=host).delete()

    # Invite guests 0..4 (total 6 including host)
    for idx in range(5):
        inv_res = host_client.post(
            f"/api/v1/group-calls/{room_id}/invite/",
            {"user_id": str(guests[idx][0].id)},
            format="json",
        )
        assert inv_res.status_code == 201
        assert Notification.objects.filter(
            user=guests[idx][0],
            payload__group_call_id=room_id,
        ).exists()

    # Non-host cannot invite
    non_host_inv = guests[0][1].post(
        f"/api/v1/group-calls/{room_id}/invite/",
        {"user_id": str(guests[5][0].id)},
        format="json",
    )
    assert non_host_inv.status_code == 403

    # 7th participant (guest 5) rejected because room already has 6 active/invited
    over_cap = host_client.post(
        f"/api/v1/group-calls/{room_id}/invite/",
        {"user_id": str(guests[5][0].id)},
        format="json",
    )
    assert over_cap.status_code == 400

    # Guest 0 joining without consent fails
    no_consent = guests[0][1].post(
        f"/api/v1/group-calls/{room_id}/join/",
        {"consent_given": False},
        format="json",
    )
    assert no_consent.status_code == 400

    # Guest 0 joins with consent
    ok_join = guests[0][1].post(
        f"/api/v1/group-calls/{room_id}/join/",
        {"consent_given": True},
        format="json",
    )
    assert ok_join.status_code == 200
    g0_entry = next(p for p in ok_join.json()["participants"] if p["user_id"] == str(guests[0][0].id))
    assert g0_entry["status"] == "joined"
    assert g0_entry["consent_given"] is True

    # Guest 1 declines
    dec_res = guests[1][1].post(f"/api/v1/group-calls/{room_id}/decline/", {}, format="json")
    assert dec_res.status_code == 200
    g1_entry = next(p for p in dec_res.json()["participants"] if p["user_id"] == str(guests[1][0].id))
    assert g1_entry["status"] == "declined"

    # Guest 0 leaves
    leave_res = guests[0][1].post(f"/api/v1/group-calls/{room_id}/leave/", {}, format="json")
    assert leave_res.status_code == 200
    g0_left = next(p for p in leave_res.json()["participants"] if p["user_id"] == str(guests[0][0].id))
    assert g0_left["status"] == "left"

    # Non-host cannot end room
    assert guests[0][1].post(f"/api/v1/group-calls/{room_id}/end/", {}, format="json").status_code == 403

    # Host ends room
    end_res = host_client.post(f"/api/v1/group-calls/{room_id}/end/", {}, format="json")
    assert end_res.status_code == 200
    assert end_res.json()["status"] == "ended"
    assert end_res.json()["remaining_seconds"] == 0


@pytest.mark.django_db
def test_group_call_30_min_auto_expiry():
    host, host_client, _ = make_gc_user("exphost@example.com", "ExpHost")
    guest, guest_client, _ = make_gc_user("expguest@example.com", "ExpGuest")
    match_users(host, guest)

    payment_id = create_verified_payment(host_client)
    room_id = host_client.post(
        "/api/v1/group-calls/",
        {"payment_id": payment_id, "title": "Timed Call"},
        format="json",
    ).json()["id"]
    host_client.post(
        f"/api/v1/group-calls/{room_id}/invite/",
        {"user_id": str(guest.id)},
        format="json",
    )

    # Simulate 31 minutes elapsed
    GroupCallRoom.objects.filter(id=room_id).update(
        expires_at=timezone.now() - timedelta(seconds=10)
    )

    detail = host_client.get(f"/api/v1/group-calls/{room_id}/")
    assert detail.status_code == 200
    assert detail.json()["status"] == "expired"
    assert detail.json()["remaining_seconds"] == 0

    # Guest cannot join an expired room
    join_expired = guest_client.post(
        f"/api/v1/group-calls/{room_id}/join/",
        {"consent_given": True},
        format="json",
    )
    assert join_expired.status_code == 400


@pytest.mark.asyncio
@pytest.mark.django_db(transaction=True)
async def test_group_call_ws_mesh_signaling_and_access_control():
    host, host_client, host_token = await sync_to_async(make_gc_user)("wshost@example.com", "Host")
    peer_a, client_a, token_a = await sync_to_async(make_gc_user)("wspa@example.com", "PeerA")
    peer_b, client_b, token_b = await sync_to_async(make_gc_user)("wspb@example.com", "PeerB")
    _, _, outsider_token = await sync_to_async(make_gc_user)("wsout@example.com", "Outsider")

    await sync_to_async(match_users)(host, peer_a)
    await sync_to_async(match_users)(host, peer_b)

    payment_id = await sync_to_async(create_verified_payment)(host_client)
    room_id = (
        await sync_to_async(host_client.post)(
            "/api/v1/group-calls/",
            {"payment_id": payment_id, "title": "Mesh Room"},
            format="json",
        )
    ).json()["id"]

    await sync_to_async(host_client.post)(
        f"/api/v1/group-calls/{room_id}/invite/",
        {"user_id": str(peer_a.id)},
        format="json",
    )
    await sync_to_async(host_client.post)(
        f"/api/v1/group-calls/{room_id}/invite/",
        {"user_id": str(peer_b.id)},
        format="json",
    )

    # Outsider and invited-but-not-joined user are rejected
    bad_outsider = WebsocketCommunicator(application, f"/ws/group-calls/{room_id}/?token={outsider_token}")
    assert (await bad_outsider.connect())[0] is False

    bad_unjoined = WebsocketCommunicator(application, f"/ws/group-calls/{room_id}/?token={token_a}")
    assert (await bad_unjoined.connect())[0] is False

    # Peer A and Peer B join with consent
    await sync_to_async(client_a.post)(
        f"/api/v1/group-calls/{room_id}/join/",
        {"consent_given": True},
        format="json",
    )
    await sync_to_async(client_b.post)(
        f"/api/v1/group-calls/{room_id}/join/",
        {"consent_given": True},
        format="json",
    )

    comm_host = WebsocketCommunicator(application, f"/ws/group-calls/{room_id}/?token={host_token}")
    comm_a = WebsocketCommunicator(application, f"/ws/group-calls/{room_id}/?token={token_a}")
    comm_b = WebsocketCommunicator(application, f"/ws/group-calls/{room_id}/?token={token_b}")

    assert (await comm_host.connect())[0] is True
    host_timer = await comm_host.receive_json_from()
    assert host_timer["type"] == "timer_sync"
    assert host_timer["remaining_seconds"] > 0

    assert (await comm_a.connect())[0] is True
    assert (await comm_a.receive_json_from())["type"] == "timer_sync"
    host_saw_a = await comm_host.receive_json_from()
    assert host_saw_a["type"] == "peer_joined"
    assert host_saw_a["user_id"] == str(peer_a.id)

    assert (await comm_b.connect())[0] is True
    assert (await comm_b.receive_json_from())["type"] == "timer_sync"
    assert (await comm_host.receive_json_from())["type"] == "peer_joined"
    assert (await comm_a.receive_json_from())["type"] == "peer_joined"

    # Targeted mesh offer from Host -> Peer A (Peer B must NOT receive it)
    await comm_host.send_json_to(
        {
            "type": "offer",
            "target_user_id": str(peer_a.id),
            "payload": {"sdp": "mesh-offer-to-a"},
        }
    )
    offer_on_a = await comm_a.receive_json_from()
    assert offer_on_a["type"] == "offer"
    assert offer_on_a["from_user_id"] == str(host.id)
    assert offer_on_a["payload"] == {"sdp": "mesh-offer-to-a"}
    assert await comm_b.receive_nothing(timeout=0.1) is True

    # Peer A sends answer back to Host
    await comm_a.send_json_to(
        {
            "type": "answer",
            "target_user_id": str(host.id),
            "payload": {"sdp": "mesh-answer-from-a"},
        }
    )
    ans_on_host = await comm_host.receive_json_from()
    assert ans_on_host["type"] == "answer"
    assert ans_on_host["from_user_id"] == str(peer_a.id)

    # Host ends room via REST -> all connected peers receive room_ended
    await sync_to_async(host_client.post)(f"/api/v1/group-calls/{room_id}/end/", {}, format="json")
    ended_host = await comm_host.receive_json_from()
    ended_a = await comm_a.receive_json_from()
    ended_b = await comm_b.receive_json_from()
    assert ended_host["type"] == "room_ended"
    assert ended_a["type"] == "room_ended"
    assert ended_b["type"] == "room_ended"

    await comm_host.disconnect()
    await comm_a.disconnect()
    await comm_b.disconnect()


@pytest.mark.django_db
def test_admin_metrics_includes_group_calls_and_revenue():
    _, admin_client, _ = make_gc_user("gcadmin@example.com", "Admin", role="admin", mfa=True)
    _, host_client, _ = make_gc_user("gcrev@example.com", "RevHost")

    p1 = create_verified_payment(host_client)
    p2 = create_verified_payment(host_client)
    host_client.post("/api/v1/group-calls/", {"payment_id": p1, "title": "Active Room"}, format="json")
    r2 = host_client.post(
        "/api/v1/group-calls/",
        {"payment_id": p2, "title": "Ended Room"},
        format="json",
    ).json()
    host_client.post(f"/api/v1/group-calls/{r2['id']}/end/", {}, format="json")

    res = admin_client.get("/api/v1/admin-panel/analytics/")
    assert res.status_code == 200
    data = res.json()
    assert "total_users" in data
    assert "group_calls" in data
    gc = data["group_calls"]
    assert gc["total_rooms"] == 2
    assert gc["active_rooms"] == 1
    assert gc["total_verified_payments"] == 2
    assert gc["total_revenue_paise"] == 1000
