from datetime import timedelta
from unittest.mock import patch

from django.contrib.auth.hashers import make_password
from django.db import IntegrityError, transaction
from django.test import TestCase, override_settings
from django.utils import timezone

from accounts.models import User
from accounts.services import access_token_for
from core.models import AuditLog
from notifications.models import EmailDelivery
from organizations.models import Group, Invitation, Membership, Organization


class InviteRouteBehaviorTests(TestCase):
    def test_invite_list_route_requires_authentication(self):
        response = self.client.get("/api/organizations/invites")

        self.assertEqual(response.status_code, 401)


class OrganizationAccessTests(TestCase):
    def setUp(self):
        self.owner = User.objects.create_user(email="admin@example.com", password="Strong-password-123", is_active=True)
        self.owner.email_verified_at = timezone.now()
        self.owner.save(update_fields=["email_verified_at"])
        self.org = Organization.objects.create(name="Example")
        self.owner_membership = Membership.objects.create(
            organization=self.org, user=self.owner, role=Membership.Role.SUPER_ADMIN,
        )
        for name in ("backend", "sales"):
            Group.objects.create(organization=self.org, name=name)
        self.auth = {
            "HTTP_AUTHORIZATION": f"Bearer {access_token_for(self.owner)}",
            "HTTP_X_ORGANIZATION_ID": str(self.org.pk),
        }

    def test_invite_batch_is_tenant_scoped_and_queues_per_email(self):
        other_org = Organization.objects.create(name="Other")
        Group.objects.create(organization=other_org, name="backend")
        group = Group.objects.get(organization=self.org, name="backend")

        response = self.client.post(
            "/api/organizations/invites",
            {"emails": ["New@Example.com", "second@example.com"], "group_id": str(group.pk)},
            content_type="application/json", **self.auth,
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual([item["status"] for item in response.json()["results"]], ["QUEUED", "QUEUED"])
        invites = Invitation.objects.for_organization(self.org.pk)
        self.assertEqual(invites.count(), 2)
        self.assertEqual(EmailDelivery.objects.filter(organization=self.org).count(), 2)
        self.assertEqual(AuditLog.objects.for_organization(other_org.pk).count(), 0)
        repeat = self.client.post(
            "/api/organizations/invites", {"emails": ["new@example.com"]},
            content_type="application/json", **self.auth,
        )
        self.assertEqual(repeat.json()["results"][0]["status"], "ALREADY_INVITED")
        self.assertEqual(EmailDelivery.objects.filter(organization=self.org).count(), 2)

    @override_settings(APP_BASE_URL="http://localhost:3010")
    @patch("organizations.views.enqueue_email")
    def test_invite_email_contains_the_acceptance_context_without_returning_the_token(self, enqueue_email):
        from types import SimpleNamespace

        enqueue_email.return_value = SimpleNamespace(status="PENDING")

        response = self.client.post(
            "/api/organizations/invites",
            {"emails": ["new-member@example.com"]},
            content_type="application/json", **self.auth,
        )

        self.assertEqual(response.status_code, 200)
        result = response.json()["results"][0]
        self.assertEqual(result["status"], "QUEUED")
        self.assertNotIn("token", result)
        invitation_id = result["invitation_id"]
        html = enqueue_email.call_args.kwargs["html"]
        self.assertIn(
            f"http://localhost:3010/invite?invitation_id={invitation_id}&"
            f"organization_id={self.org.pk}&token=",
            html,
        )
        self.assertEqual(enqueue_email.call_args.kwargs["recipient"], "new-member@example.com")

    def test_admin_can_create_and_list_only_organization_groups(self):
        created = self.client.post(
            "/api/organizations/groups", {"name": "design"},
            content_type="application/json", **self.auth,
        )
        self.assertEqual(created.status_code, 201)
        listing = self.client.get("/api/organizations/groups", **self.auth)
        self.assertEqual(listing.status_code, 200)
        self.assertEqual({item["name"] for item in listing.json()["results"]}, {"backend", "sales", "design"})
        duplicate = self.client.post(
            "/api/organizations/groups", {"name": "design"},
            content_type="application/json", **self.auth,
        )
        self.assertEqual(duplicate.status_code, 400)

    def test_expired_pending_invite_does_not_block_a_replacement(self):
        stale = Invitation.objects.create(
            organization=self.org, email="replace@example.com", token_hash=make_password("stale"),
            created_by=self.owner_membership, expires_at=timezone.now() - timedelta(seconds=1),
        )
        response = self.client.post(
            "/api/organizations/invites", {"emails": ["replace@example.com"]},
            content_type="application/json", **self.auth,
        )
        self.assertEqual(response.json()["results"][0]["status"], "QUEUED")
        stale.refresh_from_db()
        self.assertEqual(stale.status, Invitation.Status.EXPIRED)

    def test_pending_invite_uniqueness_is_case_insensitive_in_database(self):
        Invitation.objects.create(
            organization=self.org, email="Case@Example.com", token_hash=make_password("one"),
            created_by=self.owner_membership, expires_at=timezone.now() + timedelta(days=1),
        )
        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                Invitation.objects.create(
                    organization=self.org, email="case@example.com", token_hash=make_password("two"),
                    created_by=self.owner_membership, expires_at=timezone.now() + timedelta(days=1),
                )

    def test_invalid_organization_header_is_rejected_without_a_server_error(self):
        response = self.client.get(
            "/api/organizations/groups",
            HTTP_AUTHORIZATION=self.auth["HTTP_AUTHORIZATION"],
            HTTP_X_ORGANIZATION_ID="not-a-uuid",
        )
        self.assertEqual(response.status_code, 403)

    def test_member_cannot_invite_or_change_roles_and_orgs_are_isolated(self):
        member = User.objects.create_user(email="member@example.com", password="Strong-password-123", is_active=True)
        member.email_verified_at = timezone.now()
        member.save(update_fields=["email_verified_at"])
        Membership.objects.create(organization=self.org, user=member, role=Membership.Role.MEMBER)
        member_auth = {
            "HTTP_AUTHORIZATION": f"Bearer {access_token_for(member)}",
            "HTTP_X_ORGANIZATION_ID": str(self.org.pk),
        }
        response = self.client.post(
            "/api/organizations/invites", {"emails": ["x@example.com"]},
            content_type="application/json", **member_auth,
        )
        self.assertEqual(response.status_code, 403)
        outside = Organization.objects.create(name="Private")
        outsider = User.objects.create_user(email="outsider@example.com", password="Strong-password-123", is_active=True)
        outsider.email_verified_at = timezone.now()
        outsider.save(update_fields=["email_verified_at"])
        outsider_auth = {
            "HTTP_AUTHORIZATION": f"Bearer {access_token_for(outsider)}",
            "HTTP_X_ORGANIZATION_ID": str(self.org.pk),
        }
        self.assertEqual(self.client.get("/api/organizations/groups", **outsider_auth).status_code, 403)
        self.assertFalse(Membership.objects.filter(organization=outside, user=outsider).exists())

    def test_last_super_admin_cannot_be_demoted(self):
        response = self.client.patch(
            f"/api/organizations/memberships/{self.owner_membership.pk}/role",
            {"role": "MEMBER"}, content_type="application/json", **self.auth,
        )
        self.assertEqual(response.status_code, 400)
        self.owner_membership.refresh_from_db()
        self.assertEqual(self.owner_membership.role, Membership.Role.SUPER_ADMIN)

    def test_super_admin_can_promote_and_demote_another_member_with_audit(self):
        member = User.objects.create_user(email="promote@example.com", password="Strong-password-123", is_active=True)
        member.email_verified_at = timezone.now()
        member.save(update_fields=["email_verified_at"])
        membership = Membership.objects.create(organization=self.org, user=member, role=Membership.Role.MEMBER)

        promoted = self.client.patch(
            f"/api/organizations/memberships/{membership.pk}/role",
            {"role": "SUPER_ADMIN"}, content_type="application/json", **self.auth,
        )
        self.assertEqual(promoted.status_code, 200)
        self.assertEqual(promoted.json(), {"id": str(membership.pk), "role": "SUPER_ADMIN"})
        membership.refresh_from_db()
        self.assertEqual(membership.role, Membership.Role.SUPER_ADMIN)

        demoted = self.client.patch(
            f"/api/organizations/memberships/{membership.pk}/role",
            {"role": "MEMBER"}, content_type="application/json", **self.auth,
        )
        self.assertEqual(demoted.status_code, 200)
        self.assertEqual(demoted.json()["role"], "MEMBER")
        self.assertEqual(
            AuditLog.objects.for_organization(self.org.pk).filter(action="membership.role_changed").count(),
            2,
        )

    def test_member_can_list_tenant_records_but_cannot_mutate_rbac(self):
        member = User.objects.create_user(email="reader@example.com", password="Strong-password-123", is_active=True)
        member.email_verified_at = timezone.now()
        member.save(update_fields=["email_verified_at"])
        member_membership = Membership.objects.create(
            organization=self.org, user=member, role=Membership.Role.MEMBER,
        )
        member_auth = {
            "HTTP_AUTHORIZATION": f"Bearer {access_token_for(member)}",
            "HTTP_X_ORGANIZATION_ID": str(self.org.pk),
        }

        for route in ("/api/organizations/groups", "/api/organizations/memberships", "/api/organizations/invites"):
            self.assertEqual(self.client.get(route, **member_auth).status_code, 200)
        self.assertEqual(
            self.client.post(
                "/api/organizations/groups", {"name": "forbidden"},
                content_type="application/json", **member_auth,
            ).status_code,
            403,
        )
        self.assertEqual(
            self.client.patch(
                f"/api/organizations/memberships/{member_membership.pk}/role",
                {"role": "SUPER_ADMIN"}, content_type="application/json", **member_auth,
            ).status_code,
            403,
        )

    def test_invitation_acceptance_is_bound_to_email_and_single_use(self):
        token = "bound-single-use-token"
        invitation = Invitation.objects.create(
            organization=self.org, email="invited@example.com", token_hash=make_password(token),
            created_by=self.owner_membership, expires_at=timezone.now() + timedelta(days=1),
        )
        body = {
            "invitation_id": str(invitation.pk),
            "organization_id": str(self.org.pk),
            "invite_token": token,
        }
        other = User.objects.create_user(email="other@example.com", password="Strong-password-123", is_active=True)
        other.email_verified_at = timezone.now()
        other.save(update_fields=["email_verified_at"])
        wrong_account = self.client.post(
            "/api/invites/accept", body, content_type="application/json",
            HTTP_AUTHORIZATION=f"Bearer {access_token_for(other)}",
        )
        self.assertEqual(wrong_account.status_code, 400)
        invitation.refresh_from_db()
        self.assertEqual(invitation.status, Invitation.Status.PENDING)

        invited = User.objects.create_user(email="invited@example.com", password="Strong-password-123", is_active=True)
        invited.email_verified_at = timezone.now()
        invited.save(update_fields=["email_verified_at"])
        invited_auth = {"HTTP_AUTHORIZATION": f"Bearer {access_token_for(invited)}"}
        accepted = self.client.post(
            "/api/invites/accept", body, content_type="application/json", **invited_auth,
        )
        self.assertEqual(accepted.status_code, 201)
        reused = self.client.post(
            "/api/invites/accept", body, content_type="application/json", **invited_auth,
        )
        self.assertEqual(reused.status_code, 400)
        self.assertEqual(Membership.objects.filter(organization=self.org, user=invited).count(), 1)

    def test_existing_user_accepts_only_valid_hashed_invite_and_is_added_once(self):
        invitee = User.objects.create_user(email="join@example.com", password="Strong-password-123", is_active=True)
        invitee.email_verified_at = timezone.now()
        invitee.save(update_fields=["email_verified_at"])
        token = "unreturned-secret-token"
        group = Group.objects.get(organization=self.org, name="sales")
        invitation = Invitation.objects.create(
            organization=self.org, email=invitee.email, token_hash=make_password(token),
            created_by=self.owner_membership, group=group, expires_at=timezone.now() + timedelta(days=1),
        )
        invitee_auth = {"HTTP_AUTHORIZATION": f"Bearer {access_token_for(invitee)}"}
        body = {"invitation_id": str(invitation.pk), "organization_id": str(self.org.pk), "invite_token": token}
        bad = self.client.post(
            "/api/invites/accept", {**body, "invite_token": "wrong"},
            content_type="application/json", **invitee_auth,
        )
        self.assertEqual(bad.status_code, 400)
        good = self.client.post(
            "/api/invites/accept", body, content_type="application/json", **invitee_auth,
        )
        self.assertEqual(good.status_code, 201)
        membership = Membership.objects.get(organization=self.org, user=invitee)
        self.assertEqual(list(membership.groups.values_list("name", flat=True)), ["sales"])
        invitation.refresh_from_db()
        self.assertEqual(invitation.status, Invitation.Status.ACCEPTED)

    @patch("accounts.services.secrets.randbelow", return_value=246810)
    def test_new_user_signup_and_otp_are_bound_to_invitation(self, _randbelow):
        token = "signup-only-invite-secret"
        invitation = Invitation.objects.create(
            organization=self.org, email="new-member@example.com", token_hash=make_password(token),
            created_by=self.owner_membership, expires_at=timezone.now() + timedelta(days=1),
        )
        signup = self.client.post("/api/auth/signup", {
            "email": "new-member@example.com", "password": "Strong-password-123",
            "invitation_id": str(invitation.pk), "organization_id": str(self.org.pk), "invite_token": token,
        }, content_type="application/json")
        self.assertEqual(signup.status_code, 202)
        verified = self.client.post("/api/auth/verify-email", {
            "email": "new-member@example.com", "code": "246810", "invitation_id": str(invitation.pk),
        }, content_type="application/json")
        self.assertEqual(verified.status_code, 200)
        self.assertEqual(verified.json()["organization_id"], str(self.org.pk))
        member = User.objects.get(email="new-member@example.com")
        self.assertTrue(Membership.objects.filter(organization=self.org, user=member, role=Membership.Role.MEMBER).exists())
        self.assertFalse(Organization.objects.filter(memberships__user=member).exclude(pk=self.org.pk).exists())
        invitation.refresh_from_db()
        self.assertEqual(invitation.status, Invitation.Status.ACCEPTED)
