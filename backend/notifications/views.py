"""API views for Web Push subscriptions, notification preferences, inbox, and cron trigger."""
import hmac
from django.conf import settings
from django.utils import timezone
from rest_framework import status
from rest_framework.decorators import api_view, permission_classes, throttle_classes
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import AnonRateThrottle, UserRateThrottle

from .models import Notification, NotificationKind, PushSubscription
from .serializers import (
    NotificationPreferenceSerializer,
    NotificationSerializer,
    PushSubscriptionCreateSerializer,
    PushSubscriptionDeleteSerializer,
)
from .services import (
    create_and_send_notification,
    dispatch_scheduled_notifications,
    get_or_create_preference,
    get_vapid_config,
)


class NotificationTestRateThrottle(UserRateThrottle):
    scope = "notifications_test"


class NotificationCronRateThrottle(AnonRateThrottle):
    scope = "notifications_cron"


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def vapid_public_key_view(_request):
    """GET /api/notifications/vapid-public-key/ — public VAPID key for browser pushManager."""
    public_key, private_key, _subject = get_vapid_config()
    configured = bool(public_key and private_key)
    return Response(
        {
            "configured": configured,
            "public_key": public_key if configured else "",
        }
    )


@api_view(["POST", "DELETE"])
@permission_classes([IsAuthenticated])
def push_subscription_view(request):
    """
    POST   /api/notifications/subscriptions/ — register/refresh a browser push subscription
    DELETE /api/notifications/subscriptions/ — remove a push subscription for the current user
    """
    if request.method == "DELETE":
        serializer = PushSubscriptionDeleteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        endpoint = serializer.validated_data["endpoint"]
        deleted_count, _ = PushSubscription.objects.filter(
            user=request.user, endpoint=endpoint
        ).delete()
        return Response(
            {"message": "Push subscription removed.", "deleted": deleted_count > 0},
            status=status.HTTP_200_OK,
        )

    serializer = PushSubscriptionCreateSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    data = serializer.validated_data
    keys = data["keys"]

    sub, created = PushSubscription.objects.update_or_create(
        endpoint=data["endpoint"],
        defaults={
            "user": request.user,
            "p256dh": keys["p256dh"],
            "auth": keys["auth"],
            "user_agent": data.get("user_agent", "")[:255],
            "is_active": True,
            "last_used_at": timezone.now(),
        },
    )
    get_or_create_preference(request.user)
    return Response(
        {
            "id": str(sub.id),
            "created": created,
            "message": "Push notifications enabled for this device.",
        },
        status=status.HTTP_201_CREATED if created else status.HTTP_200_OK,
    )


@api_view(["GET", "PATCH"])
@permission_classes([IsAuthenticated])
def notification_preferences_view(request):
    """GET/PATCH /api/notifications/preferences/ — read or update user alert settings."""
    pref = get_or_create_preference(request.user)
    if request.method == "GET":
        return Response(NotificationPreferenceSerializer(pref).data)

    serializer = NotificationPreferenceSerializer(pref, data=request.data, partial=True)
    serializer.is_valid(raise_exception=True)
    serializer.save()
    return Response(serializer.data)


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def notification_list_view(request):
    """GET /api/notifications/ — list recent in-app notifications and unread count."""
    raw_limit = request.query_params.get("limit", "20")
    try:
        limit = max(1, min(int(raw_limit), 50))
    except (TypeError, ValueError):
        limit = 20

    qs = Notification.objects.filter(user=request.user)
    unread_count = qs.filter(is_read=False).count()
    items = qs.order_by("-created_at")[:limit]
    return Response(
        {
            "unread_count": unread_count,
            "results": NotificationSerializer(items, many=True).data,
        }
    )


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def notification_mark_read_view(request):
    """POST /api/notifications/mark-read/ — mark one notification or all as read."""
    qs = Notification.objects.filter(user=request.user, is_read=False)
    notif_id = request.data.get("id")
    mark_all = bool(request.data.get("mark_all"))

    if notif_id:
        qs.filter(id=notif_id).update(is_read=True)
    elif mark_all:
        qs.update(is_read=True)
    else:
        return Response(
            {"message": "Provide either 'id' or 'mark_all': true."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    unread_count = Notification.objects.filter(user=request.user, is_read=False).count()
    return Response({"unread_count": unread_count})


@api_view(["POST"])
@permission_classes([IsAuthenticated])
@throttle_classes([NotificationTestRateThrottle])
def send_test_notification_view(request):
    """POST /api/notifications/test/ — send a test alert to bell + subscribed devices."""
    _notif, push_stats = create_and_send_notification(
        user=request.user,
        kind=NotificationKind.TEST,
        title="HisabPoint Test Alert",
        body="Notifications are working! You'll get daily recaps and overdue reminders here.",
        url="/settings",
        tag="hisabpoint-test",
    )
    if push_stats["delivered"] > 0:
        msg = "Test alert delivered to your device and in-app bell."
    else:
        msg = "Test alert added to your in-app bell. Enable Alerts on a device (with VAPID keys set) for phone pop-ups."
    return Response(
        {
            "message": msg,
            "delivered": push_stats["delivered"],
            "failed": push_stats["failed"],
        }
    )


@api_view(["POST"])
@permission_classes([AllowAny])
@throttle_classes([NotificationCronRateThrottle])
def cron_dispatch_view(request):
    """
    POST /api/notifications/cron/dispatch/
    Secret-protected trigger designed for free GitHub Actions cron on Render free tier.
    Requires header: X-Cron-Secret: <NOTIFICATION_CRON_SECRET>
    """
    configured_secret = str(getattr(settings, "NOTIFICATION_CRON_SECRET", "") or "").strip()
    if not configured_secret:
        return Response(
            {"message": "Scheduled dispatch secret is not configured."},
            status=status.HTTP_503_SERVICE_UNAVAILABLE,
        )

    provided_secret = request.headers.get("X-Cron-Secret", "").strip()
    if not provided_secret or not hmac.compare_digest(provided_secret, configured_secret):
        return Response(
            {"message": "Forbidden."},
            status=status.HTTP_403_FORBIDDEN,
        )

    force = bool(request.data.get("force", False))
    stats = dispatch_scheduled_notifications(force=force)
    return Response({"status": "ok", **stats})
