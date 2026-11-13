from django.conf import settings as dj_settings
from rest_framework import serializers
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.core.audit import log_action
from apps.core.tenancy import resolve_admin_context
from apps.core.viewsets import TenantContextMixin, TenantReadOnlyViewSet

from .models import Notification, NotificationSettings
from .service import enqueue_test, get_settings

SECRET_FIELDS = ("smtp_password", "telegram_bot_token", "whatsapp_access_token")


class NotificationSettingsSerializer(serializers.ModelSerializer):
    smtp_password = serializers.CharField(write_only=True, required=False, allow_blank=True)
    telegram_bot_token = serializers.CharField(write_only=True, required=False, allow_blank=True)
    whatsapp_access_token = serializers.CharField(write_only=True, required=False, allow_blank=True)
    has_smtp_password = serializers.SerializerMethodField()
    has_telegram_bot_token = serializers.SerializerMethodField()
    has_whatsapp_access_token = serializers.SerializerMethodField()
    platform_email_configured = serializers.SerializerMethodField()
    email_delivery_mode = serializers.SerializerMethodField()

    class Meta:
        model = NotificationSettings
        exclude = ["tenant", "created_at"]
        read_only_fields = ["updated_at"]

    def get_has_smtp_password(self, obj):
        return bool(obj.smtp_password)

    def get_has_telegram_bot_token(self, obj):
        return bool(obj.telegram_bot_token)

    def get_has_whatsapp_access_token(self, obj):
        return bool(obj.whatsapp_access_token)

    def get_platform_email_configured(self, obj):
        return bool(dj_settings.EMAIL_HOST) or dj_settings.EMAIL_DELIVERY == "console"

    def get_email_delivery_mode(self, obj):
        return "tenant_smtp" if obj.smtp_host else dj_settings.EMAIL_DELIVERY

    def validate_owner_alert_emails(self, value):
        emails = [e.strip() for e in (value or "").split(",") if e.strip()]
        validator = serializers.EmailField()
        for email in emails:
            validator.run_validation(email)
        return ", ".join(emails)

    def update(self, instance, validated_data):
        # Empty secret values mean "keep the existing secret".
        for field in SECRET_FIELDS:
            if field in validated_data and validated_data[field] == "":
                validated_data.pop(field)
        return super().update(instance, validated_data)


class NotificationSettingsView(TenantContextMixin, APIView):
    required_permissions = {"*": "notifications.manage"}

    def get(self, request):
        tenant = resolve_admin_context(request).tenant
        return Response(NotificationSettingsSerializer(get_settings(tenant)).data)

    def patch(self, request):
        tenant = resolve_admin_context(request).tenant
        obj = get_settings(tenant)
        ser = NotificationSettingsSerializer(obj, data=request.data, partial=True)
        ser.is_valid(raise_exception=True)
        ser.save()
        changed = sorted(k for k in request.data.keys() if k not in SECRET_FIELDS)
        secrets = sorted(k for k in request.data.keys() if k in SECRET_FIELDS and request.data.get(k))
        log_action(request, "update", obj, tenant=tenant, entity_type="notificationsettings",
                   summary="Updated notification settings", changes={"fields": changed, "secrets_updated": secrets})
        return Response(NotificationSettingsSerializer(obj).data)


class ClearSecretView(TenantContextMixin, APIView):
    required_permissions = {"*": "notifications.manage"}

    def post(self, request):
        field = request.data.get("field")
        if field not in SECRET_FIELDS:
            raise serializers.ValidationError({"field": ["Unknown credential."]})
        tenant = resolve_admin_context(request).tenant
        obj = get_settings(tenant)
        setattr(obj, field, "")
        obj.save(update_fields=[field, "updated_at"])
        log_action(request, "security", obj, tenant=tenant, entity_type="notificationsettings",
                   summary=f"Removed credential {field}")
        return Response(NotificationSettingsSerializer(obj).data)


class TestNotificationView(TenantContextMixin, APIView):
    required_permissions = {"*": "notifications.manage"}

    def post(self, request):
        tenant = resolve_admin_context(request).tenant
        channel = request.data.get("channel")
        ns = get_settings(tenant)
        if channel == "email":
            recipient = (request.data.get("recipient") or request.user.email).strip()
            serializers.EmailField().run_validation(recipient)
        elif channel == "telegram":
            recipient = ns.telegram_chat_id
            if not recipient:
                raise serializers.ValidationError({"detail": "Enter the Telegram chat id first."})
        elif channel == "whatsapp":
            raise serializers.ValidationError(
                {"detail": "WhatsApp only allows pre-approved templates; send a real booking to test it."})
        else:
            raise serializers.ValidationError({"channel": ["Choose email or telegram."]})
        note = enqueue_test(tenant, channel, recipient, tenant.settings.default_language)
        return Response({"id": str(note.pk), "status": note.status,
                         "detail": "Test queued. The worker delivers it within a few seconds."})


class NotificationLogSerializer(serializers.ModelSerializer):
    appointment_reference = serializers.CharField(source="appointment.reference", default=None, read_only=True)

    class Meta:
        model = Notification
        fields = ["id", "event", "channel", "recipient", "subject", "status", "attempts", "last_error",
                  "scheduled_for", "sent_at", "created_at", "appointment_reference"]


class NotificationLogViewSet(TenantReadOnlyViewSet):
    queryset = Notification.objects.select_related("appointment")
    serializer_class = NotificationLogSerializer
    required_permissions = {"*": "notifications.manage"}

    def get_queryset(self):
        qs = super().get_queryset()
        status = self.request.query_params.get("status")
        if status:
            qs = qs.filter(status=status)
        return qs
