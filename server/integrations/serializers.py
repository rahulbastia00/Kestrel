import re
from urllib.parse import urlsplit

from rest_framework import serializers

from integrations.models import IntegrationConnection, IntegrationProbeJob

GITHUB_REPO_PATTERN = re.compile(r"^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$")


class IntegrationWriteSerializer(serializers.Serializer):
    provider = serializers.ChoiceField(choices=IntegrationConnection.Provider.choices)
    enabled = serializers.BooleanField(default=True)
    base_url = serializers.URLField(required=False, allow_blank=True, max_length=2048)
    username = serializers.EmailField(required=False, allow_blank=True)
    target_repo = serializers.CharField(required=False, allow_blank=True, max_length=256)
    mcp_endpoint_ref = serializers.CharField(required=False, allow_blank=True, max_length=256)
    credentials = serializers.DictField(
        child=serializers.CharField(allow_blank=False, trim_whitespace=False, max_length=8192),
        required=False,
        write_only=True,
    )

    def validate(self, attrs):
        provider = attrs["provider"]
        credentials = attrs.get("credentials", {})
        if provider == IntegrationConnection.Provider.COMPOSIO:
            if credentials or attrs.get("base_url") or attrs.get("username") or attrs.get("target_repo"):
                raise serializers.ValidationError("Composio stores only enabled and mcp_endpoint_ref configuration.")
            endpoint_ref = attrs.get("mcp_endpoint_ref", "").strip()
            attrs["mcp_endpoint_ref"] = endpoint_ref
            return attrs

        if not credentials:
            raise serializers.ValidationError({"credentials": "Provider credentials are required."})
        if provider == IntegrationConnection.Provider.GITHUB:
            if set(credentials) != {"access_token"} or not credentials["access_token"].strip():
                raise serializers.ValidationError({"credentials": "GitHub requires one access_token value."})
            target_repo = attrs.get("target_repo", "").strip()
            if not GITHUB_REPO_PATTERN.fullmatch(target_repo):
                raise serializers.ValidationError({"target_repo": "Use an owner/repository name."})
            attrs["target_repo"] = target_repo
            if attrs.get("base_url") or attrs.get("username") or attrs.get("mcp_endpoint_ref"):
                raise serializers.ValidationError("GitHub accepts target_repo and access_token only.")
        elif provider == IntegrationConnection.Provider.JIRA:
            if attrs.get("target_repo") or attrs.get("mcp_endpoint_ref"):
                raise serializers.ValidationError("Jira accepts its site URL, account email, and credentials only.")
            credential_keys = set(credentials)
            if credential_keys not in ({"api_token"}, {"access_token"}, {"access_token", "refresh_token"}):
                raise serializers.ValidationError({"credentials": "Jira requires an API token or OAuth access token."})
            if any(not value.strip() for value in credentials.values()):
                raise serializers.ValidationError({"credentials": "Credential values cannot be blank."})
            if "api_token" in credentials and not attrs.get("username", "").strip():
                raise serializers.ValidationError({"username": "Jira API-token auth requires the account email."})
            parsed = urlsplit(attrs.get("base_url", ""))
            host = (parsed.hostname or "").lower()
            if parsed.scheme != "https" or not (host == "atlassian.net" or host.endswith(".atlassian.net")):
                raise serializers.ValidationError({"base_url": "Use an HTTPS Atlassian Cloud site URL."})
            if parsed.username or parsed.password or parsed.query or parsed.fragment:
                raise serializers.ValidationError({"base_url": "Jira URL cannot contain credentials or query data."})
            attrs["base_url"] = f"https://{host}"
            attrs["mcp_endpoint_ref"] = ""
        return attrs


class IntegrationConnectionSerializer(serializers.ModelSerializer):
    class Meta:
        model = IntegrationConnection
        fields = [
            "id", "organization_id", "provider", "status", "enabled", "base_url", "username",
            "target_repo", "mcp_endpoint_ref", "last_checked_at", "last_error_code", "created_at", "updated_at",
        ]
        read_only_fields = fields


class IntegrationProbeJobSerializer(serializers.ModelSerializer):
    class Meta:
        model = IntegrationProbeJob
        fields = ["id", "connection_id", "status", "attempts", "last_error_code", "created_at", "updated_at"]
        read_only_fields = fields
