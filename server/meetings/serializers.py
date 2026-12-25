from datetime import timedelta

from django.utils import timezone
from rest_framework import serializers

from meetings.models import Meeting, MeetingParticipantSnapshot
from organizations.models import Membership


class GuestInputSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=160)
    email = serializers.EmailField(max_length=254)

    def validate_name(self, value):
        value = value.strip()
        if not value:
            raise serializers.ValidationError("A guest name is required.")
        return value

    def validate_email(self, value):
        return value.strip().lower()


class MeetingCreateSerializer(serializers.Serializer):
    meeting_type = serializers.ChoiceField(choices=Meeting.Type.choices)
    allow_guests = serializers.BooleanField(default=False)
    starts_at = serializers.DateTimeField(required=False)
    ends_at = serializers.DateTimeField(required=False)
    agenda = serializers.CharField(required=False, allow_blank=True, max_length=10000, default="")
    participant_membership_ids = serializers.ListField(
        child=serializers.UUIDField(), required=False, default=list, max_length=100,
    )
    guests = GuestInputSerializer(many=True, required=False, default=list, max_length=50)

    def validate_participant_membership_ids(self, ids):
        unique_ids = list(dict.fromkeys(ids))
        organization_id = self.context["request"].organization_id
        found_ids = set(Membership.objects.for_organization(organization_id).filter(
            pk__in=unique_ids, status=Membership.Status.ACTIVE,
        ).values_list("pk", flat=True))
        if found_ids != set(unique_ids):
            raise serializers.ValidationError("One or more participants are not active members of this organization.")
        return unique_ids

    def validate_guests(self, guests):
        emails = [guest["email"] for guest in guests]
        if len(emails) != len(set(emails)):
            raise serializers.ValidationError("Guest email addresses must be unique.")
        return guests

    def validate(self, attrs):
        now = timezone.now()
        meeting_type = attrs["meeting_type"]
        starts_at = attrs.get("starts_at")
        ends_at = attrs.get("ends_at")
        if meeting_type == Meeting.Type.INSTANT:
            if starts_at is not None:
                raise serializers.ValidationError({"starts_at": "Instant meetings start when created."})
            starts_at = now
            ends_at = ends_at or starts_at + timedelta(hours=1)
            attrs["starts_at"] = starts_at
            attrs["ends_at"] = ends_at
        elif starts_at is None or ends_at is None:
            raise serializers.ValidationError({"starts_at": "Scheduled meetings require start and end times."})
        if ends_at <= starts_at:
            raise serializers.ValidationError({"ends_at": "Meeting end time must be after start time."})
        if ends_at - starts_at > timedelta(hours=12):
            raise serializers.ValidationError({"ends_at": "Meetings cannot exceed twelve hours."})
        if attrs.get("guests") and not attrs.get("allow_guests"):
            raise serializers.ValidationError({"guests": "Enable guests before adding guest participants."})
        participant_ids = set(attrs.get("participant_membership_ids", []))
        participant_ids.add(self.context["request"].membership.pk)
        if len(participant_ids) + len(attrs.get("guests", [])) > 100:
            raise serializers.ValidationError("A meeting cannot exceed 100 participant snapshots.")
        return attrs


class MeetingRescheduleSerializer(serializers.Serializer):
    starts_at = serializers.DateTimeField()
    ends_at = serializers.DateTimeField()

    def validate(self, attrs):
        if attrs["starts_at"] <= timezone.now():
            raise serializers.ValidationError({"starts_at": "Meeting start must be in the future."})
        if attrs["ends_at"] <= attrs["starts_at"]:
            raise serializers.ValidationError({"ends_at": "Meeting end time must be after start time."})
        if attrs["ends_at"] - attrs["starts_at"] > timedelta(hours=12):
            raise serializers.ValidationError({"ends_at": "Meetings cannot exceed twelve hours."})
        return attrs


class MeetingInviteSerializer(serializers.Serializer):
    participant_membership_ids = serializers.ListField(
        child=serializers.UUIDField(), required=False, default=list, max_length=100,
    )
    guests = GuestInputSerializer(many=True, required=False, default=list, max_length=50)

    def validate_participant_membership_ids(self, ids):
        unique_ids = list(dict.fromkeys(ids))
        organization_id = self.context["request"].organization_id
        found_ids = set(Membership.objects.for_organization(organization_id).filter(
            pk__in=unique_ids, status=Membership.Status.ACTIVE,
        ).values_list("pk", flat=True))
        if found_ids != set(unique_ids):
            raise serializers.ValidationError("Participants must be active members of this organization.")
        return unique_ids

    def validate_guests(self, guests):
        emails = [guest["email"] for guest in guests]
        if len(emails) != len(set(emails)):
            raise serializers.ValidationError("Guest email addresses must be unique.")
        return guests

    def validate(self, attrs):
        if not attrs.get("participant_membership_ids") and not attrs.get("guests"):
            raise serializers.ValidationError("Choose at least one participant or guest.")
        if attrs.get("guests") and not self.context["meeting"].allow_guests:
            raise serializers.ValidationError({"guests": "Guests are not enabled for this meeting."})
        if len(attrs.get("participant_membership_ids", [])) + len(attrs.get("guests", [])) > 100:
            raise serializers.ValidationError("A meeting cannot exceed 100 participants.")
        return attrs


class SnapshotSerializer(serializers.ModelSerializer):
    class Meta:
        model = MeetingParticipantSnapshot
        fields = ["id", "name", "email", "user_id", "created_at"]


class MeetingSerializer(serializers.ModelSerializer):
    room_name = serializers.CharField(read_only=True)
    participants = serializers.SerializerMethodField()

    class Meta:
        model = Meeting
        fields = [
            "id", "organization_id", "created_by_id", "meeting_type", "status", "allow_guests",
            "starts_at", "ends_at", "agenda", "room_name", "participants", "created_at", "updated_at",
        ]

    def get_participants(self, meeting):
        snapshots = MeetingParticipantSnapshot.objects.for_organization(meeting.organization_id).filter(
            meeting_id=meeting.pk,
        ).order_by("created_at", "pk")
        return SnapshotSerializer(snapshots, many=True).data


class GuestRoomTokenSerializer(serializers.Serializer):
    organization_id = serializers.UUIDField()
    capability_id = serializers.UUIDField()
    token = serializers.CharField(max_length=256, write_only=True)
