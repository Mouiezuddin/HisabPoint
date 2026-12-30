"""Generate a fresh VAPID key pair for Web Push (paste into Render / .env)."""
import base64
from cryptography.hazmat.primitives import serialization
from django.core.management.base import BaseCommand
from py_vapid import Vapid


class Command(BaseCommand):
    help = "Generate URL-safe base64 VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY for Web Push."

    def handle(self, *args, **options):
        vapid = Vapid()
        vapid.generate_keys()

        private_raw = vapid.private_key.private_numbers().private_value.to_bytes(32, "big")
        public_raw = vapid.public_key.public_bytes(
            encoding=serialization.Encoding.X962,
            format=serialization.PublicFormat.UncompressedPoint,
        )

        private_key = base64.urlsafe_b64encode(private_raw).rstrip(b"=").decode("ascii")
        public_key = base64.urlsafe_b64encode(public_raw).rstrip(b"=").decode("ascii")

        self.stdout.write(self.style.SUCCESS("Generated new VAPID key pair:\n"))
        self.stdout.write(f"VAPID_PUBLIC_KEY={public_key}\n")
        self.stdout.write(f"VAPID_PRIVATE_KEY={private_key}\n")
        self.stdout.write("VAPID_SUBJECT=mailto:support@hisabpoint.app\n")
        self.stdout.write(
            "\nAdd these values to backend/.env (local) and Render Environment Variables (production)."
        )
