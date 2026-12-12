"""A Duo's name and its leaderboard switches.

- **A name both agree on.** Either member proposes one (``duo_name_proposals``: one
  per Duo, and a new proposal from either of them replaces it). It becomes the Duo's
  name only when the other member accepts. The proposer can withdraw it; the other can
  decline it, or answer with a name of their own.
- **Unique on the campus** while the Duo lasts (case, accents and spacing don't make a
  name new), checked when it's proposed and again when it's accepted. A Duo that ends
  gives its name back (``lifecycle.end`` deletes it).
- **Clean.** 3-24 letters, digits, spaces and ' - . & !, and nothing from a short list
  of slurs and swearing, English and Hindi, however it's spelled. The rest is for
  reports: three from different students take a name down (``count_report``). A Free
  member's proposal carries no contact details, as their message can't (``chat.contact``).
- **The board switches are each member's own.** Either member hiding takes the Duo
  off the board; names show only while both members show theirs.

Every change moves the Duo's version and tells both phones (``duo:named``).
"""

from __future__ import annotations

import re
import unicodedata
import uuid
from datetime import UTC, datetime
from typing import Final

from sqlalchemy import delete, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError, conflict, not_found, unprocessable
from app.core.rate_limit import Limit
from app.db.enums import MatchStatus
from app.db.models import DuoMember, DuoName, DuoNameProposal, Match, Profile
from app.infra.outbox import emit
from app.modules.chat.contact import refuse_contact_details
from app.modules.duos import service as duo_service
from app.modules.duos.lifecycle import DUO_NAMED, partner_of
from app.modules.duos.schemas import (
    DuoBoardIn,
    DuoBoardOut,
    DuoNameOut,
    DuoNameProposalOut,
)
from app.modules.likes.service import effective_plan

