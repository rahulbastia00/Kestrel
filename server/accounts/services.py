import math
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
from organizations.models import Group, Invitation, Membership, OnboardingProfile, Organization

OTP_LIFETIME = timedelta(minutes=10)
OTP_REQUEST_WINDOW = timedelta(hours=1)
OTP_REQUEST_LIMIT = 5
OTP_ATTEMPT_LIMIT = 5
OTP_RESEND_LIMIT = 3
OTP_RESEND_COOLDOWN_SECONDS = 30
ACCESS_TOKEN_LIFETIME = 30 * 60


class OTPResendCooldown(Exception):
    def __init__(self, retry_after_seconds, resends_remaining):
        super().__init__("OTP resend is cooling down.")
        self.retry_after_seconds = retry_after_seconds
        self.resends_remaining = resends_remaining


class OTPResendLimitReached(Exception):
    def __init__(self):
        super().__init__("OTP resend limit reached.")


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
def start_signup(request, *, email, password, invitation_id=None, organization_id=None, invite_token=None):
    email = _normalized_email(email)
    invitation = None
    if invitation_id:
        invitation = Invitation.objects.select_for_update().filter(
            pk=invitation_id, organization_id=organization_id, email=email,
            status=Invitation.Status.PENDING, expires_at__gt=timezone.now(),
        ).first()
        if invitation is None or not check_password(invite_token or "", invitation.token_hash):
            raise ValidationError({"invitation": "Invalid or expired invitation."})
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
    EmailOTP.objects.filter(
        user_id=user.pk,
        purpose=EmailOTP.Purpose.SIGNUP,
        consumed_at__isnull=True,
    ).update(consumed_at=now)

    code = f"{secrets.randbelow(1_000_000):06d}"
    challenge = EmailOTP.objects.create(
        user=user,
        purpose=EmailOTP.Purpose.SIGNUP,
        invitation=invitation,
        code_hash=make_password(f"{settings.OTP_PEPPER}:{code}"),
        expires_at=now + OTP_LIFETIME,
        last_sent_at=now,
    )
    enqueue_email(
        idempotency_key=f"otp:{challenge.pk}",
        recipient=email,
        subject="Your Kestrel verification code",
        html=f"<p>Your Kestrel verification code is <strong>{code}</strong>.</p><p>It expires in 10 minutes.</p>",
        request_id=getattr(request, "correlation_id", None),
    )


@transaction.atomic
def resend_verification_code(request, *, email, invitation_id=None):
    email = _normalized_email(email)
    user = User.objects.select_for_update().filter(email=email).first()
    if user is None or user.email_verified_at is not None:
        return {"accepted": True, "resends_remaining": OTP_RESEND_LIMIT}

    challenge = (
        EmailOTP.objects.select_for_update()
        .filter(user_id=user.pk, purpose=EmailOTP.Purpose.SIGNUP, consumed_at__isnull=True)
        .order_by("-created_at")
        .first()
    )
    if challenge is None:
        return {"accepted": True, "resends_remaining": OTP_RESEND_LIMIT}
    if invitation_id and str(challenge.invitation_id) != str(invitation_id):
        return {"accepted": True, "resends_remaining": OTP_RESEND_LIMIT}

    now = timezone.now()
    last_sent_at = challenge.last_sent_at or challenge.created_at
    elapsed = (now - last_sent_at).total_seconds()
    if elapsed < OTP_RESEND_COOLDOWN_SECONDS:
        raise OTPResendCooldown(
            retry_after_seconds=max(1, math.ceil(OTP_RESEND_COOLDOWN_SECONDS - elapsed)),
            resends_remaining=max(0, OTP_RESEND_LIMIT - challenge.resend_count),
        )
    if challenge.resend_count >= OTP_RESEND_LIMIT:
        raise OTPResendLimitReached()

    code = f"{secrets.randbelow(1_000_000):06d}"
    challenge.code_hash = make_password(f"{settings.OTP_PEPPER}:{code}")
    challenge.expires_at = now + OTP_LIFETIME
    challenge.attempts = 0
    challenge.resend_count += 1
    challenge.last_sent_at = now
    challenge.save(update_fields=["code_hash", "expires_at", "attempts", "resend_count", "last_sent_at"])
    enqueue_email(
        idempotency_key=f"otp:{challenge.pk}:resend:{challenge.resend_count}",
        recipient=email,
        subject="Your Kestrel verification code",
        html=f"<p>Your Kestrel verification code is <strong>{code}</strong>.</p><p>It expires in 10 minutes.</p>",
        request_id=getattr(request, "correlation_id", None),
    )
    return {
        "accepted": True,
        "resends_remaining": OTP_RESEND_LIMIT - challenge.resend_count,
    }


