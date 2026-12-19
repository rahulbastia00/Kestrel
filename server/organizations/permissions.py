from rest_framework.permissions import BasePermission

from organizations.models import OnboardingProfile, Organization


class HasOrganizationTenant(BasePermission):
    def has_permission(self, request, view):
        if not request.user.is_authenticated:
            return False
        organization_id = Organization.objects.filter(owner_id=request.user.pk).values_list("pk", flat=True).first()
        if organization_id is None:
            return False
        profile_exists = OnboardingProfile.objects.for_organization(organization_id).filter(
            organization_id=organization_id,
        ).exists()
        if profile_exists:
            request.organization_id = organization_id
        return profile_exists
