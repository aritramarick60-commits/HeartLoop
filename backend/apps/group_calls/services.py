from datetime import timedelta

from django.core.exceptions import PermissionDenied
from django.db import transaction
from django.db.models import F
from django.utils import timezone

from apps.audit.services import log_audit_event
from apps.discovery.models import Match
from apps.group_calls.models import GroupCallParticipant, GroupCallRoom
from apps.moderation.models import is_blocked_between
from apps.notifications.models import Notification
from apps.notifications.services import create_notification
from apps.payments.models import Payment

DEFAULT_GROUP_CALL_DURATION_MINUTES = 30
DEFAULT_GROUP_CALL_MAX_PARTICIPANTS = 6


def expire_overdue_rooms() -> int:
    """Auto-expire all active rooms whose `expires_at` has passed."""
    now = timezone.now()
    return GroupCallRoom.objects.filter(
        status=GroupCallRoom.Status.ACTIVE,
        expires_at__lte=now,
    ).update(
        status=GroupCallRoom.Status.EXPIRED,
        ended_at=F("expires_at"),
    )


@transaction.atomic
def create_group_call_room(
    *,
    host,
    payment_id,
    title: str = "HeartLoop Group Connect",
    call_type: str = GroupCallRoom.CallType.VIDEO,
    request=None,
) -> GroupCallRoom:
    """Create a 30-minute Group Connect room backed by a verified, unused ₹5 payment."""
    payment = Payment.objects.select_for_update().filter(id=payment_id).first()
    if payment is None:
        raise ValueError("Payment not found.")
    if payment.user_id != host.id:
        raise PermissionDenied("You can only use your own verified payment.")
    if payment.status != Payment.Status.VERIFIED:
        raise ValueError("Payment must be verified before creating a Group Connect room.")
    if payment.purpose != Payment.Purpose.GROUP_CALL:
        raise ValueError("Payment purpose is not valid for Group Connect.")
    if GroupCallRoom.objects.filter(payment=payment).exists():
        raise ValueError("This payment has already been used for a Group Connect room.")

    now = timezone.now()
    room = GroupCallRoom.objects.create(
        host=host,
        payment=payment,
        title=(title or "HeartLoop Group Connect").strip()[:120] or "HeartLoop Group Connect",
        call_type=call_type,
        status=GroupCallRoom.Status.ACTIVE,
        max_participants=DEFAULT_GROUP_CALL_MAX_PARTICIPANTS,
        duration_minutes=DEFAULT_GROUP_CALL_DURATION_MINUTES,
        recording_allowed=False,
        started_at=now,
        expires_at=now + timedelta(minutes=DEFAULT_GROUP_CALL_DURATION_MINUTES),
    )

    GroupCallParticipant.objects.create(
        room=room,
        user=host,
        role=GroupCallParticipant.Role.HOST,
        status=GroupCallParticipant.Status.JOINED,
        consent_given=True,
        joined_at=now,
    )

    log_audit_event(
        action="group_calls.room_created",
        actor=host,
        target_type="GroupCallRoom",
        target_id=room.id,
        request=request,
        metadata={
            "payment_id": str(payment.id),
            "call_type": room.call_type,
            "duration_minutes": room.duration_minutes,
            "max_participants": room.max_participants,
            "recording_allowed": False,
        },
    )
    return room


@transaction.atomic
def invite_participant(*, room: GroupCallRoom, host, invitee, request=None) -> GroupCallParticipant:
    """Invite a mutually matched, non-blocked verified adult to an active Group Connect room."""
    if room.host_id != host.id:
        raise PermissionDenied("Only the room host can invite participants.")

    room.sync_expiry()
    if room.status != GroupCallRoom.Status.ACTIVE:
        raise ValueError("Cannot invite participants to an ended or expired room.")

    if invitee.id == host.id:
        raise ValueError("Host is already in the room.")
    if not invitee.is_active or invitee.deleted_at is not None or not invitee.is_adult_verified:
        raise PermissionDenied("Only active 18+ verified users can be invited.")
    if is_blocked_between(host, invitee):
        raise PermissionDenied("Cannot invite a user when a block exists between you.")
    if Match.get_active_between(host, invitee) is None:
        raise PermissionDenied("Only mutually matched users can be invited to Group Connect.")

    existing = GroupCallParticipant.objects.filter(room=room, user=invitee).first()
    if existing and existing.status in {
        GroupCallParticipant.Status.INVITED,
        GroupCallParticipant.Status.JOINED,
    }:
        raise ValueError("User has already been invited or joined this room.")

    occupied_count = room.participants.filter(
        status__in=[
            GroupCallParticipant.Status.INVITED,
            GroupCallParticipant.Status.JOINED,
        ]
    ).count()
    if occupied_count >= room.max_participants:
        raise ValueError(f"Room is full (maximum {room.max_participants} participants).")

    if existing:
        existing.status = GroupCallParticipant.Status.INVITED
        existing.consent_given = False
        existing.left_at = None
        existing.save(update_fields=["status", "consent_given", "left_at"])
        participant = existing
    else:
        participant = GroupCallParticipant.objects.create(
            room=room,
            user=invitee,
            role=GroupCallParticipant.Role.PARTICIPANT,
            status=GroupCallParticipant.Status.INVITED,
            consent_given=False,
        )

    host_name = getattr(getattr(host, "profile", None), "display_name", "A match")
    create_notification(
        user=invitee,
        kind=Notification.Kind.MESSAGE,
        title=f"Group Connect invite from {host_name}",
        body=(
            f"Join '{room.title}' ({room.duration_minutes}-min {room.call_type} call). "
            "Consent required; never recorded."
        ),
        payload={
            "group_call_id": str(room.id),
            "call_type": room.call_type,
            "title": room.title,
        },
    )
    log_audit_event(
        action="group_calls.participant_invited",
        actor=host,
        target_type="GroupCallRoom",
        target_id=room.id,
        request=request,
        metadata={"invitee_id": str(invitee.id)},
    )
    return participant


