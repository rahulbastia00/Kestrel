from rest_framework import serializers

from accounts.models import User
from accounts.services import validate_new_password
from organizations.models import OnboardingProfile


class SignupSerializer(serializers.Serializer):
    email = serializers.EmailField(max_length=254)
    password = serializers.CharField(write_only=True, trim_whitespace=False, max_length=128)

    def validate_email(self, value):
        return value.strip().lower()

    def validate(self, attrs):
        validate_new_password(attrs["password"], user=User(email=attrs["email"]))
        return attrs


class VerifyEmailSerializer(serializers.Serializer):
    email = serializers.EmailField(max_length=254)
    code = serializers.RegexField(regex=r"^\d{6}$", trim_whitespace=True)

    def validate_email(self, value):
        return value.strip().lower()


class LoginSerializer(serializers.Serializer):
    email = serializers.EmailField(max_length=254)
    password = serializers.CharField(write_only=True, trim_whitespace=False, max_length=128)

    def validate_email(self, value):
        return value.strip().lower()


class OnboardingProfileSerializer(serializers.ModelSerializer):
    organization_id = serializers.UUIDField(source="organization.id", read_only=True)
    organization_email = serializers.EmailField(source="organization.owner.email", read_only=True)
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
        return profile.organization.owner.email_verified_at is not None
