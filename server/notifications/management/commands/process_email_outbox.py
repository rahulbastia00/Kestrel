import time

from django.core.management.base import BaseCommand

from notifications.outbox import process_next_delivery


class Command(BaseCommand):
    help = "Deliver queued email through Resend with retry and idempotency support."

    def add_arguments(self, parser):
        parser.add_argument("--once", action="store_true")
        parser.add_argument("--poll-seconds", type=float, default=1.0)

    def handle(self, *args, **options):
        while True:
            processed = process_next_delivery()
            if options["once"]:
                return
            if not processed:
                time.sleep(max(0.1, options["poll_seconds"]))