@transaction.atomic
def join_group_call(
    *,
    room: GroupCallRoom,
    user,
    consent_given: bool,
    request=None,
) -> GroupCallParticipant:
    """Allow host or invited user to join an active room with explicit consent."""
    if not consent_given:
        raise ValueError("Explicit consent is required before joining a Group Connect call.")

    room.sync_expiry()
    if room.status != GroupCallRoom.Status.ACTIVE:
        raise ValueError("This Group Connect room has ended or expired.")

    if is_blocked_between(room.host, user):
        raise PermissionDenied("Cannot join this room because a block exists with the host.")

    participant = GroupCallParticipant.objects.select_for_update().filter(room=room, user=user).first()
    if participant is None:
        raise PermissionDenied("You must be invited by the host to join this Group Connect room.")

    if participant.status != GroupCallParticipant.Status.JOINED:
        joined_count = room.participants.filter(status=GroupCallParticipant.Status.JOINED).count()
        if joined_count >= room.max_participants:
            raise ValueError(f"Room is full (maximum {room.max_participants} joined participants).")

    now = timezone.now()
    participant.status = GroupCallParticipant.Status.JOINED
    participant.consent_given = True
    participant.joined_at = now
    participant.left_at = None
    participant.save(update_fields=["status", "consent_given", "joined_at", "left_at"])

    log_audit_event(
        action="group_calls.participant_joined",
        actor=user,
        target_type="GroupCallRoom",
        target_id=room.id,
        request=request,
        metadata={"consent_given": True},
    )
    return participant


@transaction.atomic
def decline_group_call(*, room: GroupCallRoom, user, request=None) -> GroupCallParticipant:
    """Allow an invited participant to decline a Group Connect invitation."""
    if room.host_id == user.id:
        raise ValueError("Host cannot decline their own room; use end instead.")

    participant = GroupCallParticipant.objects.filter(room=room, user=user).first()
    if participant is None:
        raise PermissionDenied("You are not invited to this Group Connect room.")

    participant.status = GroupCallParticipant.Status.DECLINED
    participant.consent_given = False
    participant.save(update_fields=["status", "consent_given"])

    log_audit_event(
        action="group_calls.participant_declined",
        actor=user,
        target_type="GroupCallRoom",
        target_id=room.id,
        request=request,
    )
    return participant


@transaction.atomic
def leave_group_call(*, room: GroupCallRoom, user, request=None) -> GroupCallParticipant:
    """Mark a participant as having left the Group Connect room."""
    participant = GroupCallParticipant.objects.filter(room=room, user=user).first()
    if participant is None:
        raise PermissionDenied("You are not a participant of this Group Connect room.")

    participant.status = GroupCallParticipant.Status.LEFT
    participant.left_at = timezone.now()
    participant.save(update_fields=["status", "left_at"])

    log_audit_event(
        action="group_calls.participant_left",
        actor=user,
        target_type="GroupCallRoom",
        target_id=room.id,
        request=request,
    )
    return participant


@transaction.atomic
def end_group_call(*, room: GroupCallRoom, user, request=None) -> GroupCallRoom:
    """End a Group Connect room (host-only)."""
    if room.host_id != user.id:
        raise PermissionDenied("Only the host can end this Group Connect room.")

    if room.status in {GroupCallRoom.Status.ENDED, GroupCallRoom.Status.EXPIRED}:
        return room

    room.status = GroupCallRoom.Status.ENDED
    room.ended_at = timezone.now()
    room.save(update_fields=["status", "ended_at"])

    log_audit_event(
        action="group_calls.room_ended",
        actor=user,
        target_type="GroupCallRoom",
        target_id=room.id,
        request=request,
    )
    return room
