"""Helpers for translatable content stored as {"ka": "...", "en": "...", "ru": "..."}."""

from __future__ import annotations

from typing import Any, Iterable

from django.conf import settings


def supported_languages() -> list[str]:
    return list(settings.SUPPORTED_LANGUAGES)


def normalize_language(lang: str | None, allowed: Iterable[str] | None = None, default: str | None = None) -> str:
    allowed_list = list(allowed) if allowed else supported_languages()
    fallback = default if default in allowed_list else allowed_list[0]
    if not lang:
        return fallback
    code = lang.split(",")[0].split(";")[0].strip().lower()[:2]
    return code if code in allowed_list else fallback


def translate(value: Any, lang: str, fallbacks: Iterable[str] = ()) -> str:
    """Resolve a translated value for `lang`, falling back gracefully."""
    if value is None:
        return ""
    if isinstance(value, str):
        return value
    if not isinstance(value, dict):
        return str(value)
    text = value.get(lang)
    if text:
        return text
    for code in fallbacks:
        text = value.get(code)
        if text:
            return text
    for text in value.values():
        if text:
            return text
    return ""


def make_translated(**values: str) -> dict[str, str]:
    """Build a translated dict, dropping unsupported/empty entries."""
    langs = set(supported_languages())
    return {k: v for k, v in values.items() if k in langs and v}


def translated_text_search_q(field: str, term: str):
    """Build an OR query matching `term` in any language of a translated JSON field."""
    from django.db.models import Q

    query = Q()
    for code in supported_languages():
        query |= Q(**{f"{field}__{code}__icontains": term})
    return query
