"""Reading a card's text, and matching its roll number to a college address.

Every name and number here is made up. The layouts copy the two real MITS
cards: the college ID (portrait, name unlabelled under the photo, "Father's
Mobile No." over two lines) and the library card (landscape, the college's own
phone number in the header, the roll number printed under a barcode).
"""

from __future__ import annotations

from collections.abc import Sequence
from datetime import date

import numpy as np
import pytest
import zxingcpp
from PIL import Image

from app.db.enums import IdCardKind
from app.modules.idcheck.barcode import roll_numbers_in
from app.modules.idcheck.parse import read_card
from app.modules.idcheck.reader import TextLine
from app.modules.idcheck.roll import (
    find_rolls,
    from_address,
    initials_of,
    matches_address,
    read_roll,
    same_roll,
)
from app.modules.idcheck.rules import judge


def _lines(rows: Sequence[str | tuple[str, ...]], *, left: float = 0.1) -> list[TextLine]:
    """Each row's parts become lines side by side at one height."""
    out: list[TextLine] = []
    for index, row in enumerate(rows):
        parts = (row,) if isinstance(row, str) else row
        for column, part in enumerate(parts):
            out.append(TextLine(part, left + column * 0.3, 0.04 + index * 0.06, 0.25, 0.03))
    return out


ID_CARD: list[str | tuple[str, ...]] = [
    "MADHAV INSTITUTE OF TECHNOLOGY & SCIENCE, GWALIOR",
    "DEEMED UNIVERSITY",
    "NAAC ACCREDITED WITH A++ GRADE",
    "ROHAN VERMA",
    ("Father's Name", ": SURESH VERMA"),
    ("Enrollment No.", ": BTMC25O1002"),
    ("Course", ": B.Tech."),
    ("Branch", ": Mathematics and Computing"),
    ("D.O.B.", ": 07-03-2006"),
    ("Mobile No.", ": 9876543210"),
    ("Father's", ": 9123456780"),
    "Mobile No.",
    ("Valid Upto : June 2029", "Dean Student Welfare"),
    "IDENTITY CARD",
]

LIBRARY_CARD: list[str | tuple[str, ...]] = [
    "MADHAV INSTITUTE OF TECHNOLOGY & SCIENCE, GWALIOR (M.P.), INDIA",
    "Deemed University",
    "(Declared under Distinct Category by Ministry of Education, Government of India)",
    "Contact No: 0751-2409300, Website: www.mitsgwalior.in",
    "Name: PRIYA NAIR",
    "Father Name: GOPAL NAIR",
    "Branch: B.Tech-CSBS",
    "Role: Student",
    "Valid Upto: 30-06-2029",
    "Contact No: 9988776655",
    "BTCB25O1136",
]


class TestAddresses:
    def test_a_student_address_says_year_branch_semester_initials_and_serial(self) -> None:
        parts = from_address("25mc1ab2@mitsgwl.ac.in")
        assert parts is not None
        assert (parts.year, parts.branch, parts.semester, parts.initials, parts.serial) == (
            "25",
            "MC",
            "1",
            "AB",
            2,
        )

    @pytest.mark.parametrize(
        "address", ["principal@mitsgwl.ac.in", "ab.25mc@mitsgwl.ac.in", "25mc1a2@mitsgwl.ac.in"]
    )
    def test_an_address_without_a_roll_number_has_none(self, address: str) -> None:
        assert from_address(address) is None


class TestRollNumbers:
    def test_a_roll_number_is_read_part_by_part(self) -> None:
        roll = read_roll("BTMC25O1002")
        assert roll is not None
        assert (roll.course, roll.branch, roll.year, roll.letter, roll.semester, roll.serial) == (
            "BT",
            "MC",
            "25",
            "O",
            "1",
            2,
        )
        assert roll.text == "BTMC25O1002"

    def test_o_and_zero_are_the_same_wherever_they_are_misread(self) -> None:
        assert same_roll("BTMC25O1002", "BTMC2501002")
        assert same_roll("BTMC25O1002", "BTMC25OIOO2")
        assert not same_roll("BTMC25O1002", "BTMC25O1003")

    def test_a_number_split_in_two_by_the_reader_is_still_found(self) -> None:
        assert [roll.text for roll in find_rolls("No. BTCE25O 1008")] == ["BTCE25O1008"]

    def test_phone_numbers_are_not_roll_numbers(self) -> None:
        assert find_rolls("Contact No: 0751-2409300 9988776655") == []

    def test_the_address_and_the_card_must_agree(self) -> None:
        address = from_address("25mc1ab2@mitsgwl.ac.in")
        assert address is not None
        assert matches_address(read_roll("BTMC25O1002"), address)  # type: ignore[arg-type]
        for other in ("BTMC24O1002", "BTCE25O1002", "BTMC25O3002", "BTMC25O1012"):
            assert not matches_address(read_roll(other), address)  # type: ignore[arg-type]

    def test_initials_are_the_first_two_letters_of_the_name(self) -> None:
        assert initials_of("ab hay singh") == "AB"
        assert initials_of("O'NEIL") == "ON"


