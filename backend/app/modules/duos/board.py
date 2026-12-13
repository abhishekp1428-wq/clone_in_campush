"""The weekly leaderboard: couples on a campus, against each other.

Two kinds of board, both from Monday 00:00 India time to the next:

- **together**: the Duos that played the most together. A Duo earns a point for each
  game it finished (an ended one isn't finished), at most ten a day so a game played
  over and over to farm points stops counting, and two more for each day it played
  that follows a day it played.
- **one per scoring game**: the Duo's best single game of the week, both scores
  together (Quiz Battle, Word Battle) or the distance swum (Swim Team). The best
  one, not a running total, so playing well wins, not playing endlessly.

A Duo is on the board only if it has a name (``names``), neither member hides it, it's
still on, and both accounts are in good standing. Its members' first names show only
while both show theirs. A Duo always sees its own place, on the board or not. Last
week's top three stay up.

The database ranks a campus, at most once a minute and one request at a time; the
others are shown the last ranking meanwhile. Only what the screen needs is kept: the
top of the board, and how many Duos hold each score (any Duo's place follows from
that). Names, first names and whether a Duo may still be shown are never kept: every
Duo on show, and the viewer's own, is read as it is now. A member hiding their Duo
or showing it again has the campus's boards ranked afresh on their next view.
"""

from __future__ import annotations

import json
import uuid
from collections.abc import Iterable, Sequence
from dataclasses import dataclass
from datetime import UTC, datetime, time, timedelta, timezone
from typing import Any, Final, Literal

from redis.asyncio import Redis
from redis.exceptions import RedisError
from sqlalchemy import Date, Numeric, Select, and_, case, cast, exists, func, null, or_, select
from sqlalchemy.dialects.postgresql import aggregate_order_by
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from app.core.logging import get_logger
from app.core.rate_limit import Limit
from app.db.enums import ActivityKind, ActivityRunStatus, MatchStatus, UserStatus
from app.db.models import ActivityRun, DuoMember, DuoName, Match, Profile, User
from app.modules.activities.summary import NOT_ENDED
from app.modules.duos import service as duo_service
from app.modules.duos.schemas import BoardEntryOut, BoardKind, BoardOut, BoardYouOut

log = get_logger(__name__)

INDIA: Final = timezone(timedelta(hours=5, minutes=30))
DAILY_CAP: Final = 10
STREAK_BONUS: Final = 2
SHOWN: Final = 50
LAST_WEEK_SHOWN: Final = 3
# Kept below the ones shown, for any that leave the board before the next ranking.
SPARE: Final = 10
# A ranking is worked out again once it's this old...
CACHE_SECONDS: Final = 60
# ...and served meanwhile, while one request works out the next.
KEEP_SECONDS: Final = 24 * 60 * 60
# The longest one request may take working it out before another may try.
RANKING_SECONDS: Final = 30
BOARD_LIMIT = Limit("duo-board-read", max_hits=60, window_seconds=60)
GAME_OF: Final[dict[BoardKind, ActivityKind]] = {
    "quiz_battle": ActivityKind.QUIZ_BATTLE,
    "word_battle": ActivityKind.WORD_BATTLE,
    "swim_team": ActivityKind.SWIM_TEAM,
}
UNIT: Final[dict[BoardKind, Literal["points", "millimetres"]]] = {
    "together": "points",
    "quiz_battle": "points",
    "word_battle": "points",
    "swim_team": "millimetres",
}


def week_of(now: datetime) -> tuple[datetime, datetime]:
    """The week ``now`` is in: Monday 00:00 India time to the next, in UTC."""
    local = now.astimezone(INDIA)
    monday = local.date() - timedelta(days=local.weekday())
    start = datetime.combine(monday, time(0), INDIA).astimezone(UTC)
    return start, start + timedelta(days=7)


@dataclass(frozen=True, slots=True)
class Duo:
    id: str
    name: str | None
    people: tuple[str, str]
    hidden: bool
    show_names: bool


@dataclass(frozen=True, slots=True)
class Ranked:
    duo_id: str
    rank: int
    score: int


