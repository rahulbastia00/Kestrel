from django.urls import path

from meetings.views import (
    GuestRoomTokenView,
    MeetingCancelView,
    MeetingDetailView,
    MeetingListCreateView,
    MemberRoomTokenView,
)

urlpatterns = [
    path("organizations/meetings", MeetingListCreateView.as_view(), name="meeting-list-create"),
    path("organizations/meetings/<uuid:meeting_id>", MeetingDetailView.as_view(), name="meeting-detail"),
    path("organizations/meetings/<uuid:meeting_id>/cancel", MeetingCancelView.as_view(), name="meeting-cancel"),
    path("organizations/meetings/<uuid:meeting_id>/room-token", MemberRoomTokenView.as_view(), name="meeting-room-token"),
    path("meetings/guest-room-token", GuestRoomTokenView.as_view(), name="guest-room-token"),
]
