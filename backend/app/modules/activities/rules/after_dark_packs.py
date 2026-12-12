"""The two After Dark packs: Who's More Likely and Never Have I Ever with cards from
the server-only deck (``private_content.json``).

They play exactly like the public packs (``sealed``), so this module only picks a
run's cards and words them for its view: the app has no copy of the deck, so a
run carries the prompts of its own six cards, and no others.
"""

from __future__ import annotations

import random
from collections.abc import Mapping
from datetime import datetime
from typing import Any, Final

from app.db.enums import ActivityKind
from app.db.models import ActivityRun, Match
from app.modules.activities.content import PRIVATE, PromptCard
from app.modules.activities.rules.common import fresh_order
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
    match: Match, kind: ActivityKind, last_seen: Mapping[str, datetime], *, rng: random.Random
) -> dict[str, Any]:
    """The run's cards (unplayed by this Duo first, then the ones it played longest
    ago: ``fresh_order``) and both members' ids, as the public packs store them."""
    cards, rounds = PACKS[kind]
    order = fresh_order([card.id for card in cards], last_seen, rng)
    return {
        "questions": order[:rounds],
        "members": [str(match.user_low_id), str(match.user_high_id)],
    }


def prompts_for(run: ActivityRun) -> list[PromptOut]:
    """The words of this run's own cards, in its order; nothing for the public packs."""
    if run.kind not in PACKS:
        return []
    return [PromptOut(id=str(q), prompt=_PROMPTS[str(q)]) for q in run.content["questions"]]
