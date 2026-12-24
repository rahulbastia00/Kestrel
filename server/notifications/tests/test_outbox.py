from datetime import timedelta
from urllib.error import HTTPError
from unittest.mock import Mock, patch

from django.test import TestCase, override_settings
from django.utils import timezone

from notifications.models import EmailDelivery
from notifications.outbox import ResendError, _send_via_resend, enqueue_email, process_next_delivery


class EmailOutboxTests(TestCase):
    def test_enqueue_is_idempotent_and_rejects_payload_changes(self):
        first = enqueue_email(
            idempotency_key="otp:challenge-1",
            recipient="person@example.com",
            subject="Verify",
            html="<p>Code 123456</p>",
        )
        repeated = enqueue_email(
            idempotency_key="otp:challenge-1",
            recipient="person@example.com",
            subject="Verify",
            html="<p>Code 123456</p>",
        )

        self.assertEqual(first.pk, repeated.pk)
        self.assertEqual(EmailDelivery.objects.count(), 1)
        self.assertNotIn("123456", first.payload_ciphertext)
        with self.assertRaises(ValueError):
            enqueue_email(
                idempotency_key="otp:challenge-1",
                recipient="person@example.com",
                subject="Verify",
                html="<p>Code 654321</p>",
            )

    @override_settings(RESEND_API_KEY="test-resend-key")
    @patch("notifications.outbox.urlopen")
    def test_resend_receives_the_delivery_idempotency_key_and_timeout(self, urlopen):
        response = Mock()
        response.status = 200
        response.__enter__ = Mock(return_value=response)
        response.__exit__ = Mock(return_value=False)
        urlopen.return_value = response
        delivery = EmailDelivery(
            idempotency_key="otp:challenge-2",
            recipient="person@example.com",
            payload_ciphertext="",
            available_at=timezone.now(),
        )

        _send_via_resend(delivery, {"subject": "Verify", "html": "<p>Code</p>"})

        request = urlopen.call_args.args[0]
        self.assertEqual(request.get_header("Idempotency-key"), "otp:challenge-2")
        self.assertEqual(request.get_header("User-agent"), "Kestrel/1.0")
        self.assertEqual(urlopen.call_args.kwargs["timeout"], 10)

    @override_settings(RESEND_API_KEY="test-resend-key")
    def test_resend_retries_server_errors_but_not_authentication_errors(self):
        delivery = EmailDelivery(
            idempotency_key="otp:provider-error",
            recipient="person@example.com",
            payload_ciphertext="",
            available_at=timezone.now(),
        )
        with patch("notifications.outbox.urlopen", side_effect=HTTPError("", 503, "", {}, None)):
            with self.assertRaises(ResendError) as server_error:
                _send_via_resend(delivery, {"subject": "Verify", "html": "<p>Code</p>"})
        self.assertTrue(server_error.exception.retryable)

        with patch("notifications.outbox.urlopen", side_effect=HTTPError("", 401, "", {}, None)):
            with self.assertRaises(ResendError) as auth_error:
                _send_via_resend(delivery, {"subject": "Verify", "html": "<p>Code</p>"})
        self.assertFalse(auth_error.exception.retryable)

    @patch("notifications.outbox._send_via_resend", side_effect=ResendError("http_429", retryable=True))
    def test_rate_limited_email_is_retried_with_backoff(self, _send):
        delivery = enqueue_email(
            idempotency_key="otp:challenge-3",
            recipient="person@example.com",
            subject="Verify",
            html="<p>Code</p>",
        )
        before = timezone.now()

        self.assertTrue(process_next_delivery())

        delivery.refresh_from_db()
        self.assertEqual(delivery.status, EmailDelivery.Status.PENDING)
        self.assertEqual(delivery.attempts, 1)
        self.assertEqual(delivery.last_error_code, "http_429")
        self.assertGreaterEqual(delivery.available_at, before + timedelta(seconds=5))

    def test_corrupt_encrypted_payload_is_failed_without_retrying(self):
        delivery = EmailDelivery.objects.create(
            idempotency_key="otp:corrupt-payload",
            recipient="person@example.com",
            payload_ciphertext="not-fernet-ciphertext",
            available_at=timezone.now(),
        )

        self.assertTrue(process_next_delivery())

        delivery.refresh_from_db()
        self.assertEqual(delivery.status, EmailDelivery.Status.FAILED)
        self.assertEqual(delivery.last_error_code, "payload_error")
        self.assertEqual(delivery.attempts, 1)

    def test_stale_delivery_at_attempt_limit_is_failed_without_a_ninth_send(self):
        delivery = EmailDelivery.objects.create(
            idempotency_key="otp:stale-at-limit",
            recipient="person@example.com",
            payload_ciphertext="unused",
            status=EmailDelivery.Status.PROCESSING,
            attempts=8,
            available_at=timezone.now() - timedelta(minutes=5),
            claimed_at=timezone.now() - timedelta(minutes=5),
        )

        self.assertFalse(process_next_delivery())

        delivery.refresh_from_db()
        self.assertEqual(delivery.status, EmailDelivery.Status.FAILED)
        self.assertEqual(delivery.last_error_code, "max_attempts_exhausted")
        self.assertEqual(delivery.attempts, 8)
