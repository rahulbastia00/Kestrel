from rest_framework import serializers

from organizations.models import Group, Invitation, Membership


class GroupSerializer(serializers.ModelSerializer):
    class Meta:
        model = Group
        fields = ["id", "name", "status", "created_at"]
        read_only_fields = ["id", "created_at"]

    def validate_name(self, value):
        value = value.strip()
        if not value:
            raise serializers.ValidationError("Group name cannot be empty.")
        return value


class InviteBatchSerializer(serializers.Serializer):
    emails = serializers.ListField(child=serializers.EmailField(max_length=254), min_length=1, max_length=100)
    group_ids = serializers.ListField(
        child=serializers.UUIDField(), required=False, allow_empty=True, max_length=50,
    )
    group_id = serializers.UUIDField(required=False, allow_null=True)

    def validate_emails(self, emails):
        return list(dict.fromkeys(email.strip().lower() for email in emails))

    def validate(self, attrs):
        group_ids = list(attrs.get("group_ids") or [])
        legacy_group_id = attrs.get("group_id")
        if legacy_group_id:
            group_ids.append(legacy_group_id)
        group_ids = list(dict.fromkeys(group_ids))
        if not group_ids:
            raise serializers.ValidationError(
                {"group_ids": "Select at least one group for these invitations."}
            )
        attrs["group_ids"] = group_ids
        return attrs


class InvitationSerializer(serializers.ModelSerializer):
    group_ids = serializers.PrimaryKeyRelatedField(source="groups", many=True, read_only=True)
    group_id = serializers.SerializerMethodField()
    delivery_status = serializers.SerializerMethodField()
    delivery_error_code = serializers.SerializerMethodField()

    class Meta:
        model = Invitation
        fields = [
            "id", "email", "status", "group_ids", "group_id", "expires_at",
            "created_at", "delivery_status", "delivery_error_code",
        ]

    def _delivery(self, invite):
        from notifications.models import EmailDelivery
        key = f"invite:{invite.pk}:{invite.email}"
        if invite.resend_count:
            key = f"{key}:resend:{invite.resend_count}"
        return EmailDelivery.objects.for_organization(invite.organization_id).filter(
            idempotency_key=key,
        ).first()

    def get_group_id(self, invite):
        groups = list(invite.groups.all())
        return str(groups[0].pk) if groups else None

    def get_delivery_status(self, invite):
        delivery = self._delivery(invite)
        return delivery.status if delivery else "NOT_QUEUED"

    def get_delivery_error_code(self, invite):
        delivery = self._delivery(invite)
        return delivery.last_error_code if delivery else ""


class MembershipRoleSerializer(serializers.Serializer):
    role = serializers.ChoiceField(choices=Membership.Role.choices)


class MembershipSerializer(serializers.ModelSerializer):
    email = serializers.EmailField(source="user.email", read_only=True)
    group_ids = serializers.PrimaryKeyRelatedField(source="groups", many=True, read_only=True)

    class Meta:
        model = Membership
        fields = ["id", "email", "role", "status", "group_ids", "created_at"]


class AcceptInvitationSerializer(serializers.Serializer):
    invitation_id = serializers.UUIDField()
    organization_id = serializers.UUIDField()
    invite_token = serializers.CharField(max_length=256, write_only=True)
