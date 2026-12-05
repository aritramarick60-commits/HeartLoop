from django.core.exceptions import PermissionDenied
from django.db import transaction
from django.utils import timezone

from apps.audit.services import log_audit_event
from apps.calls.models import CallSession
from apps.discovery.models import Match
from apps.moderation.models import is_blocked_between
from apps.notifications.models import Notification
from apps.notifications.services import create_notification


@transaction.atomic
def initiate_call(
    *,
    caller,
    callee,
    call_type: str,
    caller_consent: bool,
    request=None,
) -> CallSession:
    """Start a 1:1 call between active mutual matches with explicit consent and no recording."""
    if not caller_consent:
        raise ValueError("Explicit consent is required before starting a call.")
    if caller.id == callee.id:
        raise ValueError("Cannot call yourself.")
    if is_blocked_between(caller, callee):
        raise PermissionDenied("Calls are disabled because a user is blocked.")

    match = Match.get_active_between(caller, callee)
    if match is None:
        raise PermissionDenied("Only mutually matched users can place 1:1 calls.")

    call = CallSession.objects.create(
        match=match,
        caller=caller,
        callee=callee,
        call_type=call_type,
        status=CallSession.Status.RINGING,
        caller_consent=True,
        callee_consent=False,
        recording_allowed=False,
    )

    caller_name = getattr(getattr(caller, "profile", None), "display_name", "A match")
    create_notification(
        user=callee,
        kind=Notification.Kind.MESSAGE,
        title=f"Incoming {call_type} call from {caller_name}",
        body="Consent required to join. Calls are never recorded.",
        payload={"call_id": str(call.id), "call_type": call_type},
    )
    log_audit_event(
        action="calls.initiated",
        actor=caller,
        target_type="CallSession",
        target_id=call.id,
        request=request,
        metadata={"call_type": call_type, "recording_allowed": False},
    )
    return call


@transaction.atomic
def respond_to_call(
    *,
    call: CallSession,
    user,
    accept: bool,
    consent_given: bool,
    request=None,
) -> CallSession:
    """Allow the callee to explicitly accept (with consent) or decline a ringing call."""
    if user.id != call.callee_id:
        raise PermissionDenied("Only the recipient can accept or decline this call.")
    if call.status != CallSession.Status.RINGING:
        raise ValueError("This call is no longer ringing.")
    if is_blocked_between(call.caller, call.callee):
        raise PermissionDenied("Calls are disabled because a user is blocked.")

    now = timezone.now()
    if accept:
        if not consent_given:
            raise ValueError("Explicit consent is required to join a voice or video call.")
        call.callee_consent = True
        call.status = CallSession.Status.ACTIVE
        call.started_at = now
        call.save(update_fields=["callee_consent", "status", "started_at"])
        action_name = "calls.accepted"
    else:
        call.status = CallSession.Status.DECLINED
        call.ended_at = now
        call.end_reason = "declined"
        call.save(update_fields=["status", "ended_at", "end_reason"])
        action_name = "calls.declined"

    log_audit_event(
        action=action_name,
        actor=user,
        target_type="CallSession",
        target_id=call.id,
        request=request,
    )
    return call


@transaction.atomic
def end_call(*, call: CallSession, user, reason: str = "hangup", request=None) -> CallSession:
    """Terminate an active or ringing call."""
    if not call.is_participant(user):
        raise PermissionDenied("Only call participants can end this call.")

    if call.status in {CallSession.Status.ENDED, CallSession.Status.DECLINED, CallSession.Status.MISSED}:
        return call

    was_ringing = call.status == CallSession.Status.RINGING
    call.status = (
        CallSession.Status.MISSED
        if was_ringing and user.id == call.caller_id
        else CallSession.Status.ENDED
    )
    call.ended_at = timezone.now()
    call.end_reason = reason[:64]
    call.save(update_fields=["status", "ended_at", "end_reason"])

    log_audit_event(
        action="calls.ended",
        actor=user,
        target_type="CallSession",
        target_id=call.id,
        request=request,
        metadata={"reason": call.end_reason},
    )
    return call
