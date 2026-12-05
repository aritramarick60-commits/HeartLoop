from django.urls import path

from apps.moderation.views import BlockDeleteView, BlockListCreateView, ReportCreateView

app_name = "safety"

urlpatterns = [
    path("blocks/", BlockListCreateView.as_view(), name="blocks"),
    path("blocks/<uuid:user_id>/", BlockDeleteView.as_view(), name="block-delete"),
    path("reports/", ReportCreateView.as_view(), name="reports"),
]
