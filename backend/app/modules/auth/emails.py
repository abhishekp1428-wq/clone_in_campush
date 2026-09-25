"""Email templates for authentication."""

from __future__ import annotations

from html import escape

from app.infra.email import OutgoingEmail


def sign_in_code_email(to: str, code: str, valid_minutes: int) -> OutgoingEmail:
    text = (
        f"Your Campus Crush code is {code}.\n\n"
        f"It works once and expires in {valid_minutes} minutes.\n"
        "If you didn't ask for it, ignore this email. Nobody can sign in without the code.\n"
    )
    html = (
        '<!doctype html><html><body style="font-family:system-ui,sans-serif;color:#2b1d2a">'
        "<p>Your Campus Crush code is</p>"
        f'<p style="font-size:28px;font-weight:700;letter-spacing:6px">{escape(code)}</p>'
        f"<p>It works once and expires in {valid_minutes} minutes.</p>"
        '<p style="color:#6b5b69">If you didn\'t ask for it, ignore this email. '
        "Nobody can sign in without the code.</p>"
        "</body></html>"
    )
    return OutgoingEmail(to=to, subject=f"{code} is your Campus Crush code", text=text, html=html)
