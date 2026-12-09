"""Faces in the live check: the same person in every photo, and a real one.

The live check (``verification``) takes a photo looking straight at the camera
and one for each move. Two questions are asked of those photos here, on this
server, in memory, while the check runs; nothing about a face is kept after it:

* ``matcher``: are they all the same person? Each photo's face is described as
  128 numbers (OpenCV's SFace model) and compared with the straight photo's, so
  a check can't be put together from photos of different people.
* ``spoof``: is the face in front of the camera, or a picture of one? A small
  anti-spoofing model looks for a phone or laptop screen, or paper, held up to
  the camera (the way an AI avatar video or a printed photo would be shown).

Profile photos are never checked against anyone: what they show is the
student's choice.

Models (in this folder, with their licences): YuNet 2023mar finds faces (MIT),
SFace 2021dec int8 compares them (Apache-2.0), both from the OpenCV model zoo;
MiniFASNet V2 and V1SE spot screens and paper (Apache-2.0, Minivision's
Silent-Face-Anti-Spoofing, as ONNX from yakhyo/uniface-weights).
"""
