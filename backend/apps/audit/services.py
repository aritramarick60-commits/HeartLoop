from apps.audit.models import AuditLog
from apps.audit.utils import get_client_ip, hash_identifier


def log_audit_event(
    *,
    action: str,
    actor=None,
    target_type: str = "",
    target_id: str = "",
    request=None,
    metadata: dict | None = None,
) -> AuditLog:
    """Record an immutable audit entry with a hashed IP for DPDP data minimisation."""
    ip_address = get_client_ip(request)
    return AuditLog.objects.create(
        actor=actor if (actor and getattr(actor, "is_authenticated", True)) else None,
        action=action,
        target_type=target_type,
        target_id=str(target_id) if target_id else "",
        ip_hash=hash_identifier(ip_address) if ip_address else "",
        metadata=metadata or {},
    )
