import secrets
from datetime import timedelta

from django.conf import settings
from django.contrib.auth.hashers import check_password, make_password
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from django.core import signing
from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import AuthenticationFailed, Throttled, ValidationError

from accounts.models import EmailOTP, User
from core.models import AuditLog
from notifications.outbox import enqueue_email
from organizations.models import OnboardingProfile, Organization

OTP_LIFETIME = timedelta(minutes=10)
OTP_REQUEST_WINDOW = timedelta(hours=1)
OTP_REQUEST_LIMIT = 5
OTP_ATTEMPT_LIMIT = 5
ACCESS_TOKEN_LIFETIME = 30 * 60


def _normalized_email(email):
    return email.strip().lower()


def _audit(request, *, actor, organization, action, target_type, target_id):
    request_id = getattr(request, "correlation_id", None)
    AuditLog.objects.create(
        actor=actor,
        org=organization,
        action=action,
        target_type=target_type,
        target_id=str(target_id),
        request_id=request_id,
    )


@transaction.atomic
def start_signup(request, *, email, password):
    email = _normalized_email(email)
    user, _ = User.objects.get_or_create(email=email, defaults={"is_active": False})
    user = User.objects.select_for_update().get(pk=user.pk)
    if user.is_active and user.email_verified_at:
        return

    now = timezone.now()
    recent_requests = EmailOTP.objects.filter(
        user_id=user.pk,
        created_at__gte=now - OTP_REQUEST_WINDOW,
    ).count()
    if recent_requests >= OTP_REQUEST_LIMIT:
        raise Throttled(wait=60)

    user.set_password(password)
    user.save(update_fields=["password"])
    EmailOTP.objects.filter(user_id=user.pk, consumed_at__isnull=True).update(consumed_at=now)

    code = f"{secrets.randbelow(1_000_000):06d}"
    challenge = EmailOTP.objects.create(
        user=user,
        code_hash=make_password(f"{settings.OTP_PEPPER}:{code}"),
        expires_at=now + OTP_LIFETIME,
    )
    enqueue_email(
        idempotency_key=f"otp:{challenge.pk}",
        recipient=email,
        subject="Your Kestrel verification code",
        html=f"<p>Your Kestrel verification code is <strong>{code}</strong>.</p><p>It expires in 10 minutes.</p>",
        request_id=getattr(request, "correlation_id", None),
    )


def access_token_for(user):
    return signing.dumps({"user_id": user.pk}, salt="kestrel-access-v1", compress=True)


def verify_signup_code(request, *, email, code):
    email = _normalized_email(email)
    result = None
    with transaction.atomic():
        user = User.objects.select_for_update().filter(email=email).first()
        if user is not None and not user.email_verified_at:
            challenge = (
                EmailOTP.objects.select_for_update()
                .filter(user_id=user.pk, consumed_at__isnull=True)
                .order_by("-created_at")
                .first()
            )
            if challenge is not None and not challenge.is_expired and challenge.attempts < OTP_ATTEMPT_LIMIT:
                if check_password(f"{settings.OTP_PEPPER}:{code}", challenge.code_hash):
                    now = timezone.now()
                    challenge.consumed_at = now
                    challenge.save(update_fields=["consumed_at"])
                    user.is_active = True
                    user.email_verified_at = now
                    user.save(update_fields=["is_active", "email_verified_at"])
                    organization, _ = Organization.objects.get_or_create(
                        owner_id=user.pk,
                        defaults={
                            "name": f"{email.split('@', 1)[0]}'s Workspace",
                            "status": Organization.Status.PENDING,
                        },
                    )
                    OnboardingProfile.objects.get_or_create(organization_id=organization.pk)
                    _audit(
                        request,
                        actor=user,
                        organization=organization,
                        action="auth.email_verified",
                        target_type="User",
                        target_id=user.pk,
                    )
                    result = user
                else:
                    challenge.attempts += 1
                    if challenge.attempts >= OTP_ATTEMPT_LIMIT:
                        challenge.consumed_at = timezone.now()
                    challenge.save(update_fields=["attempts", "consumed_at"])
    if result is None:
        raise ValidationError({"detail": "Invalid or expired verification code."}, code="invalid_otp")
    return result


def login_with_password(*, email, password):
    email = _normalized_email(email)
    user = User.objects.filter(email=email).first()
    if user is None or not user.check_password(password):
        raise AuthenticationFailed("Invalid email or password.")
    if not user.is_active or not user.email_verified_at:
        raise AuthenticationFailed("Invalid email or password.")
    return user


def validate_new_password(password, user=None):
    try:
        validate_password(password, user=user)
    except DjangoValidationError as error:
        raise ValidationError({"password": list(error.messages)}) from None


def validate_bearer_token(token):
    try:
        data = signing.loads(token, salt="kestrel-access-v1", max_age=ACCESS_TOKEN_LIFETIME)
        user_id = data.get("user_id")
    except (signing.BadSignature, signing.SignatureExpired):
        raise AuthenticationFailed("Invalid or expired access token.") from None
    if not isinstance(user_id, int):
        raise AuthenticationFailed("Invalid or expired access token.")
    user = User.objects.filter(pk=user_id, is_active=True, email_verified_at__isnull=False).first()
    if user is None:
        raise AuthenticationFailed("Invalid or expired access token.")
    return user
