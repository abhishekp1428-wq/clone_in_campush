"""Every ORM model, imported here so Alembic sees the complete schema.

Tables are grouped by the module that owns them
(docs/03-engineering/build-phases/phase-02/SCHEMA.md).
"""

from app.db.models.activities import ActivityAnswer, ActivityRun, DuoMoment
from app.db.models.admin import AdminSession, AdminUser
from app.db.models.audit import AuditLog, IdempotencyKey
from app.db.models.billing import Entitlement, Plan
from app.db.models.campus import (
    CampusPost,
    CampusPostLike,
    CampusPostView,
    MusicTrack,
)
from app.db.models.campus_games import (
    CampusGameInvite,
    CampusGamePlayer,
    CampusGameRoom,
    CampusGameStats,
)
from app.db.models.chat import ChatRequest, DuoMessage, MessageHide, MessageReaction
from app.db.models.colleges import College, CollegeDomain, CollegeMembership, CollegeVerification
from app.db.models.discovery import Block, DiscoveryPreference, Pass, Report, SetMeUpPick
from app.db.models.idcheck import FaceReference, IdCardCheck, StudentRecord
from app.db.models.identity import (
    AuthIdentity,
    DeletedAccount,
    OtpChallenge,
    ReviewerAccess,
    User,
    UserSession,
)
from app.db.models.likes import DuoMember, Like, Match, QuotaPeriod, SwapBonus
from app.db.models.media import MediaAsset, MediaProcessingJob, ProfilePhoto
from app.db.models.moderation import ModerationAction, ModerationCase
from app.db.models.notifications import Notification
from app.db.models.outbox import OutboxEvent
from app.db.models.payments import PaymentOrder, PaymentRefund, PaymentWebhookEvent, SwapPack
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
    "AdminSession",
    "AdminUser",
    "AuditLog",
    "AuthIdentity",
    "Block",
    "CampusGameInvite",
    "CampusGamePlayer",
    "CampusGameRoom",
    "CampusGameStats",
    "CampusPost",
    "CampusPostLike",
    "CampusPostView",
    "ChatRequest",
    "College",
    "CollegeDomain",
    "CollegeMembership",
    "CollegeVerification",
    "DeletedAccount",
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
    "FaceReference",
    "IdCardCheck",
    "IdempotencyKey",
    "Like",
    "LivenessSession",
    "Match",
    "MediaAsset",
    "MediaProcessingJob",
    "MessageHide",
    "MessageReaction",
    "ModerationAction",
    "ModerationCase",
    "MusicTrack",
    "Notification",
    "OnboardingDraft",
    "OtpChallenge",
    "OutboxEvent",
    "Pass",
    "PaymentOrder",
    "PaymentRefund",
    "PaymentWebhookEvent",
    "Plan",
    "PrivateRedFlag",
    "Profile",
    "ProfilePhoto",
    "ProfilePrompt",
    "ProfileSelection",
    "QuotaPeriod",
    "Report",
    "ReviewerAccess",
    "SetMeUpPick",
    "StudentRecord",
    "SwapBonus",
    "SwapPack",
    "User",
    "UserSession",
    "UserSettings",
]