def access_token_for(user):
    return signing.dumps(
        {"user_id": user.pk, "token_version": user.token_version},
        salt="kestrel-access-v1",
        compress=True,
    )


def verify_signup_code(request, *, email, code, invitation_id=None):
    email = _normalized_email(email)
    result = None
    with transaction.atomic():
        user = User.objects.select_for_update().filter(email=email).first()
        if user is not None and not user.email_verified_at:
            challenge = (
                EmailOTP.objects.select_for_update()
                .filter(user_id=user.pk, purpose=EmailOTP.Purpose.SIGNUP, consumed_at__isnull=True)
                .order_by("-created_at")
                .first()
            )
            if (challenge is not None and (not invitation_id or str(challenge.invitation_id) == str(invitation_id))
                    and not challenge.is_expired and challenge.attempts < OTP_ATTEMPT_LIMIT):
                if check_password(f"{settings.OTP_PEPPER}:{code}", challenge.code_hash):
                    now = timezone.now()
                    challenge.consumed_at = now
                    challenge.save(update_fields=["consumed_at"])
                    user.is_active = True
                    user.email_verified_at = now
                    user.save(update_fields=["is_active", "email_verified_at"])
                    invitation = None
                    if challenge.invitation_id:
                        invitation = Invitation.objects.select_for_update().filter(
                            pk=challenge.invitation_id, status=Invitation.Status.PENDING,
                            expires_at__gt=now, email=email,
                        ).first()
                        if invitation is None:
                            challenge.consumed_at = now
                            challenge.save(update_fields=["consumed_at"])
                            raise ValidationError({"detail": "Invalid or expired verification code."})
                    if invitation is not None:
                        organization = Organization.objects.select_for_update().get(pk=invitation.organization_id)
                        membership, _ = Membership.objects.get_or_create(
                            organization=organization, user=user,
                            defaults={"role": Membership.Role.MEMBER},
                        )
                        invitation_groups = list(invitation.groups.all())
                        if invitation_groups:
                            membership.groups.add(*invitation_groups)
                        invitation.status = Invitation.Status.ACCEPTED
                        invitation.accepted_at = now
                        invitation.save(update_fields=["status", "accepted_at", "updated_at"])
                    else:
                        organization = Organization.objects.create(
                            name=f"{email.split('@', 1)[0]}'s Workspace",
                            status=Organization.Status.PENDING,
                        )
                        membership = Membership.objects.create(
                            organization=organization, user=user, role=Membership.Role.SUPER_ADMIN,
                        )
                        for group_name in ("backend", "sales"):
                            Group.objects.create(organization=organization, name=group_name)
                    OnboardingProfile.objects.get_or_create(
                        organization=organization, user=user,
                    )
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
        token_version = data.get("token_version", 0)
    except (signing.BadSignature, signing.SignatureExpired):
        raise AuthenticationFailed("Invalid or expired access token.") from None
    if not isinstance(user_id, int) or not isinstance(token_version, int):
        raise AuthenticationFailed("Invalid or expired access token.")
    user = User.objects.filter(pk=user_id, is_active=True, email_verified_at__isnull=False).first()
    if user is None or user.token_version != token_version:
        raise AuthenticationFailed("Invalid or expired access token.")
    return user


