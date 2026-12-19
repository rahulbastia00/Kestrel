from django.urls import path

from integrations.views import IntegrationDetailView, IntegrationListCreateView, IntegrationProbeView

urlpatterns = [
    path("organizations/integrations", IntegrationListCreateView.as_view(), name="integration-list-create"),
    path("organizations/integrations/<uuid:connection_id>", IntegrationDetailView.as_view(), name="integration-detail"),
    path("organizations/integrations/<uuid:connection_id>/probe", IntegrationProbeView.as_view(), name="integration-probe"),
]
