"""Every icon and splash the app ships, generated from one master logo.

    python scripts/brand_assets.py        (from frontend/, with Pillow installed —
                                           the backend's .venv has it)

Run it again whenever brand/logo-master.png changes. It writes:

- public/          the web app's logo, favicon, Apple touch icon and the PWA
                   icons the web manifest points at
- android/app/src/main/res/
                   the launcher icons (legacy, round and adaptive foreground)
                   and the splash bitmaps older Android versions show

Two rules matter more than the sizes. iOS fills a transparent touch icon with
black, so that one is drawn on the app's background colour. Android and the
PWA crop "maskable" and adaptive icons to whatever shape the launcher likes, so
the mark there stays inside the central safe zone.
"""

from __future__ import annotations

from pathlib import Path

from PIL import Image, ImageDraw

FRONTEND = Path(__file__).resolve().parents[1]
MASTER = FRONTEND / "brand" / "logo-master.png"
PUBLIC = FRONTEND / "public"
RES = FRONTEND / "android" / "app" / "src" / "main" / "res"

# index.html's theme-color, the light background the whole app sits on.
BACKGROUND = (250, 246, 240, 255)

DENSITIES = {"mdpi": 1, "hdpi": 1.5, "xhdpi": 2, "xxhdpi": 3, "xxxhdpi": 4}


def mark() -> Image.Image:
    """The master logo, trimmed to its visible pixels and centred on a square."""
    logo = Image.open(MASTER).convert("RGBA")
    logo = logo.crop(logo.getbbox())
    side = max(logo.size)
    square = Image.new("RGBA", (side, side), (0, 0, 0, 0))
    square.alpha_composite(logo, ((side - logo.width) // 2, (side - logo.height) // 2))
    return square


def placed(logo: Image.Image, size: int, scale: float, background=None) -> Image.Image:
    """`logo` at `scale` of a `size` canvas, centred, on `background` or nothing."""
    canvas = Image.new("RGBA", (size, size), background or (0, 0, 0, 0))
    inner = max(1, round(size * scale))
    resized = logo.resize((inner, inner), Image.LANCZOS)
    canvas.alpha_composite(resized, ((size - inner) // 2, (size - inner) // 2))
    return canvas


def save(image: Image.Image, path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    image.save(path, optimize=True)
    print(f"  {path.relative_to(FRONTEND)}  {image.size[0]}x{image.size[1]}  {path.stat().st_size // 1024} KB")


def web(logo: Image.Image) -> None:
    # The mark in the UI is drawn at most 96 CSS px (h-24); 384 covers a 4x screen.
    save(placed(logo, 384, 1.0), PUBLIC / "logo.png")
    # What the UI draws (LogoMark): WebP, at the two sizes its srcSet offers. The
    # 384 px PNG was 107 KB on every screen for a mark mostly drawn at 40 px.
    for size in (128, 384):
        mark = placed(logo, size, 1.0)
        target = PUBLIC / f"logo-mark-{size}.webp"
        mark.save(target, "WEBP", quality=90, method=6)
        print(f"  {target.relative_to(FRONTEND)}  {size}x{size}  {target.stat().st_size // 1024} KB")
    save(placed(logo, 48, 1.0), PUBLIC / "favicon.png")
    # iOS: opaque, or the transparent corners turn black on the home screen.
    save(placed(logo, 180, 0.78, BACKGROUND), PUBLIC / "apple-touch-icon.png")
    save(placed(logo, 192, 1.0), PUBLIC / "icons" / "icon-192.png")
    save(placed(logo, 512, 1.0), PUBLIC / "icons" / "icon-512.png")
    # Maskable: the launcher may cut a circle; keep the mark inside the 80% zone.
    save(placed(logo, 512, 0.62, BACKGROUND), PUBLIC / "icons" / "maskable-512.png")


def launcher(logo: Image.Image) -> None:
    for density, factor in DENSITIES.items():
        folder = RES / f"mipmap-{density}"
        legacy = round(48 * factor)
        # Pre-Android-8 launchers show these as they are.
        save(placed(logo, legacy, 0.8, BACKGROUND), folder / "ic_launcher.png")
        round_icon = placed(logo, legacy, 0.72, BACKGROUND)
        circle = Image.new("L", (legacy, legacy), 0)
        ImageDraw.Draw(circle).ellipse((0, 0, legacy - 1, legacy - 1), fill=255)
        round_icon.putalpha(circle)
        save(round_icon, folder / "ic_launcher_round.png")
        # Adaptive foreground: a 108dp canvas of which only the central 66dp is
        # guaranteed to show, so the mark fills about 60% of it.
        save(placed(logo, round(108 * factor), 0.6), folder / "ic_launcher_foreground.png")


def splash(logo: Image.Image) -> None:
    """The bitmaps Android versions before 12 show while the app starts."""
    for path in sorted(RES.glob("drawable*/splash.png")):
        width, height = Image.open(path).size
        canvas = Image.new("RGBA", (width, height), BACKGROUND)
        side = round(min(width, height) * 0.32)
        canvas.alpha_composite(
            logo.resize((side, side), Image.LANCZOS), ((width - side) // 2, (height - side) // 2)
        )
        save(canvas.convert("RGB"), path)


if __name__ == "__main__":
    master = mark()
    print("web:")
    web(master)
    print("android launcher:")
    launcher(master)
    print("android splash:")
    splash(master)
