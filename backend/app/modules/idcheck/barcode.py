"""The barcode on a MITS library card.

It is a Code 39 barcode holding exactly the roll number printed under it.
Reading it (zxing-cpp, in memory) gives a second, independent reading of the
roll number: a card whose barcode says one number and whose print says another
was not printed by the library.

A barcode that can't be read (glare, blur, a thumb over it) proves nothing
either way, so it isn't held against the student. Only a barcode that *is*
read and disagrees refuses the card.
"""

from __future__ import annotations

import zxingcpp
from PIL import Image

CODE_39 = zxingcpp.BarcodeFormats(zxingcpp.BarcodeFormat.Code39)


def roll_numbers_in(picture: Image.Image) -> list[str]:
    """The text of every Code 39 barcode found (normally one, or none)."""
    found = zxingcpp.read_barcodes(picture.convert("L"), formats=CODE_39, try_rotate=True)
    return [code.text.strip() for code in found if code.valid and code.text.strip()]
