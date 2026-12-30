"""Web Push delivery service and scheduled alert dispatcher."""
from datetime import timedelta
from decimal import Decimal
import json
import logging
from typing import Any

from django.conf import settings
from django.contrib.auth import get_user_model
from django.db import IntegrityError, transaction
from django.db.models import DecimalField, Max, Q, Sum, Value, Count
from django.db.models.functions import Coalesce
from django.utils import timezone

from billing.models import Invoice, InvoiceStatus
from customers.models import Customer, CustomerStatus
from customers.services import annotate_customer_balance
from ledger.models import Transaction, TransactionType
from .models import Notification, NotificationKind, NotificationPreference, PushSubscription
from .validators import is_allowed_push_endpoint, sanitize_notification_url

logger = logging.getLogger(__name__)
User = get_user_model()


def get_vapid_config() -> tuple[str, str, str]:
    public_key = str(getattr(settings, "VAPID_PUBLIC_KEY", "") or "").strip()
    private_key = str(getattr(settings, "VAPID_PRIVATE_KEY", "") or "").strip()
    subject = str(getattr(settings, "VAPID_SUBJECT", "") or "mailto:support@hisabpoint.app").strip()
    return public_key, private_key, subject


def is_vapid_configured() -> bool:
    public_key, private_key, _subject = get_vapid_config()
    return bool(public_key and private_key)


def get_or_create_preference(user: Any) -> NotificationPreference:
    pref, _created = NotificationPreference.objects.get_or_create(user=user)
    return pref


def send_web_push_to_user(
    user: Any,
    title: str,
    body: str,
    url: str = "/dashboard",
    tag: str = "hisabpoint-general",
) -> dict[str, int]:
    """
    Send a Web Push payload to all active subscriptions belonging to `user`.
    Deactivates subscriptions that push services report as gone (404 / 410).
    """
    public_key, private_key, subject = get_vapid_config()
    if not (public_key and private_key):
        return {"delivered": 0, "failed": 0}

    pref = get_or_create_preference(user)
    if not pref.push_enabled:
        return {"delivered": 0, "failed": 0}

    from pywebpush import WebPushException, webpush  # Lazy import keeps startup fast

    subscriptions = list(PushSubscription.objects.filter(user=user, is_active=True))
    if not subscriptions:
        return {"delivered": 0, "failed": 0}

    payload = json.dumps(
        {
            "title": title[:160],
            "body": body[:500],
            "url": sanitize_notification_url(url),
            "tag": tag[:80],
        },
        ensure_ascii=False,
    )

    delivered = 0
    failed = 0
    now = timezone.now()

    for sub in subscriptions:
        if not is_allowed_push_endpoint(sub.endpoint):
            sub.is_active = False
            sub.save(update_fields=["is_active"])
            failed += 1
            continue

        subscription_info = {
            "endpoint": sub.endpoint,
            "keys": {
                "p256dh": sub.p256dh,
                "auth": sub.auth,
            },
        }
        try:
            webpush(
                subscription_info=subscription_info,
                data=payload,
                vapid_private_key=private_key,
                vapid_claims={"sub": subject},  # Fresh dict per call (pywebpush mutates it)
                ttl=86400,  # Keep undelivered alerts for 24h while phone is offline
                timeout=10,
            )
            sub.last_used_at = now
            sub.save(update_fields=["last_used_at"])
            delivered += 1
        except WebPushException as exc:
            status_code = getattr(getattr(exc, "response", None), "status_code", None)
            if status_code in (404, 410):
                sub.is_active = False
                sub.save(update_fields=["is_active"])
                logger.info("Deactivated expired push subscription %s (HTTP %s)", sub.id, status_code)
            else:
                logger.warning("WebPush delivery failed for subscription %s (HTTP %s): %s", sub.id, status_code, exc)
            failed += 1
        except Exception:
            logger.exception("Unexpected error delivering WebPush for subscription %s", sub.id)
            failed += 1

    return {"delivered": delivered, "failed": failed}


