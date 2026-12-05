from django.db import transaction
from django.db.models import Q
from django.utils import timezone

from apps.audit.services import log_audit_event
from apps.discovery.models import Match, SwipeAction, canonical_user_pair
from apps.moderation.models import get_blocked_user_ids, is_blocked_between
from apps.notifications.models import Notification
from apps.notifications.services import create_notification
from apps.profiles.models import Profile
from apps.verification.services import calculate_age


def get_discovery_feed(user, *, limit: int = 20) -> list[dict]:
    """
    Return curated 18+ verified profiles ranked by shared interests and compatibility.
    Excludes self, blocked users, unverified/inactive/hidden accounts, and already-swiped users.
    """
    viewer_profile = Profile.objects.prefetch_related("interests").filter(user=user).first()
    if viewer_profile is None:
        return []

    viewer_interest_ids = set(viewer_profile.interests.values_list("id", flat=True))
    swiped_ids = set(SwipeAction.objects.filter(actor=user).values_list("target_id", flat=True))
    blocked_ids = get_blocked_user_ids(user)

    candidates = (
        Profile.objects.select_related("user")
        .prefetch_related("interests", "photos")
        .filter(
            user__is_active=True,
            user__deleted_at__isnull=True,
            user__is_adult_verified=True,
            is_discoverable=True,
        )
        .exclude(user=user)
        .exclude(user_id__in=swiped_ids)
        .exclude(user_id__in=blocked_ids)
    )

    preferred_genders = viewer_profile.interested_in or []
    scored = []

    for candidate in candidates:
        if not candidate.user.date_of_birth:
            continue
        age = calculate_age(candidate.user.date_of_birth)
        if age < max(18, viewer_profile.min_age_pref) or age > viewer_profile.max_age_pref:
            continue
        if preferred_genders and "everyone" not in preferred_genders:
            if candidate.gender not in preferred_genders:
                continue

        candidate_interest_ids = set(candidate.interests.values_list("id", flat=True))
        shared_ids = viewer_interest_ids & candidate_interest_ids
        scored.append(
            {
                "profile": candidate,
                "shared_interest_count": len(shared_ids),
                "shared_interest_slugs": [
                    i.slug for i in candidate.interests.all() if i.id in shared_ids
                ],
            }
        )

    scored.sort(
        key=lambda item: (
            item["shared_interest_count"],
            1 if item["profile"].is_profile_verified else 0,
        ),
        reverse=True,
    )
    return scored[:limit]


@transaction.atomic
def record_swipe(*, actor, target, action: str, request=None) -> dict:
    """
    Record a like or pass and create a mutual Match if both users liked each other.
    Strictly prevents self-matches and duplicate match rows.
    """
    if actor.id == target.id:
        raise ValueError("Cannot swipe on or match with yourself.")
    if is_blocked_between(actor, target):
        raise ValueError("Cannot interact with a blocked user.")
    if not target.is_active or target.deleted_at is not None or not target.is_adult_verified:
        raise ValueError("Target user is not an active 18+ verified member.")

    swipe, _ = SwipeAction.objects.update_or_create(
        actor=actor,
        target=target,
        defaults={"action": action},
    )

    matched = False
    match_obj = None

    if action == SwipeAction.Action.LIKE:
        reciprocal = SwipeAction.objects.filter(
            actor=target,
            target=actor,
            action=SwipeAction.Action.LIKE,
        ).exists()
        if reciprocal:
            low, high = canonical_user_pair(actor, target)
            match_obj, created = Match.objects.get_or_create(
                user_low=low,
                user_high=high,
                defaults={"is_active": True},
            )
            if not created and not match_obj.is_active:
                match_obj.is_active = True
                match_obj.unmatched_at = None
                match_obj.save(update_fields=["is_active", "unmatched_at"])
            matched = True

            log_audit_event(
                action="discovery.match_created",
                actor=actor,
                target_type="Match",
                target_id=match_obj.id,
                request=request,
                metadata={"other_user_id": str(target.id)},
            )
            actor_name = getattr(getattr(actor, "profile", None), "display_name", "Someone")
            target_name = getattr(getattr(target, "profile", None), "display_name", "Someone")
            create_notification(
                user=actor,
                kind=Notification.Kind.MATCH,
                title="It's a Match!",
                body=f"You and {target_name} liked each other.",
                payload={"match_id": str(match_obj.id)},
            )
            create_notification(
                user=target,
                kind=Notification.Kind.MATCH,
                title="It's a Match!",
                body=f"You and {actor_name} liked each other.",
                payload={"match_id": str(match_obj.id)},
            )

    return {"swipe": swipe, "matched": matched, "match": match_obj}


def list_active_matches(user):
    """Return active mutual matches for a user."""
    return (
        Match.objects.select_related("user_low__profile", "user_high__profile")
        .prefetch_related("user_low__profile__photos", "user_high__profile__photos")
        .filter(Q(user_low=user) | Q(user_high=user), is_active=True)
    )


@transaction.atomic
def unmatch_users(*, actor, match_id, request=None) -> Match:
    """Deactivate a mutual match when either participant unmatches."""
    match = Match.objects.filter(
        Q(user_low=actor) | Q(user_high=actor),
        id=match_id,
        is_active=True,
    ).first()
    if match is None:
        raise LookupError("Active match not found.")

    match.is_active = False
    match.unmatched_at = timezone.now()
    match.save(update_fields=["is_active", "unmatched_at"])

    log_audit_event(
        action="discovery.unmatched",
        actor=actor,
        target_type="Match",
        target_id=match.id,
        request=request,
    )
    return match
