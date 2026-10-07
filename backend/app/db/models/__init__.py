"""Every ORM model, imported here so Alembic sees the complete schema.

Tables are grouped by the module that owns them (docs/production/phase-02/SCHEMA.md).
"""

from app.db.models.activities import ActivityAnswer, ActivityRun, DuoMoment
from app.db.models.audit import AuditLog, IdempotencyKey
from app.db.models.billing import Entitlement, Plan
from app.db.models.chat import DuoMessage, MessageReaction
from app.db.models.colleges import College, CollegeDomain, CollegeMembership, CollegeVerification
from app.db.models.discovery import Block, DiscoveryPreference, Pass, Report
from app.db.models.identity import AuthIdentity, OtpChallenge, User, UserSession
from app.db.models.likes import DuoMember, Like, Match, QuotaPeriod
from app.db.models.media import MediaAsset, MediaProcessingJob, ProfilePhoto
from app.db.models.moderation import ModerationAction, ModerationCase
from app.db.models.outbox import OutboxEvent
from app.db.models.private import OnboardingDraft, PrivateRedFlag
from app.db.models.profiles import Profile, ProfilePrompt, ProfileSelection
from app.db.models.rooms import (
    DuoInvitation,
    DuoMediaState,
    DuoQueueItem,
    DuoSceneReaction,
    DuoTrackReaction,
)
from app.db.models.settings import UserSettings
from app.db.models.verification import LivenessSession

__all__ = [
    "ActivityAnswer",
    "ActivityRun",
    "AuditLog",
    "AuthIdentity",
    "Block",
    "College",
    "CollegeDomain",
    "CollegeMembership",
    "CollegeVerification",
    "DiscoveryPreference",
    "DuoInvitation",
    "DuoMediaState",
    "DuoMember",
    "DuoMessage",
    "DuoMoment",
    "DuoQueueItem",
    "DuoSceneReaction",
    "DuoTrackReaction",
    "Entitlement",
    "IdempotencyKey",
    "Like",
    "LivenessSession",
    "Match",
    "MediaAsset",
    "MediaProcessingJob",
    "MessageReaction",
    "ModerationAction",
    "ModerationCase",
    "OnboardingDraft",
    "OtpChallenge",
    "OutboxEvent",
    "Pass",
    "Plan",
    "PrivateRedFlag",
    "Profile",
    "ProfilePhoto",
    "ProfilePrompt",
    "ProfileSelection",
    "QuotaPeriod",
    "Report",
    "User",
    "UserSession",
    "UserSettings",
]
