import json

from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.permissions import IsVerifiedAdult
from apps.payments.models import Payment
from apps.payments.serializers import (
    PaymentListSerializer,
    PaymentOrderResponseSerializer,
    PaymentVerifiedResponseSerializer,
    PaymentVerifyRequestSerializer,
)
from apps.payments.services import (
    create_group_call_order,
    process_webhook_event,
    verify_payment,
    verify_webhook_signature,
)


class PaymentListView(APIView):
    """List the authenticated verified adult user's payments."""

    permission_classes = [IsVerifiedAdult]

    def get(self, request):
        payments = Payment.objects.filter(user=request.user).select_related("group_call_room")[:50]
        return Response(PaymentListSerializer(payments, many=True).data, status=status.HTTP_200_OK)


class PaymentOrderCreateView(APIView):
    """Create a one-time ₹5 (500 paise, INR) Razorpay order for a 30-min Group Connect room."""

    permission_classes = [IsVerifiedAdult]

    def post(self, request):
        try:
            payment = create_group_call_order(user=request.user, request=request)
        except (ValueError, RuntimeError) as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_502_BAD_GATEWAY)
        return Response(PaymentOrderResponseSerializer(payment).data, status=status.HTTP_201_CREATED)


class PaymentVerifyView(APIView):
    """Verify Razorpay checkout HMAC-SHA256 signature and mark the payment verified."""

    permission_classes = [IsVerifiedAdult]

    def post(self, request):
        serializer = PaymentVerifyRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        payment = get_object_or_404(
            Payment,
            id=serializer.validated_data["payment_id"],
            user=request.user,
        )
        try:
            payment = verify_payment(
                payment=payment,
                razorpay_order_id=serializer.validated_data["razorpay_order_id"],
                razorpay_payment_id=serializer.validated_data["razorpay_payment_id"],
                razorpay_signature=serializer.validated_data["razorpay_signature"],
                request=request,
            )
        except ValueError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        return Response(PaymentVerifiedResponseSerializer(payment).data, status=status.HTTP_200_OK)


class PaymentWebhookView(APIView):
    """Receive Razorpay webhook callbacks and idempotently verify captured payments."""

    authentication_classes = []
    permission_classes = [AllowAny]

    def post(self, request):
        signature = request.META.get("HTTP_X_RAZORPAY_SIGNATURE", "")
        raw_body = request.body
        if not verify_webhook_signature(raw_body=raw_body, signature=signature):
            return Response(
                {"detail": "Invalid Razorpay webhook signature."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            payload = json.loads(raw_body.decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError):
            return Response({"detail": "Invalid JSON payload."}, status=status.HTTP_400_BAD_REQUEST)

        processed, payment = process_webhook_event(payload=payload, request=request)
        return Response(
            {
                "status": "ok",
                "event": payload.get("event", ""),
                "processed": processed,
                "payment_id": str(payment.id) if payment else None,
            },
            status=status.HTTP_200_OK,
        )
