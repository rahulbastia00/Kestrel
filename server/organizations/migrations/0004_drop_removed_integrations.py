from django.db import migrations


class Migration(migrations.Migration):
    dependencies = [
        ("organizations", "0003_invitation_multi_groups_and_resend_count"),
    ]

    operations = [
        migrations.RunSQL(
            "DROP TABLE IF EXISTS integrations_integrationprobejob;",
            migrations.RunSQL.noop,
        ),
        migrations.RunSQL(
            "DROP TABLE IF EXISTS integrations_integrationconnection;",
            migrations.RunSQL.noop,
        ),
    ]
