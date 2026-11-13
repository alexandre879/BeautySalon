import logging

from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import IntegrityError
from django.http import Http404
from rest_framework import status
from rest_framework.exceptions import APIException, ValidationError
from rest_framework.response import Response
from rest_framework.views import exception_handler

logger = logging.getLogger("apps.api")


class Conflict(APIException):
    status_code = status.HTTP_409_CONFLICT
    default_detail = "This change conflicts with existing data."
    default_code = "conflict"


class SlotUnavailable(Conflict):
    default_detail = "This time is no longer available. Please choose another time."
    default_code = "slot_unavailable"


def api_exception_handler(exc, context):
    """Uniform error envelope: {"detail": str, "code": str, "errors": {field: [msg]}}."""
    if isinstance(exc, DjangoValidationError):
        exc = ValidationError(exc.message_dict if hasattr(exc, "message_dict") else exc.messages)
    if isinstance(exc, IntegrityError):
        logger.warning("Integrity error: %s", exc)
        message = str(exc)
        if "exclude_overlapping_appointments" in message:
            exc = SlotUnavailable()
        else:
            exc = Conflict()

    response = exception_handler(exc, context)
    if response is None:
        return None

    data = response.data
    if isinstance(exc, ValidationError):
        errors = data if isinstance(data, dict) else {"non_field_errors": data}
        detail = None
        if isinstance(errors, dict):
            nfe = errors.get("non_field_errors") or errors.get("detail")
            if isinstance(nfe, list) and nfe:
                detail = str(nfe[0])
            elif isinstance(nfe, str):
                detail = nfe
        code = errors.pop("code", None) if isinstance(errors, dict) else None
        if isinstance(code, list):
            code = code[0] if code else None
        response.data = {
            "detail": detail or "Please correct the highlighted fields.",
            "code": str(code) if code else "invalid",
            "errors": errors,
        }
    else:
        detail = data.get("detail") if isinstance(data, dict) else data
        code = getattr(detail, "code", None) or getattr(exc, "default_code", "error")
        if isinstance(exc, Http404):
            code = "not_found"
        response.data = {"detail": str(detail), "code": str(code)}
    return response
