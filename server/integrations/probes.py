import base64
from urllib.error import HTTPError, URLError
from urllib.parse import quote
from urllib.request import HTTPRedirectHandler, Request, build_opener

REQUEST_TIMEOUT_SECONDS = 8
MAX_RESPONSE_BYTES = 1_000_000


class IntegrationProbeError(Exception):
    def __init__(self, error_code: str, *, status_code: int | None = None, retryable: bool = False, needs_reauth: bool = False):
        super().__init__(error_code)
        self.error_code = error_code
        self.status_code = status_code
        self.retryable = retryable
        self.needs_reauth = needs_reauth


class _NoRedirectHandler(HTTPRedirectHandler):
    def redirect_request(self, request, fp, code, message, headers, new_url):
        return None


def _request_json(url: str, headers: dict[str, str]) -> None:
    request = Request(url, headers=headers, method="GET")
    opener = build_opener(_NoRedirectHandler())
    try:
        with opener.open(request, timeout=REQUEST_TIMEOUT_SECONDS) as response:
            response.read(MAX_RESPONSE_BYTES + 1)
            if response.status < 200 or response.status >= 300:
                _raise_for_status(response.status)
    except HTTPError as error:
        status_code = error.code
        error.close()
        _raise_for_status(status_code)
    except (TimeoutError, OSError, URLError):
        raise IntegrationProbeError("network_error", retryable=True) from None


def _raise_for_status(status_code: int) -> None:
    if status_code in (401, 403):
        raise IntegrationProbeError("needs_reauth", status_code=status_code, needs_reauth=True)
    if status_code == 429:
        raise IntegrationProbeError("http_429", status_code=status_code, retryable=True)
    if status_code >= 500:
        raise IntegrationProbeError("http_5xx", status_code=status_code, retryable=True)
    raise IntegrationProbeError(f"http_{status_code}", status_code=status_code)


def probe_github(*, access_token: str, target_repo: str) -> None:
    headers = {
        "Authorization": f"Bearer {access_token}",
        "Accept": "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "Kestrel-Integration-Probe",
    }
    _request_json("https://api.github.com/user", headers)
    owner, repository = target_repo.split("/", 1)
    _request_json(
        f"https://api.github.com/repos/{quote(owner, safe='')}/{quote(repository, safe='')}",
        headers,
    )


def probe_jira(*, base_url: str, username: str, credentials: dict[str, str]) -> None:
    headers = {"Accept": "application/json", "User-Agent": "Kestrel-Integration-Probe"}
    access_token = credentials.get("access_token")
    if access_token:
        headers["Authorization"] = f"Bearer {access_token}"
    else:
        raw_credentials = f"{username}:{credentials['api_token']}".encode("utf-8")
        headers["Authorization"] = "Basic " + base64.b64encode(raw_credentials).decode("ascii")
    _request_json(f"{base_url}/rest/api/3/myself", headers)
