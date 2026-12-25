from django.db import transaction
from rest_framework import status
from rest_framework.exceptions import PermissionDenied
from rest_framework.pagination import PageNumberPagination
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.authentication import SignedBearerAuthentication
from integrations import composio
from integrations.models import IntegrationConnection
from integrations.serializers import (
    IntegrationConnectSerializer,
    IntegrationConnectionSerializer,
)
from integrations.services import (
    disconnect_composio_connection,
    start_composio_connection,
    sync_organization_connections,
)
from organizations.models import Membership, Organization
from organizations.permissions import HasOrganizationTenant


class IntegrationView(APIView):
    authentication_classes = [SignedBearerAuthentication]
    permission_classes = [IsAuthenticated, HasOrganizationTenant]

    def require_super_admin(self, request):
        with transaction.atomic():
            Organization.objects.select_for_update().filter(pk=request.organization_id).first()
            membership = (
                Membership.objects.for_organization(request.organization_id)
                .select_for_update()
                .filter(
                    pk=request.membership.pk,
                    role=Membership.Role.SUPER_ADMIN,
                    status=Membership.Status.ACTIVE,
                )
                .first()
            )
            if membership is None:
                raise PermissionDenied()

    def paginate(self, items, request):
        pager = PageNumberPagination()
        pager.page_size = 25
        page = pager.paginate_queryset(items, request, view=self)
        return pager, page


class IntegrationListView(IntegrationView):
    def get(self, request):
        self.require_super_admin(request)
        connections = sync_organization_connections(request.organization_id)
        pager, page = self.paginate(connections, request)
        data = IntegrationConnectionSerializer(page, many=True).data
        return pager.get_paginated_response(data)


class IntegrationConnectView(IntegrationView):
    def post(self, request):
        serializer = IntegrationConnectSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        self.require_super_admin(request)
        provider = serializer.validated_data["provider"]
        try:
            connection, link = start_composio_connection(
                organization=Organization.objects.get(pk=request.organization_id),
                actor=request.user,
                provider=provider,
                request_id=getattr(request, "correlation_id", None),
            )
        except composio.ComposioConfigurationError:
            return Response(
                {"detail": "Composio is not configured on the server."},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )
        except composio.ComposioError as error:
            if error.retryable:
                return Response(
                    {"detail": "Composio is temporarily unavailable. Try again."},
                    status=status.HTTP_502_BAD_GATEWAY,
                )
            return Response(
                {"detail": "Composio could not start this connection. Try again."},
                status=status.HTTP_502_BAD_GATEWAY,
            )
        return Response(
            {
                "connection": IntegrationConnectionSerializer(connection).data,
                "redirect_url": link["redirect_url"],
                "expires_at": link["expires_at"],
            },
            status=status.HTTP_200_OK,
        )


class IntegrationDetailView(IntegrationView):
    def delete(self, request, connection_id):
        self.require_super_admin(request)
        connection = (
            IntegrationConnection.objects.for_organization(request.organization_id)
            .filter(pk=connection_id)
            .first()
        )
        if connection is None:
            return Response({"detail": "Integration not found."}, status=404)
        disconnect_composio_connection(
            connection=connection,
            actor=request.user,
            request_id=getattr(request, "correlation_id", None),
        )
        return Response(status=204)
