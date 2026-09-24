"""Enumerations stored in the database (as CHECK-constrained strings).

Option catalogues that product copy may change (interests, vibes, prompts…)
are *not* enums: they are validated by the application against versioned
constants, so copy changes never need a migration. The enums below are
structural states and stable identifiers.
"""

from __future__ import annotations

from enum import StrEnum


class UserStatus(StrEnum):
    ACTIVE = "active"
    SUSPENDED = "suspended"
    DELETED = "deleted"


class AuthProvider(StrEnum):
    EMAIL_OTP = "email_otp"
    GOOGLE = "google"


class MembershipMethod(StrEnum):
    EMAIL_OTP = "email_otp"
    GOOGLE_HOSTED_DOMAIN = "google_hd"


class LivenessProvider(StrEnum):
    AWS_REKOGNITION = "aws_rekognition"
    LOCAL_DEV = "local_dev"


class LivenessStatus(StrEnum):
    CREATED = "created"
    SUCCEEDED = "succeeded"
    FAILED = "failed"
    EXPIRED = "expired"


class Identity(StrEnum):
    WOMAN = "woman"
    MAN = "man"
    NON_BINARY = "non-binary"
    SELF_DESCRIBE = "self-describe"
    PRIVATE = "private"


class SelectionCategory(StrEnum):
    INTEREST = "interest"
    VIBE = "vibe"
    RHYTHM = "rhythm"
    HANGOUT = "hangout"


class MediaPurpose(StrEnum):
    PROFILE_PHOTO = "profile_photo"


class MediaStatus(StrEnum):
    PENDING_UPLOAD = "pending_upload"
    PROCESSING = "processing"
    READY = "ready"
    REJECTED = "rejected"
    FAILED = "failed"
    DELETED = "deleted"


class JobStatus(StrEnum):
    QUEUED = "queued"
    RUNNING = "running"
    DONE = "done"
    FAILED = "failed"


class GenderPreference(StrEnum):
    MEN = "men"
    WOMEN = "women"
    EVERYONE = "everyone"


class ReportSubject(StrEnum):
    PROFILE = "profile"


class ReportReason(StrEnum):
    FAKE_OR_SPAM = "fake_or_spam"
    INAPPROPRIATE = "inappropriate"
    HARASSMENT = "harassment"
    NOT_A_STUDENT = "not_a_student"
    OTHER = "other"


class ReportStatus(StrEnum):
    OPEN = "open"
    TRIAGED = "triaged"
    ACTIONED = "actioned"
    DISMISSED = "dismissed"


class MatchStatus(StrEnum):
    ACTIVE = "active"
    ENDED = "ended"


class PlanPeriod(StrEnum):
    WEEK = "week"
    MONTH = "month"


class EntitlementSource(StrEnum):
    ADMIN_GRANT = "admin_grant"
    SUBSCRIPTION = "subscription"
