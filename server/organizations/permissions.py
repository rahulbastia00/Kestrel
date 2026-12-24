import uuid

from rest_framework.permissions import BasePermission

from organizations.models import Membership


class HasOrganizationTenant(BasePermission):
    def has_permission(self, request, view):
        if not request.user.is_authenticated:
            return False
        raw_organization_id = request.headers.get("X-Organization-ID")
        memberships = Membership.objects.filter(user_id=request.user.pk, status=Membership.Status.ACTIVE)
        if raw_organization_id:
            try:
                organization_id = uuid.UUID(raw_organization_id.strip())
            except (ValueError, AttributeError):
                return False
            memberships = memberships.for_organization(organization_id)
        else:
            ids = list(memberships.values_list("organization_id", flat=True)[:2])
            if len(ids) != 1:
                return False
            organization_id = ids[0]
        membership = memberships.select_related("organization").filter(organization_id=organization_id).first()
        if membership is None:
            return False
        request.organization_id = membership.organization_id
        request.membership = membership
        return True
