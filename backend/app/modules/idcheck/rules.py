"""Whether a card proves this student, and if not, what to tell them.

Pure rules over what was read (``parse.CardReading``), the address the student
signed in with, the card they said they were showing, a typed date of birth
(library cards print none) and any barcode read. The first rule a card fails
is the answer, and every answer says what to do next: there is nobody to ask,
so a refusal has to be clear enough to fix alone.

What is *not* checked, by the owner's decision (2026-12-04): the photo on the
card against the student's face. Printed card photos are small and often
years old; tried on real cards they called different people the same and
would have turned away students who simply look older now.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date

from app.db.enums import IdCardKind
from app.modules.idcheck.parse import CardReading
from app.modules.idcheck.roll import AddressRoll, find_rolls, initials_of, matches_address

ADULT_AGE = 18
# Below this much text the photo isn't of a card, or isn't sharp.
MIN_CHARACTERS = 40
OLDEST_YEAR = 1940

_CARD_NAMES = {IdCardKind.COLLEGE_ID: "college ID", IdCardKind.LIBRARY_CARD: "library card"}
RETAKE = "Take the photo again in good light, with the whole card flat and filling the frame."

MESSAGES: dict[str, str] = {
    "photo_unusable": "That photo couldn't be opened. " + RETAKE,
    "unreadable": "We couldn't read the card. " + RETAKE,
    "not_mits_card": "This doesn't look like a MITS college ID or library card.",
    "wrong_kind_college_id": (
        "This looks like a college ID. Choose College ID, or photograph your library card."
    ),
    "wrong_kind_library_card": (
        "This looks like a library card. Choose Library card, or photograph your college ID."
    ),
    "roll_unreadable": "We couldn't read the roll number on the card. " + RETAKE,
    "address_has_no_roll": (
        "Your address doesn't include a roll number, so no card can be matched to it. "
        "Sign in with your student address."
    ),
    "roll_mismatch": (
        "The roll number on this card isn't the one in your @mitsgwl.ac.in address. "
        "Use your own card."
    ),
    "name_unreadable": "We couldn't read the name on the card. " + RETAKE,
    "initials_mismatch": (
        "The name on this card doesn't match your @mitsgwl.ac.in address. Use your own card."
    ),
    "validity_unreadable": "We couldn't read the card's Valid Upto date. " + RETAKE,
    "expired": "This card's validity has ended. Use a card that's still valid.",
    "barcode_mismatch": "The barcode on this card doesn't match the roll number printed on it.",
    "dob_unreadable": "We couldn't read your date of birth on the card. " + RETAKE,
    "dob_invalid": "That date of birth isn't possible. Check it and try again.",
    "under_18": "You need to be 18 or older to use Campus Crush.",
    "card_in_use": (
        "This card already verified another account. If that wasn't you, write to us from Help."
    ),
    "reader_unavailable": "We couldn't check your card just now. Try again in a minute.",
    "card_lapsed": "Your card's validity has ended. Check your current card to carry on.",
    # Set by the 2026-12 migration on checks still waiting for an operator.
    "check_replaced": "Cards are now checked straight away. Please send yours again.",
}


def message_for(code: str | None) -> str | None:
    if code is None:
        return None
    return MESSAGES.get(code, "We couldn't accept this card. " + RETAKE)


@dataclass(frozen=True)
class Outcome:
    """``reason`` is ``None`` when the card is accepted."""

    reason: str | None
    date_of_birth: date | None = None


def age_on(born: date, today: date) -> int:
    return today.year - born.year - ((today.month, today.day) < (born.month, born.day))


def judge(
    reading: CardReading,
    *,
    address: AddressRoll | None,
    chosen: IdCardKind,
    typed_date_of_birth: date | None,
    barcodes: list[str],
    today: date,
) -> Outcome:
    if reading.characters < MIN_CHARACTERS:
        return Outcome("unreadable")
    if not reading.looks_like_mits:
        return Outcome("not_mits_card")
    if reading.kind is not None and reading.kind is not chosen:
        return Outcome(f"wrong_kind_{reading.kind.value}")
    if reading.kind is None:
        return Outcome("unreadable")
    if address is None:
        return Outcome("address_has_no_roll")
    roll = reading.roll
    if roll is None:
        return Outcome("roll_unreadable")
    if not matches_address(roll, address):
        return Outcome("roll_mismatch")
    if reading.name is None:
        return Outcome("name_unreadable")
    if initials_of(reading.name) != address.initials:
        return Outcome("initials_mismatch")
    if reading.valid_until is None:
        return Outcome("validity_unreadable")
    if reading.valid_until < today:
        return Outcome("expired")
    for code in barcodes:
        found = find_rolls(code)
        if found and found[0] != roll:
            return Outcome("barcode_mismatch")

    born = reading.date_of_birth if chosen is IdCardKind.COLLEGE_ID else typed_date_of_birth
    if born is None:
        return Outcome("dob_unreadable")
    if born.year < OLDEST_YEAR or born >= today:
        return Outcome("dob_invalid")
    if age_on(born, today) < ADULT_AGE:
        return Outcome("under_18", born)
    return Outcome(None, born)


def card_name(kind: IdCardKind) -> str:
    return _CARD_NAMES[kind]
