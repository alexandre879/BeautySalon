import logging

from django.conf import settings
from django.contrib.auth import authenticate
from django.contrib.auth.tokens import default_token_generator
from django.core.mail import send_mail
from django.db import transaction
from django.utils import timezone
from django.utils.encoding import force_bytes, force_str
from django.utils.http import urlsafe_base64_decode, urlsafe_base64_encode
from rest_framework import serializers, status
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView
from rest_framework_simplejwt.exceptions import TokenError
from rest_framework_simplejwt.token_blacklist.models import BlacklistedToken, OutstandingToken
from rest_framework_simplejwt.tokens import RefreshToken

from apps.core.audit import log_action
from apps.core.exceptions import Conflict
from apps.core.permissions import ALL_PERMISSIONS, permissions_for_role
from apps.core.tenancy import resolve_admin_context
from apps.core.viewsets import TenantModelViewSet

from .models import Membership, User
from .serializers import (
    ChangePasswordSerializer, LoginSerializer, PasswordResetConfirmSerializer, PasswordResetRequestSerializer,
    SetMemberPasswordSerializer, TeamInviteSerializer, TeamMemberSerializer, UserSerializer, membership_payload,
)

logger = logging.getLogger("apps.accounts")


class LoginThrottle(ScopedRateThrottle):
    scope = "login"


class PasswordResetThrottle(ScopedRateThrottle):
    scope = "password_reset"


def _set_refresh_cookie(response, refresh: str):
    response.set_cookie(
        settings.AUTH_REFRESH_COOKIE, refresh,
        max_age=int(settings.SIMPLE_JWT["REFRESH_TOKEN_LIFETIME"].total_seconds()),
        httponly=True, secure=settings.AUTH_COOKIE_SECURE, samesite=settings.AUTH_COOKIE_SAMESITE,
        path=settings.AUTH_REFRESH_COOKIE_PATH,
    )


def _clear_refresh_cookie(response):
    response.delete_cookie(settings.AUTH_REFRESH_COOKIE, path=settings.AUTH_REFRESH_COOKIE_PATH,
                           samesite=settings.AUTH_COOKIE_SAMESITE)


def _require_custom_header(request):
    """Cookie-authenticated endpoints require a header browsers won't add cross-site (CSRF defence)."""
    if request.headers.get("X-Requested-With") != "XMLHttpRequest":
        raise PermissionDenied("Missing X-Requested-With header.")


def me_payload(request, user) -> dict:
    memberships = list(Membership.objects.select_related("tenant").filter(user=user, is_active=True))
    active = None
    try:
        if memberships or user.is_superuser:
            ctx = resolve_admin_context(request)
            perms = sorted(ALL_PERMISSIONS) if ctx.is_superadmin else sorted(permissions_for_role(ctx.role))
            t = ctx.tenant
            active = {
                "tenant": {"id": str(t.pk), "slug": t.slug, "name": t.name, "status": t.status, "is_demo": t.is_demo},
                "role": ctx.role if not (ctx.is_superadmin and ctx.membership is None) else "superadmin",
                "employee_id": getattr(ctx.membership, "employee_id", None),
                "permissions": perms,
            }
    except Exception:  # noqa: BLE001 - tenant selection required or not resolvable
        active = None
    return {
        "user": UserSerializer(user).data,
        "memberships": [membership_payload(m) for m in memberships],
        "active": active,
    }


class LoginView(APIView):
    authentication_classes: list = []
    permission_classes = [AllowAny]
    throttle_classes = [LoginThrottle]

    def post(self, request):
        ser = LoginSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        email = ser.validated_data["email"].strip().lower()
        user = authenticate(request, username=email, password=ser.validated_data["password"])
        if user is None or not user.is_active:
            log_action(request, "login_failed", None, entity_type="user", summary=f"Failed login for {email}"[:255])
            return Response({"detail": "Invalid email or password.", "code": "invalid_credentials"},
                            status=status.HTTP_401_UNAUTHORIZED)
        refresh = RefreshToken.for_user(user)
        user.last_login = timezone.now()
        user.save(update_fields=["last_login"])
        request.user = user
        first = Membership.objects.filter(user=user, is_active=True).select_related("tenant").first()
        log_action(request, "login", user, tenant=first.tenant if first else None, actor=user,
                   entity_type="user", summary=f"{user.email} signed in")
        response = Response({"access": str(refresh.access_token), **me_payload(request, user)})
        _set_refresh_cookie(response, str(refresh))
        return response


