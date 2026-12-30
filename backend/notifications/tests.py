"""Unit and API tests for Web Push notifications, preferences, inbox, security, and cron."""
import base64
from datetime import timedelta
from decimal import Decimal
import json
from unittest.mock import MagicMock, patch

from cryptography.hazmat.primitives import serialization
from django.contrib.auth import get_user_model
from django.test import override_settings
from django.utils import timezone
from py_vapid import Vapid
from pywebpush import WebPushException
from rest_framework import status
from rest_framework.test import APITestCase

from billing.models import Invoice, InvoiceStatus, PaymentMode
from customers.models import Customer
from ledger.models import Transaction, TransactionType
from notifications.models import Notification, NotificationKind, PushSubscription
from notifications.services import dispatch_scheduled_notifications

User = get_user_model()


def _make_vapid_keys() -> tuple[str, str]:
    vapid = Vapid()
    vapid.generate_keys()
    priv = vapid.private_key.private_numbers().private_value.to_bytes(32, "big")
    pub = vapid.public_key.public_bytes(
        serialization.Encoding.X962,
        serialization.PublicFormat.UncompressedPoint,
    )
    return (
        base64.urlsafe_b64encode(pub).rstrip(b"=").decode("ascii"),
        base64.urlsafe_b64encode(priv).rstrip(b"=").decode("ascii"),
    )


def _make_fake_keys() -> dict[str, str]:
    p256dh = base64.urlsafe_b64encode(b"\x04" + b"\x11" * 64).rstrip(b"=").decode("ascii")
    auth = base64.urlsafe_b64encode(b"\x22" * 16).rstrip(b"=").decode("ascii")
    return {"p256dh": p256dh, "auth": auth}