@dataclass(frozen=True, slots=True)
class Ranking:
    """The top of a week's board, and how many Duos on it hold each score."""

    top: list[Ranked]
    scores: dict[int, int]

    def place_of(self, score: int) -> int | None:
        """Where a score would stand: equal scores share a place (1, 2, 2, 4)."""
        if score <= 0:
            return None
        return 1 + sum(count for held, count in self.scores.items() if held > score)


async def _duos(db: AsyncSession, college_id: uuid.UUID, ids: Iterable[str]) -> dict[str, Duo]:
    """These Duos as they are now: those still on, on the campus, with both members in
    good standing."""
    low_p, high_p = aliased(Profile), aliased(Profile)
    low_u, high_u = aliased(User), aliased(User)
    low_m, high_m = aliased(DuoMember), aliased(DuoMember)
    rows = await db.execute(
        select(
            Match.id,
            DuoName.name,
            low_p.name,
            high_p.name,
            or_(
                func.coalesce(low_m.board_hidden, False),
                func.coalesce(high_m.board_hidden, False),
            ),
            and_(
                func.coalesce(low_m.board_show_name, False),
                func.coalesce(high_m.board_show_name, False),
            ),
        )
        .join(low_p, and_(low_p.user_id == Match.user_low_id, low_p.college_id == college_id))
        .join(high_p, and_(high_p.user_id == Match.user_high_id, high_p.college_id == college_id))
        .join(low_u, and_(low_u.id == Match.user_low_id, low_u.status == UserStatus.ACTIVE))
        .join(high_u, and_(high_u.id == Match.user_high_id, high_u.status == UserStatus.ACTIVE))
        .outerjoin(DuoName, DuoName.match_id == Match.id)
        .outerjoin(low_m, and_(low_m.match_id == Match.id, low_m.user_id == Match.user_low_id))
        .outerjoin(high_m, and_(high_m.match_id == Match.id, high_m.user_id == Match.user_high_id))
        .where(
            Match.id.in_([uuid.UUID(duo_id) for duo_id in ids]),
            Match.status == MatchStatus.ACTIVE,
        )
    )
    return {
        str(match_id): Duo(
            id=str(match_id),
            name=name,
            people=(low_name.split(" ")[0], high_name.split(" ")[0]),
            hidden=bool(hidden),
            show_names=bool(show_names),
        )
        for match_id, name, low_name, high_name, hidden, show_names in rows.tuples().all()
    }


def _best(board: BoardKind) -> Any:
    """One game's value on a scoring board, or null when its outcome has none."""
    outcome = ActivityRun.outcome
    if board == "swim_team":
        distance = outcome["distance"]
        return case(
            (func.jsonb_typeof(distance) == "number", func.trunc(distance.as_float())),
            else_=null(),
        )
    score = outcome["score"]
    pairs = func.jsonb_each_text(score).table_valued("key", "value")
    both = select(func.sum(func.trunc(cast(pairs.c.value, Numeric)))).scalar_subquery()
    count = select(func.count()).select_from(pairs).scalar_subquery()
    # In this order: a score that isn't an object never reaches jsonb_each_text.
    return case(
        (func.jsonb_typeof(score) != "object", null()),
        (count == 2, both),
        else_=null(),
    )


def _points(
    board: BoardKind, start: datetime, end: datetime, duo_id: uuid.UUID | None = None
) -> Select[Any]:
    """Each Duo's score for the week (match_id, score), or only ``duo_id``'s."""
    finished = [
        ActivityRun.status == ActivityRunStatus.COMPLETED,
        NOT_ENDED,
        ActivityRun.completed_at >= start,
        ActivityRun.completed_at < end,
    ]
    if duo_id is not None:
        finished.append(ActivityRun.match_id == duo_id)
    if board != "together":
        return (
            select(ActivityRun.match_id, func.max(_best(board)).label("score"))
            .where(*finished, ActivityRun.kind == GAME_OF[board])
            .group_by(ActivityRun.match_id)
        )
    day = func.date(func.timezone("Asia/Kolkata", ActivityRun.completed_at), type_=Date)
    days = (
        select(ActivityRun.match_id, day.label("day"), func.count().label("games"))
        .where(*finished)
        .group_by(ActivityRun.match_id, day)
        .subquery()
    )
    previous = func.lag(days.c.day).over(partition_by=days.c.match_id, order_by=days.c.day)
    played = select(
        days.c.match_id, days.c.games, (days.c.day - previous == 1).label("follows")
    ).subquery()
    points = func.sum(func.least(played.c.games, DAILY_CAP)) + STREAK_BONUS * func.count().filter(
        played.c.follows
    )
    return select(played.c.match_id, points.label("score")).group_by(played.c.match_id)