def create_and_send_notification(
    user: Any,
    kind: str,
    title: str,
    body: str,
    url: str = "/dashboard",
    push_body: str | None = None,
    dedup_key: str = "",
    tag: str | None = None,
) -> tuple[Notification | None, dict[str, int]]:
    """
    Persist an in-app notification (idempotently when `dedup_key` is provided)
    and attempt Web Push delivery if newly created.
    """
    safe_url = sanitize_notification_url(url)

    try:
        with transaction.atomic():
            notification = Notification.objects.create(
                user=user,
                kind=kind,
                title=title[:160],
                body=body[:500],
                url=safe_url,
                dedup_key=dedup_key[:120],
            )
    except IntegrityError:
        # Duplicate notification for this user/day already exists
        return None, {"delivered": 0, "failed": 0}

    push_stats = send_web_push_to_user(
        user=user,
        title=title,
        body=push_body if push_body is not None else body,
        url=safe_url,
        tag=tag or f"hisabpoint-{kind}",
    )
    return notification, push_stats


def _format_inr(amount: Decimal) -> str:
    return f"₹{amount:,.2f}".rstrip("0").rstrip(".") if amount == amount.to_integral() else f"₹{amount:,.2f}"


def dispatch_scheduled_notifications(
    force: bool = False,
    ignore_dedup: bool = False,
) -> dict[str, int]:
    """
    Evaluate daily summaries, overdue invoices, and stale pending customer dues
    in Asia/Kolkata time and dispatch in-app + Web Push notifications idempotently.
    """
    now_local = timezone.localtime(timezone.now())
    today = now_local.date()
    current_hour = now_local.hour

    stats = {
        "users_checked": 0,
        "notifications_created": 0,
        "push_delivered": 0,
        "push_failed": 0,
    }

    output_field = DecimalField(max_digits=12, decimal_places=2)
    zero = Value(Decimal("0.00"), output_field=output_field)

    users = (
        User.objects.filter(is_active=True)
        .filter(
            Q(push_subscriptions__is_active=True)
            | Q(notification_preference__isnull=False)
            | Q(customers__status=CustomerStatus.ACTIVE)
            | Q(invoices__isnull=False)
        )
        .distinct()
    )

    for user in users:
        stats["users_checked"] += 1
        pref = get_or_create_preference(user)

        # 1. Daily Khata Summary
        if pref.daily_summary_enabled and (force or current_hour == pref.daily_summary_hour):
            agg = Transaction.objects.filter(
                customer__user=user,
                customer__status=CustomerStatus.ACTIVE,
                transaction_date=today,
            ).aggregate(
                today_given=Coalesce(Sum("amount", filter=Q(type=TransactionType.CREDIT)), zero)
                - Coalesce(
                    Sum("amount", filter=Q(type=TransactionType.REVERSAL, reversal_of__type=TransactionType.CREDIT)),
                    zero,
                ),
                today_received=Coalesce(Sum("amount", filter=Q(type=TransactionType.PAYMENT)), zero)
                - Coalesce(
                    Sum("amount", filter=Q(type=TransactionType.REVERSAL, reversal_of__type=TransactionType.PAYMENT)),
                    zero,
                ),
                today_count=Count("id", filter=~Q(type=TransactionType.REVERSAL)),
            )

            today_count = int(agg["today_count"] or 0)
            today_given = Decimal(str(agg["today_given"] or "0"))
            today_received = Decimal(str(agg["today_received"] or "0"))

            if today_count > 0:
                in_app_body = (
                    f"{today_count} entr{'y' if today_count == 1 else 'ies'} today — "
                    f"{_format_inr(today_given)} given, {_format_inr(today_received)} received."
                )
                push_body = (
                    in_app_body
                    if pref.show_amounts_in_push
                    else f"{today_count} entr{'y' if today_count == 1 else 'ies'} recorded today. Tap to view your summary."
                )
                dedup = "" if ignore_dedup else f"daily_summary:{today.isoformat()}"
                notif, push_stats = create_and_send_notification(
                    user=user,
                    kind=NotificationKind.DAILY_SUMMARY,
                    title="Daily Khata Summary",
                    body=in_app_body,
                    push_body=push_body,
                    url="/reports",
                    dedup_key=dedup,
                    tag=f"daily-summary-{today.isoformat()}",
                )
                if notif:
                    stats["notifications_created"] += 1
                    stats["push_delivered"] += push_stats["delivered"]
                    stats["push_failed"] += push_stats["failed"]

        # 2. Overdue Invoices (default 9 AM IST)
        if pref.invoice_due_enabled and (force or current_hour == 9):
            overdue_qs = Invoice.objects.filter(
                user=user,
                payment_status__in=[InvoiceStatus.UNPAID, InvoiceStatus.PARTIALLY_PAID],
                due_date__lt=today,
            )
            overdue_agg = overdue_qs.aggregate(
                count=Count("id"),
                total=Coalesce(Sum("total_amount"), zero),
                paid=Coalesce(Sum("paid_amount"), zero),
            )
            overdue_count = int(overdue_agg["count"] or 0)
            if overdue_count > 0:
                overdue_due = Decimal(str(overdue_agg["total"] or "0")) - Decimal(str(overdue_agg["paid"] or "0"))
                in_app_body = (
                    f"{overdue_count} bill{'s are' if overdue_count != 1 else ' is'} past due date "
                    f"({_format_inr(max(overdue_due, Decimal('0')))} pending)."
                )
                push_body = (
                    in_app_body
                    if pref.show_amounts_in_push
                    else f"{overdue_count} bill{'s are' if overdue_count != 1 else ' is'} overdue. Tap to review."
                )
                dedup = "" if ignore_dedup else f"overdue_invoice:{today.isoformat()}"
                notif, push_stats = create_and_send_notification(
                    user=user,
                    kind=NotificationKind.OVERDUE_INVOICE,
                    title="Overdue Bills Alert",
                    body=in_app_body,
                    push_body=push_body,
                    url="/invoices",
                    dedup_key=dedup,
                    tag=f"overdue-invoice-{today.isoformat()}",
                )
                if notif:
                    stats["notifications_created"] += 1
                    stats["push_delivered"] += push_stats["delivered"]
                    stats["push_failed"] += push_stats["failed"]

        # 3. Pending Customer Dues (default 10 AM IST)
        if pref.due_alerts_enabled and (force or current_hour == 10):
            cutoff_date = today - timedelta(days=pref.due_days_threshold)
            stale_customers = (
                annotate_customer_balance(
                    Customer.objects.filter(user=user, status=CustomerStatus.ACTIVE)
                )
                .annotate(last_txn_date=Max("transactions__transaction_date"))
                .filter(_balance__gt=Decimal("0.00"), last_txn_date__lte=cutoff_date)
                .values("_balance")
            )
            stale_count = 0
            stale_total = Decimal("0.00")
            for row in stale_customers:
                stale_count += 1
                stale_total += Decimal(str(row["_balance"]))

            if stale_count > 0:
                in_app_body = (
                    f"{stale_count} customer{'s have' if stale_count != 1 else ' has'} pending dues "
                    f"({_format_inr(stale_total)}) with no activity for {pref.due_days_threshold}+ days."
                )
                push_body = (
                    in_app_body
                    if pref.show_amounts_in_push
                    else f"{stale_count} customer{'s have' if stale_count != 1 else ' has'} pending dues for {pref.due_days_threshold}+ days. Tap to review."
                )
                dedup = "" if ignore_dedup else f"stale_due:{today.isoformat()}"
                notif, push_stats = create_and_send_notification(
                    user=user,
                    kind=NotificationKind.STALE_DUE,
                    title="Pending Customer Dues",
                    body=in_app_body,
                    push_body=push_body,
                    url="/customers",
                    dedup_key=dedup,
                    tag=f"stale-due-{today.isoformat()}",
                )
                if notif:
                    stats["notifications_created"] += 1
                    stats["push_delivered"] += push_stats["delivered"]
                    stats["push_failed"] += push_stats["failed"]

    return stats
