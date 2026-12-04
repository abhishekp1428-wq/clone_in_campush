"""Roll numbers, and how a college address says which one is the student's.

A MITS address is the roll number in short: ``25mc1ab2@mitsgwl.ac.in`` is the
batch of 20**25**, branch **mc**, joined in semester **1**, name beginning
**ab**, serial **2**. The roll number printed on the card spells the same out in
full: ``BTMC25O1002`` is course **BT**, branch **MC**, year **25**, the letter
**O**, semester **1**, serial **002**. Every course follows the same pattern.

A card is read by a machine, which confuses letters and digits that look alike
(``O`` and ``0`` above all, the seventh character being the letter O). So a
roll number is read position by position: where the pattern wants a digit, an
``O`` is a ``0``; where it wants a letter, a ``0`` is an ``O``.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from itertools import pairwise

_ADDRESS = re.compile(r"^(\d{2})([a-z]{2,5})(\d)([a-z]{2})(\d{1,4})$")

# Read as a digit where the pattern wants one, and as a letter where it wants one.
_AS_DIGIT = str.maketrans(
    {"O": "0", "Q": "0", "D": "0", "I": "1", "L": "1", "S": "5", "B": "8", "Z": "2"}
)
_AS_LETTER = str.maketrans({"0": "O", "1": "I", "5": "S", "8": "B", "2": "Z"})

# course, branch, year, the letter, semester, serial
BRANCH_LENGTHS = (2, 3, 4)


@dataclass(frozen=True)
class AddressRoll:
    """What a college address says about its student."""

    year: str
    branch: str
    semester: str
    initials: str
    serial: int


@dataclass(frozen=True)
class RollNumber:
    course: str
    branch: str
    year: str
    letter: str
    semester: str
    serial: int

    @property
    def text(self) -> str:
        return f"{self.course}{self.branch}{self.year}{self.letter}{self.semester}{self.serial:03d}"


def from_address(email: str) -> AddressRoll | None:
    """The roll number parts in a student address, or ``None`` if it has none."""
    local = email.strip().lower().partition("@")[0]
    found = _ADDRESS.match(local)
    if found is None:
        return None
    year, branch, semester, initials, serial = found.groups()
    return AddressRoll(year, branch.upper(), semester, initials.upper(), int(serial))


def _read_as(token: str, branch_length: int) -> RollNumber | None:
    # 2 course letters, the branch, 2 digits, 1 letter, 1 digit, 3 digits.
    if len(token) != 2 + branch_length + 2 + 1 + 1 + 3:
        return None
    course = token[:2].translate(_AS_LETTER)
    branch = token[2 : 2 + branch_length].translate(_AS_LETTER)
    rest = token[2 + branch_length :]
    year = rest[:2].translate(_AS_DIGIT)
    letter = rest[2].translate(_AS_LETTER)
    semester = rest[3].translate(_AS_DIGIT)
    serial = rest[4:].translate(_AS_DIGIT)
    if not (course.isalpha() and branch.isalpha() and letter.isalpha()):
        return None
    if not (year.isdigit() and semester.isdigit() and serial.isdigit()):
        return None
    return RollNumber(course, branch, year, letter, semester, int(serial))


def read_roll(token: str) -> RollNumber | None:
    """One token as a roll number (forgiving of look-alike letters), or ``None``."""
    clean = re.sub(r"[^A-Z0-9]", "", token.upper())
    for length in BRANCH_LENGTHS:
        found = _read_as(clean, length)
        if found is not None:
            return found
    return None


def find_rolls(text: str) -> list[RollNumber]:
    """Every roll number in a block of read text, in the order found."""
    found: list[RollNumber] = []
    words = re.findall(r"[A-Za-z0-9]+", text)
    # A reader sometimes splits one number in two ("BTCE25O 1008").
    candidates = [*words, *(a + b for a, b in pairwise(words))]
    for token in candidates:
        if not 11 <= len(token) <= 13:
            continue
        roll = read_roll(token)
        if roll is not None and roll not in found:
            found.append(roll)
    return found


def same_roll(a: str, b: str) -> bool:
    """Two readings of one roll number (an O read as 0 is the same number)."""
    first, second = read_roll(a), read_roll(b)
    return first is not None and first == second


def matches_address(roll: RollNumber, address: AddressRoll) -> bool:
    """Year, branch, semester and serial agree. Course and the letter aren't in
    the address, so they can't be compared."""
    return (
        roll.year == address.year
        and roll.branch == address.branch
        and roll.semester == address.semester
        and roll.serial == address.serial
    )


def initials_of(name: str) -> str:
    """The first two letters of a name, as the address takes them."""
    letters = re.sub(r"[^A-Z]", "", name.upper())
    return letters[:2]
