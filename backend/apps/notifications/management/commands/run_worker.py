import logging
import signal
import time

from django.conf import settings
from django.core.management.base import BaseCommand
from django.db import close_old_connections

from apps.notifications.worker import run_once

logger = logging.getLogger("apps.notifications")


class Command(BaseCommand):
    help = "Deliver queued notifications and schedule appointment reminders."

    def add_arguments(self, parser):
        parser.add_argument("--once", action="store_true", help="Run a single iteration and exit (for cron).")
        parser.add_argument("--interval", type=int, default=settings.NOTIFICATION_WORKER_INTERVAL_SECONDS)

    def handle(self, *args, once=False, interval=15, **options):
        running = {"value": True}

        def stop(*_):
            running["value"] = False

        signal.signal(signal.SIGTERM, stop)
        signal.signal(signal.SIGINT, stop)
        self.stdout.write(self.style.SUCCESS(f"Notification worker started (interval {interval}s)."))
        while running["value"]:
            close_old_connections()
            try:
                stats = run_once()
                if any(stats.values()):
                    logger.info("Worker iteration: %s", stats)
            except Exception:  # noqa: BLE001 - keep the worker alive
                logger.exception("Worker iteration failed")
            if once:
                break
            for _ in range(interval):
                if not running["value"]:
                    break
                time.sleep(1)
        self.stdout.write("Notification worker stopped.")
