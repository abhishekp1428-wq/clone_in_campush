"""Checking and re-encoding uploaded photos (Pillow).

Nothing a student uploads is served as uploaded. Every photo is:

1. identified by its **file signature** (magic bytes), which must be JPEG, PNG
   or WebP and must match the Content-Type the upload declared;
2. decoded only by those three decoders, with a pixel budget checked from the
   header before any decoding (decompression-bomb guard);
3. turned upright from its EXIF orientation, converted to sRGB, flattened onto
   white if it has transparency, and reduced to its first frame if animated;
4. re-encoded as new JPEG files ("large" and "small") that carry **no
   metadata**: no EXIF (so no GPS location, camera serial or timestamps), no
   comments, no embedded profiles.

The original is deleted once processing ends.
"""

from __future__ import annotations

import io
import warnings
from dataclasses import dataclass

from PIL import Image, ImageCms, ImageOps, UnidentifiedImageError

ALLOWED_TYPES = {"image/jpeg": "JPEG", "image/png": "PNG", "image/webp": "WEBP"}
MAX_PIXELS = 60_000_000  # about 9000 x 6700; the app sends at most 2048 on the long side
MIN_SIDE = 240
VARIANTS = {"large": 1280, "small": 320}  # longest side in pixels
JPEG_QUALITY = 82

# Pillow's own guard, as a backstop to the explicit check below.
Image.MAX_IMAGE_PIXELS = MAX_PIXELS

_SRGB = ImageCms.createProfile("sRGB")


class UnusablePhotoError(Exception):
    """The upload isn't a usable photo. ``code`` is shown to the student's app."""

    def __init__(self, code: str) -> None:
        super().__init__(code)
        self.code = code


@dataclass(frozen=True)
class ProcessedImage:
    variants: dict[str, bytes]
    width: int
    height: int
    source_format: str


def sniff(data: bytes) -> str | None:
    """The format from the file signature, whatever the upload claimed."""
    if data.startswith(b"\xff\xd8\xff"):
        return "JPEG"
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "PNG"
    if len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "WEBP"
    return None


def _to_srgb(image: Image.Image) -> Image.Image:
    icc = image.info.get("icc_profile")
    if not icc or image.mode not in ("RGB", "CMYK", "L"):
        return image
    try:
        source = ImageCms.ImageCmsProfile(io.BytesIO(icc))
        converted = ImageCms.profileToProfile(image, source, _SRGB, outputMode="RGB")
    except (ImageCms.PyCMSError, OSError, ValueError):
        return image  # a broken profile: fall back to the plain pixel values
    return converted if converted is not None else image


def _flatten(image: Image.Image) -> Image.Image:
    if image.mode in ("RGBA", "LA") or (image.mode == "P" and "transparency" in image.info):
        rgba = image.convert("RGBA")
        background = Image.new("RGB", rgba.size, (255, 255, 255))
        background.paste(rgba, mask=rgba.getchannel("A"))
        return background
    return image.convert("RGB")


def _encode(image: Image.Image) -> bytes:
    out = io.BytesIO()
    # Pillow would carry over what it read (a JPEG comment, for one): the file
    # carries pixels only.
    image.info = {}
    image.save(out, "JPEG", quality=JPEG_QUALITY, optimize=True, progressive=True)
    return out.getvalue()


def process(data: bytes, declared_type: str) -> ProcessedImage:
    """Checks one upload and returns its re-encoded variants, or raises
    ``UnusablePhotoError``. CPU-bound: run it in a worker thread."""
    expected = ALLOWED_TYPES.get(declared_type)
    actual = sniff(data)
    if actual is None:
        raise UnusablePhotoError("unsupported_format")
    if actual != expected:
        raise UnusablePhotoError("content_mismatch")
    try:
        with warnings.catch_warnings():
            warnings.simplefilter("error", Image.DecompressionBombWarning)
            with Image.open(io.BytesIO(data), formats=[actual]) as opened:
                if opened.width * opened.height > MAX_PIXELS:
                    raise UnusablePhotoError("too_large")
                if min(opened.width, opened.height) < MIN_SIDE:
                    raise UnusablePhotoError("too_small")
                longest = max(VARIANTS.values())
                if actual == "JPEG":
                    # Decode at a reduced scale when the photo is much bigger than needed.
                    opened.draft("RGB", (longest * 2, longest * 2))
                opened.seek(0)  # animated images: the first frame only
                oriented = ImageOps.exif_transpose(opened)
                oriented.load()
                upright = _flatten(_to_srgb(oriented))
    except UnusablePhotoError:
        raise
    except (Image.DecompressionBombError, Image.DecompressionBombWarning):
        # Pillow's guard can fire while reading the header, before the check above.
        raise UnusablePhotoError("too_large") from None
    except UnidentifiedImageError:
        raise UnusablePhotoError("unreadable") from None
    except (OSError, ValueError, SyntaxError, EOFError):
        # Truncated or corrupt data surfaces as one of these from the decoders.
        raise UnusablePhotoError("unreadable") from None

    variants: dict[str, bytes] = {}
    width, height = upright.size
    for name, side in VARIANTS.items():
        variant = upright.copy()
        variant.thumbnail((side, side), Image.Resampling.LANCZOS)
        if name == "large":
            width, height = variant.size
        variants[name] = _encode(variant)
    return ProcessedImage(variants=variants, width=width, height=height, source_format=actual)
