"""The look every Campus Crush email shares.

One shell, so a sign-in code and a payment confirmation plainly come from the
same company. The rules it follows are what email clients allow, not what the
web allows:

- **Tables, not flexbox or grid.** Outlook renders with Word's engine, which
  knows neither.
- **Styles inline.** Gmail strips ``<style>`` blocks and anything outside the
  body, so a class would simply be ignored.
- **No images.** Most clients hide them until the reader asks, and a wordmark
  that shows up as a broken icon looks worse than type. The brand is the
  colour and the lettering.
- **Light colours only.** A dark-mode client inverts what it likes; starting
  light keeps the contrast readable either way.
- **A preheader**: the line the inbox list shows beside the subject. Left out,
  clients pick the first words they find, which reads like an accident.

Colours are the app's own (``frontend/src/index.css``), so an email and the
screen it leads to are recognisably one product.
"""

from __future__ import annotations

from html import escape

BRAND = "Campus Crush"
OPERATOR = "SixSevnSocials"

PAGE_BG = "#ffefeb"  # --background, light
CARD_BG = "#ffffff"
TEXT = "#21081d"  # --foreground, light
MUTED = "#6b5b69"
PRIMARY = "#ff1a7d"  # --primary
LINE = "#f3dfd9"
TINT = "#fff2f7"  # the primary at a whisper, for the code panel

FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif"


def paragraph(text: str, *, muted: bool = False, size: int = 15) -> str:
    colour = MUTED if muted else TEXT
    return (
        f'<p style="margin:0 0 14px;font-family:{FONT};font-size:{size}px;'
        f'line-height:1.55;color:{colour}">{escape(text)}</p>'
    )


def heading(text: str) -> str:
    return (
        f'<h1 style="margin:0 0 16px;font-family:{FONT};font-size:21px;line-height:1.3;'
        f'font-weight:700;color:{TEXT}">{escape(text)}</h1>'
    )


def document(*, title: str, preheader: str, body: str) -> str:
    """The full HTML: brand bar, white card holding `body`, then the footer."""
    return (
        '<!doctype html>\n<html lang="en"><head><meta charset="utf-8">'
        '<meta name="viewport" content="width=device-width,initial-scale=1">'
        '<meta name="color-scheme" content="light">'
        f"<title>{escape(title)}</title></head>"
        f'<body style="margin:0;padding:0;background:{PAGE_BG};">'
        # Shown in the inbox list, never on the page itself.
        '<div style="display:none;max-height:0;overflow:hidden;opacity:0">'
        f"{escape(preheader)}</div>"
        f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" '
        f'style="background:{PAGE_BG}"><tr><td align="center" style="padding:28px 12px">'
        '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" '
        f'style="max-width:520px;background:{CARD_BG};border-radius:16px;'
        f'border:1px solid {LINE}">'
        '<tr><td style="padding:26px 28px 0">'
        f'<p style="margin:0;font-family:{FONT};font-size:12px;font-weight:700;'
        f'letter-spacing:.16em;text-transform:uppercase;color:{PRIMARY}">{escape(BRAND)}</p>'
        "</td></tr>"
        f'<tr><td style="padding:20px 28px 26px">{body}</td></tr>'
        "</table>"
        f'<p style="margin:18px 0 0;max-width:520px;font-family:{FONT};font-size:12px;'
        f'line-height:1.6;color:{MUTED}">{escape(BRAND)}, by {escape(OPERATOR)}<br>'
        "This is an automatic message, and replies to it are not read.</p>"
        "</td></tr></table></body></html>"
    )


def plain(lines: list[str]) -> str:
    """The text version, which every client can show and some readers prefer."""
    return "\n".join([*lines, "", f"{BRAND}, by {OPERATOR}", "This is an automatic message."])
