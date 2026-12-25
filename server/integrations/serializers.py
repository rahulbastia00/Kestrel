from rest_framework import serializers

from integrations.models import IntegrationConnection


class IntegrationConnectSerializer(serializers.Serializer):
    provider = serializers.ChoiceField(choices=IntegrationConnection.Provider.choices)


class IntegrationConnectionSerializer(serializers.ModelSerializer):
    class Meta:
        model = IntegrationConnection
        fields = [
            "id",
            "organization_id",
            "provider",
            "status",
            "enabled",
            "composio_connected_account_id",
            "composio_auth_config_id",
            "last_checked_at",
            "last_error_code",
            "created_at",
            "updated_at",
        ]
        read_only_fields = fields
