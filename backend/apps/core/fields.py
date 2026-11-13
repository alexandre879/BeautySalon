from __future__ import annotations

import base64
import hashlib

from django.conf import settings
from django.core.exceptions import ImproperlyConfigured, ValidationError
from django.db import models


def validate_translated(value):
    if value in (None, ""):
        return
    if not isinstance(value, dict):
        raise ValidationError("Translated value must be an object keyed by language code.")
    for key, text in value.items():
        if key not in settings.SUPPORTED_LANGUAGES:
            raise ValidationError(f"Unsupported language '{key}'.")
        if not isinstance(text, str):
            raise ValidationError("Translated values must be strings.")


class TranslatedField(models.JSONField):
    """A text value stored per language: {"ka": "...", "en": "...", "ru": "..."}.

    Translations of a single text value are not relational data, so a JSON
    object is the right shape here: adding a language needs no migration and
    a salon can fill in only the languages it publishes.
    """

    description = "Translated text"

    def __init__(self, *args, **kwargs):
        kwargs.setdefault("default", dict)
        kwargs.setdefault("blank", True)
        validators = list(kwargs.pop("validators", []))
        validators.append(validate_translated)
        kwargs["validators"] = validators
        super().__init__(*args, **kwargs)

    def deconstruct(self):
        name, path, args, kwargs = super().deconstruct()
        kwargs.pop("validators", None)
        return name, path, args, kwargs


def _fernet():
    from cryptography.fernet import Fernet

    key = settings.FIELD_ENCRYPTION_KEY
    if not key:
        if settings.DEBUG or getattr(settings, "TESTING", False):
            # Derive a stable development key from SECRET_KEY.
            key = base64.urlsafe_b64encode(hashlib.sha256(settings.SECRET_KEY.encode()).digest()).decode()
        else:
            raise ImproperlyConfigured("FIELD_ENCRYPTION_KEY must be set to store integration credentials.")
    return Fernet(key.encode() if isinstance(key, str) else key)


class EncryptedTextField(models.TextField):
    """Stores secrets (API tokens, SMTP passwords) encrypted at rest with Fernet."""

    prefix = "enc::"

    def from_db_value(self, value, expression, connection):
        if value is None or value == "":
            return value
        if not value.startswith(self.prefix):
            return value
        from cryptography.fernet import InvalidToken

        try:
            return _fernet().decrypt(value[len(self.prefix):].encode()).decode()
        except InvalidToken:
            return ""

    def get_prep_value(self, value):
        value = super().get_prep_value(value)
        if value is None or value == "" or str(value).startswith(self.prefix):
            return value
        return self.prefix + _fernet().encrypt(str(value).encode()).decode()