async def _score_of(
    db: AsyncSession, board: BoardKind, duo_id: uuid.UUID, start: datetime, end: datetime
) -> int:
    points = _points(board, start, end, duo_id).subquery()
    score = await db.scalar(select(points.c.score))
    return int(score or 0)


async def _rank(
    db: AsyncSession,
    college_id: uuid.UUID,
    board: BoardKind,
    start: datetime,
    keep: int,
    *,
    counts: bool,
) -> Ranking:
    """The campus's board for the week, ranked in the database: the top ``keep``, best
    first (equal scores share a place, then by id), and, if ``counts``, how many Duos
    hold each score."""
    points = _points(board, start, start + timedelta(days=7)).subquery()
    low_p, high_p = aliased(Profile), aliased(Profile)
    low_u, high_u = aliased(User), aliased(User)
    ids = func.array_agg(aggregate_order_by(points.c.match_id, points.c.match_id))
    rows = await db.execute(
        select(points.c.score, func.count(), ids[1:keep])
        .join(DuoName, DuoName.match_id == points.c.match_id)
        .join(Match, and_(Match.id == points.c.match_id, Match.status == MatchStatus.ACTIVE))
        .join(low_u, and_(low_u.id == Match.user_low_id, low_u.status == UserStatus.ACTIVE))
        .join(high_u, and_(high_u.id == Match.user_high_id, high_u.status == UserStatus.ACTIVE))
        .join(low_p, and_(low_p.user_id == Match.user_low_id, low_p.college_id == college_id))
        .join(high_p, and_(high_p.user_id == Match.user_high_id, high_p.college_id == college_id))
        .where(
            points.c.score > 0,
            ~exists().where(DuoMember.match_id == points.c.match_id, DuoMember.board_hidden),
        )
        .group_by(points.c.score)
        .order_by(points.c.score.desc())
    )
    top: list[Ranked] = []
    scores: dict[int, int] = {}
    above = 0
    for score, count, first in rows.tuples().all():
        if counts:
            scores[int(score)] = count
        top.extend(Ranked(str(duo_id), above + 1, int(score)) for duo_id in first)
        above += count
    return Ranking(top=top[:keep], scores=scores)


def _key(college_id: uuid.UUID, board: BoardKind, start: datetime) -> str:
    return f"board:{college_id}:{board}:{start.date().isoformat()}"


def _parsed(raw: bytes | str) -> Ranking | None:
    try:
        kept = json.loads(raw)
        return Ranking(
            top=[Ranked(str(duo_id), int(rank), int(score)) for duo_id, rank, score in kept["top"]],
            scores={int(score): int(count) for score, count in kept["scores"]},
        )
    except (TypeError, ValueError, KeyError):
        return None


async def _week(
    db: AsyncSession,
    redis: Redis,
    college_id: uuid.UUID,
    board: BoardKind,
    start: datetime,
    shown: int,
    *,
    counts: bool,
) -> Ranking:
    """A week's ranking of a campus, worked out at most once a minute."""
    key = _key(college_id, board, start)
    try:
        raw, fresh = await redis.mget(key, f"{key}:fresh")
    except RedisError:
        raw = fresh = None
    last = _parsed(raw) if raw is not None else None
    if last is not None and fresh is not None:
        return last
    # With nothing kept yet, every request works it out until one has kept it: at a
    # week's first view (when the week has few games yet) or after Valkey was emptied.
    if last is not None:
        try:
            ours = await redis.set(f"{key}:ranking", 1, nx=True, ex=RANKING_SECONDS)
        except RedisError:
            ours = True
        if not ours:
            return last  # another request is working it out
    ranking = await _rank(db, college_id, board, start, shown + SPARE, counts=counts)
    kept = json.dumps(
        {
            "top": [[r.duo_id, r.rank, r.score] for r in ranking.top],
            "scores": [[score, count] for score, count in ranking.scores.items()],
        },
        separators=(",", ":"),
    )
    try:
        async with redis.pipeline(transaction=False) as pipe:
            pipe.set(key, kept, ex=KEEP_SECONDS)
            pipe.set(f"{key}:fresh", 1, ex=CACHE_SECONDS)
            pipe.delete(f"{key}:ranking")
            await pipe.execute()
    except RedisError:
        log.warning("board_cache_write_failed")
    return ranking


