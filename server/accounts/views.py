from django.db import transaction
from django.utils import timezone
from rest_framework import status
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import AnonRateThrottle
from rest_framework.views import APIView

from accounts.authentication import SignedBearerAuthentication
from accounts.serializers import LoginSerializer, OnboardingProfileSerializer, SignupSerializer, VerifyEmailSerializer
from accounts.services import access_token_for, login_with_password, start_signup, verify_signup_code
from core.models import AuditLog
from organizations.models import Membership, OnboardingProfile, Organization
from organizations.permissions import HasOrganizationTenant


class AuthRateThrottle(AnonRateThrottle):
    scope = "auth"


class SignupView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]
    throttle_classes = [AuthRateThrottle]

    def post(self, request):
        serializer = SignupSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        start_signup(request, **serializer.validated_data)
        return Response(
            {"detail": "If the address can be registered, a verification email will be sent."},
            status=status.HTTP_202_ACCEPTED,
        )


class VerifyEmailView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]
    throttle_classes = [AuthRateThrottle]

    def post(self, request):
        serializer = VerifyEmailSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = verify_signup_code(request, **serializer.validated_data)
        organization_id = user.memberships.filter(status=Membership.Status.ACTIVE).values_list("organization_id", flat=True).first()
        return Response({
            "access_token": access_token_for(user),
            "token_type": "Bearer",
            "expires_in": 1800,
            "organization_id": str(organization_id),
        })


class LoginView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]
    throttle_classes = [AuthRateThrottle]

    def get_authenticate_header(self, request):
        return "Bearer"

    def post(self, request):
        serializer = LoginSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = login_with_password(**serializer.validated_data)
        return Response({
            "access_token": access_token_for(user),
            "token_type": "Bearer",
            "expires_in": 1800,
        })


class OnboardingProfileView(APIView):
    authentication_classes = [SignedBearerAuthentication]
    permission_classes = [IsAuthenticated, HasOrganizationTenant]

    def get(self, request):
        profile = OnboardingProfile.objects.for_organization(request.organization_id).filter(
            user_id=request.user.pk,
        ).first()
        if profile is None:
            return Response({"detail": "Profile not found."}, status=status.HTTP_404_NOT_FOUND)
        return Response(OnboardingProfileSerializer(profile).data)

    def patch(self, request):
        with transaction.atomic():
            organization = Organization.objects.select_for_update().filter(
                pk=request.organization_id,
            ).first()
            if organization is None:
                return Response({"detail": "Organization not found."}, status=status.HTTP_404_NOT_FOUND)
            profile = OnboardingProfile.objects.for_organization(request.organization_id).select_for_update().filter(
                organization_id=request.organization_id,
                user_id=request.user.pk,
            ).first()
            if profile is None:
                return Response({"detail": "Profile not found."}, status=status.HTTP_404_NOT_FOUND)
            serializer = OnboardingProfileSerializer(profile, data=request.data, partial=True)
            serializer.is_valid(raise_exception=True)
            terms_accepted = serializer.validated_data.pop("terms_accepted", False)
            for field, value in serializer.validated_data.items():
                setattr(profile, field, value)
            if terms_accepted and profile.terms_accepted_at is None:
                profile.terms_accepted_at = timezone.now()
            is_complete = bool(
                profile.name.strip()
                and profile.company_name.strip()
                and profile.terms_accepted_at
                and request.user.email_verified_at
            )
            profile.status = OnboardingProfile.Status.COMPLETE if is_complete else OnboardingProfile.Status.INCOMPLETE
            organization.status = Organization.Status.ACTIVE if is_complete else Organization.Status.PENDING
            profile.save()
            organization.save(update_fields=["status", "updated_at"])
            AuditLog.objects.create(
                actor=request.user,
                org=organization,
                action="onboarding.profile_updated",
                target_type="OnboardingProfile",
                target_id=str(profile.pk),
                request_id=getattr(request, "correlation_id", None),
            )
        return Response(OnboardingProfileSerializer(profile).data)
