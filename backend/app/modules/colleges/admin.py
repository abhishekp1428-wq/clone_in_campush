"""Operator actions on colleges and their email domains (used by ``app.cli``).

Every change is audited. Domains are validated strictly, and consumer webmail
domains are refused: adding one would let anyone with such an address join.
"""

from __future__ import annotations

import re
from dataclasses import dataclass

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import record_audit
from app.db.models import College, CollegeDomain

SLUG_PATTERN = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
DOMAIN_PATTERN = re.compile(
    r"^(?=.{4,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$"
)

# Addresses anyone can create. Never a college domain.
CONSUMER_EMAIL_DOMAINS = frozenset(
    {
        "gmail.com",
        "googlemail.com",
        "outlook.com",
        "hotmail.com",
        "live.com",
        "msn.com",
        "yahoo.com",
        "yahoo.co.in",
        "ymail.com",
        "rediffmail.com",
        "icloud.com",
        "me.com",
        "aol.com",
        "proton.me",
        "protonmail.com",
        "zoho.com",
        "gmx.com",
        "mail.com",
        "yandex.com",
    }
)


class CollegeAdminError(Exception):
    """A refused operator action; the message is shown as-is."""


@dataclass(frozen=True)
class CollegeListing:
    college: College
    domains: list[CollegeDomain]


def normalize_domain(raw: str) -> str:
    domain = raw.strip().lower().rstrip(".")
    try:
        domain = domain.encode("idna").decode("ascii")
    except UnicodeError as exc:
        raise CollegeAdminError(f"not a valid domain: {raw!r}") from exc
    if not DOMAIN_PATTERN.match(domain):
        raise CollegeAdminError(f"not a valid domain: {raw!r}")
    if domain in CONSUMER_EMAIL_DOMAINS:
        raise CollegeAdminError(f"{domain} is a public email provider, not a college domain")
    return domain


async def _college(db: AsyncSession, slug: str) -> College:
    college = await db.scalar(select(College).where(College.slug == slug))
    if college is None:
        raise CollegeAdminError(f"no college with slug {slug!r}")
    return college


async def _domain(db: AsyncSession, raw: str) -> CollegeDomain:
    domain = await db.scalar(
        select(CollegeDomain).where(CollegeDomain.domain == normalize_domain(raw))
    )
    if domain is None:
        raise CollegeAdminError(f"no college domain {raw!r}")
    return domain


async def list_colleges(db: AsyncSession) -> list[CollegeListing]:
    colleges = (await db.scalars(select(College).order_by(College.name))).all()
    domains = (await db.scalars(select(CollegeDomain).order_by(CollegeDomain.domain))).all()
    return [
        CollegeListing(college, [d for d in domains if d.college_id == college.id])
        for college in colleges
    ]


async def add_college(db: AsyncSession, *, slug: str, name: str, city: str) -> College:
    if not SLUG_PATTERN.match(slug) or len(slug) > 64:
        raise CollegeAdminError("slug must be lower-case words joined by hyphens (max 64)")
    name, city = name.strip(), city.strip()
    if not 2 <= len(name) <= 120 or not 2 <= len(city) <= 60:
        raise CollegeAdminError("name must be 2 to 120 characters and city 2 to 60")
    if await db.scalar(select(College.id).where(College.slug == slug)):
        raise CollegeAdminError(f"a college with slug {slug!r} already exists")
    college = College(slug=slug, name=name, city=city, is_active=True)
    db.add(college)
    await db.flush()
    record_audit(
        db, "college.created", target_type="college", target_id=college.id, details={"slug": slug}
    )
    await db.commit()
    return college


async def add_domain(
    db: AsyncSession, *, slug: str, domain: str, allow_google_sign_in: bool
) -> CollegeDomain:
    college = await _college(db, slug)
    value = normalize_domain(domain)
    if await db.scalar(select(CollegeDomain.id).where(CollegeDomain.domain == value)):
        raise CollegeAdminError(f"{value} already belongs to a college")
    row = CollegeDomain(
        college_id=college.id,
        domain=value,
        is_active=True,
        allow_google_sign_in=allow_google_sign_in,
    )
    db.add(row)
    await db.flush()
    record_audit(
        db,
        "college.domain_added",
        target_type="college",
        target_id=college.id,
        details={"domain": value, "google": allow_google_sign_in},
    )
    await db.commit()
    return row


async def set_college_active(db: AsyncSession, *, slug: str, active: bool) -> College:
    """Deactivating stops new sign-ins and member-only access for its students."""
    college = await _college(db, slug)
    college.is_active = active
    record_audit(
        db,
        "college.activated" if active else "college.deactivated",
        target_type="college",
        target_id=college.id,
        details={"slug": slug},
    )
    await db.commit()
    return college


async def set_domain_active(db: AsyncSession, *, domain: str, active: bool) -> CollegeDomain:
    row = await _domain(db, domain)
    row.is_active = active
    record_audit(
        db,
        "college.domain_activated" if active else "college.domain_deactivated",
        target_type="college",
        target_id=row.college_id,
        details={"domain": row.domain},
    )
    await db.commit()
    return row


async def set_domain_google(db: AsyncSession, *, domain: str, allow: bool) -> CollegeDomain:
    """Only for domains whose mail is Google Workspace (check the MX records first)."""
    row = await _domain(db, domain)
    row.allow_google_sign_in = allow
    record_audit(
        db,
        "college.domain_google_changed",
        target_type="college",
        target_id=row.college_id,
        details={"domain": row.domain, "google": allow},
    )
    await db.commit()
    return row