class RefreshView(APIView):
    authentication_classes: list = []
    permission_classes = [AllowAny]

    def post(self, request):
        _require_custom_header(request)
        raw = request.COOKIES.get(settings.AUTH_REFRESH_COOKIE)
        if not raw:
            return Response({"detail": "Not signed in.", "code": "not_authenticated"},
                            status=status.HTTP_401_UNAUTHORIZED)
        try:
            old = RefreshToken(raw)
            user = User.objects.get(pk=old["user_id"], is_active=True)
            old.blacklist()
        except (TokenError, User.DoesNotExist, KeyError):
            response = Response({"detail": "Session expired. Please sign in again.", "code": "session_expired"},
                                status=status.HTTP_401_UNAUTHORIZED)
            _clear_refresh_cookie(response)
            return response
        new = RefreshToken.for_user(user)
        response = Response({"access": str(new.access_token)})
        _set_refresh_cookie(response, str(new))
        return response


class LogoutView(APIView):
    authentication_classes: list = []
    permission_classes = [AllowAny]

    def post(self, request):
        _require_custom_header(request)
        raw = request.COOKIES.get(settings.AUTH_REFRESH_COOKIE)
        if raw:
            try:
                RefreshToken(raw).blacklist()
            except TokenError:
                pass
        response = Response({"ok": True})
        _clear_refresh_cookie(response)
        return response


class MeView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        return Response(me_payload(request, request.user))

    def patch(self, request):
        ser = UserSerializer(request.user, data=request.data, partial=True)
        ser.is_valid(raise_exception=True)
        ser.save()
        return Response(me_payload(request, request.user))


class ChangePasswordView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        ser = ChangePasswordSerializer(data=request.data, context={"request": request})
        ser.is_valid(raise_exception=True)
        user = request.user
        user.set_password(ser.validated_data["new_password"])
        user.save(update_fields=["password"])
        _blacklist_all(user)
        log_action(request, "security", user, entity_type="user", summary="Password changed")
        refresh = RefreshToken.for_user(user)
        response = Response({"access": str(refresh.access_token)})
        _set_refresh_cookie(response, str(refresh))
        return response


def _blacklist_all(user):
    for token in OutstandingToken.objects.filter(user=user):
        BlacklistedToken.objects.get_or_create(token=token)


class PasswordResetRequestView(APIView):
    authentication_classes: list = []
    permission_classes = [AllowAny]
    throttle_classes = [PasswordResetThrottle]

    def post(self, request):
        ser = PasswordResetRequestSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        user = User.objects.filter(email=ser.validated_data["email"].strip().lower(), is_active=True).first()
        if user is not None and user.has_usable_password():
            uid = urlsafe_base64_encode(force_bytes(user.pk))
            token = default_token_generator.make_token(user)
            lang = user.preferred_language or "en"
            url = f"{settings.FRONTEND_URL}/{lang}/admin/reset-password?uid={uid}&token={token}"
            subjects = {"ka": "პაროლის აღდგენა", "ru": "Восстановление пароля", "en": "Reset your password"}
            bodies = {
                "ka": f"პაროლის შესაცვლელად გადადით ბმულზე:\n{url}\n\nთუ ეს მოთხოვნა თქვენ არ გაგიგზავნიათ, უგულებელყავით წერილი.",
                "ru": f"Чтобы задать новый пароль, перейдите по ссылке:\n{url}\n\nЕсли вы не запрашивали сброс, просто проигнорируйте это письмо.",
                "en": f"Use this link to choose a new password:\n{url}\n\nIf you did not request this, you can ignore this email.",
            }
            try:
                send_mail(subjects.get(lang, subjects["en"]), bodies.get(lang, bodies["en"]),
                          settings.DEFAULT_FROM_EMAIL, [user.email])
            except Exception:  # noqa: BLE001 - never reveal delivery problems to the requester
                logger.exception("Password reset email failed for %s", user.pk)
            log_action(request, "security", user, entity_type="user", actor=user, summary="Password reset requested")
        # Same response whether or not the account exists (no user enumeration).
        return Response({"ok": True})


