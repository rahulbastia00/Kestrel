import json

from cryptography.fernet import Fernet, InvalidToken
from django.conf import settings
from django.core.exceptions import ImproperlyConfigured


class StoredCredentialError(Exception):
    pass


def _fernet():
    key = settings.INTEGRATION_FERNET_KEY
    if not key:
        raise ImproperlyConfigured("Integration credential encryption is not configured.")
    try:
        return Fernet(key.encode("ascii"))
    except (ValueError, UnicodeEncodeError):
        raise ImproperlyConfigured("Integration credential encryption key is invalid.") from None


def encrypt_credentials(credentials: dict[str, str]) -> str:
    raw = json.dumps(credentials, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return _fernet().encrypt(raw).decode("ascii")


def decrypt_credentials(ciphertext: str) -> dict[str, str]:
    try:
        decoded = _fernet().decrypt(ciphertext.encode("ascii"))
        values = json.loads(decoded)
    except (InvalidToken, UnicodeError, ValueError, json.JSONDecodeError):
        raise StoredCredentialError("Integration credentials cannot be decrypted.") from None
    if not isinstance(values, dict) or not all(isinstance(key, str) and isinstance(value, str) for key, value in values.items()):
        raise StoredCredentialError("Integration credentials have an invalid format.")
    return values
