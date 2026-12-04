"""What a MITS college ID card or library card says, from its lines of text.

The two cards, as printed (the text that matters):

**College ID card** (portrait): the header "MADHAV INSTITUTE OF TECHNOLOGY &
SCIENCE, GWALIOR / DEEMED UNIVERSITY", the photo, the student's name in large
letters with no label, then labelled rows "Father's Name", "Enrollment No.",
"Course", "Branch", "D.O.B." (dd-mm-yyyy), "Mobile No." and "Father's Mobile
No." (printed over two lines, the number beside "Father's"), "Valid Upto :
June 2029" and "IDENTITY CARD" at the foot.

**Library card** (landscape): a Hindi and English header ending "GWALIOR
(M.P.), INDIA" with the college's own "Contact No: 0751-…" and website, then
"Name:", "Father Name:", "Branch: B.Tech-CSBS", "Role: Student", "Valid Upto:
30-06-2029", "Contact No:", and a barcode with the roll number printed under
it (no label). There is no date of birth.

Labels and their values can come back as one line or as two lines side by side,
so lines are first put into rows by height on the picture.
"""

from __future__ import annotations

import calendar
import re
from dataclasses import dataclass
from datetime import date

from app.db.enums import IdCardKind
from app.modules.idcheck.reader import TextLine
from app.modules.idcheck.roll import RollNumber, find_rolls

_HEADER_WORDS = ("MADHAV", "INSTITUTE", "TECHNOLOGY", "SCIENCE", "GWALIOR")
HEADER_WORDS_NEEDED = 3
_ID_MARKS = ("IDENTITY CARD", "ENROLLMENT", "ENROLMENT", "D O B", "COURSE", "DEAN STUDENT")
_LIBRARY_MARKS = ("ROLE STUDENT", "FATHER NAME", "DISTINCT CATEGORY", "WEBSITE", "INDIA")
KIND_MARKS_NEEDED = 2
# Words in the header and footer: never somebody's name.
_NOT_A_NAME = (
    *_HEADER_WORDS,
    "DEEMED",
    "UNIVERSITY",
    "NAAC",
    "ACCREDITED",
    "GRADE",
    "IDENTITY",
    "CARD",
    "MITS",
)
_MONTHS = {name.upper(): number for number, name in enumerate(calendar.month_name) if name}
_MONTHS.update({name.upper(): number for number, name in enumerate(calendar.month_abbr) if name})
_MOBILE = re.compile(r"(?<!\d)(?:\+?91[\s-]?)?([6-9]\d{4}\s?\d{5})(?!\d)")
_DAY_MONTH_YEAR = re.compile(r"([0-9OIl]{1,2})\s*[-/.]\s*([0-9OIl]{1,2})\s*[-/.]\s*([0-9OIl]{4})")
_DIGITS = str.maketrans({"O": "0", "o": "0", "I": "1", "l": "1"})
# Rekognition's own measure of how sure it is; anything lower is noise.
MIN_CONFIDENCE = 50.0


@dataclass(frozen=True)
class CardReading:
    """Everything read off one card. ``None`` where it couldn't be read."""

    looks_like_mits: bool
    kind: IdCardKind | None
    roll: RollNumber | None
    name: str | None
    father_name: str | None
    course: str | None
    branch: str | None
    date_of_birth: date | None
    mobile: str | None
    father_mobile: str | None
    valid_until: date | None
    valid_until_text: str | None
    characters: int


def rows_of(lines: list[TextLine]) -> list[list[TextLine]]:
    """Lines put into rows (top to bottom), each row read left to right."""
    kept = sorted(
        (line for line in lines if line.confidence >= MIN_CONFIDENCE and line.text.strip()),
        key=lambda line: line.middle,
    )
    rows: list[list[TextLine]] = []
    for line in kept:
        if rows:
            last = rows[-1]
            middle = sum(item.middle for item in last) / len(last)
            tall = max(max(item.height for item in last), line.height)
            if abs(line.middle - middle) < tall * 0.5:
                last.append(line)
                continue
        rows.append([line])
    return [sorted(row, key=lambda item: item.left) for row in rows]


def _plain(text: str) -> str:
    """Upper case, letters and digits only, single spaces: for spotting words."""
    return re.sub(r"\s+", " ", re.sub(r"[^A-Z0-9]+", " ", text.upper())).strip()


def _after_label(row: str, label: str) -> str | None:
    """What follows ``label`` (a regex) in a row, separators dropped."""
    found = re.search(rf"\b{label}\s*[:;.\-]*\s*(.*)$", row, flags=re.IGNORECASE)
    if found is None:
        return None
    value = found.group(1).strip(" :;.-")
    return value or None


