"""The two After Dark packs: Who's More Likely and Never Have I Ever with cards from
the server-only deck (``private_content.json``).

They play exactly like the public packs (``sealed``), so this module only picks a
run's cards and words them for its view: the app has no copy of the deck, so a
run carries the prompts of its own six cards, and no others.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from typing import Any, Final

from app.db.enums import ActivityKind
from app.db.models import ActivityRun, Match
from app.modules.activities.content import PRIVATE, PromptCard
from app.modules.activities.rules.common import unplayed_first
from app.modules.activities.schemas import PromptOut

PACKS: Final[dict[ActivityKind, tuple[tuple[PromptCard, ...], int]]] = {
    ActivityKind.WHO_MORE_LIKELY_AFTER_DARK: (
        PRIVATE.likely_after_dark,
        PRIVATE.likely_after_dark_rounds,
    ),
    ActivityKind.NEVER_HAVE_I_EVER_AFTER_DARK: (
        PRIVATE.never_after_dark,
        PRIVATE.never_after_dark_rounds,
    ),
}
_PROMPTS: Final = {card.id: card.prompt for cards, _rounds in PACKS.values() for card in cards}


def pack_content(
    match: Match, kind: ActivityKind, earlier: Sequence[Mapping[str, Any]]
) -> dict[str, Any]:
    """The run's cards (unplayed by this Duo first, from a stable per-Duo start) and
    both members' ids, as the public packs store them."""
    cards, rounds = PACKS[kind]
    played = [q for content in earlier for q in content.get("questions", [])]
    order = unplayed_first([card.id for card in cards], f"{kind.value}:{match.id}", played)
    return {
        "questions": order[:rounds],
        "members": [str(match.user_low_id), str(match.user_high_id)],
    }


def prompts_for(run: ActivityRun) -> list[PromptOut]:
    """The words of this run's own cards, in its order; nothing for the public packs."""
    if run.kind not in PACKS:
        return []
    return [PromptOut(id=str(q), prompt=_PROMPTS[str(q)]) for q in run.content["questions"]]
