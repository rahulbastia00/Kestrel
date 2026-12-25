from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock, patch

from django.test import SimpleTestCase, override_settings

from meetings.livekit import ensure_room


class FakeLiveKitClient:
    def __init__(self, rooms):
        self.room = SimpleNamespace(
            list_rooms=AsyncMock(return_value=SimpleNamespace(rooms=rooms)),
            create_room=AsyncMock(),
        )

    async def __aenter__(self):
        return self

    async def __aexit__(self, _exc_type, _exc, _traceback):
        return None


class LiveKitApiBehaviorTests(SimpleTestCase):
    @override_settings(
        LIVEKIT_URL="https://livekit.example.test",
        LIVEKIT_API_KEY="local-test-api-key-not-a-secret",
        LIVEKIT_API_SECRET="local-test-api-secret-not-a-secret",
    )
    @patch("livekit.api.LiveKitAPI")
    def test_room_creation_uses_bounded_idempotent_room_api_calls(self, client_factory):
        lookup_client = FakeLiveKitClient([])
        create_client = FakeLiveKitClient([])
        client_factory.side_effect = [lookup_client, create_client]

        ensure_room("kstl-test-room")

        first_timeout = client_factory.call_args_list[0].kwargs["timeout"]
        self.assertEqual(first_timeout.total, 5)
        self.assertEqual(lookup_client.room.list_rooms.await_args.args[0].names, ["kstl-test-room"])
        request = create_client.room.create_room.await_args.args[0]
        self.assertEqual(request.name, "kstl-test-room")
        self.assertEqual(request.empty_timeout, 60)
        self.assertEqual(request.max_participants, 100)

    @override_settings(
        LIVEKIT_URL="https://livekit.example.test",
        LIVEKIT_API_KEY="local-test-api-key-not-a-secret",
        LIVEKIT_API_SECRET="local-test-api-secret-not-a-secret",
    )
    @patch("livekit.api.LiveKitAPI")
    def test_existing_room_is_not_created_again(self, client_factory):
        existing_client = FakeLiveKitClient([SimpleNamespace(name="kstl-existing-room")])
        client_factory.return_value = existing_client

        ensure_room("kstl-existing-room")

        existing_client.room.list_rooms.assert_awaited_once()
        existing_client.room.create_room.assert_not_awaited()
        client_factory.assert_called_once()
