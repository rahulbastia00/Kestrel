from django.urls import path

from integrations.views import (
    IntegrationConnectView,
    IntegrationDetailView,
    IntegrationListView,
)

urlpatterns = [
    path("organizations/integrations", IntegrationListView.as_view(), name="integration-list"),
    path("organizations/integrations/connect", IntegrationConnectView.as_view(), name="integration-connect"),
    path("organizations/integrations/<uuid:connection_id>", IntegrationDetailView.as_view(), name="integration-detail"),
]
