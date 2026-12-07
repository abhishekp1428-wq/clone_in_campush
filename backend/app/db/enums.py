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
    # Hidden from everyone and signed out until a moderator lifts it.
    SUSPENDED = "suspended"
    # Permanently: signed out, their Duos ended.
    BANNED = "banned"
    DELETED = "deleted"


class AuthProvider(StrEnum):
    EMAIL_OTP = "email_otp"
    GOOGLE = "google"


class MembershipMethod(StrEnum):
    EMAIL_OTP = "email_otp"
    GOOGLE_HOSTED_DOMAIN = "google_hd"


class ChatRequestStatus(StrEnum):
    """Asking to talk to somebody a Campus game was played with.

    ``declined`` is kept rather than deleted so the same person cannot be asked
    again and again, but it is never shown to the sender: being turned down is
    not news they are owed.
    """

    PENDING = "pending"
    ACCEPTED = "accepted"
    DECLINED = "declined"


class LivenessProvider(StrEnum):
    # Our own check: random head and face moves, judged on the API's server.
    FACE_CHALLENGE = "face_challenge"
    LOCAL_DEV = "local_dev"
    # Checks made before 2026-12 with Amazon Rekognition, kept only as history.
    AWS_REKOGNITION = "aws_rekognition"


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
    # The photo on a post in the Campus feed (lives 24 hours with its post).
    CAMPUS_POST = "campus_post"
    # A photograph of a college ID or library card, for the one-off check that
    # the student really belongs to this campus. Deleted as soon as an operator
    # decides: it carries a name and a roll number and is nobody else's business.
    ID_CARD = "id_card"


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
    # Reported from inside a Duo: the case can reach that Duo's content.
    DUO = "duo"
    # One message in a Duo (Phase 13).
    MESSAGE = "message"
    # A photo post in the Campus feed.
    POST = "post"
    # A Duo's name, reported from the leaderboard (app.modules.duos.names).
    DUO_NAME = "duo_name"


class MessageReactionKind(StrEnum):
    """The four reactions on a message, stored as keys (the API speaks the emoji)."""

    HEART = "heart"
    LAUGH = "laugh"
    SPARKLES = "sparkles"
    THUMBS_UP = "thumbs_up"


class ReportReason(StrEnum):
    FAKE_OR_SPAM = "fake_or_spam"
    INAPPROPRIATE = "inappropriate"
    HARASSMENT = "harassment"
    NOT_A_STUDENT = "not_a_student"
    NAMES_SOMEONE = "names_someone"
    OTHER = "other"


class ReportStatus(StrEnum):
    OPEN = "open"
    TRIAGED = "triaged"
    ACTIONED = "actioned"
    DISMISSED = "dismissed"


class MatchStatus(StrEnum):
    ACTIVE = "active"
    ENDED = "ended"


class MatchEndReason(StrEnum):
    """Why a Duo ended. Kept for moderators; members only ever learn "ended"."""

    UNMATCHED = "unmatched"
    BLOCKED = "blocked"
    BANNED = "banned"


class CaseStatus(StrEnum):
    OPEN = "open"
    CLOSED = "closed"


class ModerationActionKind(StrEnum):
    DISMISS = "dismiss"
    WARN = "warn"
    REMOVE_CONTENT = "remove_content"
    SUSPEND = "suspend"
    BAN = "ban"
    RESTORE = "restore"


class PlanPeriod(StrEnum):
    WEEK = "week"
    MONTH = "month"


class EntitlementSource(StrEnum):
    ADMIN_GRANT = "admin_grant"
    SUBSCRIPTION = "subscription"


