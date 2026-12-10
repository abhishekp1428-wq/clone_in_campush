import type { Failure } from "@/lib/faceChallenge";

/** Why the moves stopped on the phone, in words a student can act on. */
export const FAILURE_HINT: Record<Failure, string> = {
  lost: "We lost your face for a moment. Keep it inside the oval the whole time.",
  crowd: "Someone else came into the picture. Make sure only your face is in it.",
  slow: "That move took too long. Make it a little bigger, and it'll catch it.",
};

/** The server's reason for a check that didn't pass, in words a student can act on. */
export function failureHint(reason: string | null): string {
  switch (reason) {
    case "no_face":
    case "too_far":
      return "Keep your whole face in the oval, about an arm's length away.";
    case "many_faces":
      return "Make sure only your face is in the picture.";
    case "not_straight":
      return "Start by looking straight at the camera, with your eyes open.";
    case "move_not_seen":
      return "Make each move a little bigger: turn or tilt your head further, blink fully, smile or open wide.";
    case "not_same_person":
      return "Every photo has to be you, the same person, the whole way through.";
    case "not_live":
      return "It looked like a screen or a photo was held up to the camera. The check needs you, live, in good light.";
    case "too_slow":
      return "A move took too long to reach us. Check your connection, then do each move when it's shown.";
    case "bad_frames":
      return "The photos didn't come through properly. Try again.";
    default:
      return "It usually works on a second try.";
  }
}
