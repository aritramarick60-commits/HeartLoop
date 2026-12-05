from django.contrib import admin

from apps.payments.models import Payment


@admin.register(Payment)
class PaymentAdmin(admin.ModelAdmin):
    list_display = ("id", "user", "purpose", "amount_paise", "currency", "status", "sandbox", "verified_at")
    list_filter = ("status", "purpose", "sandbox")
    search_fields = ("razorpay_order_id", "razorpay_payment_id", "user__email")
    readonly_fields = ("id", "is_one_time", "created_at", "updated_at")
