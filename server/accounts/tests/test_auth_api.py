from unittest.mock import patch

from django.contrib.auth.hashers import check_password
from django.core.cache import cache
from django.test import TestCase, override_settings

from accounts.models import EmailOTP, User
from accounts.services import access_token_for
from notifications.models import EmailDelivery
from organizations.models import Membership, OnboardingProfile, Organization


class SignupBehaviorTests(TestCase):
    def setUp(self):
        cache.clear()

    @override_settings(OTP_PEPPER="test-otp-pepper")
    @patch("accounts.services.secrets.randbelow", return_value=123456)
    def test_signup_starts_verification_without_returning_the_otp(self, _randbelow):
        response = self._signup("new@rahulbastia.tech")

        self.assertEqual(response.status_code, 202)
        self.assertNotIn("otp", response.json())
        delivery = EmailDelivery.objects.get(recipient="new@rahulbastia.tech")
        self.assertEqual(str(delivery.correlation_id), response["X-Correlation-ID"])
        user = User.objects.get(email="new@rahulbastia.tech")
        self.assertFalse(user.is_active)
        self.assertTrue(user.check_password("Stronger-Password-123"))
        self.assertNotEqual(user.password, "Stronger-Password-123")

    @override_settings(OTP_PEPPER="test-otp-pepper")
    @patch("accounts.services.secrets.randbelow", return_value=123456)
    def test_signup_hashes_otp_and_encrypts_the_queued_email(self, _randbelow):
        response = self._signup("hash-check@rahulbastia.tech")

        self.assertEqual(response.status_code, 202)
        challenge = EmailOTP.objects.get(user__email="hash-check@rahulbastia.tech")
        self.assertTrue(check_password("test-otp-pepper:123456", challenge.code_hash))
        delivery = EmailDelivery.objects.get(recipient="hash-check@rahulbastia.tech")
        self.assertNotIn("123456", delivery.payload_ciphertext)

    @patch("accounts.services.secrets.randbelow", return_value=123456)
    def test_wrong_verification_code_is_counted_and_does_not_activate_user(self, _randbelow):
        self._signup("wrong-code@rahulbastia.tech")

        response = self.client.post(
            "/api/auth/verify-email",
            {"email": "wrong-code@rahulbastia.tech", "code": "000000"},
            content_type="application/json",
        )

        self.assertEqual(response.status_code, 400)
        user = User.objects.get(email="wrong-code@rahulbastia.tech")
        self.assertFalse(user.is_active)
        self.assertEqual(EmailOTP.objects.get(user=user).attempts, 1)

    def test_signup_applies_a_per_email_hourly_limit(self):
        for _ in range(5):
            response = self._signup("rate-limited@rahulbastia.tech")
            self.assertEqual(response.status_code, 202)

        response = self._signup("rate-limited@rahulbastia.tech")
        self.assertEqual(response.status_code, 429)

    def test_unverified_user_cannot_log_in(self):
        self.assertEqual(self._signup("pending@rahulbastia.tech").status_code, 202)

        response = self.client.post(
            "/api/auth/login",
            {"email": "pending@rahulbastia.tech", "password": "Stronger-Password-123"},
            content_type="application/json",
        )

        self.assertEqual(response.status_code, 401)
        invalid = self.client.post(
            "/api/auth/login",
            {"email": "missing@rahulbastia.tech", "password": "Stronger-Password-123"},
            content_type="application/json",
        )
        self.assertEqual(response.json(), invalid.json())

    def test_weak_password_is_rejected_before_user_creation(self):
        response = self.client.post(
            "/api/auth/signup",
            {"email": "weak@rahulbastia.tech", "password": "password"},
            content_type="application/json",
        )

        self.assertEqual(response.status_code, 400)
        self.assertFalse(User.objects.filter(email="weak@rahulbastia.tech").exists())

    def test_password_cannot_match_the_signup_email(self):
        response = self.client.post(
            "/api/auth/signup",
            {"email": "user@example.com", "password": "user@example.com"},
            content_type="application/json",
        )

        self.assertEqual(response.status_code, 400)
        self.assertFalse(User.objects.filter(email="user@example.com").exists())

    @patch("accounts.services.secrets.randbelow", return_value=123456)
    def test_verification_activates_user_and_password_login_returns_short_lived_token(self, _randbelow):
        self._signup("verified@rahulbastia.tech")
        response = self.client.post(
            "/api/auth/verify-email",
            {"email": "verified@rahulbastia.tech", "code": "123456"},
            content_type="application/json",
        )

        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.json()["access_token"])
        user = User.objects.get(email="verified@rahulbastia.tech")
        self.assertTrue(user.is_active)
        self.assertIsNotNone(user.email_verified_at)
        self.assertTrue(Membership.objects.filter(user=user, role=Membership.Role.SUPER_ADMIN).exists())
        self.assertIsNotNone(EmailOTP.objects.get(user=user).consumed_at)

        repeat_verification = self.client.post(
            "/api/auth/verify-email",
            {"email": user.email, "code": "123456"},
            content_type="application/json",
        )
        self.assertEqual(repeat_verification.status_code, 400)

        login = self.client.post(
            "/api/auth/login",
            {"email": user.email, "password": "Stronger-Password-123"},
            content_type="application/json",
        )
        self.assertEqual(login.status_code, 200)
        self.assertTrue(login.json()["access_token"])

    @patch("accounts.services.secrets.randbelow", return_value=123456)
    def test_onboarding_terms_timestamp_is_server_owned_and_profile_is_org_scoped(self, _randbelow):
        first_token, first_org = self._verified_account("first@rahulbastia.tech")
        _, second_org = self._verified_account("second@rahulbastia.tech")

        spoofed_terms = self.client.patch(
            f"/api/onboarding/profile?organization_id={second_org.pk}",
            {
                "name": "First Person",
                "company_name": "First Company",
                "terms_accepted_at": "2000-01-01T00:00:00Z",
            },
            content_type="application/json",
            HTTP_AUTHORIZATION=f"Bearer {first_token}",
        )
        self.assertEqual(spoofed_terms.status_code, 200)
        profile = OnboardingProfile.objects.for_organization(first_org.pk).get()
        self.assertIsNone(profile.terms_accepted_at)

        response = self.client.patch(
            f"/api/onboarding/profile?organization_id={second_org.pk}",
            {"terms_accepted": True},
            content_type="application/json",
            HTTP_AUTHORIZATION=f"Bearer {first_token}",
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["organization_id"], str(first_org.pk))
        self.assertTrue(response.json()["organization_email_verified"])
        profile = OnboardingProfile.objects.for_organization(first_org.pk).get()
        self.assertIsNotNone(profile.terms_accepted_at)
        self.assertEqual(profile.status, OnboardingProfile.Status.COMPLETE)
        self.assertEqual(Organization.objects.get(pk=first_org.pk).status, Organization.Status.ACTIVE)

    @patch("accounts.services.secrets.randbelow", return_value=123456)
    def test_patching_a_missing_onboarding_profile_returns_not_found(self, _randbelow):
        token, organization = self._verified_account("missing-profile@rahulbastia.tech")
        OnboardingProfile.objects.filter(organization=organization).delete()

        response = self.client.patch(
            "/api/onboarding/profile",
            {"name": "Someone"},
            content_type="application/json",
            HTTP_AUTHORIZATION=f"Bearer {token}",
            HTTP_X_ORGANIZATION_ID=str(organization.pk),
        )

        self.assertEqual(response.status_code, 404)
        self.assertEqual(response.json(), {"detail": "Profile not found."})

    @patch("accounts.services.secrets.randbelow", return_value=123456)
    def test_expired_bearer_token_is_rejected(self, _randbelow):
        import time
        from unittest.mock import patch as mock_patch

        self._signup("expired-token@rahulbastia.tech")
        verified = self.client.post(
            "/api/auth/verify-email",
            {"email": "expired-token@rahulbastia.tech", "code": "123456"},
            content_type="application/json",
        )
        self.assertEqual(verified.status_code, 200)
        user = User.objects.get(email="expired-token@rahulbastia.tech")
        with mock_patch("django.core.signing.time.time", return_value=time.time() - 1801):
            expired_token = access_token_for(user)

        response = self.client.get(
            "/api/onboarding/profile",
            HTTP_AUTHORIZATION=f"Bearer {expired_token}",
            HTTP_X_ORGANIZATION_ID=verified.json()["organization_id"],
        )

        self.assertEqual(response.status_code, 401)

    def _signup(self, email):
        response = self.client.post(
            "/api/auth/signup",
            {"email": email, "password": "Stronger-Password-123"},
            content_type="application/json",
        )
        return response

    def _verified_account(self, email):
        response = self._signup(email)
        self.assertEqual(response.status_code, 202)
        response = self.client.post(
            "/api/auth/verify-email",
            {"email": email, "code": "123456"},
            content_type="application/json",
        )
        self.assertEqual(response.status_code, 200)
        organization = Organization.objects.get(memberships__user__email=email)
        return response.json()["access_token"], organization
