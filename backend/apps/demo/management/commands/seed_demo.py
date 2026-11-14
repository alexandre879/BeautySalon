import os
import time

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError

from apps.demo.seed import seed_demo

DEV_DEMO_PASSWORD = "LumiereDemo2026!"


class Command(BaseCommand):
    help = (
        "Create (or with --reset rebuild) the demonstration salons. Only tenants flagged is_demo are ever "
        "touched; real salons are never modified."
    )

    def add_arguments(self, parser):
        parser.add_argument("--reset", action="store_true", help="Delete and rebuild existing demo salons.")
        parser.add_argument("--password", default=os.environ.get("DEMO_PASSWORD", ""),
                            help="Password for demo staff accounts (env DEMO_PASSWORD).")
        parser.add_argument("--only", default="", help="Seed only this demo salon slug (e.g. studio7).")
        parser.add_argument("--superadmin-email", default=os.environ.get("SUPERADMIN_EMAIL", ""))
        parser.add_argument("--superadmin-password", default=os.environ.get("SUPERADMIN_PASSWORD", ""))

    def handle(self, *args, reset=False, password="", superadmin_email="", superadmin_password="", only="", **options):
        if not password:
            if not settings.DEBUG:
                raise CommandError("Set --password (or DEMO_PASSWORD) for demo accounts in production.")
            password = DEV_DEMO_PASSWORD
        if superadmin_email and not superadmin_password:
            raise CommandError("--superadmin-password is required with --superadmin-email.")
        started = time.monotonic()
        self.stdout.write("Seeding demonstration salons…")
        try:
            seed_demo(self.stdout, password=password, reset=reset, superadmin_email=superadmin_email or None,
                      superadmin_password=superadmin_password or None, only=only or None)
        except RuntimeError as exc:
            raise CommandError(str(exc)) from exc
        self.stdout.write(self.style.SUCCESS(f"Done in {time.monotonic() - started:.1f}s."))
