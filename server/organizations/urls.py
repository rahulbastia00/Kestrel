from django.urls import path

from organizations.views import (
    AcceptInvitationView,
    GroupListCreateView,
    InvitationListCreateView,
    InvitationResendView,
    InvitationRevokeView,
    MembershipListView,
    MembershipRoleView,
)

urlpatterns = [
    path("organizations/groups", GroupListCreateView.as_view(), name="organization-groups"),
    path("organizations/invites", InvitationListCreateView.as_view(), name="organization-invites"),
    path("organizations/invites/<uuid:invitation_id>/resend", InvitationResendView.as_view(), name="invitation-resend"),
    path("organizations/invites/<uuid:invitation_id>/revoke", InvitationRevokeView.as_view(), name="invitation-revoke"),
    path("organizations/memberships", MembershipListView.as_view(), name="organization-memberships"),
    path("organizations/memberships/<uuid:membership_id>/role", MembershipRoleView.as_view(), name="membership-role"),
    path("invites/accept", AcceptInvitationView.as_view(), name="invite-accept"),
]
