import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Failure, Move } from "@/lib/faceChallenge";
import type { LivenessSession } from "@/services/liveness/LivenessService";
import { AppProvider } from "@/state/AppProvider";
import { jsonResponse, problemResponse, sentBody, stubApi } from "@/test/http";
import { CameraStep } from "./CameraStep";
import { failureHint } from "./liveness/hints";

// The camera and its face model have their own tests (LiveCheck.test.tsx);
// here the check is a stand-in that does what the real one does with the
// server: a photo per step, each next move as the answer, and "finished" as
// the last photo goes.
vi.mock("./liveness/LiveCheck", async () => {
  const { useState } = await import("react");
  return {
    LiveCheck: (props: {
      session: LivenessSession | null;
      onReady: () => void;
      onPhoto: (step: number, photo: string) => Promise<Move | null>;
      onFinished: () => void;
      onFailed: (reason: Failure) => void;
      onSkip?: () => void;
    }) => {
      const [shown, setShown] = useState<string[]>([]);
      const run = async (session: LivenessSession) => {
        for (let step = 0; step < session.moves; step++) {
          const move = await props.onPhoto(step, `photo-${step}`);
          if (!move) return;
          setShown((now) => [...now, move]);
        }
        void props.onPhoto(session.moves, `photo-${session.moves}`);
        props.onFinished();
      };
      return (
        <div>
          <p>live check</p>
          {props.session && <p>moves: {props.session.moves}</p>}
          {shown.length > 0 && <p>shown: {shown.join(", ")}</p>}
          <button type="button" onClick={props.onReady}>
            in place
          </button>
          <button type="button" onClick={() => props.session && void run(props.session)}>
            do the moves
          </button>
          <button type="button" onClick={() => props.onFailed("lost")}>
            face lost
          </button>
          {props.onSkip && (
            <button type="button" onClick={props.onSkip}>
              skip
            </button>
          )}
        </div>
      );
    },
  };
});

const SESSION = {
  id: "0192f7a0-0000-7000-8000-0000000051e5",
  provider: "face_challenge",
  moves: 3,
  expiresAt: "2030-01-01T00:03:00Z",
  expiresInSeconds: 180,
};
const MOVES = ["turn_left", "look_up", "open_mouth"];
const START = "POST /v1/verification/liveness/sessions";
const STEP = `POST /v1/verification/liveness/sessions/${SESSION.id}/steps`;
const SIGNED_IN = {
  "GET /v1/auth/session": () =>
    jsonResponse(200, {
      authenticated: true,
      user: {
        id: "0192f7a0-0000-7000-8000-00000000a11c",
        email: "alice@mitsgwl.ac.in",
        createdAt: "2026-09-24T10:00:00Z",
        college: { id: "c", slug: "mits-gwalior", name: "MITS Gwalior", city: "Gwalior" },
        humanVerified: false,
        idVerified: false,
        profileComplete: false,
      },
    }),
};

const started = () => jsonResponse(201, SESSION);
const decided = (status: string, reason: string | null = null) =>
  jsonResponse(200, { status, move: null, step: null, reason, humanVerified: status === "succeeded" });

/** The server: reveals MOVES one per step, then answers the last step with `last`. */
const serverEnding =
  (last: () => Response) =>
  (init: RequestInit): Response => {
    const { step } = sentBody(init) as { step: number };
    if (step < MOVES.length) {
      return jsonResponse(200, { status: "next", move: MOVES[step], step: step + 1, reason: null, humanVerified: false });
    }
    return last();
  };

function withCamera() {
  Object.defineProperty(window, "isSecureContext", { value: true, configurable: true });
  Object.defineProperty(navigator, "mediaDevices", {
    value: { getUserMedia: vi.fn() },
    configurable: true,
  });
}

function renderStep() {
  const onDone = vi.fn();
  const onClose = vi.fn();
  render(
    <AppProvider>
      <CameraStep onDone={onDone} onClose={onClose} />
    </AppProvider>,
  );
  return { onDone, onClose };
}

