"""The sign-in code email.

The code stays in the subject line: on a phone it is then readable from the
notification, without opening anything. The body repeats it large enough to
read at arm's length and copy in one tap.

It also says, every time, that Campus Crush will never ask for the code. That
sentence is the whole defence against someone phoning a student and talking
them out of it, which is how accounts protected by a code are actually taken.
"""

from __future__ import annotations

from html import escape

from app.infra.email import OutgoingEmail
from app.infra.email_layout import (
    FONT,
    MUTED,
    TEXT,
    TINT,
    document,
    heading,
    paragraph,
    plain,
)

# Said in every code email: the one sentence that stops a convincing phone call.
NEVER_ASKS = "Campus Crush will never ask you for it."


def sign_in_code_email(to: str, code: str, valid_minutes: int) -> OutgoingEmail:
    expiry = (
        f"This code expires in {valid_minutes} minutes and can be used once."
        if valid_minutes != 1
        else "This code expires in a minute and can be used once."
    )
    warning = (
        "If you didn't try to sign in, you can ignore this email: nobody can get "
        f"into your account without this code. {NEVER_ASKS}"
    )

    code_panel = (
        '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" '
        'style="margin:0 0 18px"><tr><td align="center" '
        f'style="padding:18px 12px;background:{TINT};border-radius:12px">'
        f'<span style="font-family:{FONT};font-size:34px;font-weight:700;'
        f'letter-spacing:.22em;color:{TEXT}">{escape(code)}</span>'
        "</td></tr></table>"
    )
    body = (
        heading("Your sign-in code")
        + f'<p style="margin:0 0 16px;font-family:{FONT};font-size:15px;line-height:1.55;'
        f'color:{MUTED}">Enter this in Campus Crush to finish signing in.</p>'
        + code_panel
        + paragraph(expiry)
        + paragraph(warning, muted=True, size=13)
    )

    return OutgoingEmail(
        to=to,
        subject=f"{code} is your Campus Crush code",
        text=plain(
            [
                "Your sign-in code",
                "",
                f"    {code}",
                "",
                "Enter this in Campus Crush to finish signing in.",
                expiry,
                "",
                warning,
            ]
        ),
        html=document(
            title="Your Campus Crush sign-in code",
            preheader=expiry,
            body=body,
        ),
    )