class ActivityKind(StrEnum):
    """The Duo activities: Phase 14's ten, then the games of "The Last Page"."""

    THIS_OR_THAT = "this_or_that"
    WOULD_YOU_RATHER = "would_you_rather"
    TWO_TRUTHS = "two_truths"
    GUESS_ME = "guess_me"
    OUR_QUESTIONS = "our_questions"
    FIRST_HANGOUT = "first_hangout"
    CAMPUS_BINGO = "campus_bingo"
    CAMPUS_MEMORY = "campus_memory"
    SONG_SWAP = "song_swap"
    MOVIE_PICK = "movie_pick"
    WHO_MORE_LIKELY = "who_more_likely"
    NEVER_HAVE_I_EVER = "never_have_i_ever"
    STONE_PAPER_SCISSORS = "stone_paper_scissors"
    NAME_PLACE_ANIMAL_THING = "name_place_animal_thing"
    BOOK_CRICKET = "book_cricket"
    TIC_TAC_TOE = "tic_tac_toe"
    DOTS_AND_BOXES = "dots_and_boxes"
    DROP_FOUR = "drop_four"
    PETALS = "petals"
    ROUGH_SKETCH = "rough_sketch"
    # After dark: shown and playable only while both members have it switched on
    # (app.modules.duos.after_dark).
    WHO_MORE_LIKELY_AFTER_DARK = "who_more_likely_after_dark"
    NEVER_HAVE_I_EVER_AFTER_DARK = "never_have_i_ever_after_dark"
    TRUTH_OR_DARE = "truth_or_dare"
    EGG_RACE = "egg_race"
    SWIM_TEAM = "swim_team"
    # Abhishek's Campus Games, as Duo games (2026-12-07).
    CHESS = "chess"
    LUDO = "ludo"
    QUIZ_BATTLE = "quiz_battle"
    WORD_BATTLE = "word_battle"


class ActivityRunStatus(StrEnum):
    """Where a run stands for both members. Each member's view is computed from it."""

    OPEN = "open"
    # Both have answered an activity that is revealed together: waiting for "Reveal".
    READY = "ready"
    COMPLETED = "completed"


class MomentKind(StrEnum):
    """What a shared moment records: a finished activity, or something from a room."""

    THIS_OR_THAT = "this_or_that"
    WOULD_YOU_RATHER = "would_you_rather"
    TWO_TRUTHS = "two_truths"
    GUESS_ME = "guess_me"
    OUR_QUESTIONS = "our_questions"
    FIRST_HANGOUT = "first_hangout"
    CAMPUS_BINGO = "campus_bingo"
    CAMPUS_MEMORY = "campus_memory"
    SONG_SWAP = "song_swap"
    MOVIE_PICK = "movie_pick"
    WHO_MORE_LIKELY = "who_more_likely"
    NEVER_HAVE_I_EVER = "never_have_i_ever"
    STONE_PAPER_SCISSORS = "stone_paper_scissors"
    NAME_PLACE_ANIMAL_THING = "name_place_animal_thing"
    BOOK_CRICKET = "book_cricket"
    TIC_TAC_TOE = "tic_tac_toe"
    DOTS_AND_BOXES = "dots_and_boxes"
    DROP_FOUR = "drop_four"
    PETALS = "petals"
    ROUGH_SKETCH = "rough_sketch"
    WHO_MORE_LIKELY_AFTER_DARK = "who_more_likely_after_dark"
    NEVER_HAVE_I_EVER_AFTER_DARK = "never_have_i_ever_after_dark"
    TRUTH_OR_DARE = "truth_or_dare"
    EGG_RACE = "egg_race"
    SWIM_TEAM = "swim_team"
    # Abhishek's Campus Games, as Duo games (2026-12-07).
    CHESS = "chess"
    LUDO = "ludo"
    QUIZ_BATTLE = "quiz_battle"
    WORD_BATTLE = "word_battle"
    SONG_LOVED = "song_loved"
    MOVIE_NIGHT = "movie_night"


class DuoRoom(StrEnum):
    """The rooms a Duo can be invited to (the app's DuoRoomId, without Moments)."""

    MUSIC = "music"
    MOVIE = "movie"
    GAMES = "games"
    QUESTIONS = "questions"
    HANGOUT = "hangout"
    CAMPUS = "campus"


class InvitationStatus(StrEnum):
    PENDING = "pending"
    ACCEPTED = "accepted"
    DECLINED = "declined"
    EXPIRED = "expired"


