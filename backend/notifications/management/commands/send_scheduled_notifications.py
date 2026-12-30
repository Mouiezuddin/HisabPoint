"""Dispatch scheduled daily summaries, overdue bill alerts, and pending due reminders."""
from django.core.management.base import BaseCommand
from notifications.services import dispatch_scheduled_notifications


class Command(BaseCommand):
    help = "Evaluate and send scheduled HisabPoint notifications (in-app + Web Push)."

    def add_arguments(self, parser):
        parser.add_argument(
            "--force",
            action="store_true",
            help="Ignore hour-of-day matching and evaluate all alert types right now.",
        )
        parser.add_argument(
            "--ignore-dedup",
            action="store_true",
            help="Allow re-sending alerts even if one was already sent today (testing only).",
        )

    def handle(self, *args, **options):
        stats = dispatch_scheduled_notifications(
            force=bool(options["force"]),
            ignore_dedup=bool(options["ignore_dedup"]),
        )
        self.stdout.write(
            self.style.SUCCESS(
                "Scheduled notifications finished: "
                f"users_checked={stats['users_checked']} "
                f"created={stats['notifications_created']} "
                f"push_delivered={stats['push_delivered']} "
                f"push_failed={stats['push_failed']}"
            )
        )
