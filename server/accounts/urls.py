from django.urls import path

from accounts.views import LoginView, OnboardingProfileView, SignupView, VerifyEmailView

urlpatterns = [
    path("auth/signup", SignupView.as_view(), name="auth-signup"),
    path("auth/verify-email", VerifyEmailView.as_view(), name="auth-verify-email"),
    path("auth/login", LoginView.as_view(), name="auth-login"),
    path("onboarding/profile", OnboardingProfileView.as_view(), name="onboarding-profile"),
]
