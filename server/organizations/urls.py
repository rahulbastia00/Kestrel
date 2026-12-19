from django.urls import path

from organizations.views import AcceptInvitationView, GroupListCreateView, InvitationListCreateView, MembershipListView, MembershipRoleView

urlpatterns = [
    path("organizations/groups", GroupListCreateView.as_view(), name="organization-groups"),
    path("organizations/invites", InvitationListCreateView.as_view(), name="organization-invites"),
    path("organizations/memberships", MembershipListView.as_view(), name="organization-memberships"),
    path("organizations/memberships/<uuid:membership_id>/role", MembershipRoleView.as_view(), name="membership-role"),
    path("invites/accept", AcceptInvitationView.as_view(), name="invite-accept"),
]
