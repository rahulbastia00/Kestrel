from datetime import timedelta
from types import SimpleNamespace
from unittest.mock import patch

from django.contrib.auth.hashers import check_password, make_password
from django.test import TestCase, override_settings
from django.utils import timezone

from accounts.models import User
from accounts.services import access_token_for
from core.models import AuditLog
from meetings.jobs import process_next_room_job, reconcile_rooms
from meetings.models import Meeting, MeetingGuestCapability, MeetingParticipantSnapshot, RoomLifecycleJob
from notifications.models import EmailDelivery
from organizations.models import Membership, Organization


class MeetingRouteBehaviorTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            email="host@example.com", password="Strong-password-123", is_active=True,
        )
        self.user.email_verified_at = timezone.now()
        self.user.save(update_fields=["email_verified_at"])
        self.organization = Organization.objects.create(name="Host organization")
        Membership.objects.create(
            organization=self.organization, user=self.user, role=Membership.Role.SUPER_ADMIN,
        )
        self.auth = {
            "HTTP_AUTHORIZATION": f"Bearer {access_token_for(self.user)}",
            "HTTP_X_ORGANIZATION_ID": str(self.organization.pk),
        }

    def test_meeting_list_route_requires_authentication(self):
        response = self.client.get("/api/organizations/meetings")

        self.assertEqual(response.status_code, 401)

    def test_instant_meeting_creation_returns_a_database_backed_meeting(self):
        response = self.client.post(
            "/api/organizations/meetings",
            {"meeting_type": "INSTANT", "agenda": "Planning", "allow_guests": False},
            content_type="application/json", **self.auth,
        )

        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.json()["meeting_type"], "INSTANT")
        self.assertEqual(response.json()["status"], "PROVISIONING")
        meeting = Meeting.objects.for_organization(self.organization.pk).get(pk=response.json()["id"])
        self.assertTrue(RoomLifecycleJob.objects.for_organization(self.organization.pk).filter(
            meeting=meeting, action=RoomLifecycleJob.Action.CREATE_ROOM,
        ).exists())
        job = RoomLifecycleJob.objects.for_organization(self.organization.pk).get(meeting=meeting)
        self.assertEqual(str(job.correlation_id), response["X-Correlation-ID"])

    def test_meeting_creation_snapshots_members_and_returns_hashed_guest_capability(self):
        participant = User.objects.create_user(email="member@example.com", is_active=True)
        participant.email_verified_at = timezone.now()
        participant.save(update_fields=["email_verified_at"])
        participant_membership = Membership.objects.create(
            organization=self.organization, user=participant, role=Membership.Role.MEMBER,
        )
        response = self.client.post(
            "/api/organizations/meetings",
            {
                "meeting_type": "INSTANT", "allow_guests": True,
                "participant_membership_ids": [str(participant_membership.pk)],
                "guests": [{"name": "Guest One", "email": "GUEST@example.com"}],
            },
            content_type="application/json", **self.auth,
        )

        self.assertEqual(response.status_code, 201)
        meeting = Meeting.objects.for_organization(self.organization.pk).get(pk=response.json()["id"])
        snapshots = MeetingParticipantSnapshot.objects.for_organization(self.organization.pk).filter(meeting=meeting)
        self.assertEqual(snapshots.count(), 3)
        guest = MeetingGuestCapability.objects.for_organization(self.organization.pk).get(meeting=meeting)
        self.assertEqual(guest.email, "guest@example.com")
        guest_url = response.json()["guest_capabilities"][0]["guest_url"]
        raw_token = guest_url.split("#token=", 1)[1]
        self.assertTrue(check_password(raw_token, guest.token_hash))
        self.assertNotIn(raw_token, guest.token_hash)

    def test_meeting_creation_rejects_cross_organization_participant_ids(self):
        outsider = User.objects.create_user(email="outside@example.com", is_active=True)
        outsider.email_verified_at = timezone.now()
        outsider.save(update_fields=["email_verified_at"])
        other_organization = Organization.objects.create(name="Other tenant")
        outside_membership = Membership.objects.create(
            organization=other_organization, user=outsider, role=Membership.Role.MEMBER,
        )

        response = self.client.post(
            "/api/organizations/meetings",
            {"meeting_type": "INSTANT", "participant_membership_ids": [str(outside_membership.pk)]},
            content_type="application/json", **self.auth,
        )

        self.assertEqual(response.status_code, 400)
        self.assertEqual(Meeting.objects.for_organization(self.organization.pk).count(), 0)

    def _ready_meeting(self, *, allow_guests=False):
        now = timezone.now()
        meeting = Meeting.objects.create(
            organization=self.organization, created_by=self.user,
            meeting_type=Meeting.Type.INSTANT, status=Meeting.Status.READY,
            allow_guests=allow_guests, starts_at=now - timedelta(minutes=1),
            ends_at=now + timedelta(minutes=30),
        )
        snapshot = MeetingParticipantSnapshot.objects.create(
            organization=self.organization, meeting=meeting, user=self.user,
            name="Host", email=self.user.email,
        )
        return meeting, snapshot

    @override_settings(
        LIVEKIT_API_KEY="test-api-key-for-local-tests-0123456789",
        LIVEKIT_API_SECRET="test-api-secret-for-local-tests-0123456789",
        LIVEKIT_PUBLIC_URL="wss://rooms.example.test", LIVEKIT_TOKEN_TTL_SECONDS=300,
    )
    def test_member_room_token_requires_snapshot_and_is_short_lived_and_room_scoped(self):
        meeting, snapshot = self._ready_meeting()
        response = self.client.post(
            f"/api/organizations/meetings/{meeting.pk}/room-token",
            {}, content_type="application/json", **self.auth,
        )
        self.assertEqual(response.status_code, 200)
        from livekit import api
        claims = api.TokenVerifier(
            "test-api-key-for-local-tests-0123456789",
            "test-api-secret-for-local-tests-0123456789",
        ).verify(response.json()["token"])
        self.assertEqual(claims.video.room, meeting.room_name)
        self.assertTrue(claims.video.room_join)
        self.assertFalse(claims.video.can_publish_data)
        self.assertEqual(claims.identity, f"participant-{snapshot.pk.hex}")
        self.assertEqual(claims.name, "Host")
        self.assertEqual(response.json()["url"], "wss://rooms.example.test")
        import jwt
        claims_data = jwt.decode(response.json()["token"], options={"verify_signature": False})
        self.assertLessEqual(claims_data["exp"] - claims_data["nbf"], 300)

        other = User.objects.create_user(email="other-member@example.com", is_active=True)
        other.email_verified_at = timezone.now()
        other.save(update_fields=["email_verified_at"])
        Membership.objects.create(organization=self.organization, user=other, role=Membership.Role.MEMBER)
        other_auth = {
            "HTTP_AUTHORIZATION": f"Bearer {access_token_for(other)}",
            "HTTP_X_ORGANIZATION_ID": str(self.organization.pk),
        }
        denied = self.client.post(
            f"/api/organizations/meetings/{meeting.pk}/room-token", {},
            content_type="application/json", **other_auth,
        )
        self.assertEqual(denied.status_code, 403)

    @override_settings(
        LIVEKIT_API_KEY="test-api-key-for-local-tests-0123456789",
        LIVEKIT_API_SECRET="test-api-secret-for-local-tests-0123456789",
        LIVEKIT_PUBLIC_URL="wss://rooms.example.test", LIVEKIT_TOKEN_TTL_SECONDS=300,
    )
    def test_guest_room_token_requires_valid_capability(self):
        meeting, _ = self._ready_meeting(allow_guests=True)
        capability = MeetingGuestCapability.objects.create(
            organization=self.organization, meeting=meeting, name="Guest", email="guest@example.com",
            token_hash=make_password("guest-capability-secret"), expires_at=timezone.now() + timedelta(minutes=30),
        )
        bad = self.client.post(
            "/api/meetings/guest-room-token",
            {"organization_id": str(self.organization.pk), "capability_id": str(capability.pk), "token": "wrong"},
            content_type="application/json",
        )
        self.assertEqual(bad.status_code, 403)
        good = self.client.post(
            "/api/meetings/guest-room-token",
            {"organization_id": str(self.organization.pk), "capability_id": str(capability.pk), "token": "guest-capability-secret"},
            content_type="application/json",
        )
        self.assertEqual(good.status_code, 200)
        from livekit import api
        claims = api.TokenVerifier(
            "test-api-key-for-local-tests-0123456789",
            "test-api-secret-for-local-tests-0123456789",
        ).verify(good.json()["token"])
        self.assertEqual(claims.video.room, meeting.room_name)
        self.assertEqual(claims.identity, f"guest-{capability.pk.hex}")
        self.assertEqual(claims.name, "Guest")
        other_organization = Organization.objects.create(name="Different tenant")
        wrong_tenant = self.client.post(
            "/api/meetings/guest-room-token",
            {
                "organization_id": str(other_organization.pk),
                "capability_id": str(capability.pk),
                "token": "guest-capability-secret",
            }, content_type="application/json",
        )
        self.assertEqual(wrong_tenant.status_code, 403)

    @patch("meetings.jobs.livekit.ensure_room")
    def test_lifecycle_worker_creates_room_and_marks_meeting_ready(self, ensure_room):
        response = self.client.post(
            "/api/organizations/meetings",
            {"meeting_type": "INSTANT", "allow_guests": False},
            content_type="application/json", **self.auth,
        )
        meeting = Meeting.objects.for_organization(self.organization.pk).get(pk=response.json()["id"])

        self.assertTrue(process_next_room_job())

        ensure_room.assert_called_once_with(meeting.room_name)
        meeting.refresh_from_db()
        job = RoomLifecycleJob.objects.for_organization(self.organization.pk).get(meeting=meeting)
        self.assertEqual(meeting.status, Meeting.Status.READY)
        self.assertEqual(job.status, RoomLifecycleJob.Status.COMPLETED)

    def test_scheduled_meeting_queues_room_until_start_and_denies_early_tokens(self):
        starts_at = timezone.now() + timedelta(hours=1)
        ends_at = starts_at + timedelta(hours=1)
        response = self.client.post(
            "/api/organizations/meetings",
            {"meeting_type": "SCHEDULED", "starts_at": starts_at.isoformat(), "ends_at": ends_at.isoformat()},
            content_type="application/json", **self.auth,
        )
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.json()["status"], "SCHEDULED")
        meeting = Meeting.objects.for_organization(self.organization.pk).get(pk=response.json()["id"])
        job = RoomLifecycleJob.objects.for_organization(self.organization.pk).get(meeting=meeting)
        self.assertEqual(job.available_at, meeting.starts_at)
        denied = self.client.post(
            f"/api/organizations/meetings/{meeting.pk}/room-token", {},
            content_type="application/json", **self.auth,
        )
        self.assertEqual(denied.status_code, 400)

    def test_creator_can_reschedule_future_meeting_and_audit_the_change(self):
        starts_at = timezone.now() + timedelta(hours=2)
        meeting = Meeting.objects.create(
            organization=self.organization, created_by=self.user,
            meeting_type=Meeting.Type.SCHEDULED, status=Meeting.Status.SCHEDULED,
            starts_at=starts_at, ends_at=starts_at + timedelta(hours=1),
        )
        job = RoomLifecycleJob.objects.create(
            organization=self.organization, meeting=meeting,
            action=RoomLifecycleJob.Action.CREATE_ROOM,
            idempotency_key=f"meeting:{meeting.pk}:create-room", available_at=starts_at,
        )
        next_start = starts_at + timedelta(days=1)
        response = self.client.patch(
            f"/api/organizations/meetings/{meeting.pk}",
            {"starts_at": next_start.isoformat(), "ends_at": (next_start + timedelta(minutes=45)).isoformat()},
            content_type="application/json", **self.auth,
        )

        self.assertEqual(response.status_code, 200)
        meeting.refresh_from_db()
        self.assertEqual(meeting.starts_at, next_start)
        self.assertEqual(meeting.ends_at, next_start + timedelta(minutes=45))
        job.refresh_from_db()
        self.assertEqual(job.available_at, next_start)
        self.assertTrue(AuditLog.objects.filter(
            org=self.organization, actor=self.user, action="meeting.rescheduled",
            target_id=str(meeting.pk),
        ).exists())

    def test_reschedule_rejects_invalid_window_and_started_meetings(self):
        starts_at = timezone.now() + timedelta(hours=2)
        meeting = Meeting.objects.create(
            organization=self.organization, created_by=self.user,
            meeting_type=Meeting.Type.SCHEDULED, status=Meeting.Status.SCHEDULED,
            starts_at=starts_at, ends_at=starts_at + timedelta(hours=1),
        )
        invalid = self.client.patch(
            f"/api/organizations/meetings/{meeting.pk}",
            {"starts_at": (starts_at + timedelta(hours=1)).isoformat(),
             "ends_at": (starts_at + timedelta(minutes=30)).isoformat()},
            content_type="application/json", **self.auth,
        )
        self.assertEqual(invalid.status_code, 400)

        meeting.status = Meeting.Status.ACTIVE
        meeting.save(update_fields=["status"])
        active = self.client.patch(
            f"/api/organizations/meetings/{meeting.pk}",
            {"starts_at": (starts_at + timedelta(days=1)).isoformat(),
             "ends_at": (starts_at + timedelta(days=1, hours=1)).isoformat()},
            content_type="application/json", **self.auth,
        )
        self.assertEqual(active.status_code, 409)

    def test_active_meeting_invites_members_and_returns_guest_link_once(self):
        starts_at = timezone.now() - timedelta(minutes=5)
        meeting = Meeting.objects.create(
            organization=self.organization,
            created_by=self.user,
            meeting_type=Meeting.Type.INSTANT,
            status=Meeting.Status.ACTIVE,
            allow_guests=True,
            starts_at=starts_at,
            ends_at=starts_at + timedelta(hours=1),
        )
        member = User.objects.create_user(email="invitee@example.com", is_active=True)
        member_membership = Membership.objects.create(
            organization=self.organization, user=member, role=Membership.Role.MEMBER,
        )
        response = self.client.post(
            f"/api/organizations/meetings/{meeting.pk}",
            {
                "participant_membership_ids": [str(member_membership.pk)],
                "guests": [{"name": "Guest One", "email": "guest@example.com"}],
            },
            content_type="application/json",
            **self.auth,
        )

        self.assertEqual(response.status_code, 201)
        self.assertEqual(
            {item["email"] for item in response.json()["participants"]},
            {"invitee@example.com", "guest@example.com"},
        )
        guest_link = response.json()["guest_capabilities"][0]["guest_url"]
        self.assertIn("#token=", guest_link)
        self.assertNotIn("token_hash", str(response.json()))
        self.assertEqual(
            EmailDelivery.objects.for_organization(self.organization.pk).filter(
                recipient__in=["invitee@example.com", "guest@example.com"],
            ).count(),
            2,
        )
        read_response = self.client.get(f"/api/organizations/meetings/{meeting.pk}", **self.auth)
        self.assertEqual(read_response.status_code, 200)
        self.assertNotIn(guest_link, str(read_response.json()))
        self.assertNotIn("guest_capabilities", read_response.json())

    def test_in_room_invite_rejects_non_host_and_disabled_guest(self):
        starts_at = timezone.now() - timedelta(minutes=5)
        meeting = Meeting.objects.create(
            organization=self.organization,
            created_by=self.user,
            meeting_type=Meeting.Type.INSTANT,
            status=Meeting.Status.ACTIVE,
            starts_at=starts_at,
            ends_at=starts_at + timedelta(hours=1),
        )
        member = User.objects.create_user(email="member@example.com", is_active=True)
        member.email_verified_at = timezone.now()
        member.save(update_fields=["email_verified_at"])
        Membership.objects.create(
            organization=self.organization, user=member, role=Membership.Role.MEMBER,
        )
        member_auth = {
            "HTTP_AUTHORIZATION": f"Bearer {access_token_for(member)}",
            "HTTP_X_ORGANIZATION_ID": str(self.organization.pk),
        }
        denied = self.client.post(
            f"/api/organizations/meetings/{meeting.pk}",
            {"guests": [{"name": "Guest", "email": "guest@example.com"}]},
            content_type="application/json",
            **member_auth,
        )
        self.assertEqual(denied.status_code, 403)

        membership = Membership.objects.get(organization=self.organization, user=member)
        denied_as_member = self.client.post(
            f"/api/organizations/meetings/{meeting.pk}",
            {"participant_membership_ids": [str(membership.pk)]},
            content_type="application/json",
            **member_auth,
        )
        self.assertEqual(denied_as_member.status_code, 403)

    def test_canceling_pending_instant_meeting_stops_room_creation(self):
        created = self.client.post(
            "/api/organizations/meetings", {"meeting_type": "INSTANT"},
            content_type="application/json", **self.auth,
        )
        meeting_id = created.json()["id"]
        response = self.client.post(
            f"/api/organizations/meetings/{meeting_id}/cancel", {},
            content_type="application/json", **self.auth,
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["status"], "CANCELED")
        job = RoomLifecycleJob.objects.for_organization(self.organization.pk).get(meeting_id=meeting_id)
        self.assertEqual(job.status, RoomLifecycleJob.Status.FAILED)

    @patch("meetings.jobs.livekit.ensure_room")
    def test_worker_retries_rate_limited_room_creation_with_backoff(self, ensure_room):
        error = RuntimeError("synthetic rate limit")
        error.status = 429
        ensure_room.side_effect = error
        created = self.client.post(
            "/api/organizations/meetings", {"meeting_type": "INSTANT"},
            content_type="application/json", **self.auth,
        )
        meeting_id = created.json()["id"]
        before = timezone.now()

        self.assertTrue(process_next_room_job())

        job = RoomLifecycleJob.objects.for_organization(self.organization.pk).get(meeting_id=meeting_id)
        self.assertEqual(job.status, RoomLifecycleJob.Status.PENDING)
        self.assertEqual(job.attempts, 1)
        self.assertEqual(job.last_error_code, "http_429")
        self.assertGreaterEqual(job.available_at, before + timedelta(seconds=4))

    @patch("meetings.jobs.livekit.ensure_room")
    def test_worker_retries_livekit_5xx_room_creation(self, ensure_room):
        error = RuntimeError("synthetic server failure")
        error.status = 503
        ensure_room.side_effect = error
        created = self.client.post(
            "/api/organizations/meetings", {"meeting_type": "INSTANT"},
            content_type="application/json", **self.auth,
        )
        meeting_id = created.json()["id"]

        process_next_room_job()

        job = RoomLifecycleJob.objects.for_organization(self.organization.pk).get(meeting_id=meeting_id)
        self.assertEqual(job.status, RoomLifecycleJob.Status.PENDING)
        self.assertEqual(job.last_error_code, "http_5xx")

    @patch("meetings.jobs.livekit.ensure_room")
    def test_non_retryable_livekit_auth_error_fails_meeting_without_logging_body(self, ensure_room):
        error = RuntimeError("synthetic unauthorized")
        error.status = 401
        ensure_room.side_effect = error
        created = self.client.post(
            "/api/organizations/meetings", {"meeting_type": "INSTANT"},
            content_type="application/json", **self.auth,
        )
        meeting = Meeting.objects.for_organization(self.organization.pk).get(pk=created.json()["id"])

        process_next_room_job()

        meeting.refresh_from_db()
        job = RoomLifecycleJob.objects.for_organization(self.organization.pk).get(meeting=meeting)
        self.assertEqual(meeting.status, Meeting.Status.FAILED)
        self.assertEqual(job.status, RoomLifecycleJob.Status.FAILED)
        self.assertEqual(job.last_error_code, "livekit_api_error")

    @patch("meetings.jobs.livekit.list_rooms")
    @patch("meetings.jobs.livekit.delete_room")
    def test_room_reconciliation_updates_active_state_and_deletes_old_orphans(self, delete_room, list_rooms):
        meeting, _ = self._ready_meeting()
        stale_name = "kstl-unknown-room"
        old_epoch = int((timezone.now() - timedelta(hours=1)).timestamp())
        list_rooms.return_value = [
            SimpleNamespace(name=meeting.room_name, num_participants=2, creation_time=old_epoch),
            SimpleNamespace(name=stale_name, num_participants=0, creation_time=old_epoch),
        ]

        result = reconcile_rooms()

        meeting.refresh_from_db()
        self.assertEqual(meeting.status, Meeting.Status.ACTIVE)
        self.assertEqual(result["stale_rooms_deleted"], 1)
        delete_room.assert_called_once_with(stale_name)

    @patch("meetings.jobs.livekit.list_rooms", return_value=[])
    def test_room_reconciliation_ends_active_and_expired_meetings_without_rooms(self, _list_rooms):
        active_meeting, _ = self._ready_meeting()
        active_meeting.status = Meeting.Status.ACTIVE
        active_meeting.save(update_fields=["status"])
        old_meeting = Meeting.objects.create(
            organization=self.organization, created_by=self.user,
            meeting_type=Meeting.Type.SCHEDULED, status=Meeting.Status.READY,
            allow_guests=False, starts_at=timezone.now() - timedelta(hours=2),
            ends_at=timezone.now() - timedelta(hours=1),
        )

        reconcile_rooms()

        active_meeting.refresh_from_db()
        old_meeting.refresh_from_db()
        self.assertEqual(active_meeting.status, Meeting.Status.ENDED)
        self.assertEqual(old_meeting.status, Meeting.Status.ENDED)
