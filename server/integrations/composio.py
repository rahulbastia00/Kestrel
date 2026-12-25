import json
from urllib.error import HTTPError, URLError
from urllib.parse import quote, urlencode
from urllib.request import HTTPRedirectHandler, Request, build_opener

from django.conf import settings

API_BASE = "https://backend.composio.dev/api/v3"
REQUEST_TIMEOUT_SECONDS = 8
MAX_RESPONSE_BYTES = 1_000_000


class ComposioConfigurationError(Exception):
    pass


class ComposioError(Exception):
    def __init__(self, error_code: str, *, status_code: int | None = None, retryable: bool = False):
        super().__init__(error_code)
        self.error_code = error_code
        self.status_code = status_code
        self.retryable = retryable


class _NoRedirectHandler(HTTPRedirectHandler):
    def redirect_request(self, request, fp, code, message, headers, new_url):
        return None


def user_id_for(*, organization_id, user_id) -> str:
    return f"kestrel-org-{organization_id}-user-{user_id}"


def _request(
    method: str,
    path: str,
    *,
    payload: dict | None = None,
    query: dict | None = None,
) -> dict:
    api_key = settings.COMPOSIO_API_KEY
    if not api_key:
        raise ComposioConfigurationError("Composio is not configured.")
    url = f"{API_BASE}/{path.lstrip('/')}"
    if query:
        url = f"{url}?{urlencode(query, doseq=True)}"
    body = None if payload is None else json.dumps(payload).encode("utf-8")
    headers = {
        "Accept": "application/json",
        "User-Agent": "Kestrel-Composio-Client",
        "x-api-key": api_key,
    }
    if body is not None:
        headers["Content-Type"] = "application/json"
    request = Request(url, data=body, headers=headers, method=method)
    opener = build_opener(_NoRedirectHandler())
    try:
        with opener.open(request, timeout=REQUEST_TIMEOUT_SECONDS) as response:
            raw = response.read(MAX_RESPONSE_BYTES + 1)
    except HTTPError as error:
        status_code = error.code
        error.close()
        if status_code in (401, 403):
            raise ComposioError("composio_auth_failed", status_code=status_code) from None
        if status_code == 429:
            raise ComposioError("composio_rate_limited", status_code=status_code, retryable=True) from None
        if status_code >= 500:
            raise ComposioError("composio_unavailable", status_code=status_code, retryable=True) from None
        raise ComposioError(f"composio_http_{status_code}", status_code=status_code) from None
    except (TimeoutError, OSError, URLError):
        raise ComposioError("composio_unavailable", retryable=True) from None
    if len(raw) > MAX_RESPONSE_BYTES:
        raise ComposioError("composio_invalid_response")
    try:
        decoded = json.loads(raw or b"{}")
    except (UnicodeError, ValueError):
        raise ComposioError("composio_invalid_response") from None
    if not isinstance(decoded, dict):
        raise ComposioError("composio_invalid_response")
    return decoded


def _find_auth_config(toolkit_slug: str) -> str:
    data = _request(
        "GET",
        "auth_configs",
        query={
            "toolkit_slug": toolkit_slug,
            "is_composio_managed": "true",
            "show_disabled": "false",
            "limit": 50,
        },
    )
    items = data.get("items")
    if not isinstance(items, list):
        raise ComposioError("composio_invalid_response")
    for item in items:
        if not isinstance(item, dict):
            continue
        toolkit = item.get("toolkit")
        if isinstance(toolkit, dict) and toolkit.get("slug") not in (None, toolkit_slug):
            continue
        managed = item.get("is_composio_managed")
        if managed is False:
            continue
        if managed is True or item.get("type") == "default":
            auth_config_id = item.get("id")
            if isinstance(auth_config_id, str) and auth_config_id:
                return auth_config_id
    return ""


def ensure_auth_config(toolkit_slug: str) -> str:
    existing = _find_auth_config(toolkit_slug)
    if existing:
        return existing
    created = _request(
        "POST",
        "auth_configs",
        payload={
            "toolkit": {"slug": toolkit_slug},
            "auth_config": {
                "type": "use_composio_managed_auth",
                "credentials": {},
                "restrict_to_following_tools": [],
            },
        },
    )
    auth_config = created.get("auth_config")
    if isinstance(auth_config, dict):
        auth_config_id = auth_config.get("id")
        if isinstance(auth_config_id, str) and auth_config_id:
            return auth_config_id
    raise ComposioError("composio_invalid_response")


def create_link_session(*, auth_config_id: str, user_id: str, callback_url: str) -> dict:
    data = _request(
        "POST",
        "connected_accounts/link",
        payload={
            "auth_config_id": auth_config_id,
            "user_id": user_id,
            "callback_url": callback_url,
        },
    )
    redirect_url = data.get("redirect_url")
    connected_account_id = data.get("connected_account_id")
    expires_at = data.get("expires_at")
    if not isinstance(redirect_url, str) or not redirect_url:
        raise ComposioError("composio_invalid_response")
    if not isinstance(connected_account_id, str) or not connected_account_id:
        raise ComposioError("composio_invalid_response")
    return {
        "redirect_url": redirect_url,
        "connected_account_id": connected_account_id,
        "expires_at": expires_at if isinstance(expires_at, str) else "",
    }


def fetch_connected_account_status(connected_account_id: str) -> str:
    data = _request("GET", f"connected_accounts/{quote(connected_account_id, safe='')}")
    status = data.get("status")
    if not isinstance(status, str) or not status:
        raise ComposioError("composio_invalid_response")
    return status


def delete_connected_account(connected_account_id: str) -> None:
    _request(
        "DELETE",
        f"connected_accounts/{quote(connected_account_id, safe='')}",
        query={"revoke_on_delete": "true"},
    )
