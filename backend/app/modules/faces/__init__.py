"""Is this the same person? The live check's face against a student's own photos.

The live check (``verification``) proves a real person is there. From its
straight-on photo this module makes a *face reference*: 128 numbers that
describe the face (OpenCV's SFace model), which can't be turned back into a
picture. The photo itself is dropped as always; the reference is kept,
encrypted, for as long as the account exists.

Each profile photo is then compared with it, so a profile can't be built from
somebody else's pictures:

* a photo with faces where none is the student is refused (``not_you``);
* a photo with no face at all (a view, a pet) is fine, but the *first* photo,
  the one everybody sees, must show the student;
* a group photo is fine when one of the faces is theirs.

Models (in this folder, with their licences): YuNet 2023mar finds faces (MIT),
SFace 2021dec int8 compares them (Apache-2.0). Both from the OpenCV model zoo.
"""
