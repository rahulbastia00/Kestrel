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
    group_id = serializers.UUIDField(required=False, allow_null=True)

    def validate_emails(self, emails):
        return list(dict.fromkeys(email.strip().lower() for email in emails))


class InvitationSerializer(serializers.ModelSerializer):
    delivery_status = serializers.SerializerMethodField()

    class Meta:
        model = Invitation
        fields = ["id", "email", "status", "group_id", "expires_at", "created_at", "delivery_status"]

    def get_delivery_status(self, invite):
        from notifications.models import EmailDelivery
        delivery = EmailDelivery.objects.for_organization(invite.organization_id).filter(
            idempotency_key=f"invite:{invite.pk}:{invite.email}",
        ).first()
        return delivery.status if delivery else "NOT_QUEUED"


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
