import time

from django.core.management.base import BaseCommand

from meetings.jobs import process_next_room_job


class Command(BaseCommand):
    help = "Process queued LiveKit meeting room lifecycle jobs."

    def add_arguments(self, parser):
        parser.add_argument("--once", action="store_true", help="Process at most one job and exit.")
        parser.add_argument("--poll-seconds", type=int, default=2)

    def handle(self, *args, **options):
        while True:
            worked = process_next_room_job()
            if options["once"]:
                self.stdout.write("Processed one room job." if worked else "No room job was ready.")
                return
            if not worked:
                time.sleep(max(1, options["poll_seconds"]))
