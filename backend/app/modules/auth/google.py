"""Sign in with Google.

The browser obtains an ID token from Google Identity Services and posts it
here. The token is verified with Google's official library (``google-auth``):
* signature against Google's published keys;
* ``aud`` equal to our OAuth client id;
* ``iss`` equal to accounts.google.com;
* ``exp`` not passed.

We then require ``email_verified``, and that the address is on an active
college domain whose Google Workspace (``hd``) issued the account and which
allows Google sign-in (colleges module). Nothing the browser says about the
account is trusted.
"""

from __future__ import annotations

import asyncio
from collections.abc import Callable
from dataclasses import dataclass
from typing import Any

from google.auth import exceptions as google_exceptions
from google.auth.transport import requests as google_requests
from google.oauth2 import id_token
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import record_audit
from app.core.errors import conflict, service_unavailable, unprocessable
from app.core.logging import get_logger
from app.db.enums import AuthProvider, MembershipMethod
from app.db.models import AuthIdentity, College, User
from app.modules.auth.users import (
    ensure_active,
    find_or_create_user,
    link_identity,
    normalize_email,
)
from app.modules.colleges.service import record_membership, require_google_college

log = get_logger(__name__)


@dataclass(frozen=True)
class GoogleIdentity:
    subject: str
    email: str
    email_verified: bool
    hosted_domain: str | None


class GoogleTokenVerifier:
    """Verifies Google ID tokens. ``transport`` fetches Google's signing
    certificates (cached by google-auth); tests pass one that serves test certs."""

    def __init__(self, client_id: str, transport: Callable[..., Any] | None = None) -> None:
        self.client_id = client_id
        self.transport = transport or google_requests.Request()

    async def verify(self, credential: str) -> GoogleIdentity:
        def _verify() -> dict[str, Any]:
            claims: dict[str, Any] = id_token.verify_oauth2_token(  # type: ignore[no-untyped-call]
                credential, self.transport, audience=self.client_id
            )
            return claims

        try:
            claims = await asyncio.to_thread(_verify)
        except google_exceptions.TransportError as exc:  # Google's keys unreachable
            log.warning("google_certs_unavailable", error_type=type(exc).__name__)
            raise service_unavailable(
                "google_unavailable", "Google sign-in is unavailable right now. Try again."
            ) from exc
        except (google_exceptions.GoogleAuthError, ValueError, KeyError) as exc:
            # bad signature, audience, issuer (GoogleAuthError), expiry, malformed token
            log.info("google_token_rejected", reason=type(exc).__name__)
            raise unprocessable(
                "google_token_invalid", "Google sign-in didn't work. Try again."
            ) from exc
        return GoogleIdentity(
            subject=str(claims["sub"]),
            email=str(claims.get("email", "")),
            email_verified=bool(claims.get("email_verified", False)),
            hosted_domain=claims.get("hd"),
        )


async def sign_in_with_google(
    db: AsyncSession, identity: GoogleIdentity, ip_hash: str | None, *, secret: str
) -> tuple[User, bool, College]:
    """Finds or creates the user for a verified Google identity and records their
    college membership (caller commits)."""
    if not identity.email or not identity.email_verified:
        raise unprocessable(
            "google_email_unverified", "Use a Google account with a verified email."
        )
    email = normalize_email(identity.email)
    match = await require_google_college(db, email, identity.hosted_domain)

    linked = (
        await db.execute(
            select(AuthIdentity, User)
            .join(User, User.id == AuthIdentity.user_id)
            .where(
                AuthIdentity.provider == AuthProvider.GOOGLE,
                AuthIdentity.subject == identity.subject,
            )
        )
    ).one_or_none()
    if linked is not None:
        _linked_identity, user = linked
        if user.email != email:
            # The Google account now reports another address than the one it
            # was linked with: don't silently move it between users.
            raise conflict(
                "account_identity_mismatch",
                "This Google account is linked to a different email. Use your college email.",
            )
        ensure_active(user)
        created = False
    else:
        user, created = await find_or_create_user(db, email, secret=secret)
        other_google = (
            await db.execute(
                select(AuthIdentity.id).where(
                    AuthIdentity.user_id == user.id, AuthIdentity.provider == AuthProvider.GOOGLE
                )
            )
        ).first()
        if other_google is not None:
            raise conflict(
                "account_identity_mismatch",
                "This email is already linked to another Google account.",
            )
    await link_identity(db, user, AuthProvider.GOOGLE, identity.subject, email)
    await record_membership(db, user, match, MembershipMethod.GOOGLE_HOSTED_DOMAIN, ip_hash=ip_hash)
    record_audit(
        db,
        "auth.signed_in",
        actor_user_id=user.id,
        target_type="user",
        target_id=user.id,
        ip_hash=ip_hash,
        details={"method": "google", "new_user": created},
    )
    return user, created, match.college
