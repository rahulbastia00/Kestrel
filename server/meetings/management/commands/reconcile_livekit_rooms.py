from django.core.management.base import BaseCommand, CommandError

from meetings.jobs import reconcile_rooms


class Command(BaseCommand):
    help = "Reconcile Kestrel-owned LiveKit rooms with meeting lifecycle state."

    def handle(self, *args, **options):
        try:
            result = reconcile_rooms()
        except Exception as error:
            raise CommandError(f"LiveKit reconciliation failed ({type(error).__name__}).") from None
        self.stdout.write(
            f"Reconciled {result['rooms_seen']} Kestrel rooms; "
            f"deleted {result['stale_rooms_deleted']} stale rooms."
        )
