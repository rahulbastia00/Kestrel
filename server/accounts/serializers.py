from rest_framework import serializers

from accounts.models import User
from accounts.services import validate_new_password
from organizations.models import Membership, OnboardingProfile


class SignupSerializer(serializers.Serializer):
    email = serializers.EmailField(max_length=254)
    password = serializers.CharField(write_only=True, trim_whitespace=False, max_length=128)
    invitation_id = serializers.UUIDField(required=False)
    organization_id = serializers.UUIDField(required=False)
    invite_token = serializers.CharField(required=False, write_only=True, max_length=256)

    def validate_email(self, value):
        return value.strip().lower()

    def validate(self, attrs):
        invite_fields = {"invitation_id", "organization_id", "invite_token"}
        if any(field in attrs for field in invite_fields) and not invite_fields.issubset(attrs):
            raise serializers.ValidationError("All invitation fields are required together.")
        validate_new_password(attrs["password"], user=User(email=attrs["email"]))
        return attrs


class VerifyEmailSerializer(serializers.Serializer):
    email = serializers.EmailField(max_length=254)
    code = serializers.RegexField(regex=r"^\d{6}$", trim_whitespace=True)
    invitation_id = serializers.UUIDField(required=False)

    def validate_email(self, value):
        return value.strip().lower()


class ResendOTPSerializer(serializers.Serializer):
    email = serializers.EmailField(max_length=254)
    invitation_id = serializers.UUIDField(required=False)

    def validate_email(self, value):
        return value.strip().lower()


class LoginSerializer(serializers.Serializer):
    email = serializers.EmailField(max_length=254)
    password = serializers.CharField(write_only=True, trim_whitespace=False, max_length=128)

    def validate_email(self, value):
        return value.strip().lower()


class ChangeEmailRequestSerializer(serializers.Serializer):
    new_email = serializers.EmailField(max_length=254)

    def validate_new_email(self, value):
        return value.strip().lower()


class ChangeEmailVerifySerializer(serializers.Serializer):
    code = serializers.RegexField(regex=r"^\d{6}$", trim_whitespace=True)


class OnboardingProfileSerializer(serializers.ModelSerializer):
    organization_id = serializers.UUIDField(source="organization.id", read_only=True)
    organization_email = serializers.EmailField(source="user.email", read_only=True)
    organization_email_verified = serializers.SerializerMethodField()
    terms_accepted = serializers.BooleanField(write_only=True, required=False)

    class Meta:
        model = OnboardingProfile
        fields = [
            "organization_id",
            "name",
            "company_name",
            "avatar_url",
            "status",
            "organization_email",
            "organization_email_verified",
            "terms_accepted",
            "terms_accepted_at",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["status", "terms_accepted_at", "created_at", "updated_at"]

    def get_organization_email_verified(self, profile):
        return profile.user.email_verified_at is not None


class AuthMeUserSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = ["id", "email", "email_verified_at"]
        read_only_fields = fields


class AuthMeMembershipSerializer(serializers.ModelSerializer):
    organization = serializers.SerializerMethodField()
    group_ids = serializers.PrimaryKeyRelatedField(source="groups", many=True, read_only=True)
    profile = serializers.SerializerMethodField()

    class Meta:
        model = Membership
        fields = ["id", "organization", "role", "status", "group_ids", "profile", "created_at"]
        read_only_fields = fields

    def get_organization(self, membership):
        org = membership.organization
        return {"id": str(org.id), "name": org.name, "status": org.status}

    def get_profile(self, membership):
        profile = self.context["profiles"].get((membership.organization_id, membership.user_id))
        return OnboardingProfileSerializer(profile).data if profile else None


class AuthMeSerializer(serializers.Serializer):
    user = AuthMeUserSerializer(read_only=True)
    memberships = AuthMeMembershipSerializer(many=True, read_only=True)
