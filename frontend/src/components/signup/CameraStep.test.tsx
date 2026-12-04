import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Failure } from "@/lib/faceChallenge";
import type { LivenessSession } from "@/services/liveness/LivenessService";
import { AppProvider } from "@/state/AppProvider";
import { jsonResponse, problemResponse, sentBody, stubApi } from "@/test/http";
import { CameraStep } from "./CameraStep";
import { failureHint } from "./liveness/hints";

// The camera and its face model have their own tests (LiveCheck.test.tsx);
// here the check is a stand-in that reports what it would.
vi.mock("./liveness/LiveCheck", () => ({
  LiveCheck: (props: {
    session: LivenessSession | null;
    onReady: () => void;
    onFinished: (photos: string[]) => void;
    onFailed: (reason: Failure) => void;
    onSkip?: () => void;
  }) => (
    <div>
      <p>live check</p>
      {props.session && <p>moves: {props.session.challenges.join(", ")}</p>}
      <button type="button" onClick={props.onReady}>
        in place
      </button>
      <button type="button" onClick={() => props.onFinished(["straight", "one", "two", "three"])}>
        moves done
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
  ),
}));

const SESSION = {
  id: "0192f7a0-0000-7000-8000-0000000051e5",
  provider: "face_challenge",
  challenges: ["turn_left", "blink", "smile"],
  expiresAt: "2030-01-01T00:03:00Z",
  expiresInSeconds: 180,
};
const START = "POST /v1/verification/liveness/sessions";
const RESULT = `POST /v1/verification/liveness/sessions/${SESSION.id}/result`;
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
const succeeded = () => jsonResponse(200, { status: "succeeded", reason: null, humanVerified: true });
const failed = (reason: string) => () => jsonResponse(200, { status: "failed", reason, humanVerified: false });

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

/** In place, the server's moves arrive, and the phone catches them all. */
async function doTheMoves() {
  fireEvent.click(screen.getByRole("button", { name: "in place" }));
  expect(await screen.findByText("moves: turn_left, blink, smile")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "moves done" }));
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
    expect(await screen.findByText("moves: turn_left, blink, smile")).toBeInTheDocument();
    expect(counting(fetchMock, START)).toBe(1);
  });

  it("sends the photos and passes only when the server says so", async () => {
    const fetchMock = stubApi({ ...SIGNED_IN, [START]: started, [RESULT]: succeeded });
    const { onDone } = renderStep();
    await doTheMoves();

    expect(await screen.findByRole("heading", { name: "Check passed" })).toBeInTheDocument();
    const sent = fetchMock.mock.calls.find(([url]) => String(url).endsWith("/result"));
    expect(sentBody(sent?.[1])).toEqual({ photos: ["straight", "one", "two", "three"] });
    expect(onDone).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it("explains the server's reason and starts a new check on a retry", async () => {
    const fetchMock = stubApi({ ...SIGNED_IN, [START]: started, [RESULT]: failed("move_not_seen") });
    renderStep();
    await doTheMoves();
    expect(await screen.findByRole("heading", { name: "Not this time" })).toBeInTheDocument();
    expect(screen.getByText(failureHint("move_not_seen"))).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(screen.queryByText(/^moves:/)).not.toBeInTheDocument();
    await doTheMoves();
    await waitFor(() => expect(counting(fetchMock, START)).toBe(2));
  });

  it("says what to change when the phone loses the face, without asking the server", async () => {
    const fetchMock = stubApi({ ...SIGNED_IN, [START]: started });
    renderStep();
    fireEvent.click(screen.getByRole("button", { name: "in place" }));
    fireEvent.click(await screen.findByRole("button", { name: "face lost" }));
    expect(await screen.findByRole("heading", { name: "Not this time" })).toBeInTheDocument();
    expect(screen.getByText(/We lost your face/)).toBeInTheDocument();
    expect(counting(fetchMock, RESULT)).toBe(0);
  });

  it("explains an expired check and starts a new one", async () => {
    stubApi({
      ...SIGNED_IN,
      [START]: started,
      [RESULT]: () => jsonResponse(200, { status: "expired", reason: "expired", humanVerified: false }),
    });
    renderStep();
    await doTheMoves();
    expect(await screen.findByText("That check timed out.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Start a new check" }));
    expect(await screen.findByText("live check")).toBeInTheDocument();
  });

  it("sends the same photos again after a network failure", async () => {
    let asked = 0;
    const fetchMock = stubApi({
      ...SIGNED_IN,
      [START]: started,
      [RESULT]: () => {
        asked += 1;
        if (asked === 1) throw new TypeError("Failed to fetch");
        return succeeded();
      },
    });
    renderStep();
    await doTheMoves();

    expect(await screen.findByText("Something went wrong.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("heading", { name: "Check passed" })).toBeInTheDocument();
    expect(counting(fetchMock, START)).toBe(1);
    const sends = fetchMock.mock.calls.filter(([url]) => String(url).endsWith("/result"));
    expect(sends.map(([, init]) => sentBody(init))).toEqual([
      { photos: ["straight", "one", "two", "three"] },
      { photos: ["straight", "one", "two", "three"] },
    ]);
  });

  it("starts a new check, rather than resending, when the server refuses the photos", async () => {
    const fetchMock = stubApi({
      ...SIGNED_IN,
      [START]: started,
      [RESULT]: () => problemResponse(422, "invalid_photo"),
    });
    renderStep();
    await doTheMoves();
    expect(await screen.findByText("Something went wrong.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("live check")).toBeInTheDocument();
    expect(screen.queryByText(/^moves:/)).not.toBeInTheDocument();
    expect(counting(fetchMock, RESULT)).toBe(1);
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
      [RESULT]: succeeded,
    });
    renderStep();
    fireEvent.click(screen.getByRole("button", { name: "skip" }));
    expect(await screen.findByRole("heading", { name: "Check passed" })).toBeInTheDocument();
    const sent = fetchMock.mock.calls.find(([url]) => String(url).endsWith("/result"));
    expect(sentBody(sent?.[1])).toEqual({ photos: [] });
  });

  it("has a hint for every reason the server gives", () => {
    const reasons = ["no_face", "too_far", "many_faces", "not_straight", "move_not_seen", "bad_frames"];
    for (const reason of reasons) expect(failureHint(reason)).not.toBe(failureHint(null));
  });
});