@transaction.atomic
def request_email_change(request, *, user, new_email):
    new_email = _normalized_email(new_email)
    locked_user = User.objects.select_for_update().get(pk=user.pk)
    if new_email == locked_user.email:
        raise ValidationError({"new_email": "Enter a different email address."})
    if User.objects.filter(email=new_email).exclude(pk=locked_user.pk).exists():
        raise ValidationError({"new_email": "That email address is already in use."})

    now = timezone.now()
    recent_requests = EmailOTP.objects.filter(
        user_id=locked_user.pk,
        purpose=EmailOTP.Purpose.CHANGE_EMAIL,
        created_at__gte=now - OTP_REQUEST_WINDOW,
    ).count()
    if recent_requests >= OTP_REQUEST_LIMIT:
        raise Throttled(wait=60)

    EmailOTP.objects.filter(
        user_id=locked_user.pk,
        purpose=EmailOTP.Purpose.CHANGE_EMAIL,
        consumed_at__isnull=True,
    ).update(consumed_at=now)

    code = f"{secrets.randbelow(1_000_000):06d}"
    challenge = EmailOTP.objects.create(
        user=locked_user,
        purpose=EmailOTP.Purpose.CHANGE_EMAIL,
        pending_email=new_email,
        code_hash=make_password(f"{settings.OTP_PEPPER}:{code}"),
        expires_at=now + OTP_LIFETIME,
        last_sent_at=now,
    )
    enqueue_email(
        idempotency_key=f"email-change:{challenge.pk}",
        recipient=new_email,
        subject="Confirm your new Kestrel email address",
        html=(
            f"<p>Use code <strong>{code}</strong> to confirm this email address for your "
            "Kestrel account.</p><p>It expires in 10 minutes. If you did not request this "
            "change, you can ignore this message.</p>"
        ),
        request_id=getattr(request, "correlation_id", None),
    )
    _audit(
        request,
        actor=locked_user,
        organization=None,
        action="auth.change_email_requested",
        target_type="User",
        target_id=locked_user.pk,
    )
    return challenge


def verify_email_change(request, *, user, code):
    now = timezone.now()
    failure = None
    result = None
    with transaction.atomic():
        locked_user = User.objects.select_for_update().get(pk=user.pk)
        challenge = (
            EmailOTP.objects.select_for_update()
            .filter(
                user_id=locked_user.pk,
                purpose=EmailOTP.Purpose.CHANGE_EMAIL,
                consumed_at__isnull=True,
            )
            .order_by("-created_at")
            .first()
        )
        if (
            challenge is None
            or challenge.is_expired
            or challenge.attempts >= OTP_ATTEMPT_LIMIT
            or not challenge.pending_email
        ):
            failure = ValidationError(
                {"detail": "Invalid or expired verification code."}, code="invalid_otp",
            )
        elif not check_password(f"{settings.OTP_PEPPER}:{code}", challenge.code_hash):
            challenge.attempts += 1
            if challenge.attempts >= OTP_ATTEMPT_LIMIT:
                challenge.consumed_at = now
            challenge.save(update_fields=["attempts", "consumed_at"])
            failure = ValidationError(
                {"detail": "Invalid or expired verification code."}, code="invalid_otp",
            )
        else:
            new_email = _normalized_email(challenge.pending_email)
            if User.objects.filter(email=new_email).exclude(pk=locked_user.pk).exists():
                failure = ValidationError({"new_email": "That email address is already in use."})
            else:
                old_email = locked_user.email
                locked_user.email = new_email
                locked_user.email_verified_at = now
                locked_user.token_version += 1
                locked_user.save(update_fields=["email", "email_verified_at", "token_version"])
                EmailOTP.objects.filter(
                    user_id=locked_user.pk,
                    purpose=EmailOTP.Purpose.CHANGE_EMAIL,
                    consumed_at__isnull=True,
                ).update(consumed_at=now)
                _audit(
                    request,
                    actor=locked_user,
                    organization=None,
                    action="auth.email_changed",
                    target_type="User",
                    target_id=locked_user.pk,
                )
                result = (locked_user, old_email)
    if failure is not None:
        raise failure
    return result
