from django.contrib import admin
from django.urls import include, path

urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/", include("accounts.urls")),
    path("api/", include("organizations.urls")),
    path("api/", include("meetings.urls")),
    path("api/", include("integrations.urls")),
]