class NotificationAPITests(APITestCase):
    def setUp(self):
        self.pub_key, self.priv_key = _make_vapid_keys()
        self.user_a = User.objects.create_user(
            email="shopkeeper-a@example.com",
            name="Shop A",
            password="StrongPassword123!",
        )
        self.user_b = User.objects.create_user(
            email="shopkeeper-b@example.com",
            name="Shop B",
            password="StrongPassword123!",
        )
        self.endpoint = "https://fcm.googleapis.com/fcm/send/example-token-12345"

    def test_vapid_key_endpoint_reports_configured_state(self):
        self.client.force_authenticate(user=self.user_a)
        with override_settings(VAPID_PUBLIC_KEY=self.pub_key, VAPID_PRIVATE_KEY=self.priv_key):
            res = self.client.get("/api/notifications/vapid-public-key/")
            self.assertEqual(res.status_code, status.HTTP_200_OK)
            self.assertTrue(res.data["configured"])
            self.assertEqual(res.data["public_key"], self.pub_key)

        with override_settings(VAPID_PUBLIC_KEY="", VAPID_PRIVATE_KEY=""):
            res = self.client.get("/api/notifications/vapid-public-key/")
            self.assertEqual(res.status_code, status.HTTP_200_OK)
            self.assertFalse(res.data["configured"])
            self.assertEqual(res.data["public_key"], "")

    def test_subscription_rejects_ssrf_and_http_endpoints(self):
        self.client.force_authenticate(user=self.user_a)
        bad_endpoints = [
            "http://fcm.googleapis.com/fcm/send/insecure",
            "https://localhost/internal",
            "https://127.0.0.1/hook",
            "https://169.254.169.254/latest/meta-data/",
            "https://evil.example.com/push",
        ]
        for bad in bad_endpoints:
            res = self.client.post(
                "/api/notifications/subscriptions/",
                {"endpoint": bad, "keys": _make_fake_keys()},
                format="json",
            )
            self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST, f"Should reject {bad}")

    def test_subscribe_unsubscribe_and_tenant_isolation(self):
        self.client.force_authenticate(user=self.user_a)
        res = self.client.post(
            "/api/notifications/subscriptions/",
            {
                "endpoint": self.endpoint,
                "keys": _make_fake_keys(),
                "user_agent": "TestBrowser/1.0",
            },
            format="json",
        )
        self.assertEqual(res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(PushSubscription.objects.filter(user=self.user_a, is_active=True).count(), 1)

        # User B cannot delete User A's subscription
        self.client.force_authenticate(user=self.user_b)
        del_res = self.client.delete(
            "/api/notifications/subscriptions/",
            {"endpoint": self.endpoint},
            format="json",
        )
        self.assertEqual(del_res.status_code, status.HTTP_200_OK)
        self.assertFalse(del_res.data["deleted"])
        self.assertEqual(PushSubscription.objects.filter(user=self.user_a).count(), 1)

        # User A can delete their own subscription
        self.client.force_authenticate(user=self.user_a)
        del_res = self.client.delete(
            "/api/notifications/subscriptions/",
            {"endpoint": self.endpoint},
            format="json",
        )
        self.assertEqual(del_res.status_code, status.HTTP_200_OK)
        self.assertTrue(del_res.data["deleted"])
        self.assertEqual(PushSubscription.objects.filter(user=self.user_a).count(), 0)

    def test_preferences_update_and_validation(self):
        self.client.force_authenticate(user=self.user_a)
        res = self.client.get("/api/notifications/preferences/")
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertFalse(res.data["show_amounts_in_push"])
        self.assertEqual(res.data["daily_summary_hour"], 21)

        patch_res = self.client.patch(
            "/api/notifications/preferences/",
            {"daily_summary_hour": 20, "due_days_threshold": 14, "show_amounts_in_push": True},
            format="json",
        )
        self.assertEqual(patch_res.status_code, status.HTTP_200_OK)
        self.assertEqual(patch_res.data["daily_summary_hour"], 20)
        self.assertEqual(patch_res.data["due_days_threshold"], 14)
        self.assertTrue(patch_res.data["show_amounts_in_push"])

        bad_res = self.client.patch(
            "/api/notifications/preferences/",
            {"daily_summary_hour": 25},
            format="json",
        )
        self.assertEqual(bad_res.status_code, status.HTTP_400_BAD_REQUEST)

    @patch("pywebpush.webpush")
    def test_test_notification_sends_push_and_deactivates_410_subscription(self, mock_webpush):
        self.client.force_authenticate(user=self.user_a)
        sub = PushSubscription.objects.create(
            user=self.user_a,
            endpoint=self.endpoint,
            **_make_fake_keys(),
        )
        with override_settings(
            VAPID_PUBLIC_KEY=self.pub_key,
            VAPID_PRIVATE_KEY=self.priv_key,
            VAPID_SUBJECT="mailto:test@example.com",
        ):
            res = self.client.post("/api/notifications/test/")
            self.assertEqual(res.status_code, status.HTTP_200_OK)
            self.assertEqual(res.data["delivered"], 1)
            self.assertEqual(res.data["failed"], 0)
            self.assertTrue(mock_webpush.called)

            # Simulate 410 Gone from push service
            resp_410 = MagicMock()
            resp_410.status_code = 410
            mock_webpush.side_effect = WebPushException("Gone", response=resp_410)
            res_gone = self.client.post("/api/notifications/test/")
            self.assertEqual(res_gone.status_code, status.HTTP_200_OK)
            self.assertEqual(res_gone.data["failed"], 1)
            sub.refresh_from_db()
            self.assertFalse(sub.is_active)

    def test_inbox_list_and_mark_read_are_tenant_isolated(self):
        n1 = Notification.objects.create(
            user=self.user_a,
            kind=NotificationKind.DAILY_SUMMARY,
            title="Shop A summary",
            body="Summary body",
            url="/reports",
        )
        Notification.objects.create(
            user=self.user_b,
            kind=NotificationKind.DAILY_SUMMARY,
            title="Shop B summary",
            body="Other shop body",
            url="/reports",
        )
        self.client.force_authenticate(user=self.user_a)
        list_res = self.client.get("/api/notifications/")
        self.assertEqual(list_res.status_code, status.HTTP_200_OK)
        self.assertEqual(list_res.data["unread_count"], 1)
        self.assertEqual(len(list_res.data["results"]), 1)
        self.assertEqual(list_res.data["results"][0]["title"], "Shop A summary")

        mark_res = self.client.post("/api/notifications/mark-read/", {"id": str(n1.id)}, format="json")
        self.assertEqual(mark_res.status_code, status.HTTP_200_OK)
        self.assertEqual(mark_res.data["unread_count"], 0)

    def test_scheduled_dispatch_is_idempotent_and_privacy_safe_by_default(self):
        today = timezone.localdate()
        customer = Customer.objects.create(user=self.user_a, name="Ramesh Private", phone="9876543210")
        Transaction.objects.create(
            customer=customer,
            type=TransactionType.CREDIT,
            amount=Decimal("500.00"),
            transaction_date=today,
            created_by=self.user_a,
        )
        stale_customer = Customer.objects.create(user=self.user_a, name="Suresh Old", phone="9999999999")
        Transaction.objects.create(
            customer=stale_customer,
            type=TransactionType.CREDIT,
            amount=Decimal("1200.00"),
            transaction_date=today - timedelta(days=10),
            created_by=self.user_a,
        )
        Invoice.objects.create(
            user=self.user_a,
            customer=customer,
            customer_name=customer.name,
            invoice_number="INV-9001",
            invoice_date=today - timedelta(days=15),
            due_date=today - timedelta(days=3),
            payment_status=InvoiceStatus.UNPAID,
            payment_mode=PaymentMode.CREDIT,
            total_amount=Decimal("500.00"),
            paid_amount=Decimal("0.00"),
        )
        PushSubscription.objects.create(
            user=self.user_a,
            endpoint=self.endpoint,
            **_make_fake_keys(),
        )

        with patch("pywebpush.webpush") as mock_webpush, override_settings(
            VAPID_PUBLIC_KEY=self.pub_key,
            VAPID_PRIVATE_KEY=self.priv_key,
        ):
            first = dispatch_scheduled_notifications(force=True)
            self.assertEqual(first["notifications_created"], 3)
            self.assertEqual(first["push_delivered"], 3)

            # Lock-screen push payload must NOT leak customer name or rupee amounts by default
            for call in mock_webpush.call_args_list:
                sent_payload = json.loads(call.kwargs["data"])
                combined = f"{sent_payload['title']} {sent_payload['body']}"
                self.assertNotIn("Ramesh", combined)
                self.assertNotIn("Suresh", combined)
                self.assertNotIn("₹", combined)

            # Running a second time same day creates zero duplicates
            second = dispatch_scheduled_notifications(force=True)
            self.assertEqual(second["notifications_created"], 0)
            self.assertEqual(Notification.objects.filter(user=self.user_a).count(), 3)

    def test_cron_endpoint_auth_protection(self):
        with override_settings(NOTIFICATION_CRON_SECRET=""):
            res = self.client.post("/api/notifications/cron/dispatch/")
            self.assertEqual(res.status_code, status.HTTP_503_SERVICE_UNAVAILABLE)

        with override_settings(NOTIFICATION_CRON_SECRET="super-secret-cron-token"):
            res = self.client.post("/api/notifications/cron/dispatch/")
            self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)

            res = self.client.post(
                "/api/notifications/cron/dispatch/",
                HTTP_X_CRON_SECRET="wrong-token",
            )
            self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)

            res = self.client.post(
                "/api/notifications/cron/dispatch/",
                {"force": True},
                format="json",
                HTTP_X_CRON_SECRET="super-secret-cron-token",
            )
            self.assertEqual(res.status_code, status.HTTP_200_OK)
            self.assertEqual(res.data["status"], "ok")
