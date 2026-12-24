from datetime import timedelta
from unittest.mock import patch

from django.contrib.auth.hashers import check_password
from django.core.cache import cache
from django.test import TestCase, override_settings
from django.utils import timezone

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


class OTPResendBehaviorTests(TestCase):
    def setUp(self):
        cache.clear()

    @override_settings(OTP_PEPPER="test-otp-pepper")
    def test_resend_rotates_the_code_and_enforces_cooldown_and_limit(self):
        with patch("accounts.services.secrets.randbelow", return_value=123456):
            self.assertEqual(
                self.client.post(
                    "/api/auth/signup",
                    {"email": "resend@example.com", "password": "Stronger-Password-123"},
                    content_type="application/json",
                ).status_code,
                202,
            )
        challenge = EmailOTP.objects.get(user__email="resend@example.com")
        self.assertEqual(challenge.resend_count, 0)
        self.assertIsNotNone(challenge.last_sent_at)

        cooling = self.client.post(
            "/api/auth/resend-otp",
            {"email": "resend@example.com"},
            content_type="application/json",
        )
        self.assertEqual(cooling.status_code, 429)
        self.assertEqual(cooling.json()["code"], "resend_cooldown")
        self.assertGreater(cooling.json()["retry_after_seconds"], 0)
        self.assertEqual(cooling.json()["resends_remaining"], 3)

        for attempt in range(1, 4):
            EmailOTP.objects.filter(pk=challenge.pk).update(
                last_sent_at=timezone.now() - timedelta(seconds=31),
            )
            with patch("accounts.services.secrets.randbelow", return_value=100000 + attempt):
                response = self.client.post(
                    "/api/auth/resend-otp",
                    {"email": "resend@example.com"},
                    content_type="application/json",
                )
            self.assertEqual(response.status_code, 202, response.content)
            self.assertEqual(response.json()["resends_remaining"], 3 - attempt)
            self.assertNotIn("code", response.json())

        EmailOTP.objects.filter(pk=challenge.pk).update(
            last_sent_at=timezone.now() - timedelta(seconds=31),
        )
        limited = self.client.post(
            "/api/auth/resend-otp",
            {"email": "resend@example.com"},
            content_type="application/json",
        )
        self.assertEqual(limited.status_code, 429)
        self.assertEqual(limited.json()["code"], "resend_limit_reached")
        self.assertEqual(limited.json()["resends_remaining"], 0)
        self.assertEqual(EmailDelivery.objects.filter(recipient="resend@example.com").count(), 4)

        verified = self.client.post(
            "/api/auth/verify-email",
            {"email": "resend@example.com", "code": "100003"},
            content_type="application/json",
        )
        self.assertEqual(verified.status_code, 200)

    def test_unknown_or_verified_email_gets_generic_resend_response(self):
        response = self.client.post(
            "/api/auth/resend-otp",
            {"email": "missing@example.com"},
            content_type="application/json",
        )
        self.assertEqual(response.status_code, 202)
        self.assertEqual(response.json()["resends_remaining"], 3)
        self.assertEqual(EmailDelivery.objects.count(), 0)

    @override_settings(OTP_PEPPER="test-otp-pepper")
    def test_invitation_bound_resend_requires_matching_invitation_id(self):
        owner = User.objects.create_user(email="owner@example.com", password="Strong-password-123", is_active=True)
        owner.email_verified_at = timezone.now()
        owner.save(update_fields=["email_verified_at"])
        organization = Organization.objects.create(name="Invite org")
        from organizations.models import Invitation
        from django.contrib.auth.hashers import make_password
        membership = Membership.objects.create(organization=organization, user=owner, role=Membership.Role.SUPER_ADMIN)
        invitation = Invitation.objects.create(
            organization=organization, email="invitee@example.com", token_hash=make_password("token"),
            created_by=membership, expires_at=timezone.now() + timedelta(days=1),
        )
        with patch("accounts.services.secrets.randbelow", return_value=123456):
            signup = self.client.post(
                "/api/auth/signup",
                {
                    "email": "invitee@example.com", "password": "Stronger-Password-123",
                    "invitation_id": str(invitation.pk), "organization_id": str(organization.pk),
                    "invite_token": "token",
                },
                content_type="application/json",
            )
        self.assertEqual(signup.status_code, 202)
        EmailOTP.objects.filter(user__email="invitee@example.com").update(
            last_sent_at=timezone.now() - timedelta(seconds=31),
        )
        mismatch = self.client.post(
            "/api/auth/resend-otp",
            {"email": "invitee@example.com", "invitation_id": "00000000-0000-0000-0000-000000000000"},
            content_type="application/json",
        )
        self.assertEqual(mismatch.status_code, 202)
        self.assertEqual(EmailDelivery.objects.filter(recipient="invitee@example.com").count(), 1)
        matched = self.client.post(
            "/api/auth/resend-otp",
            {"email": "invitee@example.com", "invitation_id": str(invitation.pk)},
            content_type="application/json",
        )
        self.assertEqual(matched.status_code, 202, matched.content)
        self.assertEqual(EmailDelivery.objects.filter(recipient="invitee@example.com").count(), 2)


class AuthMeBehaviorTests(TestCase):
    def test_auth_me_requires_authentication(self):
        self.assertEqual(self.client.get("/api/auth/me").status_code, 401)

    def test_auth_me_returns_only_active_memberships_with_profile(self):
        user = User.objects.create_user(email="multi@example.com", password="Strong-password-123", is_active=True)
        user.email_verified_at = timezone.now()
        user.save(update_fields=["email_verified_at"])
        first = Organization.objects.create(name="First org", status=Organization.Status.ACTIVE)
        second = Organization.objects.create(name="Second org")
        suspended = Organization.objects.create(name="Suspended org")
        membership = Membership.objects.create(organization=first, user=user, role=Membership.Role.MEMBER)
        Membership.objects.create(organization=second, user=user, role=Membership.Role.SUPER_ADMIN)
        Membership.objects.create(
            organization=suspended, user=user, role=Membership.Role.MEMBER, status=Membership.Status.SUSPENDED,
        )
        profile = OnboardingProfile.objects.create(
            organization=first, user=user, name="Alex", company_name="First Co",
            status=OnboardingProfile.Status.COMPLETE, terms_accepted_at=timezone.now(),
        )

        response = self.client.get(
            "/api/auth/me",
            HTTP_AUTHORIZATION=f"Bearer {access_token_for(user)}",
        )

        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertEqual(data["user"]["email"], "multi@example.com")
        self.assertEqual(len(data["memberships"]), 2)
        by_org = {item["organization"]["id"]: item for item in data["memberships"]}
        self.assertEqual(by_org[str(first.pk)]["id"], str(membership.pk))
        self.assertEqual(by_org[str(first.pk)]["role"], "MEMBER")
        self.assertEqual(by_org[str(first.pk)]["profile"]["name"], profile.name)
        self.assertEqual(by_org[str(second.pk)]["role"], "SUPER_ADMIN")
        self.assertIsNone(by_org[str(second.pk)]["profile"])
        self.assertNotIn(str(suspended.pk), by_org)