def _clean_name(raw: str | None) -> str | None:
    if raw is None:
        return None
    name = re.sub(r"\s+", " ", re.sub(r"[^A-Za-z .]", " ", raw)).strip(" .").upper()
    letters = re.sub(r"[^A-Z]", "", name)
    if len(letters) < 2 or any(word in name.split() for word in _NOT_A_NAME):
        return None
    return name[:60]


def _mobile_in(text: str) -> str | None:
    found = _MOBILE.search(text)
    return found.group(1).replace(" ", "") if found else None


def _day_month_year(text: str) -> date | None:
    found = _DAY_MONTH_YEAR.search(text)
    if found is None:
        return None
    day, month, year = (int(part.translate(_DIGITS)) for part in found.groups())
    try:
        return date(year, month, day)
    except ValueError:
        return None


def _valid_until(text: str) -> date | None:
    exact = _day_month_year(text)
    if exact is not None:
        return exact
    # "June 2029": valid to the end of that month.
    found = re.search(r"([A-Za-z]{3,9})\.?\s*,?\s*([0-9OIl]{4})", text)
    if found is None:
        return None
    month = _MONTHS.get(found.group(1).upper())
    if month is None:
        return None
    year = int(found.group(2).translate(_DIGITS))
    return date(year, month, calendar.monthrange(year, month)[1])


def _kind(plain: str) -> IdCardKind | None:
    id_score = sum(mark in plain for mark in _ID_MARKS)
    library_score = sum(mark in plain for mark in _LIBRARY_MARKS)
    if id_score >= KIND_MARKS_NEEDED and id_score > library_score:
        return IdCardKind.COLLEGE_ID
    if library_score >= KIND_MARKS_NEEDED and library_score > id_score:
        return IdCardKind.LIBRARY_CARD
    return None


def read_card(lines: list[TextLine]) -> CardReading:
    rows = rows_of(lines)
    everything = "\n".join(" ".join(line.text.strip() for line in row) for row in rows)
    plain = _plain(everything)
    looks_like_mits = sum(word in plain.split() for word in _HEADER_WORDS) >= HEADER_WORDS_NEEDED
    kind = _kind(plain)

    name = father_name = course = branch = mobile = father_mobile = None
    valid_text: str | None = None
    born: date | None = None
    roll_row: str | None = None
    father_at: float | None = None
    for row in rows:
        text = " ".join(line.text.strip() for line in row)
        words = _plain(text).split()
        if "FATHER" in words or "FATHERS" in words or "FATHER'S" in text.upper():
            father_at = row[0].middle if father_at is None else father_at
            if "NAME" in words:
                father_name = father_name or _clean_name(
                    _after_label(text, r"father'?\s*'?s?\s*name")
                )
            else:
                father_mobile = father_mobile or _mobile_in(text)
        elif "NAME" in words:
            name = name or _clean_name(_after_label(text, r"name"))
        elif "ENROLLMENT" in words or "ENROLMENT" in words:
            roll_row = roll_row or text
        elif "COURSE" in words:
            course = course or _after_label(text, r"course")
        elif "BRANCH" in words:
            branch = branch or _after_label(text, r"branch")
        elif re.search(r"\bD\s*\.?\s*O\s*\.?\s*B\b", text, flags=re.IGNORECASE):
            born = born or _day_month_year(text)
        elif "VALID" in words:
            valid_text = valid_text or _after_label(text, r"valid\s*u?\s*p?\s*to")
        elif ("MOBILE" in words or "CONTACT" in words) and "WEBSITE" not in words:
            mobile = mobile or _mobile_in(text)

    # The college ID prints the name, unlabelled, just above "Father's Name".
    # Each line is tried on its own: a lanyard or a table beside the card can
    # share the row.
    if name is None and kind is IdCardKind.COLLEGE_ID and father_at is not None:
        above = sorted(
            (line for row in rows for line in row if line.middle < father_at),
            key=lambda line: line.middle,
            reverse=True,
        )
        for line in above:
            candidate = _clean_name(line.text)
            if candidate is not None and not re.search(r"\d", line.text):
                name = candidate
                break

    rolls = find_rolls(roll_row or "") or find_rolls(everything)
    return CardReading(
        looks_like_mits=looks_like_mits,
        kind=kind,
        roll=rolls[0] if rolls else None,
        name=name,
        father_name=father_name,
        course=(course or "")[:60] or None,
        branch=(branch or "")[:80] or None,
        date_of_birth=born,
        mobile=mobile,
        father_mobile=father_mobile,
        valid_until=_valid_until(valid_text) if valid_text else None,
        valid_until_text=(valid_text or "")[:40] or None,
        characters=len(re.sub(r"\s", "", everything)),
    )
