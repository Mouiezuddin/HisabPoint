"""Models for Web Push subscriptions, user notification preferences, and in-app inbox."""
import uuid
from django.conf import settings
from django.db import models
from django.db.models import Q


class NotificationKind(models.TextChoices):
    DAILY_SUMMARY = "daily_summary", "Daily Summary"
    OVERDUE_INVOICE = "overdue_invoice", "Overdue Invoice"
    STALE_DUE = "stale_due", "Pending Customer Due"
    TEST = "test", "Test Notification"
    SYSTEM = "system", "System"


class PushSubscription(models.Model):
    """Stores a browser/PWA Web Push subscription endpoint for a merchant user."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="push_subscriptions",
    )
    endpoint = models.URLField(max_length=2048, unique=True)
    p256dh = models.CharField(max_length=255)
    auth = models.CharField(max_length=255)
    user_agent = models.CharField(max_length=255, blank=True, default="")
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    last_used_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "push_subscriptions"
        indexes = [
            models.Index(fields=["user", "is_active"]),
        ]
        ordering = ["-created_at"]

    def __str__(self) -> str:
        return f"PushSubscription({self.user_id}, active={self.is_active})"


class NotificationPreference(models.Model):
    """Per-user alert settings and privacy options."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="notification_preference",
    )
    push_enabled = models.BooleanField(default=True)
    daily_summary_enabled = models.BooleanField(default=True)
    daily_summary_hour = models.PositiveSmallIntegerField(default=21)  # 0-23 IST (default 9 PM)
    invoice_due_enabled = models.BooleanField(default=True)
    due_alerts_enabled = models.BooleanField(default=True)
    due_days_threshold = models.PositiveSmallIntegerField(default=7)
    # Off by default so customer/shop ₹ totals never leak onto lock screens
    show_amounts_in_push = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "notification_preferences"

    def __str__(self) -> str:
        return f"NotificationPreference({self.user_id})"


class Notification(models.Model):
    """In-app notification inbox item (also paired with optional Web Push delivery)."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="notifications",
    )
    kind = models.CharField(
        max_length=32,
        choices=NotificationKind.choices,
        default=NotificationKind.SYSTEM,
    )
    title = models.CharField(max_length=160)
    body = models.CharField(max_length=500)
    url = models.CharField(max_length=255, default="/dashboard")
    is_read = models.BooleanField(default=False)
    dedup_key = models.CharField(max_length=120, blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "notifications"
        indexes = [
            models.Index(fields=["user", "is_read", "-created_at"]),
            models.Index(fields=["user", "-created_at"]),
        ]
        constraints = [
            models.UniqueConstraint(
                fields=["user", "dedup_key"],
                condition=~Q(dedup_key=""),
                name="unique_notification_dedup_per_user",
            ),
        ]
        ordering = ["-created_at"]

    def __str__(self) -> str:
        return f"[{self.kind}] {self.title} ({self.user_id})"