class TrackReactionKind(StrEnum):
    """Reactions to a song, stored as keys (the API speaks the emoji)."""

    HEART = "heart"
    SPARKLES = "sparkles"
    LAUGH = "laugh"
    FIRE = "fire"


class SceneReactionKind(StrEnum):
    """ "That scene…": what a member said about a film's big moment."""

    GOOD = "good"
    UNEXPECTED = "unexpected"
    TALK = "talk"


class MediaKind(StrEnum):
    MUSIC = "music"
    MOVIE = "movie"


class NotificationKind(StrEnum):
    """Kinds of in-app notifications (Phase 18)."""

    MATCH = "match"
    LIKE = "like"
    MESSAGE = "message"
    INVITATION = "invitation"
    MOMENT = "moment"
    # Someone new on the student's campus (counted per day, never named).
    CAMPUS = "campus"
    # Swaps the student earned: an invite, a friend's purchase, a streak.
    BONUS = "bonus"
    # Something about the student's own profile they need to know (a photo that
    # didn't show them was taken off).
    PROFILE = "profile"


class PaymentProvider(StrEnum):
    """Payment providers (Phase 19)."""

    RAZORPAY = "razorpay"


class PaymentStatus(StrEnum):
    """Where a payment order stands.

    ``created`` until paid; ``active`` once paid and delivered; ``refunded``
    once the payment that paid it went back. The others are kept only because
    orders from the first billing design (Phase 19, recurring subscriptions,
    never launched) may carry them; nothing sets them now.
    """

    CREATED = "created"
    AUTHENTICATED = "authenticated"
    ACTIVE = "active"
    COMPLETED = "completed"
    HALTED = "halted"
    CANCELLED = "cancelled"
    FAILED = "failed"
    REFUNDED = "refunded"


class RefundReason(StrEnum):
    """Why money went back (``payment_refunds``)."""

    # The owner refunded it from the admin console.
    OWNER = "owner"
    # A second payment for an order already paid.
    DUPLICATE = "duplicate"
    # A plan paid for while another plan already ran (one plan at a time).
    PLAN_CONFLICT = "plan_conflict"
    # The account was deleted between ordering and paying.
    ACCOUNT_DELETED = "account_deleted"
    # Razorpay reported a different amount or currency than the order's.
    AMOUNT_MISMATCH = "amount_mismatch"


class RefundStatus(StrEnum):
    # Recorded; Razorpay has not accepted it yet (retried by the reconciler).
    PENDING = "pending"
    # Razorpay accepted it and is sending the money back.
    REQUESTED = "requested"
    PROCESSED = "processed"
    FAILED = "failed"


class AdminRole(StrEnum):
    """Administrative and moderation roles (Phase 20)."""

    MODERATOR = "moderator"
    SUPPORT = "support"
    ADMIN = "admin"


class IdCardKind(StrEnum):
    """What the student chose to prove they belong to the campus."""

    COLLEGE_ID = "college_id"
    LIBRARY_CARD = "library_card"


class IdCheckStatus(StrEnum):
    PENDING = "pending"
    APPROVED = "approved"
    REJECTED = "rejected"


class SwapBonusReason(StrEnum):
    """Why a student was given extra swaps. Each is given once per reason (and,
    for invites, once per friend), which the ledger's unique key enforces."""

    ID_VERIFIED = "id_verified"
    # The inviter's side and the new student's side of one invite.
    INVITED_A_FRIEND = "invited_a_friend"
    JOINED_BY_INVITE = "joined_by_invite"
    # The same two sides of the invited student's first purchase.
    FRIEND_FIRST_PURCHASE = "friend_first_purchase"
    FIRST_PURCHASE_BY_INVITE = "first_purchase_by_invite"
    # Opening the app three days in a row.
    STREAK = "streak"
    # A pack of swaps the student bought. Unlike the others this one repeats, so
    # the ledger's `ref` is the payment order: once per payment, never twice.
    PURCHASED = "purchased"
