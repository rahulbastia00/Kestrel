import time

from django.core.management.base import BaseCommand

from integrations.services import process_next_probe


class Command(BaseCommand):
    help = "Process queued read-only Jira and GitHub integration probes."

    def add_arguments(self, parser):
        parser.add_argument("--continuous", action="store_true")
        parser.add_argument("--idle-seconds", type=float, default=2)

    def handle(self, *args, **options):
        while True:
            did_work = process_next_probe()
            if not did_work and not options["continuous"]:
                return
            if not did_work:
                time.sleep(max(0.1, options["idle_seconds"]))
