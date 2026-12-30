from django.urls import path
from .views import (
    cron_dispatch_view,
    notification_list_view,
    notification_mark_read_view,
    notification_preferences_view,
    push_subscription_view,
    send_test_notification_view,
    vapid_public_key_view,
)

urlpatterns = [
    path("", notification_list_view, name="notifications-list"),
    path("vapid-public-key/", vapid_public_key_view, name="notifications-vapid-key"),
    path("subscriptions/", push_subscription_view, name="notifications-subscriptions"),
    path("preferences/", notification_preferences_view, name="notifications-preferences"),
    path("mark-read/", notification_mark_read_view, name="notifications-mark-read"),
    path("test/", send_test_notification_view, name="notifications-test"),
    path("cron/dispatch/", cron_dispatch_view, name="notifications-cron-dispatch"),
]
