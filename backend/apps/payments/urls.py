from django.urls import path

from apps.payments.views import (
    PaymentListView,
    PaymentOrderCreateView,
    PaymentVerifyView,
    PaymentWebhookView,
)

urlpatterns = [
    path("", PaymentListView.as_view(), name="payment-list"),
    path("orders/", PaymentOrderCreateView.as_view(), name="payment-order-create"),
    path("verify/", PaymentVerifyView.as_view(), name="payment-verify"),
    path("webhook/", PaymentWebhookView.as_view(), name="payment-webhook"),
]
