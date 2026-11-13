"""Secure image processing for uploads.

Every upload is decoded with Pillow, verified, orientation-corrected and
re-encoded. Re-encoding strips metadata (EXIF GPS etc.) and any non-image
payload. Responsive WebP variants are generated for fast page loads.
"""

from __future__ import annotations

import io
from dataclasses import dataclass, field

from django.conf import settings
from django.core.files.base import ContentFile
from PIL import Image, ImageOps, UnidentifiedImageError

ALLOWED_FORMATS = {"JPEG", "PNG", "WEBP", "GIF", "MPO", "BMP", "TIFF"}
ALLOWED_CONTENT_TYPES = {
    "image/jpeg", "image/png", "image/webp", "image/gif", "image/bmp", "image/tiff", "image/pjpeg",
}
VARIANT_WIDTHS = {"sm": 640, "md": 1280, "lg": 2048}
MASTER_MAX = 2800


class ImageRejected(ValueError):
    pass


@dataclass
class ProcessedImage:
    master: ContentFile
    variants: dict[str, ContentFile] = field(default_factory=dict)
    jpg: ContentFile | None = None
    width: int = 0
    height: int = 0
    dominant_color: str = "#D9D2C7"
    size_bytes: int = 0


def _encode(img: Image.Image, fmt: str, **options) -> bytes:
    buf = io.BytesIO()
    img.save(buf, format=fmt, **options)
    return buf.getvalue()


def _resize(img: Image.Image, width: int) -> Image.Image:
    if img.width <= width:
        return img
    height = round(img.height * width / img.width)
    return img.resize((width, height), Image.Resampling.LANCZOS)


def _dominant_color(img: Image.Image) -> str:
    small = img.convert("RGB").resize((1, 1), Image.Resampling.BOX)
    r, g, b = small.getpixel((0, 0))
    return f"#{r:02x}{g:02x}{b:02x}"


def process_upload(uploaded) -> ProcessedImage:
    size = getattr(uploaded, "size", None) or 0
    if size > settings.MAX_UPLOAD_IMAGE_BYTES:
        raise ImageRejected(f"Image is too large (max {settings.MAX_UPLOAD_IMAGE_BYTES // (1024 * 1024)} MB).")
    content_type = (getattr(uploaded, "content_type", "") or "").lower()
    if content_type and content_type not in ALLOWED_CONTENT_TYPES:
        raise ImageRejected("Unsupported file type. Upload a JPEG, PNG or WebP image.")

    Image.MAX_IMAGE_PIXELS = settings.MAX_UPLOAD_IMAGE_PIXELS
    raw = uploaded.read()
    try:
        probe = Image.open(io.BytesIO(raw))
        fmt = probe.format
        probe.verify()
        img = Image.open(io.BytesIO(raw))
        img.load()
    except (UnidentifiedImageError, OSError, SyntaxError, Image.DecompressionBombError) as exc:
        raise ImageRejected("The file is not a valid image.") from exc
    if fmt not in ALLOWED_FORMATS:
        raise ImageRejected("Unsupported image format. Upload a JPEG, PNG or WebP image.")

    if getattr(img, "is_animated", False):
        img.seek(0)
    img = ImageOps.exif_transpose(img)
    has_alpha = img.mode in ("RGBA", "LA") or (img.mode == "P" and "transparency" in img.info)
    img = img.convert("RGBA" if has_alpha else "RGB")

    master_img = _resize(img, MASTER_MAX) if img.width >= img.height else img
    if master_img.height > MASTER_MAX:
        ratio = MASTER_MAX / master_img.height
        master_img = master_img.resize((round(master_img.width * ratio), MASTER_MAX), Image.Resampling.LANCZOS)

    master_bytes = _encode(master_img, "WEBP", quality=86, method=5)
    result = ProcessedImage(
        master=ContentFile(master_bytes, name="original.webp"),
        width=master_img.width,
        height=master_img.height,
        dominant_color=_dominant_color(master_img),
        size_bytes=len(master_bytes),
    )
    for key, width in VARIANT_WIDTHS.items():
        if master_img.width > width:
            variant = _resize(master_img, width)
            result.variants[key] = ContentFile(_encode(variant, "WEBP", quality=80, method=5), name=f"{key}.webp")

    social = _resize(master_img, 1200)
    if social.mode == "RGBA":
        background = Image.new("RGB", social.size, (255, 255, 255))
        background.paste(social, mask=social.split()[-1])
        social = background
    result.jpg = ContentFile(_encode(social, "JPEG", quality=84, optimize=True, progressive=True), name="social.jpg")
    return result
