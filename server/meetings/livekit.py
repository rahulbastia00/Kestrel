from asgiref.sync import async_to_sync
from django.conf import settings


class LiveKitConfigurationError(Exception):
    pass


def _config():
    if not settings.LIVEKIT_URL or not settings.LIVEKIT_API_KEY or not settings.LIVEKIT_API_SECRET:
        raise LiveKitConfigurationError("LiveKit server credentials are not configured.")
    return settings.LIVEKIT_URL, settings.LIVEKIT_API_KEY, settings.LIVEKIT_API_SECRET


async def _list_rooms(names=None):
    from aiohttp import ClientTimeout
    from livekit import api

    url, api_key, api_secret = _config()
    async with api.LiveKitAPI(
        url=url,
        api_key=api_key,
        api_secret=api_secret,
        timeout=ClientTimeout(total=5),
    ) as client:
        response = await client.room.list_rooms(api.ListRoomsRequest(names=names or []))
        return list(response.rooms)


async def _ensure_room(room_name):
    from livekit import api

    rooms = await _list_rooms([room_name])
    if rooms:
        return
    url, api_key, api_secret = _config()
    from aiohttp import ClientTimeout
    async with api.LiveKitAPI(
        url=url,
        api_key=api_key,
        api_secret=api_secret,
        timeout=ClientTimeout(total=5),
    ) as client:
        await client.room.create_room(api.CreateRoomRequest(
            name=room_name,
            empty_timeout=300,
            max_participants=100,
        ))


async def _delete_room(room_name):
    from livekit import api

    rooms = await _list_rooms([room_name])
    if not rooms:
        return
    url, api_key, api_secret = _config()
    from aiohttp import ClientTimeout
    async with api.LiveKitAPI(
        url=url,
        api_key=api_key,
        api_secret=api_secret,
        timeout=ClientTimeout(total=5),
    ) as client:
        await client.room.delete_room(api.DeleteRoomRequest(room=room_name))


def ensure_room(room_name):
    return async_to_sync(_ensure_room)(room_name)


def delete_room(room_name):
    return async_to_sync(_delete_room)(room_name)


def list_rooms():
    return async_to_sync(_list_rooms)()
