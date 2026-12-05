"""Privacy, hashing, and at-rest encryption helpers aligned with India's DPDP Act."""
import base64
import hashlib

from cryptography.fernet import Fernet
from django.conf import settings


def _get_fernet() -> Fernet:
    """Return a Fernet instance using FIELD_ENCRYPTION_KEY (or a deterministic dev key)."""
    configured_key = getattr(settings, "FIELD_ENCRYPTION_KEY", "")
    if configured_key:
        key_bytes = configured_key.encode("utf-8")
    else:
        # In local development only, derive a valid 32-byte URL-safe key from SECRET_KEY.
        # Production settings enforce an explicit FIELD_ENCRYPTION_KEY at startup.
        digest = hashlib.sha256(settings.SECRET_KEY.encode("utf-8")).digest()
        key_bytes = base64.urlsafe_b64encode(digest)
    return Fernet(key_bytes)


def encrypt_value(plaintext: str) -> str:
    """Encrypt a sensitive string before storing it in the database."""
    if not plaintext:
        return ""
    return _get_fernet().encrypt(plaintext.encode("utf-8")).decode("utf-8")


def decrypt_value(ciphertext: str) -> str:
    """Decrypt a stored sensitive string."""
    if not ciphertext:
        return ""
    return _get_fernet().decrypt(ciphertext.encode("utf-8")).decode("utf-8")


def hash_identifier(raw_value: str) -> str:
    """Create a one-way salted SHA-256 hash so raw IPs/IDs are never persisted."""
    if not raw_value:
        return ""
    salt = getattr(settings, "PRIVACY_HASH_SALT", "heartloop-salt")
    payload = f"{salt}:{raw_value}".encode()
    return hashlib.sha256(payload).hexdigest()


def get_client_ip(request) -> str:
    """Extract the client IP address safely from a Django request."""
    if request is None:
        return ""
    forwarded_for = request.META.get("HTTP_X_FORWARDED_FOR")
    if forwarded_for:
        return forwarded_for.split(",")[0].strip()
    return request.META.get("REMOTE_ADDR", "")
