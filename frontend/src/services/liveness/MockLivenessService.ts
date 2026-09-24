// Simulated blink-based liveness check. Nothing is analysed: the camera stream
// is only displayed, and the challenge walks a fixed timeline that always passes.
// A real provider drives the same handlers from actual detection.
import type {
  LivenessChallenge,
  LivenessHandlers,
  LivenessService,
  LivenessStep,
} from "./LivenessService";

/** Each stage and how long it stays on screen (ms). */
const TIMELINE: readonly (readonly [LivenessStep, number])[] = [
  ["center", 1700],
  ["look", 1500],
  ["blink1", 1600],
  ["blink2", 1600],
  ["more", 1600],
  ["checking", 1400],
];
const PASS_DELAY_MS = 250;

export class MockLivenessService implements LivenessService {
  runChallenge(
    _stream: MediaStream,
    { onStep, onPass, onFail }: LivenessHandlers,
  ): LivenessChallenge {
    let finished = false;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const stop = () => {
      finished = true;
      timers.forEach(clearTimeout);
    };

    let at = 0;
    for (const [step, duration] of TIMELINE) {
      timers.push(
        setTimeout(() => {
          if (!finished) onStep(step);
        }, at),
      );
      at += duration;
    }
    timers.push(
      setTimeout(() => {
        if (!finished) onPass();
      }, at + PASS_DELAY_MS),
    );

    return {
      cancel: stop,
      fail() {
        if (finished) return;
        stop();
        onFail();
      },
    };
  }
}
