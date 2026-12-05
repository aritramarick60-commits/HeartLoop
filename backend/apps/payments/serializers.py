from django.conf import settings
from rest_framework import serializers

from apps.payments.models import Payment
from apps.payments.services import SANDBOX_SIGNATURE_TOKEN


class PaymentOrderResponseSerializer(serializers.ModelSerializer):
    key_id = serializers.SerializerMethodField()
    sandbox_token = serializers.SerializerMethodField()

    class Meta:
        model = Payment
        fields = [
            "id",
            "razorpay_order_id",
            "amount_paise",
            "currency",
            "status",
            "sandbox",
            "key_id",
            "sandbox_token",
        ]

    def get_key_id(self, obj: Payment) -> str:
        return getattr(settings, "RAZORPAY_KEY_ID", "")

    def get_sandbox_token(self, obj: Payment) -> str | None:
        if obj.sandbox and getattr(settings, "RAZORPAY_SANDBOX", True):
            return SANDBOX_SIGNATURE_TOKEN
        return None


class PaymentVerifyRequestSerializer(serializers.Serializer):
    payment_id = serializers.UUIDField()
    razorpay_order_id = serializers.CharField(max_length=64)
    razorpay_payment_id = serializers.CharField(max_length=64)
    razorpay_signature = serializers.CharField(max_length=128)


class PaymentVerifiedResponseSerializer(serializers.ModelSerializer):
    class Meta:
        model = Payment
        fields = [
            "id",
            "status",
            "amount_paise",
            "currency",
            "verified_at",
        ]


class PaymentListSerializer(serializers.ModelSerializer):
    used = serializers.SerializerMethodField()

    class Meta:
        model = Payment
        fields = [
            "id",
            "purpose",
            "razorpay_order_id",
            "razorpay_payment_id",
            "amount_paise",
            "currency",
            "status",
            "sandbox",
            "verified_at",
            "created_at",
            "used",
        ]

    def get_used(self, obj: Payment) -> bool:
        return hasattr(obj, "group_call_room")
