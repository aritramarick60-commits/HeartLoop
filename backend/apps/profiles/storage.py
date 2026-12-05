"""S3-compatible object storage helpers for photos and chat media."""
import uuid
from pathlib import Path

import boto3
from django.conf import settings

ALLOWED_MEDIA_EXTENSIONS = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
    "audio/webm": ".webm",
    "audio/ogg": ".ogg",
    "audio/mpeg": ".mp3",
}


def generate_presigned_upload(
    *,
    user_id: str,
    folder: str,
    filename: str,
    content_type: str,
) -> dict:
    """
    Generate an S3-compatible presigned PUT URL when S3_BUCKET_NAME is configured.
    Falls back to a deterministic sandbox URL in local development without S3 keys.
    """
    if content_type not in ALLOWED_MEDIA_EXTENSIONS:
        raise ValueError(f"Unsupported media content type: {content_type}")

    ext = ALLOWED_MEDIA_EXTENSIONS[content_type]
    safe_stem = Path(filename).stem[:32].replace(" ", "-") or "upload"
    object_key = f"{folder}/{user_id}/{uuid.uuid4().hex}_{safe_stem}{ext}"

    bucket = getattr(settings, "S3_BUCKET_NAME", "")
    endpoint_url = getattr(settings, "S3_ENDPOINT_URL", "")
    access_key = getattr(settings, "S3_ACCESS_KEY_ID", "")
    secret_key = getattr(settings, "S3_SECRET_ACCESS_KEY", "")
    public_base = getattr(settings, "S3_PUBLIC_BASE_URL", "")

    if bucket and access_key and secret_key:
        client = boto3.client(
            "s3",
            endpoint_url=endpoint_url or None,
            aws_access_key_id=access_key,
            aws_secret_access_key=secret_key,
            region_name=getattr(settings, "S3_REGION_NAME", "ap-south-1"),
        )
        upload_url = client.generate_presigned_url(
            "put_object",
            Params={"Bucket": bucket, "Key": object_key, "ContentType": content_type},
            ExpiresIn=300,
        )
        base = public_base.rstrip("/") if public_base else f"https://{bucket}.s3.amazonaws.com"
        return {
            "mode": "s3_presigned",
            "object_key": object_key,
            "upload_url": upload_url,
            "file_url": f"{base}/{object_key}",
            "expires_in": 300,
        }

    # Local dev / test fallback (no external S3 credentials required)
    local_base = public_base.rstrip("/") if public_base else "https://media.heartloop.local"
    return {
        "mode": "sandbox_local",
        "object_key": object_key,
        "upload_url": f"{local_base}/upload/{object_key}",
        "file_url": f"{local_base}/{object_key}",
        "expires_in": 300,
    }