# A name is chosen now and then; this only bounds a member proposing in a loop (each
# proposal tells the other phone).
NAME_LIMIT = Limit("duo-name", max_hits=20, window_seconds=24 * 60 * 60)
BOARD_LIMIT = Limit("duo-board", max_hits=20, window_seconds=60)
REPORTS_TO_REMOVE: Final = 3
NAME_MIN: Final = 3
NAME_MAX: Final = 24
_ALLOWED = re.compile(r"^[\w '\-.&!]+$")
_LEET = str.maketrans(
    {"0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "7": "t", "@": "a", "$": "s"}
)
# Matched anywhere in the name's letters (spaces and symbols dropped, repeats squashed).
_ANYWHERE: Final = (
    "fuck",
    "shit",
    "cunt",
    "bitch",
    "nigg",
    "faggot",
    "retard",
    "pussy",
    "slut",
    "whore",
    "porn",
    "chutiy",
    "chutia",
    "madarchod",
    "maderchod",
    "bhenchod",
    "behenchod",
    "bhosd",
    "bhosad",
    "gaand",
    "gandu",
    "lavde",
    "lawde",
)
# Matched as whole words only: each is part of an ordinary word somewhere ("class").
_WORDS: Final = frozenset(
    {
        "ass",
        "arse",
        "dick",
        "cock",
        "rape",
        "rapist",
        "randi",
        "lund",
        "sex",
        "sexy",
        "nude",
        "nudes",
        "boob",
        "boobs",
        "tits",
        "penis",
        "vagina",
        "dildo",
        "horny",
        "cum",
        "bastard",
        "kutta",
        "kutti",
        "kamina",
        "kamini",
        "harami",
        "haramzada",
        "suar",
    }
)


def _fold(name: str) -> str:
    decomposed = unicodedata.normalize("NFD", name)
    plain = "".join(c for c in decomposed if unicodedata.category(c) != "Mn")
    return " ".join(plain.casefold().split())


def _squash(text: str) -> str:
    return re.sub(r"(.)\1+", r"\1", text)


def offensive(name: str) -> bool:
    folded = _fold(name).translate(_LEET)
    letters = re.sub(r"[^a-z]", "", folded)
    if any(word in letters or word in _squash(letters) for word in _ANYWHERE):
        return True
    return any(
        token in _WORDS or _squash(token) in _WORDS for token in re.findall(r"[a-z]+", folded)
    )


def _invalid(reason: str) -> AppError:
    return unprocessable(
        "name_invalid", "Use 3 to 24 letters, numbers and spaces.", {"name": reason}
    )


def clean_name(raw: str) -> tuple[str, str]:
    """The name as it's shown, and its key for comparing; or why it can't be one."""
    name = " ".join(unicodedata.normalize("NFKC", raw).split())
    if not NAME_MIN <= len(name) <= NAME_MAX:
        raise _invalid("length")
    if "_" in name or not _ALLOWED.match(name) or not any(c.isalnum() for c in name):
        raise _invalid("characters")
    if offensive(name):
        raise unprocessable(
            "name_not_allowed", "That name isn't allowed. Try another.", {"name": "not_allowed"}
        )
    return name, _fold(name)


def _name_taken() -> AppError:
    return conflict("name_taken", "Another Duo on your campus already has that name.")


async def _college_of(db: AsyncSession, user_id: uuid.UUID) -> uuid.UUID:
    college = await db.scalar(select(Profile.college_id).where(Profile.user_id == user_id))
    if college is None:  # pragma: no cover - a Duo's members always have profiles
        raise not_found("duo_not_found", "That Duo isn't available.")
    return college


async def _taken(db: AsyncSession, college_id: uuid.UUID, key: str, match_id: uuid.UUID) -> bool:
    other = await db.scalar(
        select(DuoName.match_id).where(
            DuoName.college_id == college_id,
            DuoName.name_key == key,
            DuoName.match_id != match_id,
        )
    )
    return other is not None


def _changed(db: AsyncSession, match: Match) -> None:
    match.version += 1
    emit(db, DUO_NAMED, {"duoId": str(match.id)})


async def name_of(db: AsyncSession, match: Match, viewer: uuid.UUID) -> DuoNameOut:
    """The name, a waiting proposal and both switches, read fresh (columns, not the
    session's objects, which a statement in this transaction may have outdated)."""
    partner = partner_of(match, viewer)
    current = await db.scalar(select(DuoName.name).where(DuoName.match_id == match.id))
    proposal = (
        await db.execute(
            select(
                DuoNameProposal.name, DuoNameProposal.proposed_by_id, DuoNameProposal.created_at
            ).where(DuoNameProposal.match_id == match.id)
        )
    ).first()
    switches = {
        user_id: (hidden, show_name)
        for user_id, hidden, show_name in (
            await db.execute(
                select(DuoMember.user_id, DuoMember.board_hidden, DuoMember.board_show_name).where(
                    DuoMember.match_id == match.id
                )
            )
        ).tuples()
    }
    mine = switches.get(viewer, (False, False))
    theirs = switches.get(partner, (False, False))
    return DuoNameOut(
        name=current,
        proposal=None
        if proposal is None
        else DuoNameProposalOut(
            name=proposal.name,
            by="me" if proposal.proposed_by_id == viewer else "them",
            at=proposal.created_at,
        ),
        board=DuoBoardOut(
            hidden_mine=mine[0],
            hidden_theirs=theirs[0],
            show_name_mine=mine[1],
            show_name_theirs=theirs[1],
        ),
    )


async def propose(
    db: AsyncSession, viewer_id: uuid.UUID, duo_id: uuid.UUID, raw: str
) -> DuoNameOut:
    match, _partner = await duo_service.member_duo(db, viewer_id, duo_id, lock=True)
    name, key = clean_name(raw)
    # A proposal reaches the other member: on Free, no contact details, as in a message.
    if (await effective_plan(db, viewer_id, datetime.now(UTC))).message_char_limit is not None:
        refuse_contact_details(name, "name")
    current = await db.get(DuoName, match.id)
    if current is not None and current.name_key == key:
        raise conflict("same_name", "That's already your Duo's name.")
    if await _taken(db, await _college_of(db, viewer_id), key, match.id):
        raise _name_taken()
    await db.execute(
        insert(DuoNameProposal)
        .values(match_id=match.id, name=name, name_key=key, proposed_by_id=viewer_id)
        .on_conflict_do_update(
            index_elements=[DuoNameProposal.match_id],
            set_={
                "name": name,
                "name_key": key,
                "proposed_by_id": viewer_id,
                "created_at": datetime.now(UTC),
            },
        )
    )
    _changed(db, match)
    await db.commit()
    return await name_of(db, match, viewer_id)


async def answer(
    db: AsyncSession, viewer_id: uuid.UUID, duo_id: uuid.UUID, *, accept: bool
) -> DuoNameOut:
    """Accept (the other member only) or decline the waiting name; declining your own
    proposal withdraws it."""
    match, _partner = await duo_service.member_duo(db, viewer_id, duo_id, lock=True)
    proposal = await db.get(DuoNameProposal, match.id)
    if proposal is None:
        raise not_found("no_name_proposal", "There's no name waiting for an answer.")
    if accept:
        if proposal.proposed_by_id == viewer_id:
            raise conflict("not_your_part", "The other person accepts the name you proposed.")
        college = await _college_of(db, viewer_id)
        if await _taken(db, college, proposal.name_key, match.id):
            raise _name_taken()
        values = {
            "college_id": college,
            "name": proposal.name,
            "name_key": proposal.name_key,
            "named_by_id": proposal.proposed_by_id,
            "report_count": 0,
        }
        try:
            async with db.begin_nested():
                await db.execute(
                    insert(DuoName)
                    .values(match_id=match.id, **values)
                    .on_conflict_do_update(
                        index_elements=[DuoName.match_id],
                        set_={**values, "updated_at": datetime.now(UTC)},
                    )
                )
        except IntegrityError as exc:  # another Duo took it this moment
            raise _name_taken() from exc
    await db.execute(delete(DuoNameProposal).where(DuoNameProposal.match_id == match.id))
    _changed(db, match)
    await db.commit()
    return await name_of(db, match, viewer_id)


async def set_board(
    db: AsyncSession, viewer_id: uuid.UUID, duo_id: uuid.UUID, body: DuoBoardIn
) -> DuoNameOut:
    match, _partner = await duo_service.member_duo(db, viewer_id, duo_id, lock=True)
    values: dict[str, bool] = {}
    if body.hidden is not None:
        values["board_hidden"] = body.hidden
    if body.show_name is not None:
        values["board_show_name"] = body.show_name
    member = await db.get(DuoMember, (match.id, viewer_id))
    if member is None or any(getattr(member, field) != value for field, value in values.items()):
        await db.execute(
            insert(DuoMember)
            .values(match_id=match.id, user_id=viewer_id, muted=False, **values)
            .on_conflict_do_update(
                index_elements=[DuoMember.match_id, DuoMember.user_id], set_=values
            )
        )
        _changed(db, match)
    await db.commit()
    return await name_of(db, match, viewer_id)


async def reported_name_owner(
    db: AsyncSession, college_id: uuid.UUID, duo_id: uuid.UUID
) -> uuid.UUID:
    """Who a report about a Duo's name is about: whoever proposed it. Only a name on
    the reporter's campus, of a Duo that's still on, can be reported."""
    row = (
        await db.execute(
            select(DuoName.named_by_id, Match.user_low_id)
            .join(Match, Match.id == DuoName.match_id)
            .where(
                DuoName.match_id == duo_id,
                DuoName.college_id == college_id,
                Match.status == MatchStatus.ACTIVE,
            )
        )
    ).first()
    if row is None:
        raise not_found("duo_name_not_found", "That name isn't on the board.")
    named_by, low = row
    owner: uuid.UUID = named_by or low
    return owner


async def count_report(db: AsyncSession, duo_id: uuid.UUID) -> None:
    """A new report about a Duo's name (one per student): at three it's taken down, and
    the Duo leaves the board until both agree on another. The caller commits."""
    count = await db.scalar(
        update(DuoName)
        .where(DuoName.match_id == duo_id)
        .values(report_count=DuoName.report_count + 1)
        .returning(DuoName.report_count)
    )
    if count is not None and count >= REPORTS_TO_REMOVE:
        await db.execute(delete(DuoName).where(DuoName.match_id == duo_id))
        match = await db.get(Match, duo_id)
        if match is not None:
            _changed(db, match)
