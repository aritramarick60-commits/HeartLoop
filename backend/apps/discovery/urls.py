from django.urls import path

from apps.discovery.views import DiscoveryFeedView, MatchListView, SwipeView, UnmatchView

app_name = "discovery"

urlpatterns = [
    path("feed/", DiscoveryFeedView.as_view(), name="feed"),
    path("swipe/", SwipeView.as_view(), name="swipe"),
    path("matches/", MatchListView.as_view(), name="matches"),
    path("matches/<uuid:match_id>/unmatch/", UnmatchView.as_view(), name="unmatch"),
]
