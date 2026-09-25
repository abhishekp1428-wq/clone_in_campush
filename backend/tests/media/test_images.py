"""Checking and re-encoding photos (no services needed)."""

from __future__ import annotations

import io

import pytest
from PIL import Image, ImageCms

from app.modules.media import images
from tests.media.helpers import photo_bytes

GPS_IFD = 0x8825
ORIENTATION = 0x0112


def _open(data: bytes) -> Image.Image:
    image = Image.open(io.BytesIO(data))
    image.load()
    return image


@pytest.mark.parametrize(
    ("fmt", "content_type"),
    [("JPEG", "image/jpeg"), ("PNG", "image/png"), ("WEBP", "image/webp")],
)
def test_the_three_formats_become_jpeg_variants(fmt: str, content_type: str) -> None:
    processed = images.process(photo_bytes(fmt, (900, 1200)), content_type)
    assert processed.source_format == fmt
    assert set(processed.variants) == {"large", "small"}
    large, small = _open(processed.variants["large"]), _open(processed.variants["small"])
    assert large.format == small.format == "JPEG"
    assert large.size == (900, 1200)  # smaller than the large variant: kept as is
    assert (processed.width, processed.height) == (900, 1200)
    assert max(small.size) == images.VARIANTS["small"]


def test_big_photos_are_scaled_down_keeping_their_shape() -> None:
    processed = images.process(photo_bytes("JPEG", (3000, 2000)), "image/jpeg")
    large = _open(processed.variants["large"])
    assert large.size == (1280, 853)
    assert (processed.width, processed.height) == large.size


def test_metadata_is_removed_and_orientation_applied() -> None:
    exif = Image.Exif()
    exif[ORIENTATION] = 6  # "rotate 90° clockwise to display"
    exif[0x010F] = "Test camera maker"
    exif.get_ifd(GPS_IFD)[2] = (26.0, 13.0, 0.0)  # latitude
    source = photo_bytes("JPEG", (800, 600), exif=exif.tobytes(), comment=b"private note")
    assert _open(source).getexif().get(ORIENTATION) == 6

    processed = images.process(source, "image/jpeg")
    for data in processed.variants.values():
        variant = _open(data)
        assert not variant.getexif()  # no EXIF at all: no GPS, camera or orientation
        assert "exif" not in variant.info
        assert "comment" not in variant.info
        assert "icc_profile" not in variant.info
    assert _open(processed.variants["large"]).size == (600, 800)  # turned upright


def test_transparency_is_flattened_onto_white() -> None:
    processed = images.process(
        photo_bytes("PNG", (400, 400), (0, 0, 0, 0), mode="RGBA"), "image/png"
    )
    pixel = _open(processed.variants["large"]).convert("RGB").getpixel((200, 200))
    assert pixel == (255, 255, 255)


def test_colour_profiles_are_converted_to_srgb() -> None:
    profile = ImageCms.ImageCmsProfile(ImageCms.createProfile("LAB")).tobytes()
    lab = io.BytesIO()
    Image.new("RGB", (400, 400), (120, 40, 200)).save(lab, "JPEG", icc_profile=profile)
    processed = images.process(lab.getvalue(), "image/jpeg")
    assert "icc_profile" not in _open(processed.variants["large"]).info


def test_animated_images_keep_their_first_frame() -> None:
    frames = [Image.new("RGB", (300, 300), color) for color in ((255, 0, 0), (0, 0, 255))]
    out = io.BytesIO()
    frames[0].save(out, "WEBP", save_all=True, append_images=frames[1:], duration=100)
    processed = images.process(out.getvalue(), "image/webp")
    pixel = _open(processed.variants["large"]).getpixel((150, 150))
    assert isinstance(pixel, tuple)
    # Red: the first frame.
    assert pixel[0] > 200
    assert pixel[2] < 60


@pytest.mark.parametrize(
    ("data", "content_type", "code"),
    [
        (b"<html><script>alert(1)</script></html>", "image/jpeg", "unsupported_format"),
        (b"GIF89a" + b"\x00" * 64, "image/png", "unsupported_format"),
        (b"", "image/jpeg", "unsupported_format"),
        (photo_bytes("PNG"), "image/jpeg", "content_mismatch"),
        (photo_bytes("JPEG"), "image/webp", "content_mismatch"),
        (photo_bytes("JPEG")[:200], "image/jpeg", "unreadable"),
        (b"\x89PNG\r\n\x1a\n" + b"\x00" * 64, "image/png", "unreadable"),
        (b"RIFF\x00\x00\x00\x00WEBPVP8 garbage", "image/webp", "unreadable"),
        (photo_bytes("JPEG", (200, 900)), "image/jpeg", "too_small"),
        (photo_bytes("PNG", (239, 239)), "image/png", "too_small"),
        (photo_bytes("PNG", (8000, 8000), 0, mode="1"), "image/png", "too_large"),
    ],
    ids=[
        "html",
        "gif",
        "empty",
        "png-said-jpeg",
        "jpeg-said-webp",
        "truncated-jpeg",
        "broken-png",
        "broken-webp",
        "too-narrow",
        "too-small",
        "decompression-bomb",
    ],
)
def test_unusable_uploads_are_rejected(data: bytes, content_type: str, code: str) -> None:
    with pytest.raises(images.UnusablePhotoError) as caught:
        images.process(data, content_type)
    assert caught.value.code == code


def test_the_smallest_accepted_photo() -> None:
    side = images.MIN_SIDE
    processed = images.process(photo_bytes("JPEG", (side, side)), "image/jpeg")
    assert (processed.width, processed.height) == (side, side)


@pytest.mark.parametrize(
    ("prefix", "expected"),
    [
        (b"\xff\xd8\xff\xe0", "JPEG"),
        (b"\x89PNG\r\n\x1a\n", "PNG"),
        (b"RIFF\x10\x00\x00\x00WEBP", "WEBP"),
        (b"RIFF\x10\x00\x00\x00WAVE", None),
        (b"GIF89a", None),
        (b"\x00\x00\x00\x18ftypheic", None),
    ],
)
def test_file_signatures(prefix: bytes, expected: str | None) -> None:
    assert images.sniff(prefix + b"\x00" * 16) == expected
