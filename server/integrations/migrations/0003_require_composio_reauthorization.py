from django.db import migrations


def require_composio_reauthorization(apps, schema_editor):
    IntegrationConnection = apps.get_model("integrations", "IntegrationConnection")
    IntegrationConnection.objects.update(
        enabled=False,
        status="NEEDS_REAUTH",
        composio_connected_account_id="",
        composio_auth_config_id="",
        composio_user_id="",
        last_checked_at=None,
        last_error_code="reauth_required",
    )


class Migration(migrations.Migration):
    dependencies = [
        ("integrations", "0002_remove_integrationprobejob_integration_status_7cc604_idx_and_more"),
    ]

    operations = [
        migrations.RunPython(
            require_composio_reauthorization,
            migrations.RunPython.noop,
        ),
    ]
