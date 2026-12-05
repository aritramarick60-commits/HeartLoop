import uuid

from django.conf import settings
from django.db import models
from django.db.models import Q


class Payment(models.Model):
    """One-time Razorpay payment (₹5 / 500 paise) for a 30-minute Group Connect room."""

    class Purpose(models.TextChoices):
        GROUP_CALL = "group_call", "Group Connect (30-min)"

    class Status(models.TextChoices):
        CREATED = "created", "Created"
        VERIFIED = "verified", "Verified"
        FAILED = "failed", "Failed"
        REFUNDED = "refunded", "Refunded"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="payments",
    )
    purpose = models.CharField(
        max_length=32,
        choices=Purpose.choices,
        default=Purpose.GROUP_CALL,
    )
    amount_paise = models.PositiveIntegerField(default=500)
    currency = models.CharField(max_length=8, default="INR")
    is_one_time = models.BooleanField(default=True, editable=False)
    status = models.CharField(
        max_length=16,
        choices=Status.choices,
        default=Status.CREATED,
        db_index=True,
    )
    razorpay_order_id = models.CharField(max_length=64, unique=True)
    razorpay_payment_id = models.CharField(max_length=64, blank=True, default="")
    razorpay_signature = models.CharField(max_length=128, blank=True, default="")
    sandbox = models.BooleanField(default=True)
    verified_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [
            models.CheckConstraint(condition=Q(is_one_time=True), name="payment_one_time_only"),
            models.CheckConstraint(condition=Q(amount_paise__gt=0), name="payment_positive_amount"),
        ]
        ordering = ["-created_at"]

    def __str__(self) -> str:
        return f"Payment({self.id}, {self.amount_paise} {self.currency}, {self.status})"
