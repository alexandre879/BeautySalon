from __future__ import annotations

import datetime
import decimal
import uuid

from django.db import models

from .models import AuditLog

SENSITIVE_FIELDS = {"password", "smtp_password", "telegram_bot_token", "whatsapp_access_token", "manage_token_hash"}


def client_ip(request) -> str | None:
    if request is None:
        return None
    forwarded = request.META.get("HTTP_X_FORWARDED_FOR")
    if forwarded:
        return forwarded.split(",")[0].strip()[:45] or None
    return request.META.get("REMOTE_ADDR")


def _jsonable(value):
    if isinstance(value, (datetime.datetime, datetime.date, datetime.time)):
        return value.isoformat()
    if isinstance(value, (decimal.Decimal, uuid.UUID)):
        return str(value)
    if isinstance(value, models.Model):
        return str(value.pk)
    if isinstance(value, (list, tuple)):
        return [_jsonable(v) for v in value]
    if isinstance(value, dict):
        return {k: _jsonable(v) for k, v in value.items()}
    return value


def snapshot(instance: models.Model) -> dict:
    data = {}
    for field in instance._meta.concrete_fields:
        if field.name in SENSITIVE_FIELDS or field.name in ("created_at", "updated_at"):
            continue
        data[field.name] = _jsonable(getattr(instance, field.attname))
    return data


def diff(before: dict, after: dict) -> dict:
    return {k: {"from": before.get(k), "to": v} for k, v in after.items() if before.get(k) != v}


def log_action(request, action: str, instance=None, *, tenant=None, summary: str = "", changes=None,
               entity_type: str = "", entity_id: str = "", actor=None) -> AuditLog:
    if tenant is None:
        tenant = getattr(request, "tenant", None) if request is not None else None
        if tenant is None and instance is not None:
            tenant = getattr(instance, "tenant", None)
    if actor is None and request is not None and getattr(request, "user", None) and request.user.is_authenticated:
        actor = request.user
    return AuditLog.objects.create(
        tenant=tenant,
        actor=actor,
        action=action,
        entity_type=entity_type or (instance._meta.model_name if instance is not None else ""),
        entity_id=entity_id or (str(instance.pk) if instance is not None else ""),
        summary=(summary or (str(instance) if instance is not None else ""))[:255],
        changes=changes or {},
        ip_address=client_ip(request),
        user_agent=(request.META.get("HTTP_USER_AGENT", "")[:255] if request is not None else ""),
    )
