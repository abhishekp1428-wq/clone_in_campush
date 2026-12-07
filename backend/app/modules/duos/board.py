"""The weekly leaderboard: couples on a campus, against each other.

Two kinds of board, both from Monday 00:00 India time to the next:

- **together**: the Duos that played the most together. A Duo earns a point for each
  game it finished (an ended one isn't finished), at most ten a day so a game played
  over and over to farm points stops counting, and two more for each day it played
  that follows a day it played.
- **one per scoring game**: the Duo's best single game of the week, both scores
  together (Quiz Battle, Word Battle), the distance swum (Swim Team), or both times
  added, the lowest best (Egg Race). The best one, not a running total, so playing
  well wins, not playing endlessly.

A Duo is on the board only if it has a name (``names``), neither member hides it, it's
still on, and both accounts are in good standing. Its members' first names show only
while both show theirs. A Duo always sees its own place, on the board or not. Last
week's top three stay up. A campus's ranking is worked out at most once a minute.
"""

from __future__ import annotations

import json
import uuid
from collections import defaultdict
from collections.abc import Sequence
from dataclasses import asdict, dataclass
from datetime import UTC, date, datetime, time, timedelta, timezone
from typing import Any, Final, Literal

from redis.asyncio import Redis
from redis.exceptions import RedisError
from sqlalchemy import and_, func, or_, select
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
CACHE_SECONDS: Final = 60
BOARD_LIMIT = Limit("duo-board-read", max_hits=60, window_seconds=60)
GAME_OF: Final[dict[BoardKind, ActivityKind]] = {
    "quiz_battle": ActivityKind.QUIZ_BATTLE,
    "word_battle": ActivityKind.WORD_BATTLE,
    "swim_team": ActivityKind.SWIM_TEAM,
    "egg_race": ActivityKind.EGG_RACE,
}
UNIT: Final[dict[BoardKind, Literal["points", "millimetres", "milliseconds"]]] = {
    "together": "points",
    "quiz_battle": "points",
    "word_battle": "points",
    "swim_team": "millimetres",
    "egg_race": "milliseconds",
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


async def _duos(db: AsyncSession, college_id: uuid.UUID) -> dict[str, Duo]:
    """Every Duo on the campus that's on, with both members in good standing."""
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
        .where(Match.status == MatchStatus.ACTIVE)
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


def _together(days: dict[str, dict[date, int]]) -> dict[str, int]:
    scores: dict[str, int] = {}
    for duo_id, played in days.items():
        points = sum(min(count, DAILY_CAP) for count in played.values())
        points += STREAK_BONUS * sum(1 for day in played if day - timedelta(days=1) in played)
        scores[duo_id] = points
    return scores


def _best(board: BoardKind, outcome: dict[str, Any]) -> int | None:
    if board == "swim_team":
        distance = outcome.get("distance")
        return int(distance) if isinstance(distance, int | float) else None
    score = outcome.get("score")
    if not isinstance(score, dict) or len(score) != 2:
        return None
    return sum(int(value) for value in score.values())


async def _scores(
    db: AsyncSession,
    board: BoardKind,
    duo_ids: Sequence[str],
    start: datetime,
    end: datetime,
) -> dict[str, int]:
    if not duo_ids:
        return {}
    finished = and_(
        ActivityRun.match_id.in_([uuid.UUID(d) for d in duo_ids]),
        ActivityRun.status == ActivityRunStatus.COMPLETED,
        NOT_ENDED,
        ActivityRun.completed_at >= start,
        ActivityRun.completed_at < end,
    )
    if board == "together":
        day = func.date(func.timezone("Asia/Kolkata", ActivityRun.completed_at))
        rows = await db.execute(
            select(ActivityRun.match_id, day, func.count())
            .where(finished)
            .group_by(ActivityRun.match_id, day)
        )
        days: dict[str, dict[date, int]] = defaultdict(dict)
        for match_id, played_on, count in rows.tuples().all():
            days[str(match_id)][played_on] = int(count)
        return _together(days)
    lower_wins = board == "egg_race"
    best: dict[str, int] = {}
    rows = await db.execute(
        select(ActivityRun.match_id, ActivityRun.outcome).where(
            finished, ActivityRun.kind == GAME_OF[board]
        )
    )
    for match_id, outcome in rows.tuples().all():
        value = _best(board, outcome or {})
        if value is None:
            continue
        key = str(match_id)
        if key not in best or (value < best[key] if lower_wins else value > best[key]):
            best[key] = value
    return best


def _ranked(scores: dict[str, int], lower_wins: bool) -> list[Ranked]:
    """Best first; equal scores share a place (1, 2, 2, 4)."""
    order = sorted(scores.items(), key=lambda item: (item[1] if lower_wins else -item[1], item[0]))
    ranked: list[Ranked] = []
    for i, (duo_id, score) in enumerate(order):
        rank = ranked[-1].rank if ranked and ranked[-1].score == score else i + 1
        ranked.append(Ranked(duo_id=duo_id, rank=rank, score=score))
    return ranked


async def _week(
    db: AsyncSession,
    redis: Redis,
    college_id: uuid.UUID,
    board: BoardKind,
    duos: dict[str, Duo],
    start: datetime,
) -> list[Ranked]:
    """A week's public ranking of a campus: Duos on the board that scored, best first."""
    key = f"board:{college_id}:{board}:{start.date().isoformat()}"
    try:
        cached = await redis.get(key)
    except RedisError:
        cached = None
    if cached is not None:
        try:
            return [Ranked(**row) for row in json.loads(cached)]
        except (TypeError, ValueError):
            pass
    listed = [d.id for d in duos.values() if d.name is not None and not d.hidden]
    scores = await _scores(db, board, listed, start, start + timedelta(days=7))
    ranking = _ranked({d: s for d, s in scores.items() if s > 0}, board == "egg_race")
    try:
        await redis.set(key, json.dumps([asdict(r) for r in ranking]), ex=CACHE_SECONDS)
    except RedisError:
        log.warning("board_cache_write_failed")
    return ranking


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
    duos = await _duos(db, college_id)
    ranking = await _week(db, redis, college_id, kind, duos, start)
    last_week = await _week(db, redis, college_id, kind, duos, start - timedelta(days=7))

    mine = str(match.id)
    me = duos.get(mine)
    missing: Literal["name", "hidden"] | None = None
    if me is None or me.name is None:
        missing = "name"
    elif me.hidden:
        missing = "hidden"
    if missing is None:
        placed = next((r for r in ranking if r.duo_id == mine), None)
        score = placed.score if placed else 0
        rank = placed.rank if placed else None
    else:
        # Off the board: where it would be, said only to the Duo itself.
        score = (await _scores(db, kind, [mine], start, end)).get(mine, 0)
        lower_wins = kind == "egg_race"
        rank = (
            1 + sum(1 for r in ranking if (r.score < score if lower_wins else r.score > score))
            if score > 0
            else None
        )
    return BoardOut(
        board=kind,
        unit=UNIT[kind],
        week_start=start,
        week_end=end,
        entries=[_entry(r, duo, mine) for r, duo in _shown(ranking, duos, SHOWN)],
        you=BoardYouOut(rank=rank, score=score, on_board=missing is None, missing=missing),
        last_week=[_entry(r, duo, mine) for r, duo in _shown(last_week, duos, LAST_WEEK_SHOWN)],
    )
