from django.urls import path

from apps.chat.views import (
    ChatMediaPresignView,
    ConversationListView,
    ConversationMessagesView,
    OnlineStatusUpdateView,
)

app_name = "chat"

urlpatterns = [
    path("conversations/", ConversationListView.as_view(), name="conversations"),
    path(
        "conversations/<uuid:conversation_id>/messages/",
        ConversationMessagesView.as_view(),
        name="messages",
    ),
    path("media/presign/", ChatMediaPresignView.as_view(), name="media-presign"),
    path("online-status/", OnlineStatusUpdateView.as_view(), name="online-status"),
]
