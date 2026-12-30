"""Serializers for notifications, preferences, and Web Push subscriptions."""
from rest_framework import serializers
from .models import Notification, NotificationPreference, PushSubscription
from .validators import validate_base64url_key, validate_push_endpoint


class PushSubscriptionKeysSerializer(serializers.Serializer):
    p256dh = serializers.CharField(max_length=255)
    auth = serializers.CharField(max_length=255)

    def validate_p256dh(self, value: str) -> str:
        return validate_base64url_key(value, min_bytes=60, max_bytes=70, label="p256dh")

    def validate_auth(self, value: str) -> str:
        return validate_base64url_key(value, min_bytes=12, max_bytes=32, label="auth")


class PushSubscriptionCreateSerializer(serializers.Serializer):
    endpoint = serializers.URLField(max_length=2048)
    keys = PushSubscriptionKeysSerializer()
    user_agent = serializers.CharField(max_length=255, required=False, allow_blank=True, default="")

    def validate_endpoint(self, value: str) -> str:
        return validate_push_endpoint(value)


class PushSubscriptionDeleteSerializer(serializers.Serializer):
    endpoint = serializers.URLField(max_length=2048)


class NotificationPreferenceSerializer(serializers.ModelSerializer):
    active_subscriptions_count = serializers.SerializerMethodField()
    vapid_configured = serializers.SerializerMethodField()

    class Meta:
        model = NotificationPreference
        fields = [
            "push_enabled",
            "daily_summary_enabled",
            "daily_summary_hour",
            "invoice_due_enabled",
            "due_alerts_enabled",
            "due_days_threshold",
            "show_amounts_in_push",
            "active_subscriptions_count",
            "vapid_configured",
        ]

    def validate_daily_summary_hour(self, value: int) -> int:
        if not (0 <= value <= 23):
            raise serializers.ValidationError("Hour must be between 0 and 23 (IST).")
        return value

    def validate_due_days_threshold(self, value: int) -> int:
        if not (1 <= value <= 90):
            raise serializers.ValidationError("Threshold must be between 1 and 90 days.")
        return value

    def get_active_subscriptions_count(self, obj: NotificationPreference) -> int:
        return PushSubscription.objects.filter(user=obj.user, is_active=True).count()

    def get_vapid_configured(self, _obj: NotificationPreference) -> bool:
        from .services import is_vapid_configured
        return is_vapid_configured()


class NotificationSerializer(serializers.ModelSerializer):
    class Meta:
        model = Notification
        fields = [
            "id",
            "title",
            "body",
            "url",
            "kind",
            "is_read",
            "created_at",
        ]
        read_only_fields = fields
