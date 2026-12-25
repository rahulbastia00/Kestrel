from django.db import transaction
from django.utils import timezone
from rest_framework import status
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import AnonRateThrottle
from rest_framework.views import APIView

from accounts.authentication import SignedBearerAuthentication
from accounts.serializers import (
    AuthMeMembershipSerializer,
    AuthMeSerializer,
    AuthMeUserSerializer,
    ChangeEmailRequestSerializer,
    ChangeEmailVerifySerializer,
    LoginSerializer,
    OnboardingProfileSerializer,
    ResendOTPSerializer,
    SignupSerializer,
    VerifyEmailSerializer,
)
from accounts.services import (
    OTP_RESEND_LIMIT,
    OTPResendCooldown,
    OTPResendLimitReached,
    access_token_for,
    login_with_password,
    request_email_change,
    resend_verification_code,
    start_signup,
    verify_email_change,
    verify_signup_code,
)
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


class ResendOTPView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]
    throttle_classes = [AuthRateThrottle]

    def post(self, request):
        serializer = ResendOTPSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            result = resend_verification_code(request, **serializer.validated_data)
        except OTPResendCooldown as error:
            return Response(
                {
                    "detail": f"Please wait {error.retry_after_seconds} seconds before requesting another code.",
                    "code": "resend_cooldown",
                    "retry_after_seconds": error.retry_after_seconds,
                    "resends_remaining": error.resends_remaining,
                },
                status=status.HTTP_429_TOO_MANY_REQUESTS,
                headers={"Retry-After": str(error.retry_after_seconds)},
            )
        except OTPResendLimitReached:
            return Response(
                {
                    "detail": "You have reached the limit for verification code resends. Start signup again to request a new code.",
                    "code": "resend_limit_reached",
                    "resends_remaining": 0,
                },
                status=status.HTTP_429_TOO_MANY_REQUESTS,
            )
        return Response(
            {
                "detail": "If the address is awaiting verification, a new code will be sent.",
                "cooldown_seconds": 30,
                "resends_remaining": min(result["resends_remaining"], OTP_RESEND_LIMIT),
            },
            status=status.HTTP_202_ACCEPTED,
        )


class ChangeEmailRequestView(APIView):
    authentication_classes = [SignedBearerAuthentication]
    permission_classes = [IsAuthenticated]
    throttle_classes = [AuthRateThrottle]

    def post(self, request):
        serializer = ChangeEmailRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        request_email_change(request, user=request.user, **serializer.validated_data)
        return Response(
            {"detail": "If the address is available, a verification code will be sent."},
            status=status.HTTP_202_ACCEPTED,
        )


class ChangeEmailVerifyView(APIView):
    authentication_classes = [SignedBearerAuthentication]
    permission_classes = [IsAuthenticated]
    throttle_classes = [AuthRateThrottle]

    def post(self, request):
        serializer = ChangeEmailVerifySerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user, _old_email = verify_email_change(request, user=request.user, **serializer.validated_data)
        return Response({
            "detail": "Email updated. Sign in again with your new address.",
            "email": user.email,
            "session_invalidated": True,
        })


class AuthMeView(APIView):
    authentication_classes = [SignedBearerAuthentication]
    permission_classes = [IsAuthenticated]

    def get(self, request):
        memberships = list(
            Membership.objects.filter(user_id=request.user.pk, status=Membership.Status.ACTIVE)
            .select_related("organization")
            .prefetch_related("groups")
            .order_by("created_at", "pk")
        )
        organization_ids = [membership.organization_id for membership in memberships]
        profiles = {
            (profile.organization_id, profile.user_id): profile
            for profile in OnboardingProfile.objects.filter(
                user_id=request.user.pk,
                organization_id__in=organization_ids,
            )
        }
        payload = {"user": request.user, "memberships": memberships}
        return Response(AuthMeSerializer(payload, context={"profiles": profiles}).data)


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
