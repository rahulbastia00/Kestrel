from django.urls import path

from accounts.views import (
    AuthMeView,
    ChangeEmailRequestView,
    ChangeEmailVerifyView,
    LoginView,
    OnboardingProfileView,
    ResendOTPView,
    SignupView,
    VerifyEmailView,
)

urlpatterns = [
    path("auth/signup", SignupView.as_view(), name="auth-signup"),
    path("auth/verify-email", VerifyEmailView.as_view(), name="auth-verify-email"),
    path("auth/resend-otp", ResendOTPView.as_view(), name="auth-resend-otp"),
    path("auth/login", LoginView.as_view(), name="auth-login"),
    path("auth/change-email/request", ChangeEmailRequestView.as_view(), name="auth-change-email-request"),
    path("auth/change-email/verify", ChangeEmailVerifyView.as_view(), name="auth-change-email-verify"),
    path("auth/me", AuthMeView.as_view(), name="auth-me"),
    path("onboarding/profile", OnboardingProfileView.as_view(), name="onboarding-profile"),
]