async def forget(redis: Redis, college_id: uuid.UUID, now: datetime | None = None) -> None:
    """A Duo joined or left the board: the campus's boards are ranked again on their
    next view. Until then a hidden Duo is already left out, as every Duo on show is
    read as it is now."""
    start, _end = week_of(now or datetime.now(UTC))
    stale = [
        f"{_key(college_id, board, week)}:fresh"
        for board in UNIT
        for week in (start, start - timedelta(days=7))
    ]
    try:
        await redis.delete(*stale)
    except RedisError:
        log.warning("board_cache_forget_failed")


def _shown(ranking: Sequence[Ranked], duos: dict[str, Duo], limit: int) -> list[tuple[Ranked, Duo]]:
    """The top of a ranking as it stands now: a Duo that ended, lost its name or was
    hidden since the ranking was worked out is left out at once."""
    shown: list[tuple[Ranked, Duo]] = []
    for ranked in ranking:
        duo = duos.get(ranked.duo_id)
        if duo is not None and duo.name is not None and not duo.hidden:
            shown.append((ranked, duo))
        if len(shown) == limit:
            break
    return shown


def _entry(ranked: Ranked, duo: Duo, viewer_duo: str) -> BoardEntryOut:
    return BoardEntryOut(
        rank=ranked.rank,
        duo_id=uuid.UUID(ranked.duo_id),
        name=duo.name or "",
        people=list(duo.people) if duo.show_names else None,
        score=ranked.score,
        you=ranked.duo_id == viewer_duo,
    )


async def board(
    db: AsyncSession,
    redis: Redis,
    viewer_id: uuid.UUID,
    duo_id: uuid.UUID,
    kind: BoardKind,
    *,
    now: datetime | None = None,
) -> BoardOut:
    match, _partner = await duo_service.member_duo(db, viewer_id, duo_id)
    college_id = await db.scalar(select(Profile.college_id).where(Profile.user_id == viewer_id))
    assert college_id is not None
    start, end = week_of(now or datetime.now(UTC))
    ranking = await _week(db, redis, college_id, kind, start, SHOWN, counts=True)
    last_week = await _week(
        db, redis, college_id, kind, start - timedelta(days=7), LAST_WEEK_SHOWN, counts=False
    )

    mine = str(match.id)
    on_show = {r.duo_id for r in (*ranking.top, *last_week.top)}
    duos = await _duos(db, college_id, {mine, *on_show})
    me = duos.get(mine)
    missing: Literal["name", "hidden"] | None = None
    if me is None or me.name is None:
        missing = "name"
    elif me.hidden:
        missing = "hidden"
    placed = next((r for r in ranking.top if r.duo_id == mine), None) if missing is None else None
    rank: int | None
    if placed is not None:
        score, rank = placed.score, placed.rank
    else:
        # Below the top, or off the board: where it stands (said only to the Duo itself).
        score = await _score_of(db, kind, match.id, start, end)
        rank = ranking.place_of(score)
    return BoardOut(
        board=kind,
        unit=UNIT[kind],
        week_start=start,
        week_end=end,
        entries=[_entry(r, duo, mine) for r, duo in _shown(ranking.top, duos, SHOWN)],
        you=BoardYouOut(rank=rank, score=score, on_board=missing is None, missing=missing),
        last_week=[_entry(r, duo, mine) for r, duo in _shown(last_week.top, duos, LAST_WEEK_SHOWN)],
    )