class PasswordResetConfirmView(APIView):
    authentication_classes: list = []
    permission_classes = [AllowAny]
    throttle_classes = [PasswordResetThrottle]

    def post(self, request):
        ser = PasswordResetConfirmSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        try:
            uid = force_str(urlsafe_base64_decode(ser.validated_data["uid"]))
            user = User.objects.get(pk=uid, is_active=True)
        except (User.DoesNotExist, ValueError, TypeError, OverflowError):
            user = None
        if user is None or not default_token_generator.check_token(user, ser.validated_data["token"]):
            raise serializers.ValidationError({"detail": "This reset link is invalid or has expired."})
        from django.contrib.auth.password_validation import validate_password

        validate_password(ser.validated_data["new_password"], user)
        user.set_password(ser.validated_data["new_password"])
        user.save(update_fields=["password"])
        _blacklist_all(user)
        log_action(request, "security", user, entity_type="user", actor=user, summary="Password reset completed")
        return Response({"ok": True})


class TeamViewSet(TenantModelViewSet):
    """Staff accounts of the salon (owner only)."""

    queryset = Membership.objects.select_related("user", "employee")
    serializer_class = TeamMemberSerializer
    required_permissions = {"*": "team.manage"}
    pagination_class = None
    http_method_names = ["get", "post", "patch", "delete", "head", "options"]

    def create(self, request, *args, **kwargs):
        ser = TeamInviteSerializer(data=request.data, context=self.get_serializer_context())
        ser.is_valid(raise_exception=True)
        data = ser.validated_data
        tenant = self.tenant
        plan = tenant.plan
        if plan and plan.max_staff_accounts is not None:
            if Membership.objects.filter(tenant=tenant, is_active=True).count() >= plan.max_staff_accounts:
                raise serializers.ValidationError({"detail": f"Your plan allows {plan.max_staff_accounts} staff accounts."})
        with transaction.atomic():
            user = User.objects.filter(email=data["email"]).first()
            if user is None:
                user = User.objects.create_user(email=data["email"], password=data["password"],
                                                full_name=data["full_name"],
                                                preferred_language=tenant.settings.default_language)
            elif Membership.objects.filter(user=user, tenant=tenant).exists():
                raise Conflict("This person already has access to this salon.")
            membership = Membership.objects.create(user=user, tenant=tenant, role=data["role"],
                                                   employee=data.get("employee"))
            log_action(request, "create", membership, tenant=tenant,
                       summary=f"Added {user.email} as {membership.role}")
        return Response(TeamMemberSerializer(membership, context=self.get_serializer_context()).data,
                        status=status.HTTP_201_CREATED)

    def _guard_last_owner(self, membership, new_role=None, deactivate=False, delete=False):
        if membership.role != Membership.Role.OWNER:
            return
        if (delete or deactivate or (new_role and new_role != Membership.Role.OWNER)):
            others = Membership.objects.filter(tenant=self.tenant, role=Membership.Role.OWNER, is_active=True).exclude(
                pk=membership.pk)
            if not others.exists():
                raise Conflict("A salon must keep at least one active owner.")

    def perform_update(self, serializer):
        membership = serializer.instance
        self._guard_last_owner(membership, new_role=serializer.validated_data.get("role"),
                               deactivate=serializer.validated_data.get("is_active") is False)
        super().perform_update(serializer)

    def perform_destroy(self, instance):
        if instance.user_id == self.request.user.pk:
            raise Conflict("You cannot remove your own access.")
        self._guard_last_owner(instance, delete=True)
        super().perform_destroy(instance)

    @action(detail=True, methods=["post"], url_path="set-password")
    def set_password(self, request, pk=None):
        membership = self.get_object()
        user = membership.user
        # An owner may only reset passwords of accounts that belong exclusively
        # to their salon — otherwise one salon could take over another's account.
        if user.is_superuser or Membership.objects.filter(user=user).exclude(tenant=self.tenant).exists():
            raise PermissionDenied("This account is shared with another salon; the user must reset their own password.")
        ser = SetMemberPasswordSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        user.set_password(ser.validated_data["new_password"])
        user.save(update_fields=["password"])
        _blacklist_all(user)
        log_action(request, "security", user, tenant=self.tenant, entity_type="user",
                   summary=f"Password set for {user.email}")
        return Response({"ok": True})