class TestCollegeIdCard:
    def test_every_field_is_read(self) -> None:
        card = read_card(_lines(ID_CARD))
        assert card.looks_like_mits
        assert card.kind is IdCardKind.COLLEGE_ID
        assert card.roll is not None
        assert card.roll.text == "BTMC25O1002"
        assert card.name == "ROHAN VERMA"
        assert card.father_name == "SURESH VERMA"
        assert card.course == "B.Tech"
        assert card.branch == "Mathematics and Computing"
        assert card.date_of_birth == date(2006, 3, 7)
        assert card.mobile == "9876543210"
        assert card.father_mobile == "9123456780"
        # "June 2029" is good to the end of June.
        assert card.valid_until == date(2029, 6, 30)

    def test_labels_and_values_read_as_one_line_work_too(self) -> None:
        rows = [row if isinstance(row, str) else " ".join(row) for row in ID_CARD]
        card = read_card(_lines(rows))
        assert card.roll is not None
        assert card.roll.text == "BTMC25O1002"
        assert card.father_name == "SURESH VERMA"

    def test_a_lanyard_beside_the_name_does_not_spoil_it(self) -> None:
        rows: list[str | tuple[str, ...]] = list(ID_CARD)
        rows[3] = ("MITS-DU", "ROHAN VERMA")
        card = read_card(_lines(rows, left=0.0))
        assert card.name == "ROHAN VERMA"

    def test_a_shaky_reading_of_o_and_zero_is_still_the_roll_number(self) -> None:
        rows: list[str | tuple[str, ...]] = list(ID_CARD)
        rows[5] = ("Enrollment No.", ": BTMC2501OO2")
        card = read_card(_lines(rows))
        assert card.roll is not None
        assert card.roll.text == "BTMC25O1002"

    def test_low_confidence_text_is_ignored(self) -> None:
        lines = [*_lines(ID_CARD), TextLine("BTXX99O9999", 0.1, 0.99, 0.2, 0.01, confidence=20)]
        card = read_card(lines)
        assert card.roll is not None
        assert card.roll.text == "BTMC25O1002"


class TestLibraryCard:
    def test_every_field_is_read(self) -> None:
        card = read_card(_lines(LIBRARY_CARD))
        assert card.looks_like_mits
        assert card.kind is IdCardKind.LIBRARY_CARD
        assert card.roll is not None
        assert card.roll.text == "BTCB25O1136"
        assert card.name == "PRIYA NAIR"
        assert card.father_name == "GOPAL NAIR"
        assert card.branch == "B.Tech-CSBS"
        assert card.valid_until == date(2029, 6, 30)
        # The college's own number in the header is not the student's.
        assert card.mobile == "9988776655"
        assert card.date_of_birth is None


class TestNotACard:
    def test_a_random_photo_is_not_a_mits_card(self) -> None:
        card = read_card(_lines(["STOP", "NO PARKING", "TOWING ZONE"]))
        assert not card.looks_like_mits
        assert card.kind is None
        assert card.roll is None

    def test_another_colleges_card_is_not_a_mits_card(self) -> None:
        rows = ["SOME OTHER COLLEGE OF ENGINEERING, INDORE", *ID_CARD[1:]]
        assert not read_card(_lines(rows)).looks_like_mits


def _card_with_barcode(text: str) -> Image.Image:
    code = zxingcpp.create_barcode(text, zxingcpp.BarcodeFormat.Code39)
    printed = Image.fromarray(np.asarray(code.to_image(scale=3))).convert("RGB")
    card = Image.new("RGB", (1000, 640), "white")
    card.paste(printed, (120, 360))
    return card


class TestLibraryBarcode:
    def test_the_barcode_is_read_as_the_roll_number(self) -> None:
        assert roll_numbers_in(_card_with_barcode("BTMC25O1002")) == ["BTMC25O1002"]

    def test_a_card_with_no_barcode_reads_none(self) -> None:
        assert roll_numbers_in(Image.new("RGB", (1000, 640), "white")) == []

    def test_a_barcode_that_disagrees_with_the_print_refuses_the_card(self) -> None:
        reading = read_card(_lines(LIBRARY_CARD))
        address = from_address("25cb1pr136@mitsgwl.ac.in")
        common = {
            "address": address,
            "chosen": IdCardKind.LIBRARY_CARD,
            "typed_date_of_birth": date(2004, 1, 1),
            "today": date(2026, 12, 4),
        }
        assert judge(reading, barcodes=["BTCB25O1136"], **common).reason is None  # type: ignore[arg-type]
        assert judge(reading, barcodes=[], **common).reason is None  # type: ignore[arg-type]
        refused = judge(reading, barcodes=["BTCB25O1137"], **common)  # type: ignore[arg-type]
        assert refused.reason == "barcode_mismatch"
