"""Shared context rules (the same as the app used on the device), and that only
kinds and values are ever exposed."""

from __future__ import annotations

from app.modules.discovery.shared_context import Traits, relevance, shared_signals

VIEWER = Traits(
    interests=("Music", "Books", "Travel", "Chess"),
    vibes=("Calm", "Curious"),
    campus_rhythm=("Library regular", "Clubs & events"),
    first_hangout=("Campus walk",),
    intent_id="slow_burn",
    program="Computer Science",
    year="2nd year",
)


def kinds(other: Traits) -> list[str]:
    return [signal.kind for signal in shared_signals(VIEWER, other)]


def test_nothing_in_common() -> None:
    other = Traits(
        interests=("Gaming",), program="Civil", year="4th year", intent_id="friends_first"
    )
    assert shared_signals(VIEWER, other) == []
    assert relevance([]) == 0


def test_values_come_in_their_order_and_the_most_useful_signal_first() -> None:
    other = Traits(
        interests=("Travel", "Music", "Books"),
        first_hangout=("Campus walk",),
        vibes=("Curious",),
    )
    signals = shared_signals(VIEWER, other)
    assert [s.kind for s in signals] == ["interests", "hangout", "vibe"]
    assert signals[0].values == ("Travel", "Music", "Books")


def test_interest_weight_grows_with_the_overlap() -> None:
    one = shared_signals(VIEWER, Traits(interests=("Music",), first_hangout=("Campus walk",)))
    three = shared_signals(
        VIEWER, Traits(interests=("Music", "Books", "Chess"), first_hangout=("Campus walk",))
    )
    assert [s.kind for s in one] == ["hangout", "interests"]  # 6 beats 3.5
    assert [s.kind for s in three] == ["interests", "hangout"]  # 6.5 beats 6
    assert relevance(three) > relevance(one)


def test_intent_in_their_own_words_is_never_the_same() -> None:
    assert "intention" not in kinds(Traits(intent_id=None))
    viewer_custom = Traits(intent_id=None)
    assert shared_signals(viewer_custom, Traits(intent_id=None)) == []
    assert kinds(Traits(intent_id="slow_burn")) == ["intention"]


def test_open_ended_intents_weigh_less() -> None:
    open_ended = Traits(intent_id="just_exploring")
    specific = Traits(intent_id="slow_burn")
    viewer = Traits(intent_id="just_exploring")
    assert relevance(shared_signals(viewer, open_ended)) < relevance(
        shared_signals(VIEWER, specific)
    )


def test_program_other_is_not_something_in_common() -> None:
    viewer = Traits(program="Other", year="2nd year")
    assert [s.kind for s in shared_signals(viewer, Traits(program="Other", year="2nd year"))] == [
        "year"
    ]


def test_weights_stay_inside() -> None:
    signal = shared_signals(VIEWER, Traits(interests=("Music",)))[0]
    # The API model built from a signal carries only these two.
    from app.modules.discovery.service import _signals_out

    assert _signals_out([signal])[0].model_dump(by_alias=True) == {
        "kind": "interests",
        "values": ["Music"],
    }


def test_branch_and_year_order_the_deck_but_never_leave_the_server() -> None:
    from app.modules.discovery.service import _signals_out

    signals = shared_signals(VIEWER, VIEWER)
    assert {"program", "year"} <= {s.kind for s in signals}
    assert not {"program", "year"} & {s.kind for s in _signals_out(signals)}
