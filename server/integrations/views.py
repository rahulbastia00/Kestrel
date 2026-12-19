from django.db import transaction
from rest_framework import status
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.authentication import SignedBearerAuthentication
from core.models import AuditLog
from integrations.models import IntegrationConnection, IntegrationProbeJob
from integrations.serializers import IntegrationConnectionSerializer, IntegrationProbeJobSerializer, IntegrationWriteSerializer
from integrations.services import enqueue_probe, save_connection
from organizations.models import Membership, Organization
from organizations.permissions import HasOrganizationTenant


class IntegrationView(APIView):
    authentication_classes = [SignedBearerAuthentication]
    permission_classes = [IsAuthenticated, HasOrganizationTenant]

    def require_super_admin(self, request):
        Organization.objects.select_for_update().filter(pk=request.organization_id).first()
        membership = Membership.objects.for_organization(request.organization_id).select_for_update().filter(
            pk=request.membership.pk, role=Membership.Role.SUPER_ADMIN, status=Membership.Status.ACTIVE,
        ).first()
        if membership is None:
            raise PermissionDenied()

    def paginate(self, queryset, request):
        from rest_framework.pagination import PageNumberPagination
        pager = PageNumberPagination()
        pager.page_size = 25
        page = pager.paginate_queryset(queryset, request, view=self)
        return pager, page


class IntegrationListCreateView(IntegrationView):
    def get(self, request):
        with transaction.atomic():
            self.require_super_admin(request)
            pager, page = self.paginate(IntegrationConnection.objects.for_organization(request.organization_id).order_by("provider"), request)
            data = IntegrationConnectionSerializer(page, many=True).data
        return pager.get_paginated_response(data)

    def post(self, request):
        serializer = IntegrationWriteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        with transaction.atomic():
            self.require_super_admin(request)
            connection = save_connection(organization=Organization.objects.get(pk=request.organization_id), actor=request.user,
                values=serializer.validated_data, request_id=getattr(request, "correlation_id", None))
        return Response(IntegrationConnectionSerializer(connection).data, status=status.HTTP_201_CREATED)


class IntegrationDetailView(IntegrationView):
    def delete(self, request, connection_id):
        with transaction.atomic():
            self.require_super_admin(request)
            connection = IntegrationConnection.objects.for_organization(request.organization_id).select_for_update().filter(pk=connection_id).first()
            if connection is None:
                return Response({"detail": "Integration not found."}, status=404)
            connection.enabled = False
            connection.encrypted_credentials = ""
            connection.save(update_fields=["enabled", "encrypted_credentials", "updated_at"])
            AuditLog.objects.create(actor=request.user, org_id=request.organization_id, action="integration.disabled",
                target_type="IntegrationConnection", target_id=str(connection.pk), request_id=getattr(request, "correlation_id", None))
        return Response(status=204)


class IntegrationProbeView(IntegrationView):
    def post(self, request, connection_id):
        with transaction.atomic():
            self.require_super_admin(request)
            connection = IntegrationConnection.objects.for_organization(request.organization_id).select_for_update().filter(pk=connection_id).first()
            if connection is None:
                return Response({"detail": "Integration not found."}, status=404)
            if connection.provider == IntegrationConnection.Provider.COMPOSIO:
                return Response({"detail": "Composio is a configuration-only health stub."}, status=400)
            if not connection.enabled or not connection.encrypted_credentials:
                return Response({"detail": "Integration is disabled or has no credentials."}, status=400)
            job = enqueue_probe(connection, request_id=getattr(request, "correlation_id", None))
        return Response(IntegrationProbeJobSerializer(job).data, status=202)
