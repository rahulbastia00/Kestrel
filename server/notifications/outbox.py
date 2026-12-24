import base64
import hashlib
import json
import logging
from datetime import timedelta
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

from cryptography.fernet import Fernet, InvalidToken
from django.conf import settings
from django.db import transaction
from django.db.models import Q
from django.utils import timezone

from core.middleware import correlation_id
from notifications.models import EmailDelivery

logger = logging.getLogger(__name__)
MAX_ATTEMPTS = 8
REQUEST_TIMEOUT_SECONDS = 10


class ResendError(Exception):
    def __init__(self, error_code, retryable):
        super().__init__(error_code)
        self.error_code = error_code
        self.retryable = retryable


def _fernet():
    configured = settings.OUTBOX_FERNET_KEY
    key = configured.encode() if configured else base64.urlsafe_b64encode(hashlib.sha256(settings.SECRET_KEY.encode()).digest())
    return Fernet(key)


def enqueue_email(*, idempotency_key, recipient, subject, html, organization=None, request_id=None):
    payload = {"subject": subject, "html": html}
    payload_bytes = json.dumps(payload, separators=(",", ":")).encode()
    encrypted = _fernet().encrypt(payload_bytes).decode()
    delivery, _ = EmailDelivery.objects.get_or_create(
        idempotency_key=idempotency_key,
        defaults={
            "recipient": recipient,
            "payload_ciphertext": encrypted,
            "organization": organization,
            "correlation_id": request_id,
            "available_at": timezone.now(),
        },
    )
    existing_payload = json.loads(_fernet().decrypt(delivery.payload_ciphertext.encode()))
    if delivery.recipient != recipient or existing_payload != payload:
        raise ValueError("Idempotency key was reused with a different email payload.")
    return delivery


def _send_via_resend(delivery, payload):
    if not settings.RESEND_API_KEY:
        raise ResendError("missing_api_key", retryable=False)
    body = json.dumps({
        "from": settings.RESEND_FROM_EMAIL,
        "to": [delivery.recipient],
        "subject": payload["subject"],
        "html": payload["html"],
    }).encode()
    request = Request(
        "https://api.resend.com/emails",
        data=body,
        headers={
            "Authorization": "Bearer " + settings.RESEND_API_KEY,
            "Content-Type": "application/json",
            "Idempotency-Key": delivery.idempotency_key,
            "User-Agent": "Kestrel/1.0",
        },
        method="POST",
    )
    try:
        with urlopen(request, timeout=REQUEST_TIMEOUT_SECONDS) as response:
            if response.status >= 500:
                raise ResendError("http_5xx", retryable=True)
    except HTTPError as error:
        status = error.code
        error.close()
        raise ResendError(f"http_{status}", retryable=status == 429 or status >= 500) from None
    except URLError:
        raise ResendError("network_error", retryable=True) from None
    except OSError:
        raise ResendError("network_error", retryable=True) from None


def _claim_delivery():
    now = timezone.now()
    stale_claim = now - timedelta(minutes=2)
    with transaction.atomic():
        exhausted = (
            EmailDelivery.objects.select_for_update(skip_locked=True)
            .filter(
                status=EmailDelivery.Status.PROCESSING,
                claimed_at__lte=stale_claim,
                attempts__gte=MAX_ATTEMPTS,
            )
            .order_by("created_at")
            .first()
        )
        if exhausted is not None:
            exhausted.status = EmailDelivery.Status.FAILED
            exhausted.last_error_code = "max_attempts_exhausted"
            exhausted.save(update_fields=["status", "last_error_code"])
            return None
        delivery = (
            EmailDelivery.objects.select_for_update(skip_locked=True)
            .filter(available_at__lte=now, attempts__lt=MAX_ATTEMPTS)
            .filter(Q(status=EmailDelivery.Status.PENDING) | Q(
                status=EmailDelivery.Status.PROCESSING,
                claimed_at__lte=stale_claim,
            ))
            .order_by("created_at")
            .first()
        )
        if delivery is None:
            return None
        delivery.status = EmailDelivery.Status.PROCESSING
        delivery.claimed_at = now
        delivery.attempts += 1
        delivery.save(update_fields=["status", "claimed_at", "attempts"])
        return delivery.id


def process_next_delivery():
    delivery_id = _claim_delivery()
    if delivery_id is None:
        return False
    delivery = EmailDelivery.objects.get(pk=delivery_id)
    token = correlation_id.set(str(delivery.correlation_id) if delivery.correlation_id else "-")
    try:
        try:
            payload = json.loads(_fernet().decrypt(delivery.payload_ciphertext.encode()))
            _send_via_resend(delivery, payload)
        except ResendError as error:
            with transaction.atomic():
                current = EmailDelivery.objects.select_for_update().get(pk=delivery_id)
                current.last_error_code = error.error_code
                if error.retryable and current.attempts < MAX_ATTEMPTS:
                    delay = min(15 * 60, 5 * (2 ** (current.attempts - 1)))
                    current.status = EmailDelivery.Status.PENDING
                    current.available_at = timezone.now() + timedelta(seconds=delay)
                else:
                    current.status = EmailDelivery.Status.FAILED
                current.save(update_fields=["status", "available_at", "last_error_code"])
            logger.warning("email_delivery_failed id=%s error_code=%s", delivery_id, error.error_code)
            return True
        except (InvalidToken, ValueError, UnicodeError):
            with transaction.atomic():
                current = EmailDelivery.objects.select_for_update().get(pk=delivery_id)
                current.status = EmailDelivery.Status.FAILED
                current.last_error_code = "payload_error"
                current.save(update_fields=["status", "last_error_code"])
            logger.error("email_delivery_failed id=%s error_code=payload_error", delivery_id)
            return True
        with transaction.atomic():
            current = EmailDelivery.objects.select_for_update().get(pk=delivery_id)
            current.status = EmailDelivery.Status.SENT
            current.sent_at = timezone.now()
            current.last_error_code = ""
            current.save(update_fields=["status", "sent_at", "last_error_code"])
        logger.info("email_delivery_sent id=%s", delivery_id)
        return True
    finally:
        correlation_id.reset(token)
