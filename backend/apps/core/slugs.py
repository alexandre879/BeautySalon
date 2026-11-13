from django.utils.text import slugify

GEORGIAN = {
    "ა": "a", "ბ": "b", "გ": "g", "დ": "d", "ე": "e", "ვ": "v", "ზ": "z", "თ": "t", "ი": "i", "კ": "k",
    "ლ": "l", "მ": "m", "ნ": "n", "ო": "o", "პ": "p", "ჟ": "zh", "რ": "r", "ს": "s", "ტ": "t", "უ": "u",
    "ფ": "p", "ქ": "k", "ღ": "gh", "ყ": "q", "შ": "sh", "ჩ": "ch", "ც": "ts", "ძ": "dz", "წ": "ts", "ჭ": "ch",
    "ხ": "kh", "ჯ": "j", "ჰ": "h",
}
RUSSIAN = {
    "а": "a", "б": "b", "в": "v", "г": "g", "д": "d", "е": "e", "ё": "e", "ж": "zh", "з": "z", "и": "i",
    "й": "y", "к": "k", "л": "l", "м": "m", "н": "n", "о": "o", "п": "p", "р": "r", "с": "s", "т": "t",
    "у": "u", "ф": "f", "х": "kh", "ц": "ts", "ч": "ch", "ш": "sh", "щ": "shch", "ъ": "", "ы": "y", "ь": "",
    "э": "e", "ю": "yu", "я": "ya",
}


def transliterate(text: str) -> str:
    out = []
    for ch in text or "":
        low = ch.lower()
        out.append(GEORGIAN.get(ch) or RUSSIAN.get(low) or ch)
    return "".join(out)


def slug_from_translated(value, preferred=("en", "ka", "ru")) -> str:
    if isinstance(value, dict):
        for code in preferred:
            if value.get(code):
                return slugify(transliterate(value[code]))[:80]
        for text in value.values():
            if text:
                return slugify(transliterate(text))[:80]
        return ""
    return slugify(transliterate(str(value or "")))[:80]


def unique_slug(model, tenant, base: str, *, exclude_pk=None, field: str = "slug", fallback: str = "item") -> str:
    base = (base or fallback).strip("-")[:80] or fallback
    candidate = base
    n = 2
    qs = model._default_manager.filter(tenant=tenant)
    if exclude_pk is not None:
        qs = qs.exclude(pk=exclude_pk)
    while qs.filter(**{field: candidate}).exists():
        candidate = f"{base[:75]}-{n}"
        n += 1
    return candidate
