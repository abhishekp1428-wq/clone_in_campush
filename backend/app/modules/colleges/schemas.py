"""College API models."""

from __future__ import annotations

import uuid
from datetime import datetime

from app.core.schemas import ApiModel
from app.db.enums import MembershipMethod
from app.db.models import College


class CollegeSummary(ApiModel):
    id: uuid.UUID
    slug: str
    name: str
    city: str

    @classmethod
    def of(cls, college: College) -> CollegeSummary:
        return cls(id=college.id, slug=college.slug, name=college.name, city=college.city)


class SupportedCollege(CollegeSummary):
    """A campus students can join: public, shown on the sign-up screens."""

    email_domains: list[str]
    google_sign_in: bool


class SupportedCollegesResponse(ApiModel):
    colleges: list[SupportedCollege]


class MembershipResponse(ApiModel):
    college: CollegeSummary
    verified_email: str
    method: MembershipMethod
    verified_at: datetime