function counting(fetchMock: ReturnType<typeof stubApi>, call: string) {
  return fetchMock.mock.calls.filter(([url, init]) => `${init?.method} ${String(url)}` === call).length;
}

function stepsSent(fetchMock: ReturnType<typeof stubApi>) {
  return fetchMock.mock.calls.filter(([url]) => String(url).endsWith("/steps")).map(([, init]) => sentBody(init));
}

/** In place, the server's check arrives, and the phone does its moves. */
async function doTheMoves() {
  fireEvent.click(screen.getByRole("button", { name: "in place" }));
  expect(await screen.findByText("moves: 3")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "do the moves" }));
}

describe("CameraStep", () => {
  beforeEach(() => withCamera());
  afterEach(() => {
    vi.unstubAllGlobals();
    Object.defineProperty(navigator, "mediaDevices", { value: undefined, configurable: true });
  });

  it("explains when the browser has no camera support", () => {
    Object.defineProperty(navigator, "mediaDevices", { value: undefined, configurable: true });
    stubApi(SIGNED_IN);
    renderStep();
    expect(screen.getByText("This device can't do the check.")).toBeInTheDocument();
  });

  it("opens on the camera, full screen, with a way out", () => {
    stubApi(SIGNED_IN);
    const { onClose } = renderStep();
    expect(screen.getByText("live check")).toBeInTheDocument();
    expect(screen.getByText("Live check")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Close the check" }));
    expect(onClose).toHaveBeenCalled();
  });

  it("asks for a check only once the student is in place, and only once", async () => {
    const fetchMock = stubApi({ ...SIGNED_IN, [START]: started });
    renderStep();
    expect(counting(fetchMock, START)).toBe(0);
    fireEvent.click(screen.getByRole("button", { name: "in place" }));
    fireEvent.click(screen.getByRole("button", { name: "in place" }));
    expect(await screen.findByText("moves: 3")).toBeInTheDocument();
    expect(counting(fetchMock, START)).toBe(1);
  });

  it("sends each photo as its step, shows each move the server reveals, and passes only when it says so", async () => {
    const fetchMock = stubApi({ ...SIGNED_IN, [START]: started, [STEP]: serverEnding(() => decided("succeeded")) });
    const { onDone } = renderStep();
    await doTheMoves();

    expect(await screen.findByRole("heading", { name: "Check passed" })).toBeInTheDocument();
    expect(stepsSent(fetchMock)).toEqual([
      { step: 0, photo: "photo-0" },
      { step: 1, photo: "photo-1" },
      { step: 2, photo: "photo-2" },
      { step: 3, photo: "photo-3" },
    ]);
    expect(onDone).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it("explains the server's reason and starts a new check on a retry", async () => {
    const fetchMock = stubApi({
      ...SIGNED_IN,
      [START]: started,
      [STEP]: serverEnding(() => decided("failed", "move_not_seen")),
    });
    renderStep();
    await doTheMoves();
    expect(await screen.findByRole("heading", { name: "Not this time" })).toBeInTheDocument();
    expect(screen.getByText(failureHint("move_not_seen"))).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(screen.queryByText(/^moves:/)).not.toBeInTheDocument();
    await doTheMoves();
    await waitFor(() => expect(counting(fetchMock, START)).toBe(2));
  });

  it("stops at the step the server refuses", async () => {
    const fetchMock = stubApi({
      ...SIGNED_IN,
      [START]: started,
      [STEP]: (init) =>
        (sentBody(init) as { step: number }).step === 1
          ? decided("failed", "not_same_person")
          : serverEnding(() => decided("succeeded"))(init),
    });
    renderStep();
    await doTheMoves();
    expect(await screen.findByText(failureHint("not_same_person"))).toBeInTheDocument();
    expect(stepsSent(fetchMock)).toHaveLength(2);
  });

  it("says what to change when the phone loses the face, without asking the server", async () => {
    const fetchMock = stubApi({ ...SIGNED_IN, [START]: started });
    renderStep();
    fireEvent.click(screen.getByRole("button", { name: "in place" }));
    fireEvent.click(await screen.findByRole("button", { name: "face lost" }));
    expect(await screen.findByRole("heading", { name: "Not this time" })).toBeInTheDocument();
    expect(screen.getByText(/We lost your face/)).toBeInTheDocument();
    expect(counting(fetchMock, STEP)).toBe(0);
  });

  it("explains an expired check and starts a new one", async () => {
    stubApi({ ...SIGNED_IN, [START]: started, [STEP]: serverEnding(() => decided("expired", "expired")) });
    renderStep();
    await doTheMoves();
    expect(await screen.findByText("That check timed out.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Start a new check" }));
    expect(await screen.findByText("live check")).toBeInTheDocument();
  });

  it("sends a photo once more after a network failure, then carries on", async () => {
    let failures = 0;
    const answer = serverEnding(() => decided("succeeded"));
    const fetchMock = stubApi({
      ...SIGNED_IN,
      [START]: started,
      [STEP]: (init) => {
        if ((sentBody(init) as { step: number }).step === 2 && failures++ === 0) throw new TypeError("Failed to fetch");
        return answer(init);
      },
    });
    renderStep();
    await doTheMoves();

    expect(await screen.findByRole("heading", { name: "Check passed" })).toBeInTheDocument();
    expect(stepsSent(fetchMock).map((sent) => (sent as { step: number }).step)).toEqual([0, 1, 2, 2, 3]);
    expect(counting(fetchMock, START)).toBe(1);
  });

  it("starts a new check, rather than resending, when the server refuses a photo", async () => {
    const fetchMock = stubApi({
      ...SIGNED_IN,
      [START]: started,
      [STEP]: () => problemResponse(422, "invalid_photo"),
    });
    renderStep();
    await doTheMoves();
    expect(await screen.findByText("Something went wrong.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("live check")).toBeInTheDocument();
    expect(screen.queryByText(/^moves:/)).not.toBeInTheDocument();
    expect(counting(fetchMock, STEP)).toBe(1);
  });

  it("stops offering retries once the daily limit is reached", async () => {
    stubApi({ ...SIGNED_IN, [START]: () => problemResponse(429, "rate_limited", { retryAfter: 3600 }) });
    renderStep();
    fireEvent.click(screen.getByRole("button", { name: "in place" }));
    expect(await screen.findByText(/tried the check a lot today/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Try again" })).not.toBeInTheDocument();
  });

  it("moves on when the server says they're already verified", async () => {
    stubApi({ ...SIGNED_IN, [START]: () => problemResponse(409, "already_human_verified") });
    const { onDone } = renderStep();
    fireEvent.click(screen.getByRole("button", { name: "in place" }));
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
  });

  it("in local development, can finish without the camera: the server's stand-in decides", async () => {
    const fetchMock = stubApi({
      ...SIGNED_IN,
      [START]: () => jsonResponse(201, { ...SESSION, provider: "local_dev" }),
      [STEP]: serverEnding(() => decided("succeeded")),
    });
    renderStep();
    fireEvent.click(screen.getByRole("button", { name: "skip" }));
    expect(await screen.findByRole("heading", { name: "Check passed" })).toBeInTheDocument();
    expect(stepsSent(fetchMock).map((sent) => (sent as { step: number }).step)).toEqual([0, 1, 2, 3]);
  });

  it("has a hint for every reason the server gives", () => {
    const reasons = [
      "no_face",
      "too_far",
      "many_faces",
      "not_straight",
      "move_not_seen",
      "not_same_person",
      "not_live",
      "too_slow",
      "bad_frames",
    ];
    for (const reason of reasons) expect(failureHint(reason)).not.toBe(failureHint(null));
  });
});
